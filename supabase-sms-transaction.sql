-- Jamiya: SMS Forwarder webhook (fee auto-verify).
-- Run once in Supabase Dashboard -> SQL Editor -> New query -> Run.
-- Fixes HTTP 404 from the app test: creates the RPC the app posts to:
--   POST https://<project>.supabase.co/rest/v1/rpc/record_sms_transaction
-- App body: {provider, trx_id, amount, sender, raw_message,
--            message_hash, received_at}
-- (received_at arrives as text and is empty in the app test, so it is
--  accepted as text and parsed only when it looks like a timestamp.)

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
create index if not exists jamiya_transactions_hash_idx
  on public.jamiya_transactions (message_hash);
alter table public.jamiya_transactions enable row level security;
revoke all on public.jamiya_transactions from anon, authenticated;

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
  -- App "test send" only checks the server answers; do not store it.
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
  -- NOTE: no "on conflict (trx_id)" here -- the parameter and the
  -- column share the name, so Postgres raises 42702 ambiguous (HTTP 400
  -- on every real SMS, while the app test returned before the insert).
  -- Catch the unique violation instead; duplicate TrxID stays a no-op.
  begin
    insert into public.jamiya_transactions
      (provider, trx_id, amount, sender, raw_message, message_hash, received_at)
    values
      (v_provider, trim(trx_id), amount, left(coalesce(sender,''), 64),
       left(coalesce(raw_message,''), 2000), left(coalesce(message_hash,''), 128), v_received)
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

grant execute on function public.record_sms_transaction(
  text, text, numeric, text, text, text, text
) to anon, authenticated;

-- Make PostgREST pick up the new function immediately (clears the 404).
notify pgrst, 'reload schema';
