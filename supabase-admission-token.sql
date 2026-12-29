-- Jamiya: admission token + guardian account opening (2026-12-29).
-- Run ONCE in Supabase Dashboard -> SQL Editor -> New query -> Run,
-- AFTER supabase-security-fixes.sql and supabase-security-fixes-2.sql.
-- Do not re-run older SQL files after this one.
--
-- Flow:
-- 1) Guardian applies on admission.html with email + contact mobile.
--    jamiya_submit_application gives back an 8-digit token ONCE.
--    Only its SHA-256 hash is stored (jamiya_guardian_tokens), so
--    neither the teacher panel nor a leaked application list shows it.
-- 2) Admin approves the application (status 'ভর্তি সম্পন্ন' with a
--    studentId). Before that, the token cannot open an account.
-- 3) Guardian opens guardian-signup.html (link sent by email/SMS)
--    and enters mobile number + own password + token.
--    jamiya_guardian_signup creates the guardian account with the
--    mobile number as user ID and links the student. One token
--    opens/links exactly once. If the same mobile already has an
--    account (second student), the same password must be entered
--    and the new student is added to that same account.
-- 4) Admission page on/off: admin toggle writes
--    settings.admissionOpen; submit is refused while closed.
-- 5) Lost token: admin reissues (old unused token dies at once).

create extension if not exists pgcrypto with schema extensions;

create table if not exists public.jamiya_guardian_tokens (
  application_id text primary key,
  phone text not null,
  email text not null default '',
  token_hash text not null,
  used_at timestamptz,
  used_by text,
  created_at timestamptz not null default now()
);
-- One live token value at a time, so lookup by hash is unambiguous.
create unique index if not exists jamiya_guardian_tokens_live_hash
  on public.jamiya_guardian_tokens (token_hash) where used_at is null;
alter table public.jamiya_guardian_tokens enable row level security;
revoke all on public.jamiya_guardian_tokens
  from anon, authenticated, public;

-- Normalize a Bangladeshi mobile: Bangla digits, +880 / 880 -> 01...
create or replace function public.jamiya_norm_phone(p_phone text)
returns text language plpgsql immutable set search_path = public as $$
declare v text := coalesce(p_phone, '');
begin
  v := translate(v, '০১২৩৪৫৬৭৮৯', '0123456789');
  v := regexp_replace(v, '[^0-9+]', '', 'g');
  if v like '+880%' then v := '0' || substr(v, 5);
  elsif v like '880%' and length(v) = 13 then v := '0' || substr(v, 4);
  end if;
  return v;
end $$;
revoke execute on function public.jamiya_norm_phone(text)
  from anon, authenticated, public;

-- ---------- submit: email + phone required, 8-digit token ----------
-- Return type changes text -> jsonb {id, token}, so drop first.
drop function if exists public.jamiya_submit_application(jsonb);
create or replace function public.jamiya_submit_application(p_app jsonb)
returns jsonb language plpgsql security definer
set search_path = public, extensions as $$
declare
  v_id text := 'a' || md5(random()::text || clock_timestamp()::text);
  v_ip text := public.jamiya_request_ip();
  v_phone text := public.jamiya_norm_phone(p_app->>'phone');
  v_email text := lower(trim(coalesce(p_app->>'email', '')));
  v_name text := lower(trim(coalesce(p_app->>'name', '')));
  v_token text;
  v_count int;
  v_open text;
begin
  if coalesce(trim(p_app->>'website'), '') <> '' then
    return jsonb_build_object('id', v_id, 'token', null); -- honeypot
  end if;
  select public_data #>> '{settings,admissionOpen}' into v_open
    from public.jamiya_state where id = 1;
  if v_open = 'false' then
    raise exception 'admission_closed';
  end if;
  if v_name = '' or v_phone !~ '^01[3-9][0-9]{8}$' then
    raise exception 'name and phone required';
  end if;
  if v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    raise exception 'email required';
  end if;
  if length(p_app::text) > 2000000 then
    raise exception 'application too large';
  end if;
  delete from public.jamiya_rate_events
   where created_at < now() - interval '2 days';
  insert into public.jamiya_rate_events (kind, key_hash) values
    ('admission_ip', encode(digest(v_ip, 'sha256'), 'hex')),
    ('admission_phone', encode(digest(v_phone, 'sha256'), 'hex'));
  select count(*) into v_count from public.jamiya_rate_events
   where kind = 'admission_ip'
     and key_hash = encode(digest(v_ip, 'sha256'), 'hex')
     and created_at > now() - interval '1 hour';
  if v_count > 10 then raise exception 'rate_limited'; end if;
  select count(*) into v_count from public.jamiya_rate_events
   where kind = 'admission_phone'
     and key_hash = encode(digest(v_phone, 'sha256'), 'hex')
     and created_at > now() - interval '1 day';
  if v_count > 3 then raise exception 'rate_limited'; end if;
  if exists (
    select 1 from public.jamiya_state st,
      jsonb_array_elements(
        coalesce(st.private_data->'applications', '[]'::jsonb)) a
     where st.id = 1
       and public.jamiya_norm_phone(a->>'phone') = v_phone
       and lower(trim(coalesce(a->>'name', ''))) = v_name
       and coalesce(a->>'status', '') = 'নতুন আবেদন') then
    raise exception 'duplicate_application';
  end if;
  -- 8-digit token, unique among live tokens; hash only is stored.
  loop
    v_token := lpad((floor(random() * 100000000))::bigint::text, 8, '0');
    exit when not exists (
      select 1 from public.jamiya_guardian_tokens
       where used_at is null
         and token_hash = encode(digest(v_token, 'sha256'), 'hex'));
  end loop;
  update public.jamiya_state
     set private_data = jsonb_set(private_data, '{applications}',
           jsonb_build_array(
             (p_app - 'website' - 'token' - 'guardianToken'
                    - 'accountToken')
             || jsonb_build_object('id', v_id, 'status', 'নতুন আবেদন',
                  'phone', v_phone, 'email', v_email))
           || coalesce(private_data->'applications', '[]'::jsonb)),
         version = version + 1,
         updated_at = now()
   where id = 1;
  insert into public.jamiya_guardian_tokens
    (application_id, phone, email, token_hash)
  values (v_id, v_phone, v_email,
          encode(digest(v_token, 'sha256'), 'hex'));
  return jsonb_build_object('id', v_id, 'token', v_token);
end $$;
grant execute on function public.jamiya_submit_application(jsonb)
  to anon, authenticated;

-- ---------- guardian account opening with token ----------
create or replace function public.jamiya_guardian_signup(
  p_phone text, p_password text, p_token text)
returns jsonb language plpgsql security definer
set search_path = public, extensions as $$
declare
  v_phone text := public.jamiya_norm_phone(p_phone);
  v_token text := regexp_replace(
    translate(coalesce(p_token, ''), '০১২৩৪৫৬৭৮৯', '0123456789'),
    '\D', '', 'g');
  v_ip text := public.jamiya_request_ip();
  t public.jamiya_guardian_tokens;
  st public.jamiya_state;
  v_app jsonb; v_student_id text;
  v_meta jsonb; v_user_id text; v_users jsonb; v_ids jsonb;
  v_existing public.jamiya_users;
  v_session text; v_fails int; v_account_fails int;
begin
  perform pg_advisory_xact_lock(
    hashtext('jamiya-guardian-signup:' || v_phone || ':' || v_ip));
  if v_phone !~ '^01[3-9][0-9]{8}$' or length(v_token) <> 8 then
    return jsonb_build_object('error', 'invalid_token');
  end if;
  delete from public.jamiya_login_attempts
   where created_at < now() - interval '1 day';
  select count(*) into v_fails from public.jamiya_login_attempts
   where username = v_phone and role = 'guardian-signup' and ip = v_ip
     and not success and created_at > now() - interval '15 minutes';
  select count(*) into v_account_fails from public.jamiya_login_attempts
   where username = v_phone and role = 'guardian-signup'
     and not success and created_at > now() - interval '15 minutes';
  if v_fails >= 5 or v_account_fails >= 15 then
    return jsonb_build_object('error', 'locked', 'retry_minutes', 15);
  end if;
  select * into t from public.jamiya_guardian_tokens
   where token_hash = encode(digest(v_token, 'sha256'), 'hex')
     and used_at is null
   for update;
  if t.application_id is null then
    insert into public.jamiya_login_attempts (username, role, ip, success)
    values (v_phone, 'guardian-signup', v_ip, false);
    return jsonb_build_object('error', 'invalid_token');
  end if;
  select * into st from public.jamiya_state where id = 1 for update;
  select x into v_app
    from jsonb_array_elements(
      coalesce(st.private_data->'applications', '[]'::jsonb)) x
   where x->>'id' = t.application_id limit 1;
  -- Token belongs to the application; the number entered must be the
  -- application's contact number (admin may have corrected it).
  if v_app is null
     or public.jamiya_norm_phone(v_app->>'phone') <> v_phone then
    insert into public.jamiya_login_attempts (username, role, ip, success)
    values (v_phone, 'guardian-signup', v_ip, false);
    return jsonb_build_object('error', 'invalid_token');
  end if;
  v_student_id := coalesce(v_app->>'studentId', '');
  if coalesce(v_app->>'status', '') <> 'ভর্তি সম্পন্ন'
     or v_student_id = ''
     or not exists (select 1
       from jsonb_array_elements(
         coalesce(st.private_data->'students', '[]'::jsonb)) s
       where s->>'id' = v_student_id) then
    -- Correct token, but admin has not approved yet: not a failure.
    return jsonb_build_object('error', 'not_approved');
  end if;
  if not public.jamiya_password_strong(p_password, v_phone) then
    return jsonb_build_object('error', 'weak_password');
  end if;
  -- Existing guardian account for this mobile (second student)?
  select x into v_meta
    from jsonb_array_elements(
      coalesce(st.private_data->'users', '[]'::jsonb)) x
   where x->>'role' = 'guardian'
     and (public.jamiya_norm_phone(x->>'phone') = v_phone
          or x->>'username' = v_phone)
   limit 1;
  select * into v_existing from public.jamiya_users
   where role = 'guardian'
     and (username = v_phone or id = coalesce(v_meta->>'id', ''))
   limit 1;
  if v_existing.id is not null then
    -- Same account: the guardian must prove it with its password.
    if v_existing.password_hash = ''
       or v_existing.password_hash
          <> extensions.crypt(p_password, v_existing.password_hash) then
      insert into public.jamiya_login_attempts (username, role, ip, success)
      values (v_phone, 'guardian-signup', v_ip, false);
      return jsonb_build_object('error', 'account_exists');
    end if;
    v_user_id := v_existing.id;
  else
    v_user_id := coalesce(nullif(v_meta->>'id', ''),
      'u' || md5(random()::text || clock_timestamp()::text));
    insert into public.jamiya_users
      (id, username, role, password_hash, must_change)
    values (v_user_id, v_phone, 'guardian',
            extensions.crypt(p_password, extensions.gen_salt('bf')), false)
    on conflict (id) do update
      set username = excluded.username, role = 'guardian',
          password_hash = excluded.password_hash, must_change = false;
  end if;
  -- Link the student into the guardian meta (create it if missing),
  -- keeping any students already linked to this account.
  v_ids := coalesce(v_meta->'studentIds', '[]'::jsonb);
  if not (v_ids @> jsonb_build_array(v_student_id)) then
    v_ids := v_ids || jsonb_build_array(v_student_id);
  end if;
  v_meta := jsonb_build_object(
    'id', v_user_id, 'username', v_phone, 'role', 'guardian',
    'name', coalesce(nullif(v_meta->>'name', ''),
                     nullif(v_app->>'guardian', ''), 'অভিভাবক'),
    'phone', v_phone,
    'email', coalesce(nullif(v_app->>'email', ''), t.email),
    'studentIds', v_ids);
  select coalesce(jsonb_agg(
           case when x->>'id' = v_user_id then v_meta else x end),
         '[]'::jsonb)
    into v_users
    from jsonb_array_elements(
      coalesce(st.private_data->'users', '[]'::jsonb)) x;
  if not exists (select 1 from jsonb_array_elements(v_users) x
                  where x->>'id' = v_user_id) then
    v_users := v_users || jsonb_build_array(v_meta);
  end if;
  update public.jamiya_state
     set private_data = jsonb_set(private_data, '{users}', v_users),
         version = version + 1, updated_at = now()
   where id = 1;
  -- One token, one use: mark it used in the same transaction.
  update public.jamiya_guardian_tokens
     set used_at = now(), used_by = v_user_id
   where application_id = t.application_id;
  delete from public.jamiya_login_attempts
   where username = v_phone and role = 'guardian-signup' and not success;
  v_session := encode(extensions.gen_random_bytes(32), 'hex');
  insert into public.jamiya_sessions (token, user_id, role)
  values (v_session, v_user_id, 'guardian');
  return jsonb_build_object('token', v_session, 'user', v_meta,
    'state', public.jamiya_state_for(v_user_id, 'guardian'));
end $$;
grant execute on function public.jamiya_guardian_signup(text, text, text)
  to anon, authenticated;

-- ---------- admin: reissue a lost token ----------
create or replace function public.jamiya_admin_reissue_token(
  p_token text, p_application_id text)
returns jsonb language plpgsql security definer
set search_path = public, extensions as $$
declare
  v_app jsonb; v_token text; t public.jamiya_guardian_tokens;
begin
  if not public.jamiya_is_admin_token(p_token) then
    raise exception 'admin login required';
  end if;
  select x into v_app
    from public.jamiya_state st,
      jsonb_array_elements(
        coalesce(st.private_data->'applications', '[]'::jsonb)) x
   where st.id = 1 and x->>'id' = p_application_id limit 1;
  if v_app is null then
    return jsonb_build_object('error', 'not_found');
  end if;
  select * into t from public.jamiya_guardian_tokens
   where application_id = p_application_id for update;
  if t.used_at is not null then
    return jsonb_build_object('error', 'already_used');
  end if;
  loop
    v_token := lpad((floor(random() * 100000000))::bigint::text, 8, '0');
    exit when not exists (
      select 1 from public.jamiya_guardian_tokens
       where used_at is null
         and application_id <> p_application_id
         and token_hash = encode(digest(v_token, 'sha256'), 'hex'));
  end loop;
  insert into public.jamiya_guardian_tokens
    (application_id, phone, email, token_hash)
  values (p_application_id, public.jamiya_norm_phone(v_app->>'phone'),
          coalesce(v_app->>'email', ''),
          encode(digest(v_token, 'sha256'), 'hex'))
  on conflict (application_id) do update
    set phone = excluded.phone, email = excluded.email,
        token_hash = excluded.token_hash, created_at = now();
  return jsonb_build_object('token', v_token);
end $$;
grant execute on function public.jamiya_admin_reissue_token(text, text)
  to anon, authenticated;

notify pgrst, 'reload schema';
