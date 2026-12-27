-- Jamiya: review fixes (2026-12-27 full-project review).
-- Run once in Supabase Dashboard -> SQL Editor -> New query -> Run.
-- Requires supabase-setup.sql, supabase-sms-transaction.sql and
-- supabase-fee-payment.sql (already run).
--
-- 1) Admission: the server now generates the application id itself.
--    A crafted client id could otherwise break out of the admin
--    panel's inline onclick handler (stored XSS in the admin panel).
--    Also caps field sizes so one application cannot bloat the state.
-- 2) SMS webhook: only known providers, sane amount, capped lengths,
--    so junk rows cannot fill the transactions table as easily.
--    (Still not fraud-proof: the anon key can call it by design --
--    the receiver phone needs it. Fee verification still requires
--    amount + method + sender match and one-time use.)
-- 3) Fee verify: sender number must really match. Before, a sender
--    shorter than 10 digits skipped the check entirely.

create or replace function public.jamiya_submit_application(p_app jsonb)
returns text language plpgsql security definer set search_path = public as $$
declare v_id text := 'a' || md5(random()::text || clock_timestamp()::text);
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

create or replace function public.record_sms_transaction(
  provider text default '',
  trx_id text default '',
  amount numeric default null,
  sender text default '',
  raw_message text default '',
  message_hash text default '',
  received_at text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id bigint;
  v_received timestamptz;
  v_provider text := lower(trim(coalesce(provider, '')));
begin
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
      (provider, trx_id, amount, sender, raw_message, message_hash, received_at)
    values
      (v_provider, trim(trx_id), amount, left(coalesce(sender,''), 64),
       left(coalesce(raw_message,''), 2000), left(coalesce(message_hash,''), 128),
       v_received)
    returning id into v_id;
  exception when unique_violation then
    v_id := null;
  end;
  return jsonb_build_object(
    'ok', true,
    'duplicate', v_id is null,
    'trx_id', trim(trx_id),
    'status', 'unused'
  );
end $$;

-- Fee verify sender check: replace the whole function with the strict
-- version (sender digits must be present and match; no short-sender
-- bypass). Body is supabase-fee-payment.sql with only that block changed.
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
    -- Strict: both numbers must be present and the last 10 digits match.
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

grant execute on function public.jamiya_submit_application(jsonb) to anon, authenticated;
grant execute on function public.record_sms_transaction(
  text, text, numeric, text, text, text, text
) to anon, authenticated;
grant execute on function public.jamiya_verify_fee_payment(
  text, text, text, numeric, text, text, text
) to anon, authenticated;

notify pgrst, 'reload schema';
