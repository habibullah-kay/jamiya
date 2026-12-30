-- Jamiya: guardian-panel demo data (2026-12-30).
-- Run ONCE in Supabase Dashboard -> SQL Editor -> New query -> Run.
-- Safe to run again: every demo row uses a fixed demo id, old demo
-- rows are replaced, real data is untouched.
--
-- Adds 2-3 clearly labelled sample (নমুনা) entries to every guardian
-- panel item, linked to the demo guardian account (username 1234):
--   আমার ছাত্র 3, ভর্তি আবেদনের অবস্থা 3, বেতনের রশিদ 3,
--   ফলাফল 3 (one per student), হাজিরা 3 days x 3 students,
--   নোটিশ +2 demo (3 sample notices in total with the existing one).
-- Demo students: st1 (existing sample) + demo-guardian-student-2/3.
-- Remove later by deleting those ids / DEMO-GUARDIAN receipts /
-- demo-notice-1,2 / demo-guardian-app-1..3.

do $$
declare
  st public.jamiya_state;
  v_guardian_id text;
  v_phone text := '01000000000'; -- sample number, not a real mobile
  v_public jsonb;
  v_private jsonb;
  v_users jsonb;
  v_students jsonb;
  v_apps jsonb;
  v_notices jsonb;
  v_att jsonb;
  v_today date := (now() at time zone 'Asia/Dhaka')::date;
  d text;
  i int;
begin
  select id into v_guardian_id from public.jamiya_users
   where role = 'guardian' and username = '1234'
   order by id limit 1;
  v_guardian_id := coalesce(v_guardian_id, 'u5');

  select * into st from public.jamiya_state where id = 1 for update;
  v_public := coalesce(st.public_data, '{}'::jsonb);
  v_private := coalesce(st.private_data, '{}'::jsonb);

  -- Students: keep everyone, drop old demo 2/3, refresh st1 sample.
  select coalesce(jsonb_agg(x), '[]'::jsonb) into v_students
    from jsonb_array_elements(coalesce(v_private->'students', '[]'::jsonb)) x
   where x->>'id' not in ('demo-guardian-student-2', 'demo-guardian-student-3');
  if not exists (select 1 from jsonb_array_elements(v_students) x
                  where x->>'id' = 'st1') then
    v_students := v_students || jsonb_build_array(jsonb_build_object(
      'id', 'st1', 'dakhila', '9001'));
  end if;
  select coalesce(jsonb_agg(
    case when x->>'id' = 'st1' then x || jsonb_build_object(
      'name', 'নমুনা ছাত্র ১', 'nameEn', 'Sample Student 1',
      'className', 'হিফজ বিভাগ', 'jamat', 'হিফজ',
      'guardian', 'নমুনা অভিভাবক', 'relation', 'পিতা (নমুনা)',
      'father', 'নমুনা পিতা ১', 'mother', 'নমুনা মাতা ১',
      'phone', v_phone, 'monthlyFee', 1000,
      'status', 'ভর্তি সম্পন্ন',
      'presentAddress', 'নমুনা ঠিকানা, আলীগঞ্জ, ফতুল্লা, নারায়ণগঞ্জ',
      'result', 'নমুনা ফলাফল: প্রথম সাময়িক পরীক্ষায় মুমতাজ (নমুনা ডেটা)',
      'update', 'নমুনা আপডেট: ছাত্র নিয়মিত পড়াশোনা করছে।',
      'note', 'নমুনা ডেটা')
    else x end), '[]'::jsonb) into v_students
    from jsonb_array_elements(v_students) x;
  v_students := v_students || jsonb_build_array(
    jsonb_build_object(
      'id', 'demo-guardian-student-2', 'dakhila', '9002',
      'name', 'নমুনা ছাত্র ২', 'nameEn', 'Sample Student 2',
      'className', 'কিতাব বিভাগ', 'jamat', 'মিজান',
      'guardian', 'নমুনা অভিভাবক', 'relation', 'পিতা (নমুনা)',
      'father', 'নমুনা পিতা ২', 'mother', 'নমুনা মাতা ২',
      'phone', v_phone, 'monthlyFee', 1200,
      'status', 'ভর্তি সম্পন্ন',
      'presentAddress', 'নমুনা ঠিকানা, আলীগঞ্জ, ফতুল্লা, নারায়ণগঞ্জ',
      'result', 'নমুনা ফলাফল: প্রথম সাময়িক পরীক্ষায় জায়্যিদ জিদ্দান (নমুনা ডেটা)',
      'update', 'নমুনা আপডেট: এই সপ্তাহে সবক ভালো হয়েছে।',
      'note', 'নমুনা ডেটা'),
    jsonb_build_object(
      'id', 'demo-guardian-student-3', 'dakhila', '9003',
      'name', 'নমুনা ছাত্র ৩', 'nameEn', 'Sample Student 3',
      'className', 'নূরানী বিভাগ', 'jamat', 'নূরানী',
      'guardian', 'নমুনা অভিভাবক', 'relation', 'পিতা (নমুনা)',
      'father', 'নমুনা পিতা ৩', 'mother', 'নমুনা মাতা ৩',
      'phone', v_phone, 'monthlyFee', 800,
      'status', 'ভর্তি সম্পন্ন',
      'presentAddress', 'নমুনা ঠিকানা, আলীগঞ্জ, ফতুল্লা, নারায়ণগঞ্জ',
      'result', 'নমুনা ফলাফল: প্রথম সাময়িক পরীক্ষায় জায়্যিদ (নমুনা ডেটা)',
      'update', 'নমুনা আপডেট: হাতের লেখা উন্নতি হচ্ছে।',
      'note', 'নমুনা ডেটা'));
  v_private := v_private || jsonb_build_object('students', v_students);

  -- Guardian meta: link the 3 demo students + sample phone (the
  -- application list is matched by this phone). Other links kept.
  v_users := coalesce(v_private->'users', '[]'::jsonb);
  if exists (select 1 from jsonb_array_elements(v_users) x
              where x->>'id' = v_guardian_id) then
    select coalesce(jsonb_agg(
      case when x->>'id' = v_guardian_id then x || jsonb_build_object(
        'name', 'নমুনা অভিভাবক', 'phone', v_phone,
        'studentIds', (
          select coalesce(jsonb_agg(distinct sid), '[]'::jsonb)
            from jsonb_array_elements_text(
              coalesce(x->'studentIds', '[]'::jsonb)
              || '["st1","demo-guardian-student-2","demo-guardian-student-3"]'::jsonb
            ) sid))
      else x end), '[]'::jsonb) into v_users
      from jsonb_array_elements(v_users) x;
  else
    v_users := v_users || jsonb_build_array(jsonb_build_object(
      'id', v_guardian_id, 'username', '1234', 'role', 'guardian',
      'name', 'নমুনা অভিভাবক', 'phone', v_phone,
      'studentIds', jsonb_build_array(
        'st1', 'demo-guardian-student-2', 'demo-guardian-student-3')));
  end if;
  v_private := v_private || jsonb_build_object('users', v_users);

  -- Admission applications: 3 demo, matched by the sample phone.
  select coalesce(jsonb_agg(x), '[]'::jsonb) into v_apps
    from jsonb_array_elements(coalesce(v_private->'applications', '[]'::jsonb)) x
   where x->>'id' not like 'demo-guardian-app-%';
  v_apps := jsonb_build_array(
    jsonb_build_object(
      'id', 'demo-guardian-app-1', 'name', 'নমুনা আবেদনকারী ১',
      'className', 'হিফজ বিভাগ', 'guardian', 'নমুনা অভিভাবক',
      'phone', v_phone, 'status', 'নতুন আবেদন'),
    jsonb_build_object(
      'id', 'demo-guardian-app-2', 'name', 'নমুনা আবেদনকারী ২',
      'className', 'কিতাব বিভাগ', 'guardian', 'নমুনা অভিভাবক',
      'phone', v_phone, 'status', 'ভর্তি সম্পন্ন'),
    jsonb_build_object(
      'id', 'demo-guardian-app-3', 'name', 'নমুনা আবেদনকারী ৩',
      'className', 'নূরানী বিভাগ', 'guardian', 'নমুনা অভিভাবক',
      'phone', v_phone, 'status', 'নতুন আবেদন')) || v_apps;
  v_private := v_private || jsonb_build_object('applications', v_apps);

  -- Attendance: last 3 days, all 3 demo students, mixed statuses
  -- (one recent absence each for st1/demo-3 -> bell notification).
  v_att := coalesce(v_private->'attendance', '{}'::jsonb);
  for i in 1..3 loop
    d := to_char(v_today - i, 'YYYY-MM-DD');
    v_att := v_att || jsonb_build_object(d,
      coalesce(v_att->d, '{}'::jsonb) || jsonb_build_object(
        'st1', case i when 3 then 'absent' else 'present' end,
        'demo-guardian-student-2',
          case i when 2 then 'leave' else 'present' end,
        'demo-guardian-student-3',
          case i when 1 then 'absent' else 'present' end));
  end loop;
  v_private := v_private || jsonb_build_object('attendance', v_att);

  -- Notices: 2 new demo notices (existing sample notice makes 3).
  select coalesce(jsonb_agg(x), '[]'::jsonb) into v_notices
    from jsonb_array_elements(coalesce(v_public->'notices', '[]'::jsonb)) x
   where x->>'id' not in ('demo-notice-1', 'demo-notice-2');
  v_notices := jsonb_build_array(
    jsonb_build_object(
      'id', 'demo-notice-1', 'title', 'নমুনা নোটিশ: অভিভাবক সভা',
      'body', 'নমুনা ডেটা — অভিভাবক সভার তারিখ এখানে জানানো হবে। এডমিন প্যানেল থেকে বদলানো যাবে।'),
    jsonb_build_object(
      'id', 'demo-notice-2', 'title', 'নমুনা নোটিশ: পরীক্ষার তারিখ',
      'body', 'নমুনা ডেটা — পরীক্ষার রুটিন এখানে জানানো হবে। এডমিন প্যানেল থেকে বদলানো যাবে।')
    ) || v_notices;
  v_public := v_public || jsonb_build_object('notices', v_notices);

  update public.jamiya_state
     set public_data = v_public,
         private_data = v_private,
         version = version + 1,
         updated_at = now()
   where id = 1;

  -- Fee receipts: 3 demo manual receipts for the demo guardian.
  delete from public.jamiya_fee_payments
   where receipt_no like 'DEMO-GUARDIAN-%';
  insert into public.jamiya_fee_payments (
    receipt_no, guardian_user_id, guardian_name,
    student_id, student_name, class_name,
    month, amount, method, sender, trx_id,
    source, note, recorded_by, paid_at)
  values
    ('DEMO-GUARDIAN-1', v_guardian_id, 'নমুনা অভিভাবক',
     'st1', 'নমুনা ছাত্র ১', 'হিফজ বিভাগ',
     to_char(v_today - interval '2 months', 'YYYY-MM'), 1000,
     'cash', '', 'DEMO-GUARDIAN-TRX-1',
     'manual', 'নমুনা রশিদ', 'নমুনা', now() - interval '2 months'),
    ('DEMO-GUARDIAN-2', v_guardian_id, 'নমুনা অভিভাবক',
     'demo-guardian-student-2', 'নমুনা ছাত্র ২', 'কিতাব বিভাগ',
     to_char(v_today - interval '1 month', 'YYYY-MM'), 1200,
     'bkash', v_phone, 'DEMO-GUARDIAN-TRX-2',
     'manual', 'নমুনা রশিদ', 'নমুনা', now() - interval '1 month'),
    ('DEMO-GUARDIAN-3', v_guardian_id, 'নমুনা অভিভাবক',
     'demo-guardian-student-3', 'নমুনা ছাত্র ৩', 'নূরানী বিভাগ',
     to_char(v_today, 'YYYY-MM'), 800,
     'nagad', v_phone, 'DEMO-GUARDIAN-TRX-3',
     'manual', 'নমুনা রশিদ', 'নমুনা', now());
end $$;

-- Verification counts (shown in the SQL Editor results panel).
select
  (select count(*) from jsonb_array_elements(
     (select private_data->'students' from public.jamiya_state where id = 1)) x
    where x->>'id' in ('st1', 'demo-guardian-student-2',
                       'demo-guardian-student-3')) as demo_students,
  (select count(*) from jsonb_array_elements(
     (select private_data->'applications' from public.jamiya_state where id = 1)) x
    where x->>'id' like 'demo-guardian-app-%') as demo_applications,
  (select count(*) from jsonb_array_elements(
     (select public_data->'notices' from public.jamiya_state where id = 1)) x
    where x->>'id' in ('demo-notice-1', 'demo-notice-2')) as demo_notices_added,
  (select count(*) from public.jamiya_fee_payments
    where receipt_no like 'DEMO-GUARDIAN-%') as demo_receipts,
  (select version from public.jamiya_state where id = 1) as state_version;

notify pgrst, 'reload schema';
