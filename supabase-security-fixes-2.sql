-- Jamiya: security fixes round 2 (2026-12-28). Run ONCE in Supabase
-- Dashboard -> SQL Editor -> New query -> Run, AFTER
-- supabase-security-fixes.sql. Do not re-run older SQL files after
-- this one, or some holes come back.
--
-- 1) Data loss on double save / two tabs: fixed in the website
--    (js/store.js + js/store-save.js -- each save now carries the
--    version/base captured when it was queued, saves are serialized
--    across tabs, and the merged state is what gets remembered).
--    No SQL needed for that part; it works with the version check
--    from supabase-security-fixes.sql.
-- 2) must_change bypass: the temporary token from a 1234 login could
--    call jamiya_state and read panel data. Now jamiya_state returns
--    null for must_change sessions/users, jamiya_state_for refuses
--    unknown roles and must_change users, and flagging an account
--    must_change revokes its existing normal sessions.
-- 3) Login lock IP spoofing: jamiya_request_ip no longer trusts the
--    first x-forwarded-for entry (client-supplied). It uses
--    cf-connecting-ip (set by Cloudflare, overwritten if forged),
--    then x-real-ip (set by the Supabase gateway), never
--    x-forwarded-for. Login also locks per account across all IPs
--    and serializes attempts per account+IP, so parallel guessing
--    cannot slip past the counter. Admission rate limits use the
--    same trustworthy IP.
-- 4) Photo spam: uploading a student photo without login is now
--    rate-limited per IP (10/hour, 30/day; admin uploads exempt),
--    with a global daily cap, and the bucket file limit drops to
--    512 KB (the site already shrinks every photo under 0.5 MB).

create extension if not exists pgcrypto with schema extensions;

-- ---------- 3) trustworthy client IP ----------
create or replace function public.jamiya_request_ip()
returns text language sql stable set search_path = public as $$
  select coalesce(
    nullif(nullif(current_setting('request.headers', true), '')::json
      ->> 'cf-connecting-ip', ''),
    nullif(nullif(current_setting('request.headers', true), '')::json
      ->> 'x-real-ip', ''),
    'unknown');
$$;
revoke execute on function public.jamiya_request_ip()
  from anon, authenticated, public;

-- ---------- 2) must_change cannot read data ----------
create or replace function public.jamiya_state_for(
  p_user_id text, p_role text)
returns jsonb language plpgsql security definer
set search_path = public as $$
declare st public.jamiya_state; v_meta jsonb; v_ids jsonb; v_phone text;
begin
  -- Only real roles get data, and never while a password change is
  -- still owed (demo password 1234 not yet replaced).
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
  return st.public_data || jsonb_build_object(
    'students', coalesce((select jsonb_agg(x)
      from jsonb_array_elements(st.private_data->'students') x
      where v_ids @> jsonb_build_array(x->>'id')), '[]'::jsonb),
    'applications', coalesce((select jsonb_agg(x)
      from jsonb_array_elements(st.private_data->'applications') x
      where v_phone <> '' and x->>'phone' = v_phone), '[]'::jsonb),
    'users', jsonb_build_array(coalesce(v_meta, '{}'::jsonb)),
    '_version', st.version);
end $$;
revoke execute on function public.jamiya_state_for(text, text)
  from anon, authenticated, public;

create or replace function public.jamiya_state(p_token text)
returns jsonb language plpgsql security definer
set search_path = public as $$
declare s public.jamiya_sessions;
begin
  select * into s from public.jamiya_sessions
   where token = p_token and expires_at > now();
  if s.token is null then return null; end if;
  -- The restricted must_change session may only change the password;
  -- it must not read students/applications/panel data.
  if s.role = 'must_change' then return null; end if;
  if exists (select 1 from public.jamiya_users
              where id = s.user_id and must_change) then
    return null;
  end if;
  return public.jamiya_state_for(s.user_id, s.role);
end $$;
grant execute on function public.jamiya_state(text)
  to anon, authenticated;

-- Flagging an account must_change revokes its normal sessions at
-- once (fee/result/photo RPCs check the session role, so killing the
-- session closes them too). The restricted must_change session,
-- created at login after the flag is set, is kept.
create or replace function public.jamiya_revoke_on_must_change()
returns trigger language plpgsql security definer
set search_path = public as $$
begin
  if new.must_change and not old.must_change then
    delete from public.jamiya_sessions
     where user_id = new.id and role <> 'must_change';
  end if;
  return new;
end $$;
drop trigger if exists jamiya_users_must_change_revoke
  on public.jamiya_users;
create trigger jamiya_users_must_change_revoke
  after update of must_change on public.jamiya_users
  for each row execute function public.jamiya_revoke_on_must_change();

-- ---------- 3) login lock: account-wide + serialized ----------
create or replace function public.jamiya_login(
  p_role text, p_username text, p_password text)
returns jsonb language plpgsql security definer
set search_path = public, extensions as $$
declare
  u public.jamiya_users; v_token text; v_state jsonb; v_meta jsonb;
  v_ip text := public.jamiya_request_ip();
  v_user text := trim(coalesce(p_username, ''));
  v_role text := coalesce(p_role, '');
  v_fails int; v_ip_fails int; v_account_fails int;
begin
  -- Serialize attempts for this account+IP so parallel guesses
  -- cannot all pass the counter check before any of them records.
  perform pg_advisory_xact_lock(
    hashtext('jamiya-login:' || v_role || ':' || v_user || ':' || v_ip));
  delete from public.jamiya_login_attempts
   where created_at < now() - interval '1 day';
  select count(*) into v_fails from public.jamiya_login_attempts
   where username = v_user and role = v_role and ip = v_ip
     and not success and created_at > now() - interval '15 minutes';
  select count(*) into v_ip_fails from public.jamiya_login_attempts
   where ip = v_ip and not success
     and created_at > now() - interval '15 minutes';
  -- Account-wide cap: rotating IPs cannot guess forever either.
  select count(*) into v_account_fails from public.jamiya_login_attempts
   where username = v_user and role = v_role
     and not success and created_at > now() - interval '15 minutes';
  if v_fails >= 5 or v_ip_fails >= 30 or v_account_fails >= 15 then
    return jsonb_build_object('error', 'locked', 'retry_minutes', 15);
  end if;
  select * into u from public.jamiya_users
   where username = v_user
     and (v_role = '' or role = v_role)
     and password_hash = extensions.crypt(p_password, password_hash)
   limit 1;
  insert into public.jamiya_login_attempts (username, role, ip, success)
  values (v_user, v_role, v_ip, u.id is not null);
  if u.id is null then return null; end if;
  delete from public.jamiya_login_attempts
   where username = v_user and role = v_role and ip = v_ip and not success;
  v_token := encode(extensions.gen_random_bytes(32), 'hex');
  if u.must_change then
    -- Restricted session: only password change accepts it; no data,
    -- no panel, no save/fee/photo rights until a strong password is set.
    insert into public.jamiya_sessions (token, user_id, role, expires_at)
    values (v_token, u.id, 'must_change', now() + interval '30 minutes');
    return jsonb_build_object('must_change', true, 'token', v_token,
      'user', jsonb_build_object('id', u.id, 'username', u.username,
        'role', u.role));
  end if;
  insert into public.jamiya_sessions (token, user_id, role)
  values (v_token, u.id, u.role);
  select x into v_meta from jsonb_array_elements(
    (select private_data->'users' from public.jamiya_state where id = 1)) x
   where x->>'id' = u.id limit 1;
  v_state := public.jamiya_state_for(u.id, u.role);
  return jsonb_build_object('token', v_token,
    'user', coalesce(v_meta, jsonb_build_object(
      'id', u.id, 'username', u.username, 'role', u.role)),
    'state', v_state);
end $$;
grant execute on function public.jamiya_login(text, text, text)
  to anon, authenticated;

-- ---------- 4) student photo upload rate limit ----------
-- Called by the storage insert policy for students/%.jpg. Admin
-- uploads (valid admin token header) are exempt. Everyone else is
-- limited per trustworthy IP, with a global daily cap so the free
-- storage quota cannot be filled anonymously.
create or replace function public.jamiya_photo_upload_ok()
returns boolean language plpgsql security definer
set search_path = public, extensions as $$
declare
  v_ip text := public.jamiya_request_ip();
  v_key text := encode(digest(v_ip, 'sha256'), 'hex');
  v_count int;
begin
  if public.jamiya_is_admin_token(coalesce(
      nullif(current_setting('request.headers', true), '')::json
        ->> 'x-jamiya-token', '')) then
    return true;
  end if;
  perform pg_advisory_xact_lock(hashtext('jamiya-photo:' || v_key));
  delete from public.jamiya_rate_events
   where kind = 'photo_upload'
     and created_at < now() - interval '2 days';
  select count(*) into v_count from public.jamiya_rate_events
   where kind = 'photo_upload' and key_hash = v_key
     and created_at > now() - interval '1 hour';
  if v_count >= 10 then return false; end if;
  select count(*) into v_count from public.jamiya_rate_events
   where kind = 'photo_upload' and key_hash = v_key
     and created_at > now() - interval '1 day';
  if v_count >= 30 then return false; end if;
  select count(*) into v_count from public.jamiya_rate_events
   where kind = 'photo_upload'
     and created_at > now() - interval '1 day';
  if v_count >= 300 then return false; end if;
  insert into public.jamiya_rate_events (kind, key_hash)
  values ('photo_upload', v_key);
  return true;
end $$;
grant execute on function public.jamiya_photo_upload_ok()
  to anon, authenticated;

-- Every site photo is already shrunk under 0.5 MB; cap the bucket
-- there too so one upload can never take more.
update storage.buckets
   set file_size_limit = 524288,
       allowed_mime_types = array['image/jpeg']
 where id = 'jamiya-photos';

drop policy if exists "jamiya photos student upload" on storage.objects;
create policy "jamiya photos student upload"
  on storage.objects for insert to anon, authenticated
  with check (
    bucket_id = 'jamiya-photos' and name like 'students/%.jpg'
    and public.jamiya_photo_upload_ok());

notify pgrst, 'reload schema';
