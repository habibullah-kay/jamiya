-- Jamiya madrasa website: Supabase (free) server setup.
-- Run once in Supabase Dashboard -> SQL Editor -> New query -> Run.
-- Then put the project URL + anon public key into js/store.js
-- (SUPABASE_URL / SUPABASE_ANON_KEY). Never put the service_role key
-- in the website or in GitHub.
--
-- Design: public site data and private data (students/applications/
-- account list) are JSONB rows; passwords live only as bcrypt hashes
-- in jamiya_users; the browser talks only to the SECURITY DEFINER
-- functions below. Tables have RLS on and no direct anon policies.

create extension if not exists pgcrypto with schema extensions;

create table if not exists public.jamiya_state (
  id smallint primary key check (id = 1),
  public_data jsonb not null default '{}'::jsonb,
  private_data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
create table if not exists public.jamiya_users (
  id text primary key,
  username text not null,
  role text not null check (role in ('admin','teacher','guardian')),
  password_hash text not null,
  unique (username, role)
);
create table if not exists public.jamiya_sessions (
  token text primary key,
  user_id text not null references public.jamiya_users(id) on delete cascade,
  role text not null,
  expires_at timestamptz not null default now() + interval '30 days'
);
alter table public.jamiya_state enable row level security;
alter table public.jamiya_users enable row level security;
alter table public.jamiya_sessions enable row level security;

-- Seed: sample content only (fees/age limits stay "from admin" samples).
insert into public.jamiya_state (id, public_data, private_data) values (1,
  '{"settings":{"name":"জামিয়া কুরআনিয়া ইমদাদিয়া","address":"আলীগঞ্জ, ফতুল্লা, নারায়ণগঞ্জ","phone":"০১৩৪২৭৩৯৭৩৫","badge":"আবেদন চলছে","notice":"ভর্তি আবেদন গ্রহণ করা হচ্ছে। আবেদনের আগে শর্তসমূহ মিলিয়ে নিন।"},
    "sections":[
      {"id":"s1","name":"নূরানী বিভাগ","points":["বয়সসীমা এডমিন থেকে","সহজ বাংলা পড়তে পারা","আরবী হরফ চিনতে পারা"]},
      {"id":"s2","name":"হিফজ বিভাগ","points":["বয়সসীমা এডমিন থেকে","নাযেরা সহীহ-শুদ্ধ পড়া","মৌখিক পরীক্ষায় উত্তীর্ণ হওয়া"]},
      {"id":"s3","name":"কিতাব বিভাগ","points":["বয়সসীমা এডমিন থেকে","পূর্বশিক্ষার সনদ","ভর্তি পরীক্ষায় উত্তীর্ণ হওয়া"]},
      {"id":"s4","name":"দাওরায়ে হাদীস","points":["কিতাব বিভাগ সমাপ্ত","ভর্তি পরীক্ষায় উত্তীর্ণ হওয়া"]}],
    "fees":[
      {"id":"f1","label":"আবেদনপত্র","amount":"এডমিন থেকে"},
      {"id":"f2","label":"ভর্তি ফি","amount":"এডমিন থেকে"},
      {"id":"f3","label":"বিবিধ","amount":"এডমিন থেকে"},
      {"id":"f4","label":"পরীক্ষা ফি","amount":"এডমিন থেকে"},
      {"id":"f5","label":"প্রথম মাসের বেতন","amount":"এডমিন থেকে"}],
    "notices":[{"id":"n1","title":"নতুন ভর্তি","body":"নমুনা নোটিশ — এডমিন প্যানেল থেকে বদলানো যাবে।"}],
    "photos":[], "content":{}}'::jsonb,
  '{"students":[{"id":"st1","name":"নমুনা ছাত্র","className":"হিফজ বিভাগ","guardian":"নমুনা অভিভাবক","phone":"","address":"","dob":"","status":"ভর্তি সম্পন্ন","note":"নমুনা ডেটা","update":""}],
    "applications":[],
    "users":[
      {"id":"u1","username":"1234","role":"admin","name":"প্রধান এডমিন"},
      {"id":"u3","username":"1234","role":"teacher","name":"নমুনা শিক্ষক"},
      {"id":"u5","username":"1234","role":"guardian","name":"নমুনা অভিভাবক","phone":"","studentIds":["st1"]}]}'::jsonb)
on conflict (id) do nothing;

-- Demo logins 1234 / 1234 on every login page (change after first login).
insert into public.jamiya_users (id, username, role, password_hash) values
  ('u1','1234','admin',   extensions.crypt('1234', extensions.gen_salt('bf'))),
  ('u3','1234','teacher', extensions.crypt('1234', extensions.gen_salt('bf'))),
  ('u5','1234','guardian',extensions.crypt('1234', extensions.gen_salt('bf')))
on conflict (id) do nothing;

create or replace function public.jamiya_public()
returns jsonb language sql security definer set search_path = public as $$
  select public_data from public.jamiya_state where id = 1;
$$;

create or replace function public.jamiya_submit_application(p_app jsonb)
returns text language plpgsql security definer set search_path = public as $$
declare v_id text := 'a' || md5(random()::text || clock_timestamp()::text); -- server-generated, never client id
begin
  if coalesce(trim(p_app->>'name'),'') = '' or coalesce(trim(p_app->>'phone'),'') = '' then
    raise exception 'name and phone required';
  end if;
  if length(p_app::text) > 2000000 then raise exception 'application too large'; end if;
  update public.jamiya_state
     set private_data = jsonb_set(private_data, '{applications}',
           jsonb_build_array(p_app || jsonb_build_object('id', v_id, 'status', 'নতুন আবেদন'))
           || coalesce(private_data->'applications', '[]'::jsonb)),
         updated_at = now()
   where id = 1;
  return v_id;
end $$;

create or replace function public.jamiya_login(p_role text, p_username text, p_password text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare u public.jamiya_users; v_token text; v_state jsonb; v_meta jsonb;
begin
  select * into u from public.jamiya_users
   where username = trim(p_username)
     and (coalesce(p_role,'') = '' or role = p_role)
     and password_hash = extensions.crypt(p_password, password_hash)
   limit 1;
  if u.id is null then return null; end if;
  v_token := encode(extensions.gen_random_bytes(32), 'hex');
  insert into public.jamiya_sessions (token, user_id, role) values (v_token, u.id, u.role);
  select x into v_meta from jsonb_array_elements(
    (select private_data->'users' from public.jamiya_state where id = 1)) x
   where x->>'id' = u.id limit 1;
  v_state := public.jamiya_state_for(u.id, u.role);
  return jsonb_build_object('token', v_token,
    'user', coalesce(v_meta, jsonb_build_object('id', u.id, 'username', u.username, 'role', u.role)),
    'state', v_state);
end $$;

-- Role-filtered state: admin sees all; teacher sees all but result marks;
-- guardian only own students,
-- own applications (same mobile) and own account row. No passwords ever.
create or replace function public.jamiya_state_for(p_user_id text, p_role text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare st public.jamiya_state; v_meta jsonb; v_ids jsonb; v_phone text;
begin
  select * into st from public.jamiya_state where id = 1;
  if p_role = 'admin' then
    return st.public_data || st.private_data;
  end if;
  if p_role = 'teacher' then
    -- Result marks (resultMgmt) are admin-only.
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

create or replace function public.jamiya_state(p_token text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare s public.jamiya_sessions;
begin
  select * into s from public.jamiya_sessions
   where token = p_token and expires_at > now();
  if s.token is null then return null; end if;
  return public.jamiya_state_for(s.user_id, s.role);
end $$;

-- Admin-only save of the whole site state + account sync.
-- A user row with a non-empty "password" sets/resets that password;
-- without it the existing hash is kept. Users missing from p_users
-- are deleted (their sessions cascade away).
create or replace function public.jamiya_save(p_token text, p_public jsonb, p_private jsonb, p_users jsonb)
returns boolean language plpgsql security definer set search_path = public, extensions as $$
declare s public.jamiya_sessions; x jsonb;
begin
  select * into s from public.jamiya_sessions
   where token = p_token and expires_at > now() and role = 'admin';
  if s.token is null then raise exception 'admin login required'; end if;
  if length(coalesce(p_public,'{}')::text) + length(coalesce(p_private,'{}')::text) > 50000000 then
    raise exception 'state too large';
  end if;
  update public.jamiya_state
     set public_data = p_public, private_data = p_private, updated_at = now()
   where id = 1;
  delete from public.jamiya_users ju
   where not exists (select 1 from jsonb_array_elements(coalesce(p_users,'[]'::jsonb)) y
                      where y->>'id' = ju.id);
  for x in select * from jsonb_array_elements(coalesce(p_users,'[]'::jsonb)) loop
    if coalesce(x->>'password','') <> '' then
      insert into public.jamiya_users (id, username, role, password_hash)
      values (x->>'id', x->>'username', x->>'role',
              extensions.crypt(x->>'password', extensions.gen_salt('bf')))
      on conflict (id) do update
        set username = excluded.username, role = excluded.role,
            password_hash = excluded.password_hash;
    else
      insert into public.jamiya_users (id, username, role, password_hash)
      values (x->>'id', x->>'username', x->>'role', '')
      on conflict (id) do update
        set username = excluded.username, role = excluded.role;
      if exists (select 1 from public.jamiya_users where id = x->>'id' and password_hash = '') then
        raise exception 'new account needs a password';
      end if;
    end if;
  end loop;
  return true;
end $$;

create or replace function public.jamiya_change_password(p_token text, p_password text)
returns boolean language plpgsql security definer set search_path = public, extensions as $$
declare s public.jamiya_sessions;
begin
  select * into s from public.jamiya_sessions
   where token = p_token and expires_at > now();
  if s.token is null or coalesce(p_password,'') = '' then
    raise exception 'login required';
  end if;
  update public.jamiya_users
     set password_hash = extensions.crypt(p_password, extensions.gen_salt('bf'))
   where id = s.user_id;
  return true;
end $$;

create or replace function public.jamiya_logout(p_token text)
returns boolean language sql security definer set search_path = public as $$
  delete from public.jamiya_sessions where token = p_token returning true;
$$;

revoke all on public.jamiya_state, public.jamiya_users, public.jamiya_sessions
  from anon, authenticated;
grant execute on function public.jamiya_public() to anon, authenticated;
grant execute on function public.jamiya_submit_application(jsonb) to anon, authenticated;
grant execute on function public.jamiya_login(text, text, text) to anon, authenticated;
grant execute on function public.jamiya_state(text) to anon, authenticated;
grant execute on function public.jamiya_save(text, jsonb, jsonb, jsonb) to anon, authenticated;
grant execute on function public.jamiya_change_password(text, text) to anon, authenticated;
grant execute on function public.jamiya_logout(text) to anon, authenticated;
-- jamiya_state_for is internal only (called by login/state functions).
revoke execute on function public.jamiya_state_for(text, text) from anon, authenticated, public;
