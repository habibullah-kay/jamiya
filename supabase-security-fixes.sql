-- Jamiya: security fixes 2026-12-28. Run ONCE in Supabase Dashboard
-- -> SQL Editor -> New query -> Run. Requires all earlier SQL files.
--
-- 1) Fake payment: record_sms_transaction now requires the secret only
--    the SMS receiver phone knows (header x-jamiya-sms-secret). The
--    admin sets it in Admin panel -> Accounts -> SMS secret, and the
--    same secret is typed into the SMS Forwarder app (v1.2.0+).
--    Until a secret is set, SMS recording is closed (fail closed).
-- 2) Demo password 1234: any account still on 1234 must change it at
--    next login before any panel/data opens; old sessions are revoked.
-- 3) Data loss: jamiya_state gets a version. Admin save must send the
--    version it loaded; a stale save is rejected (version_conflict)
--    instead of overwriting newer applications / another admin's work.
-- 4) Student photos: listing students/ in storage is admin-only;
--    gallery/ stays public. Gallery upload is admin-only too.
-- 5) Small payment: guardian fee verify requires the full fixed
--    monthly fee (ধার্য বেতন); a month already paid cannot be paid again.
-- 6) Login limit: repeated failed logins are locked for a while.
-- 7) Strong passwords: new/changed passwords need 10+ chars with
--    letters and digits, not a common/weak one.
-- 8) Spam limit: admission applications are rate-limited per phone/IP
--    and duplicate pending applications are rejected; fee verify
--    attempts are limited too.

create extension if not exists pgcrypto with schema extensions;

-- ---------- tables / columns ----------
alter table public.jamiya_state
  add column if not exists version bigint not null default 1;
alter table public.jamiya_users
  add column if not exists must_change boolean not null default false;

create table if not exists public.jamiya_secrets (
  key text primary key,
  secret_hash text not null,
  updated_at timestamptz not null default now()
);
create table if not exists public.jamiya_login_attempts (
  id bigint generated always as identity primary key,
  username text not null default '',
  role text not null default '',
  ip text not null default '',
  success boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists jamiya_login_attempts_idx
  on public.jamiya_login_attempts (username, role, ip, created_at desc);
create table if not exists public.jamiya_rate_events (
  id bigint generated always as identity primary key,
  kind text not null,
  key_hash text not null,
  created_at timestamptz not null default now()
);
create index if not exists jamiya_rate_events_idx
  on public.jamiya_rate_events (kind, key_hash, created_at desc);
alter table public.jamiya_secrets enable row level security;
alter table public.jamiya_login_attempts enable row level security;
alter table public.jamiya_rate_events enable row level security;
revoke all on public.jamiya_secrets, public.jamiya_login_attempts,
  public.jamiya_rate_events from anon, authenticated;

-- Demo password still in use -> force change, kill existing sessions.
update public.jamiya_users
   set must_change = true
 where password_hash = extensions.crypt('1234', password_hash);
delete from public.jamiya_sessions s
 using public.jamiya_users u
 where s.user_id = u.id and u.must_change;

-- ---------- helpers ----------
create or replace function public.jamiya_request_ip()
returns text language sql stable set search_path = public as $$
  select coalesce(
    nullif(split_part(coalesce(
      nullif(current_setting('request.headers', true), '')::json
        ->> 'x-forwarded-for', ''), ',', 1), ''),
    'unknown');
$$;
revoke execute on function public.jamiya_request_ip()
  from anon, authenticated, public;

create or replace function public.jamiya_password_strong(
  p_password text, p_username text default '')
returns boolean language sql immutable set search_path = public as $$
  select coalesce(length(p_password), 0) >= 10
     and p_password ~ '[A-Za-z]'
     and p_password ~ '[0-9]'
     and lower(p_password) not in (
       '1234','123456','12345678','123456789','1234567890',
       'password','password1','password123','admin123','qwerty123',
       'jamiya123','madrasa123','bangladesh','iloveyou1')
     and lower(p_password) <> lower(coalesce(p_username, ''))
     and p_password !~ '^(.)\1+$';
$$;
revoke execute on function public.jamiya_password_strong(text, text)
  from anon, authenticated, public;

create or replace function public.jamiya_is_admin_token(p_token text)
returns boolean language sql security definer set search_path = public as $$
  select exists (
    select 1 from public.jamiya_sessions s
    join public.jamiya_users u on u.id = s.user_id
     where s.token = p_token and s.role = 'admin'
       and s.expires_at > now() and not u.must_change);
$$;
grant execute on function public.jamiya_is_admin_token(text)
  to anon, authenticated;

-- ---------- 1) SMS secret ----------
create or replace function public.jamiya_set_sms_secret(
  p_token text, p_secret text)
returns boolean language plpgsql security definer
set search_path = public, extensions as $$
begin
  if not public.jamiya_is_admin_token(p_token) then
    raise exception 'admin login required';
  end if;
  if coalesce(length(trim(p_secret)), 0) < 16 then
    raise exception 'secret too short';
  end if;
  insert into public.jamiya_secrets (key, secret_hash, updated_at)
  values ('sms', encode(digest(trim(p_secret), 'sha256'), 'hex'), now())
  on conflict (key) do update
    set secret_hash = excluded.secret_hash, updated_at = now();
  return true;
end $$;

create or replace function public.jamiya_sms_secret_set(p_token text)
returns boolean language plpgsql security definer
set search_path = public as $$
begin
  if not public.jamiya_is_admin_token(p_token) then
    raise exception 'admin login required';
  end if;
  return exists (select 1 from public.jamiya_secrets where key = 'sms');
end $$;

create or replace function public.record_sms_transaction(
  provider text default '',
  trx_id text default '',
  amount numeric default null,
  sender text default '',
  raw_message text default '',
  message_hash text default '',
  received_at text default ''
)
returns jsonb language plpgsql security definer
set search_path = public, extensions as $$
declare
  v_id bigint;
  v_received timestamptz;
  v_provider text := lower(trim(coalesce(provider, '')));
  v_given text := coalesce(
    nullif(current_setting('request.headers', true), '')::json
      ->> 'x-jamiya-sms-secret', '');
  v_hash text;
begin
  -- Only the receiver phone knows the secret; the public anon key
  -- alone can no longer invent a TrxID. Fail closed until set.
  select secret_hash into v_hash
    from public.jamiya_secrets where key = 'sms';
  if v_hash is null or v_given = ''
     or encode(digest(v_given, 'sha256'), 'hex') <> v_hash then
    raise exception 'sms secret required';
  end if;
  if coalesce(trim(trx_id), '') = '' or length(trim(trx_id)) > 64 then
    raise exception 'trx_id required';
  end if;
  if v_provider = 'test' then
    return jsonb_build_object('ok', true, 'test', true);
  end if;
  if v_provider not in ('bkash', 'nagad', 'rocket', 'upay', 'bank') then
    raise exception 'unknown provider';
  end if;
  if amount is null or amount <= 0 or amount > 1000000 then
    raise exception 'amount required';
  end if;
  if received_at ~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}' then
    v_received := received_at::timestamptz;
  end if;
  begin
    insert into public.jamiya_transactions
      (provider, trx_id, amount, sender, raw_message, message_hash,
       received_at)
    values
      (v_provider, trim(trx_id), amount, left(coalesce(sender, ''), 64),
       left(coalesce(raw_message, ''), 2000),
       left(coalesce(message_hash, ''), 128), v_received)
    returning id into v_id;
  exception when unique_violation then
    v_id := null;
  end;
  return jsonb_build_object(
    'ok', true, 'duplicate', v_id is null,
    'trx_id', trim(trx_id), 'status', 'unused');
end $$;

-- ---------- 2+6) login: force change + rate limit ----------
create or replace function public.jamiya_state_for(
  p_user_id text, p_role text)
returns jsonb language plpgsql security definer
set search_path = public as $$
declare st public.jamiya_state; v_meta jsonb; v_ids jsonb; v_phone text;
begin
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

create or replace function public.jamiya_public()
returns jsonb language sql security definer set search_path = public as $$
  select public_data || jsonb_build_object('_version', version)
    from public.jamiya_state where id = 1;
$$;

create or replace function public.jamiya_login(
  p_role text, p_username text, p_password text)
returns jsonb language plpgsql security definer
set search_path = public, extensions as $$
declare
  u public.jamiya_users; v_token text; v_state jsonb; v_meta jsonb;
  v_ip text := public.jamiya_request_ip();
  v_user text := trim(coalesce(p_username, ''));
  v_role text := coalesce(p_role, '');
  v_fails int; v_ip_fails int;
begin
  delete from public.jamiya_login_attempts
   where created_at < now() - interval '1 day';
  select count(*) into v_fails from public.jamiya_login_attempts
   where username = v_user and role = v_role and ip = v_ip
     and not success and created_at > now() - interval '15 minutes';
  select count(*) into v_ip_fails from public.jamiya_login_attempts
   where ip = v_ip and not success
     and created_at > now() - interval '15 minutes';
  if v_fails >= 5 or v_ip_fails >= 30 then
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

-- ---------- 7) strong password change ----------
create or replace function public.jamiya_change_password(
  p_token text, p_password text)
returns boolean language plpgsql security definer
set search_path = public, extensions as $$
declare s public.jamiya_sessions; v_username text;
begin
  select * into s from public.jamiya_sessions
   where token = p_token and expires_at > now();
  if s.token is null then raise exception 'login required'; end if;
  select username into v_username
    from public.jamiya_users where id = s.user_id;
  if not public.jamiya_password_strong(p_password, v_username) then
    raise exception 'weak password';
  end if;
  update public.jamiya_users
     set password_hash = extensions.crypt(p_password,
           extensions.gen_salt('bf')),
         must_change = false
   where id = s.user_id;
  if s.role = 'must_change' then
    delete from public.jamiya_sessions where user_id = s.user_id;
  else
    delete from public.jamiya_sessions
     where user_id = s.user_id and token <> p_token;
  end if;
  return true;
end $$;

-- ---------- 3) version-checked admin save ----------
drop function if exists public.jamiya_save(text, jsonb, jsonb, jsonb);
create or replace function public.jamiya_save(
  p_token text, p_public jsonb, p_private jsonb, p_users jsonb,
  p_version bigint default null)
returns bigint language plpgsql security definer
set search_path = public, extensions as $$
declare
  s public.jamiya_sessions; x jsonb; st public.jamiya_state;
begin
  select * into s from public.jamiya_sessions
   where token = p_token and expires_at > now() and role = 'admin';
  if s.token is null or not public.jamiya_is_admin_token(p_token) then
    raise exception 'admin login required';
  end if;
  if length(coalesce(p_public, '{}')::text)
     + length(coalesce(p_private, '{}')::text) > 50000000 then
    raise exception 'state too large';
  end if;
  select * into st from public.jamiya_state where id = 1 for update;
  if p_version is null or p_version <> st.version then
    raise exception 'version_conflict';
  end if;
  -- Validate passwords before writing anything.
  for x in select * from jsonb_array_elements(coalesce(p_users, '[]'::jsonb))
  loop
    if coalesce(x->>'password', '') <> ''
       and not public.jamiya_password_strong(
             x->>'password', x->>'username') then
      raise exception 'weak password';
    end if;
  end loop;
  update public.jamiya_state
     set public_data = p_public, private_data = p_private,
         version = version + 1, updated_at = now()
   where id = 1
   returning version into st.version;
  delete from public.jamiya_users ju
   where not exists (select 1
     from jsonb_array_elements(coalesce(p_users, '[]'::jsonb)) y
     where y->>'id' = ju.id);
  for x in select * from jsonb_array_elements(coalesce(p_users, '[]'::jsonb))
  loop
    if coalesce(x->>'password', '') <> '' then
      insert into public.jamiya_users
        (id, username, role, password_hash, must_change)
      values (x->>'id', x->>'username', x->>'role',
              extensions.crypt(x->>'password', extensions.gen_salt('bf')),
              false)
      on conflict (id) do update
        set username = excluded.username, role = excluded.role,
            password_hash = excluded.password_hash, must_change = false;
    else
      insert into public.jamiya_users
        (id, username, role, password_hash, must_change)
      values (x->>'id', x->>'username', x->>'role', '', false)
      on conflict (id) do update
        set username = excluded.username, role = excluded.role;
      if exists (select 1 from public.jamiya_users
                  where id = x->>'id' and password_hash = '') then
        raise exception 'new account needs a password';
      end if;
    end if;
  end loop;
  return st.version;
end $$;

-- ---------- 8) admission spam limit ----------
create or replace function public.jamiya_submit_application(p_app jsonb)
returns text language plpgsql security definer
set search_path = public, extensions as $$
declare
  v_id text := 'a' || md5(random()::text || clock_timestamp()::text);
  v_ip text := public.jamiya_request_ip();
  v_phone text := regexp_replace(coalesce(p_app->>'phone', ''), '\D', '', 'g');
  v_name text := lower(trim(coalesce(p_app->>'name', '')));
  v_count int;
begin
  if coalesce(trim(p_app->>'website'), '') <> '' then
    return v_id; -- honeypot: silently drop bot submissions
  end if;
  if v_name = '' or v_phone = '' then
    raise exception 'name and phone required';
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
       and regexp_replace(coalesce(a->>'phone', ''), '\D', '', 'g') = v_phone
       and lower(trim(coalesce(a->>'name', ''))) = v_name
       and coalesce(a->>'status', '') = 'নতুন আবেদন') then
    raise exception 'duplicate_application';
  end if;
  update public.jamiya_state
     set private_data = jsonb_set(private_data, '{applications}',
           jsonb_build_array(
             (p_app - 'website')
             || jsonb_build_object('id', v_id, 'status', 'নতুন আবেদন'))
           || coalesce(private_data->'applications', '[]'::jsonb)),
         version = version + 1,
         updated_at = now()
   where id = 1;
  return v_id;
end $$;

-- ---------- 5) full-fee verify + attempt limit ----------
create or replace function public.jamiya_verify_fee_payment(
  p_token text, p_student_id text, p_month text, p_amount numeric,
  p_method text, p_sender text, p_trx_id text)
returns jsonb language plpgsql security definer
set search_path = public, extensions as $$
declare
  s public.jamiya_sessions;
  st public.jamiya_state;
  v_guardian jsonb; v_student jsonb;
  t public.jamiya_transactions;
  existing public.jamiya_fee_payments;
  created public.jamiya_fee_payments;
  v_method text := lower(trim(coalesce(p_method, '')));
  v_sender text := trim(coalesce(p_sender, ''));
  v_trx text := trim(coalesce(p_trx_id, ''));
  v_sender_digits text; v_txn_sender_digits text;
  v_receipt_no text; v_due numeric; v_count int;
begin
  select * into s from public.jamiya_sessions
   where token = p_token and role = 'guardian' and expires_at > now();
  if s.token is null then
    return jsonb_build_object('ok', false, 'reason', 'login_required');
  end if;
  insert into public.jamiya_rate_events (kind, key_hash)
  values ('fee_verify', encode(digest(s.user_id, 'sha256'), 'hex'));
  select count(*) into v_count from public.jamiya_rate_events
   where kind = 'fee_verify'
     and key_hash = encode(digest(s.user_id, 'sha256'), 'hex')
     and created_at > now() - interval '1 hour';
  if v_count > 20 then
    return jsonb_build_object('ok', false, 'reason', 'rate_limited');
  end if;
  if coalesce(trim(p_student_id), '') = ''
     or coalesce(p_month, '') !~ '^\d{4}-(0[1-9]|1[0-2])$'
     or p_amount is null or p_amount <= 0 or p_amount > 1000000
     or v_method not in ('bkash', 'nagad', 'bank')
     or v_sender = '' or v_trx = '' or length(v_trx) > 64 then
    return jsonb_build_object('ok', false, 'reason', 'invalid');
  end if;
  select * into st from public.jamiya_state where id = 1;
  select x into v_guardian
    from jsonb_array_elements(coalesce(st.private_data->'users', '[]'::jsonb)) x
   where x->>'id' = s.user_id and x->>'role' = 'guardian' limit 1;
  if v_guardian is null
     or not (coalesce(v_guardian->'studentIds', '[]'::jsonb)
             @> jsonb_build_array(trim(p_student_id))) then
    return jsonb_build_object('ok', false, 'reason', 'student_not_yours');
  end if;
  select x into v_student
    from jsonb_array_elements(coalesce(st.private_data->'students', '[]'::jsonb)) x
   where x->>'id' = trim(p_student_id) limit 1;
  if v_student is null then
    return jsonb_build_object('ok', false, 'reason', 'student_not_yours');
  end if;
  -- Full fixed fee only: paying less cannot mark the month paid.
  v_due := nullif(regexp_replace(
    coalesce(v_student->>'monthlyFee', ''), '[^0-9.]', '', 'g'), '')::numeric;
  if v_due is null or v_due <= 0 then
    return jsonb_build_object('ok', false, 'reason', 'fee_not_set');
  end if;
  if p_amount < v_due then
    return jsonb_build_object('ok', false,
      'reason', 'amount_less_than_due', 'due', v_due);
  end if;
  select * into t from public.jamiya_transactions
   where upper(trx_id) = upper(v_trx) order by id limit 1 for update;
  if t.id is null then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;
  select * into existing from public.jamiya_fee_payments
   where transaction_id = t.id or upper(trx_id) = upper(v_trx) limit 1;
  if existing.id is not null then
    if existing.guardian_user_id = s.user_id
       and existing.student_id = trim(p_student_id)
       and existing.month = p_month
       and existing.amount = p_amount
       and existing.method = v_method then
      return jsonb_build_object('ok', true, 'already_verified', true,
        'receipt', public.jamiya_receipt_json(existing));
    end if;
    return jsonb_build_object('ok', false, 'reason', 'used');
  end if;
  if exists (select 1 from public.jamiya_fee_payments
              where student_id = trim(p_student_id) and month = p_month) then
    return jsonb_build_object('ok', false, 'reason', 'month_already_paid');
  end if;
  if t.status <> 'unused' then
    return jsonb_build_object('ok', false, 'reason', 'used');
  end if;
  if lower(trim(coalesce(t.provider, ''))) <> v_method then
    return jsonb_build_object('ok', false, 'reason', 'method_mismatch');
  end if;
  if t.amount is null or t.amount <> p_amount then
    return jsonb_build_object('ok', false, 'reason', 'amount_mismatch');
  end if;
  v_sender_digits := regexp_replace(v_sender, '\D', '', 'g');
  v_txn_sender_digits := regexp_replace(coalesce(t.sender, ''), '\D', '', 'g');
  if v_method in ('bkash', 'nagad') then
    if length(v_sender_digits) < 10
       or length(v_txn_sender_digits) < 10
       or right(v_sender_digits, 10) <> right(v_txn_sender_digits, 10) then
      return jsonb_build_object('ok', false, 'reason', 'sender_mismatch');
    end if;
  elsif length(v_sender_digits) < 6
        or (length(v_txn_sender_digits) >= 6
            and position('*' in coalesce(t.sender, '')) = 0
            and v_sender_digits <> v_txn_sender_digits) then
    return jsonb_build_object('ok', false, 'reason', 'sender_mismatch');
  end if;
  v_receipt_no := 'JMI-' || lpad(t.id::text, 6, '0');
  insert into public.jamiya_fee_payments (
    receipt_no, guardian_user_id, guardian_name, student_id,
    student_name, class_name, month, amount, method, sender, trx_id,
    transaction_id, paid_at)
  values (
    v_receipt_no, s.user_id, coalesce(v_guardian->>'name', ''),
    trim(p_student_id), coalesce(v_student->>'name', ''),
    coalesce(v_student->>'className', ''), p_month, p_amount, v_method,
    v_sender, t.trx_id, t.id,
    coalesce(t.received_at, t.created_at, now()))
  returning * into created;
  update public.jamiya_transactions
     set status = 'used', order_id = v_receipt_no where id = t.id;
  return jsonb_build_object('ok', true, 'already_verified', false,
    'receipt', public.jamiya_receipt_json(created));
end $$;

-- ---------- 4) photo storage policies ----------
-- Gallery photos are public on the home page; student photos must not
-- be listable by anyone. Listing/downloading via the Storage API for
-- students/ now needs a valid admin session token header. (Direct
-- public URLs contain an unguessable random name; the list is closed.)
update storage.buckets
   set file_size_limit = 1048576
 where id = 'jamiya-photos';
drop policy if exists "jamiya photos public read" on storage.objects;
drop policy if exists "jamiya photos gallery read" on storage.objects;
create policy "jamiya photos gallery read"
  on storage.objects for select to anon, authenticated
  using (bucket_id = 'jamiya-photos' and name like 'gallery/%.jpg');
drop policy if exists "jamiya photos students admin read" on storage.objects;
create policy "jamiya photos students admin read"
  on storage.objects for select to anon, authenticated
  using (
    bucket_id = 'jamiya-photos' and name like 'students/%.jpg'
    and public.jamiya_is_admin_token(coalesce(
      nullif(current_setting('request.headers', true), '')::json
        ->> 'x-jamiya-token', '')));
drop policy if exists "jamiya photos upload" on storage.objects;
drop policy if exists "jamiya photos gallery admin upload" on storage.objects;
create policy "jamiya photos gallery admin upload"
  on storage.objects for insert to anon, authenticated
  with check (
    bucket_id = 'jamiya-photos' and name like 'gallery/%.jpg'
    and public.jamiya_is_admin_token(coalesce(
      nullif(current_setting('request.headers', true), '')::json
        ->> 'x-jamiya-token', '')));
drop policy if exists "jamiya photos student upload" on storage.objects;
create policy "jamiya photos student upload"
  on storage.objects for insert to anon, authenticated
  with check (
    bucket_id = 'jamiya-photos' and name like 'students/%.jpg');

-- ---------- grants ----------
grant execute on function public.jamiya_public() to anon, authenticated;
grant execute on function public.jamiya_login(text, text, text)
  to anon, authenticated;
grant execute on function public.jamiya_change_password(text, text)
  to anon, authenticated;
grant execute on function public.jamiya_save(
  text, jsonb, jsonb, jsonb, bigint) to anon, authenticated;
grant execute on function public.jamiya_submit_application(jsonb)
  to anon, authenticated;
grant execute on function public.record_sms_transaction(
  text, text, numeric, text, text, text, text) to anon, authenticated;
grant execute on function public.jamiya_verify_fee_payment(
  text, text, text, numeric, text, text, text) to anon, authenticated;
grant execute on function public.jamiya_set_sms_secret(text, text)
  to anon, authenticated;
grant execute on function public.jamiya_sms_secret_set(text)
  to anon, authenticated;

notify pgrst, 'reload schema';
