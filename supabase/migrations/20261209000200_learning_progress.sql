begin;

alter table public.learning_progress enable row level security;
grant select, insert on public.learning_progress to authenticated;
grant update (student_id, video_id, watched_seconds, updated_at) on public.learning_progress to authenticated;

create policy studyflow_progress_own_enrolled
on public.learning_progress for all to authenticated
using (
  student_id = (select auth.uid())
  and (select public.get_user_role()) = 'student'
  and exists (
    select 1 from public.videos v
    join public.courses c on c.id = v.course_id
    join public.enrollments e on e.course_id = c.id
    where v.id = learning_progress.video_id and c.is_published
      and e.student_id = (select auth.uid())
  )
)
with check (
  student_id = (select auth.uid())
  and (select public.get_user_role()) = 'student'
  and exists (
    select 1 from public.videos v
    join public.courses c on c.id = v.course_id
    join public.enrollments e on e.course_id = c.id
    where v.id = learning_progress.video_id and c.is_published
      and e.student_id = (select auth.uid())
  )
);

commit;
