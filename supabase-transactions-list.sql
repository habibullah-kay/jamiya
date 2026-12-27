-- Jamiya: admin transaction list.
-- Run once in Supabase Dashboard -> SQL Editor -> New query -> Run.
-- Requires supabase-setup.sql, supabase-sms-transaction.sql and
-- supabase-fee-payment.sql.
--
-- Only a logged-in admin session can read the list. The transactions
-- table itself stays closed to anon/authenticated (RLS on, no direct
-- access); the browser only calls this SECURITY DEFINER function.
-- Each row joins its fee payment (when the TrxID was verified in the
-- guardian panel) so the admin sees receipt/student/month too.

create or replace function public.jamiya_admin_transactions(p_token text)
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
  select coalesce(jsonb_agg(x order by x_created desc), '[]'::jsonb)
    into rows
    from (
      select t.created_at as x_created,
             jsonb_build_object(
               'id', t.id,
               'provider', t.provider,
               'trx_id', t.trx_id,
               'amount', t.amount,
               'sender', t.sender,
               'status', t.status,
               'received_at', t.received_at,
               'created_at', t.created_at,
               'receipt_no', p.receipt_no,
               'student_name', p.student_name,
               'class_name', p.class_name,
               'guardian_name', p.guardian_name,
               'month', p.month
             ) as x
        from public.jamiya_transactions t
        left join public.jamiya_fee_payments p
          on p.transaction_id = t.id
       order by t.created_at desc, t.id desc
       limit 200
    ) q;
  return rows;
end $$;

grant execute on function public.jamiya_admin_transactions(text)
  to anon, authenticated;

-- Make PostgREST pick up the new function immediately.
notify pgrst, 'reload schema';
