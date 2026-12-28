-- Jamiya: guardian fee payment verification + receipt.
-- Run once in Supabase Dashboard -> SQL Editor -> New query -> Run.
-- Requires supabase-setup.sql and supabase-sms-transaction.sql.
--
-- Flow: guardian pays by bKash/Nagad/bank, then enters the TrxID in
-- the guardian panel. This function locks the SMS transaction row,
-- checks guardian/student/month/amount/method/sender, marks the
-- transaction used exactly once, saves the fee payment, and returns
-- the receipt. Re-submitting the same payment returns the same receipt.

create table if not exists public.jamiya_transactions (
  id bigint generated always as identity primary key,
  provider text not null default '',
  trx_id text not null unique,
  amount numeric(12,2),
  sender text not null default '',
  raw_message text not null default '',
  message_hash text not null default '',
  status text not null default 'unused'
    check (status in ('unused','used')),
  order_id text,
  received_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.jamiya_transactions enable row level security;
revoke all on public.jamiya_transactions from anon, authenticated;

create table if not exists public.jamiya_fee_payments (
  id bigint generated always as identity primary key,
  receipt_no text not null unique,
  guardian_user_id text not null,
  guardian_name text not null default '',
  student_id text not null,
  student_name text not null default '',
  class_name text not null default '',
  month text not null,
  amount numeric(12,2) not null check (amount > 0),
  method text not null check (method in ('bkash','nagad','bank','cash')),
  sender text not null default '',
  trx_id text not null unique,
  transaction_id bigint unique
    references public.jamiya_transactions(id),
  source text not null default 'online',
  note text not null default '',
  recorded_by text not null default '',
  paid_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index if not exists jamiya_fee_payments_guardian_idx
  on public.jamiya_fee_payments (guardian_user_id, created_at desc);
alter table public.jamiya_fee_payments enable row level security;
revoke all on public.jamiya_fee_payments from anon, authenticated;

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

create or replace function public.jamiya_verify_fee_payment(
  p_token text,
  p_student_id text,
  p_month text,
  p_amount numeric,
  p_method text,
  p_sender text,
  p_trx_id text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  s public.jamiya_sessions;
  st public.jamiya_state;
  v_guardian jsonb;
  v_student jsonb;
  t public.jamiya_transactions;
  existing public.jamiya_fee_payments;
  created public.jamiya_fee_payments;
  v_method text := lower(trim(coalesce(p_method, '')));
  v_sender text := trim(coalesce(p_sender, ''));
  v_trx text := trim(coalesce(p_trx_id, ''));
  v_sender_digits text;
  v_txn_sender_digits text;
  v_receipt_no text;
begin
  select * into s
    from public.jamiya_sessions
   where token = p_token
     and role = 'guardian'
     and expires_at > now();
  if s.token is null then
    return jsonb_build_object('ok', false, 'reason', 'login_required');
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
   where x->>'id' = s.user_id
     and x->>'role' = 'guardian'
   limit 1;
  if v_guardian is null
     or not (coalesce(v_guardian->'studentIds', '[]'::jsonb)
             @> jsonb_build_array(trim(p_student_id))) then
    return jsonb_build_object('ok', false, 'reason', 'student_not_yours');
  end if;

  select x into v_student
    from jsonb_array_elements(coalesce(st.private_data->'students', '[]'::jsonb)) x
   where x->>'id' = trim(p_student_id)
   limit 1;
  if v_student is null then
    return jsonb_build_object('ok', false, 'reason', 'student_not_yours');
  end if;

  -- Lock the transaction row: two guardians/requests with the same
  -- TrxID cannot both pass. The second waits, then sees it used.
  select * into t
    from public.jamiya_transactions
   where upper(trx_id) = upper(v_trx)
   order by id
   limit 1
   for update;
  if t.id is null then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;

  select * into existing
    from public.jamiya_fee_payments
   where transaction_id = t.id
      or upper(trx_id) = upper(v_trx)
   limit 1;
  if existing.id is not null then
    if existing.guardian_user_id = s.user_id
       and existing.student_id = trim(p_student_id)
       and existing.month = p_month
       and existing.amount = p_amount
       and existing.method = v_method then
      return jsonb_build_object(
        'ok', true, 'already_verified', true,
        'receipt', public.jamiya_receipt_json(existing));
    end if;
    return jsonb_build_object('ok', false, 'reason', 'used');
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
    receipt_no, guardian_user_id, guardian_name,
    student_id, student_name, class_name,
    month, amount, method, sender, trx_id, transaction_id, paid_at
  ) values (
    v_receipt_no, s.user_id, coalesce(v_guardian->>'name', ''),
    trim(p_student_id), coalesce(v_student->>'name', ''),
    coalesce(v_student->>'className', ''),
    p_month, p_amount, v_method, v_sender, t.trx_id, t.id,
    coalesce(t.received_at, t.created_at, now())
  )
  returning * into created;

  update public.jamiya_transactions
     set status = 'used', order_id = v_receipt_no
   where id = t.id;

  return jsonb_build_object(
    'ok', true, 'already_verified', false,
    'receipt', public.jamiya_receipt_json(created));
end $$;

create or replace function public.jamiya_my_fee_payments(p_token text)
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
     and role = 'guardian'
     and expires_at > now();
  if s.token is null then
    return '[]'::jsonb;
  end if;
  select coalesce(jsonb_agg(public.jamiya_receipt_json(p)
                             order by p.created_at desc), '[]'::jsonb)
    into rows
    from public.jamiya_fee_payments p
   where p.guardian_user_id = s.user_id;
  return rows;
end $$;

grant execute on function public.jamiya_verify_fee_payment(
  text, text, text, numeric, text, text, text
) to anon, authenticated;
grant execute on function public.jamiya_my_fee_payments(text)
  to anon, authenticated;

-- Make PostgREST pick up the new functions immediately.
notify pgrst, 'reload schema';
