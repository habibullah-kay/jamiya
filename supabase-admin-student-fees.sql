-- Jamiya: admin per-student fee page + manual fee entry.
-- Run once in Supabase Dashboard -> SQL Editor -> New query -> Run.
-- Requires supabase-setup.sql and supabase-fee-payment.sql.
--
-- The admin panel menu gets its own "বেতন" (fee) page: every student
-- is listed, clicking a name opens that student's fee page showing
-- which months are paid (online TrxID-verified and manual together),
-- and the admin can save a manual fee (cash at the office, or a
-- bKash/Nagad/bank payment taken by hand) from that page.
-- Manual payments go into the same jamiya_fee_payments table, so the
-- guardian sees the receipt too and the month shows as paid
-- everywhere. Only a logged-in admin session can list, add or delete
-- manual payments; online verified payments cannot be deleted here.

alter table public.jamiya_fee_payments
  add column if not exists source text not null default 'online',
  add column if not exists note text not null default '',
  add column if not exists recorded_by text not null default '';
alter table public.jamiya_fee_payments
  alter column transaction_id drop not null;
alter table public.jamiya_fee_payments
  drop constraint if exists jamiya_fee_payments_method_check;
alter table public.jamiya_fee_payments
  add constraint jamiya_fee_payments_method_check
  check (method in ('bkash','nagad','bank','cash'));
create index if not exists jamiya_fee_payments_student_idx
  on public.jamiya_fee_payments (student_id, month);

-- Receipt JSON now also carries source/note (manual receipts show
-- "নগদ (দফতরে)" instead of a TrxID in the guardian panel).
create or replace function public.jamiya_receipt_json(
  p public.jamiya_fee_payments
)
returns jsonb
language sql
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'receipt_no', p.receipt_no,
    'student_id', p.student_id,
    'student_name', p.student_name,
    'class_name', p.class_name,
    'guardian_name', p.guardian_name,
    'month', p.month,
    'amount', p.amount,
    'method', p.method,
    'sender', p.sender,
    'trx_id', p.trx_id,
    'paid_at', p.paid_at,
    'source', p.source,
    'note', p.note
  );
$$;
revoke execute on function public.jamiya_receipt_json(
  public.jamiya_fee_payments
) from anon, authenticated, public;

-- All fee payments for the admin fee page (newest first).
create or replace function public.jamiya_admin_fee_payments(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  s public.jamiya_sessions;
  rows jsonb;
begin
  select * into s
    from public.jamiya_sessions
   where token = p_token
     and role = 'admin'
     and expires_at > now();
  if s.token is null then
    return null;
  end if;
  select coalesce(jsonb_agg(x order by x_paid desc, x_id desc), '[]'::jsonb)
    into rows
    from (
      select p.paid_at as x_paid, p.id as x_id,
             jsonb_build_object(
               'id', p.id,
               'receipt_no', p.receipt_no,
               'student_id', p.student_id,
               'student_name', p.student_name,
               'class_name', p.class_name,
               'guardian_name', p.guardian_name,
               'month', p.month,
               'amount', p.amount,
               'method', p.method,
               'sender', p.sender,
               'trx_id', p.trx_id,
               'paid_at', p.paid_at,
               'source', p.source,
               'note', p.note,
               'recorded_by', p.recorded_by
             ) as x
        from public.jamiya_fee_payments p
       order by p.paid_at desc, p.id desc
       limit 10000
    ) q;
  return rows;
end $$;

-- Save one manual fee payment for a student (admin only).
create or replace function public.jamiya_admin_manual_fee(
  p_token text,
  p_student_id text,
  p_month text,
  p_amount numeric,
  p_method text,
  p_note text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  s public.jamiya_sessions;
  st public.jamiya_state;
  v_student jsonb;
  v_guardian jsonb;
  v_admin jsonb;
  created public.jamiya_fee_payments;
  v_method text := lower(trim(coalesce(p_method, '')));
  v_code text;
  v_try int := 0;
begin
  select * into s
    from public.jamiya_sessions
   where token = p_token
     and role = 'admin'
     and expires_at > now();
  if s.token is null then
    return jsonb_build_object('ok', false, 'reason', 'login_required');
  end if;
  if coalesce(trim(p_student_id), '') = ''
     or coalesce(p_month, '') !~ '^\d{4}-(0[1-9]|1[0-2])$'
     or p_amount is null or p_amount <= 0 or p_amount > 1000000
     or v_method not in ('cash', 'bkash', 'nagad', 'bank') then
    return jsonb_build_object('ok', false, 'reason', 'invalid');
  end if;

  select * into st from public.jamiya_state where id = 1;
  select x into v_student
    from jsonb_array_elements(coalesce(st.private_data->'students', '[]'::jsonb)) x
   where x->>'id' = trim(p_student_id)
   limit 1;
  if v_student is null then
    return jsonb_build_object('ok', false, 'reason', 'student_not_found');
  end if;
  select x into v_admin
    from jsonb_array_elements(coalesce(st.private_data->'users', '[]'::jsonb)) x
   where x->>'id' = s.user_id
   limit 1;
  -- Link the receipt to the guardian account when one is connected,
  -- so it also shows in that guardian's receipt list.
  select x into v_guardian
    from jsonb_array_elements(coalesce(st.private_data->'users', '[]'::jsonb)) x
   where x->>'role' = 'guardian'
     and coalesce(x->'studentIds', '[]'::jsonb)
         @> jsonb_build_array(trim(p_student_id))
   limit 1;

  loop
    v_try := v_try + 1;
    v_code := upper(substr(md5(random()::text || clock_timestamp()::text), 1, 10));
    begin
      insert into public.jamiya_fee_payments (
        receipt_no, guardian_user_id, guardian_name,
        student_id, student_name, class_name,
        month, amount, method, sender, trx_id, transaction_id,
        paid_at, source, note, recorded_by
      ) values (
        'JMI-M-' || v_code,
        coalesce(v_guardian->>'id', ''),
        coalesce(nullif(v_guardian->>'name', ''), v_student->>'guardian', ''),
        trim(p_student_id), coalesce(v_student->>'name', ''),
        coalesce(v_student->>'className', ''),
        p_month, p_amount, v_method, '', 'MANUAL-' || v_code, null,
        now(), 'manual', left(trim(coalesce(p_note, '')), 500),
        coalesce(nullif(v_admin->>'name', ''), v_admin->>'username', 'admin')
      )
      returning * into created;
      exit;
    exception when unique_violation then
      if v_try >= 5 then raise; end if;
    end;
  end loop;

  return jsonb_build_object(
    'ok', true,
    'receipt', public.jamiya_receipt_json(created)
               || jsonb_build_object('id', created.id));
end $$;

-- Delete a manual payment (admin only; online verified ones stay).
create or replace function public.jamiya_admin_delete_manual_fee(
  p_token text,
  p_id bigint
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  s public.jamiya_sessions;
  v_deleted int;
begin
  select * into s
    from public.jamiya_sessions
   where token = p_token
     and role = 'admin'
     and expires_at > now();
  if s.token is null then
    return jsonb_build_object('ok', false, 'reason', 'login_required');
  end if;
  delete from public.jamiya_fee_payments
   where id = p_id and source = 'manual';
  get diagnostics v_deleted = row_count;
  return jsonb_build_object('ok', v_deleted > 0);
end $$;

grant execute on function public.jamiya_admin_fee_payments(text)
  to anon, authenticated;
grant execute on function public.jamiya_admin_manual_fee(
  text, text, text, numeric, text, text
) to anon, authenticated;
grant execute on function public.jamiya_admin_delete_manual_fee(text, bigint)
  to anon, authenticated;

-- Make PostgREST pick up the new functions immediately.
notify pgrst, 'reload schema';
