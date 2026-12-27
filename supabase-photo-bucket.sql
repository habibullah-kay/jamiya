-- Jamiya: photo storage bucket.
-- Run once in Supabase Dashboard -> SQL Editor -> New query -> Run.
--
-- Creates public bucket "jamiya-photos" for gallery photos (gallery/)
-- and student photos (students/). The site uploads the shrunken JPEG
-- here and stores only the public URL in the database JSON, so the
-- 500 MB database stays light; photos use the 1 GB Storage quota.
-- Upload is image-only (JPEG, max 5 MB) because the admission form is
-- public and the panels use their own login (not Supabase Auth), so
-- uploads arrive with the anon key. Nobody can update or delete
-- objects with the anon key; deleting a photo in the admin panel
-- removes it from the site (the file stays in the bucket until it is
-- removed from Dashboard -> Storage).

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('jamiya-photos', 'jamiya-photos', true, 5242880, array['image/jpeg'])
on conflict (id) do update
  set public = true,
      file_size_limit = 5242880,
      allowed_mime_types = array['image/jpeg'];

drop policy if exists "jamiya photos public read" on storage.objects;
create policy "jamiya photos public read"
  on storage.objects for select
  to anon, authenticated
  using (bucket_id = 'jamiya-photos');

drop policy if exists "jamiya photos upload" on storage.objects;
create policy "jamiya photos upload"
  on storage.objects for insert
  to anon, authenticated
  with check (
    bucket_id = 'jamiya-photos'
    and (name like 'gallery/%.jpg' or name like 'students/%.jpg')
  );
