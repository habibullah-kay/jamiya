-- Jamiya: auto-delete old photos from the server bucket.
-- Run once in Supabase Dashboard -> SQL Editor -> New query -> Run.
-- Requires supabase-setup.sql and supabase-photo-bucket.sql.
--
-- When a profile/gallery photo is replaced or removed in the admin
-- panel, the site calls the Storage API DELETE for the old file.
-- This policy allows that delete only when the request carries a
-- valid admin session token in the x-jamiya-token header, so the
-- public anon key alone cannot delete photos.

create or replace function public.jamiya_is_admin_token(p_token text)
returns boolean
language sql
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.jamiya_sessions
     where token = p_token
       and role = 'admin'
       and expires_at > now()
  );
$$;

grant execute on function public.jamiya_is_admin_token(text)
  to anon, authenticated;

drop policy if exists "jamiya photos admin delete" on storage.objects;
create policy "jamiya photos admin delete"
  on storage.objects for delete
  to anon, authenticated
  using (
    bucket_id = 'jamiya-photos'
    and (name like 'students/%.jpg' or name like 'gallery/%.jpg')
    and public.jamiya_is_admin_token(
      coalesce(
        nullif(current_setting('request.headers', true), '')::json
          ->> 'x-jamiya-token',
        ''
      )
    )
  );
