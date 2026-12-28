-- Jamiya: result marks are admin-only.
-- Run once in Supabase Dashboard -> SQL Editor -> New query -> Run.
-- Before this, jamiya_state_for gave teachers the whole private_data,
-- including resultMgmt (every student's marks). Now teachers get
-- students/applications/users but NOT resultMgmt; guardians already
-- never received it. The website also strips it from the teacher
-- browser cache, but this SQL stops it leaving the server at all.

create or replace function public.jamiya_state_for(p_user_id text, p_role text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare st public.jamiya_state; v_meta jsonb; v_ids jsonb; v_phone text;
begin
  select * into st from public.jamiya_state where id = 1;
  if p_role = 'admin' then
    return st.public_data || st.private_data;
  end if;
  if p_role = 'teacher' then
    return st.public_data || (st.private_data - 'resultMgmt');
  end if;
  select x into v_meta from jsonb_array_elements(st.private_data->'users') x
   where x->>'id' = p_user_id limit 1;
  v_ids := coalesce(v_meta->'studentIds', '[]'::jsonb);
  v_phone := coalesce(v_meta->>'phone', '');
  return st.public_data || jsonb_build_object(
    'students', coalesce((select jsonb_agg(x) from jsonb_array_elements(st.private_data->'students') x
                           where v_ids @> jsonb_build_array(x->>'id')), '[]'::jsonb),
    'applications', coalesce((select jsonb_agg(x) from jsonb_array_elements(st.private_data->'applications') x
                               where v_phone <> '' and x->>'phone' = v_phone), '[]'::jsonb),
    'users', jsonb_build_array(coalesce(v_meta, '{}'::jsonb)));
end $$;

revoke execute on function public.jamiya_state_for(text, text)
  from anon, authenticated, public;
