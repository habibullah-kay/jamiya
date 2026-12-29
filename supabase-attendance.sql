-- Jamiya: attendance (হাজিরা) 2026-12-29. Run ONCE in Supabase
-- Dashboard -> SQL Editor -> New query -> Run, AFTER
-- supabase-security-fixes-2.sql and supabase-admission-token.sql.
-- Do not re-run older SQL files after this one.
--
-- Attendance lives in private_data.attendance:
--   { "YYYY-MM-DD": { studentId: "present"|"absent"|"leave" } }
-- 1) jamiya_save_attendance: teacher/admin session only, validates
--    date (not future), statuses and student ids, merges that day's
--    marks (other classes' marks the same day survive), bumps the
--    state version so a stale admin save merges instead of wiping.
-- 2) jamiya_state_for: guardians now also get attendance, filtered
--    to their own students only. Teacher/admin unchanged (teacher
--    still never gets resultMgmt, must_change still gets nothing).

create or replace function public.jamiya_save_attendance(
  p_token text, p_date text, p_marks jsonb)
returns jsonb language plpgsql security definer
set search_path = public as $$
declare
  s public.jamiya_sessions;
  st public.jamiya_state;
  v_day jsonb;
  v_att jsonb;
  k text; v text;
begin
  select * into s from public.jamiya_sessions
   where token = p_token and expires_at > now()
     and role in ('admin', 'teacher');
  if s.token is null then
    return jsonb_build_object('error', 'login_required');
  end if;
  if exists (select 1 from public.jamiya_users
              where id = s.user_id and must_change) then
    return jsonb_build_object('error', 'must_change');
  end if;
  if p_date !~ '^\d{4}-\d{2}-\d{2}$'
     or p_date::date > (now() at time zone 'Asia/Dhaka')::date then
    return jsonb_build_object('error', 'bad_date');
  end if;
  if p_marks is null or jsonb_typeof(p_marks) <> 'object'
     or (select count(*) from jsonb_object_keys(p_marks)) > 2000 then
    return jsonb_build_object('error', 'bad_marks');
  end if;
  select * into st from public.jamiya_state where id = 1 for update;
  for k, v in select * from jsonb_each_text(p_marks) loop
    if v not in ('present', 'absent', 'leave', '') then
      return jsonb_build_object('error', 'bad_status');
    end if;
    if not exists (
      select 1 from jsonb_array_elements(st.private_data->'students') x
       where x->>'id' = k) then
      return jsonb_build_object('error', 'unknown_student');
    end if;
  end loop;
  v_att := coalesce(st.private_data->'attendance', '{}'::jsonb);
  v_day := coalesce(v_att->p_date, '{}'::jsonb);
  for k, v in select * from jsonb_each_text(p_marks) loop
    if v = '' then v_day := v_day - k;
    else v_day := v_day || jsonb_build_object(k, v);
    end if;
  end loop;
  if v_day = '{}'::jsonb then v_att := v_att - p_date;
  else v_att := v_att || jsonb_build_object(p_date, v_day);
  end if;
  update public.jamiya_state
     set private_data = private_data
           || jsonb_build_object('attendance', v_att),
         version = version + 1, updated_at = now()
   where id = 1
   returning version into st.version;
  return jsonb_build_object('ok', true, 'version', st.version);
end $$;
grant execute on function public.jamiya_save_attendance(text, text, jsonb)
  to anon, authenticated;

create or replace function public.jamiya_state_for(
  p_user_id text, p_role text)
returns jsonb language plpgsql security definer
set search_path = public as $$
declare
  st public.jamiya_state; v_meta jsonb; v_ids jsonb; v_phone text;
  v_att jsonb;
begin
  if p_role not in ('admin', 'teacher', 'guardian') then
    return null;
  end if;
  if exists (select 1 from public.jamiya_users
              where id = p_user_id and must_change) then
    return null;
  end if;
  select * into st from public.jamiya_state where id = 1;
  if p_role = 'admin' then
    return st.public_data || st.private_data
      || jsonb_build_object('_version', st.version);
  end if;
  if p_role = 'teacher' then
    return st.public_data || (st.private_data - 'resultMgmt')
      || jsonb_build_object('_version', st.version);
  end if;
  select x into v_meta from jsonb_array_elements(st.private_data->'users') x
   where x->>'id' = p_user_id limit 1;
  v_ids := coalesce(v_meta->'studentIds', '[]'::jsonb);
  v_phone := coalesce(v_meta->>'phone', '');
  -- Attendance for own students only.
  select coalesce(jsonb_object_agg(d.key, d.marks), '{}'::jsonb)
    into v_att
    from (
      select day.key,
        (select coalesce(jsonb_object_agg(m.key, m.value), '{}'::jsonb)
           from jsonb_each(day.value) m
          where v_ids @> jsonb_build_array(m.key)) as marks
        from jsonb_each(
          coalesce(st.private_data->'attendance', '{}'::jsonb)) day
    ) d
   where d.marks <> '{}'::jsonb;
  return st.public_data || jsonb_build_object(
    'students', coalesce((select jsonb_agg(x)
      from jsonb_array_elements(st.private_data->'students') x
      where v_ids @> jsonb_build_array(x->>'id')), '[]'::jsonb),
    'applications', coalesce((select jsonb_agg(x)
      from jsonb_array_elements(st.private_data->'applications') x
      where v_phone <> '' and x->>'phone' = v_phone), '[]'::jsonb),
    'users', jsonb_build_array(coalesce(v_meta, '{}'::jsonb)),
    'attendance', coalesce(v_att, '{}'::jsonb),
    '_version', st.version);
end $$;
revoke execute on function public.jamiya_state_for(text, text)
  from anon, authenticated, public;

notify pgrst, 'reload schema';
