-- Run in the test Supabase SQL editor after applying both StudyFlow migrations.
-- Requires one published course with a video and two enrolled student profiles,
-- plus a third student profile that is not enrolled in that course.
begin;

do $preflight$
declare
  fixture record;
begin
  select c.id as course_id, v.id as video_id,
    first_enrollment.student_id as owner_id,
    second_enrollment.student_id as peer_id,
    outsider.id as outsider_id
  into fixture
  from public.courses c
  join public.videos v on v.course_id = c.id
  join public.enrollments first_enrollment on first_enrollment.course_id = c.id
  join public.profiles owner_profile on owner_profile.id = first_enrollment.student_id and owner_profile.role = 'student'
  join public.enrollments second_enrollment on second_enrollment.course_id = c.id
    and second_enrollment.student_id <> first_enrollment.student_id
  join public.profiles peer on peer.id = second_enrollment.student_id and peer.role = 'student'
  join public.profiles outsider on outsider.role = 'student'
  where c.is_published and not exists (
    select 1 from public.enrollments e where e.course_id = c.id and e.student_id = outsider.id
  )
  limit 1;

  if not found then
    raise exception 'Missing fixture: published course, video, two enrolled students and one unenrolled student';
  end if;

  perform set_config('studyflow_test.course_id', fixture.course_id::text, true);
  perform set_config('studyflow_test.video_id', fixture.video_id::text, true);
  perform set_config('studyflow_test.owner_id', fixture.owner_id::text, true);
  perform set_config('studyflow_test.peer_id', fixture.peer_id::text, true);
  perform set_config('studyflow_test.outsider_id', fixture.outsider_id::text, true);
end;
$preflight$;

set local role authenticated;

do $verify$
declare
  course uuid := current_setting('studyflow_test.course_id');
  video uuid := current_setting('studyflow_test.video_id');
  owner_id uuid := current_setting('studyflow_test.owner_id');
  peer_id uuid := current_setting('studyflow_test.peer_id');
  outsider_id uuid := current_setting('studyflow_test.outsider_id');
  qa_id uuid := gen_random_uuid();
  viewer uuid;
  position_seconds integer;
begin
  perform set_config('request.jwt.claim.sub', owner_id::text, true);
  if auth.uid() is distinct from owner_id then
    raise exception 'Could not set the student identity';
  end if;
  insert into public.qa_history (id, user_id, course_id, question, answer)
    values (qa_id, owner_id, course, 'RLS smoke test', 'RLS smoke test');

  insert into public.learning_progress (student_id, video_id, watched_seconds, updated_at)
    values (owner_id, video, 73, now())
    on conflict (student_id, video_id) do update
      set student_id = excluded.student_id, video_id = excluded.video_id,
          watched_seconds = excluded.watched_seconds, updated_at = excluded.updated_at;

  select watched_seconds into position_seconds from public.learning_progress
    where student_id = owner_id and video_id = video;
  if position_seconds is distinct from 73 then
    raise exception 'Enrolled student cannot read their saved position';
  end if;
  if not exists (select 1 from public.qa_history where id = qa_id) then
    raise exception 'Enrolled student cannot read their saved Q&A';
  end if;

  foreach viewer in array array[peer_id, outsider_id] loop
    perform set_config('request.jwt.claim.sub', viewer::text, true);
    if exists (select 1 from public.qa_history where id = qa_id)
      or exists (select 1 from public.learning_progress where student_id = owner_id and video_id = video) then
      raise exception 'A different student can read the enrolled student data';
    end if;
  end loop;

  begin
    insert into public.qa_history (user_id, course_id, question, answer)
      values (outsider_id, course, 'RLS smoke test', 'RLS smoke test');
    raise exception 'Unenrolled student can insert Q&A';
  exception when insufficient_privilege then
    null;
  end;

  begin
    insert into public.learning_progress (student_id, video_id, watched_seconds, updated_at)
      values (outsider_id, video, 1, now())
      on conflict (student_id, video_id) do update
        set watched_seconds = excluded.watched_seconds, updated_at = excluded.updated_at;
    raise exception 'Unenrolled student can save progress';
  exception when insufficient_privilege then
    null;
  end;
end;
$verify$;

rollback;
