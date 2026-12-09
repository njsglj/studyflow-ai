begin;

alter table public.qa_history enable row level security;
grant select, insert on public.qa_history to authenticated;

create policy studyflow_qa_history_select_own
on public.qa_history for select to authenticated
using (
  user_id = (select auth.uid())
  and (
    public.can_manage_course(course_id)
    or exists (
      select 1 from public.courses c
      join public.enrollments e on e.course_id = c.id
      where c.id = qa_history.course_id and c.is_published
        and e.student_id = (select auth.uid())
        and public.get_user_role() = 'student'
    )
  )
);

create policy studyflow_qa_history_insert_own
on public.qa_history for insert to authenticated
with check (
  user_id = (select auth.uid())
  and (
    public.can_manage_course(course_id)
    or exists (
      select 1 from public.courses c
      join public.enrollments e on e.course_id = c.id
      where c.id = qa_history.course_id and c.is_published
        and e.student_id = (select auth.uid())
        and public.get_user_role() = 'student'
    )
  )
);

create index if not exists qa_history_user_course_created_idx
  on public.qa_history (user_id, course_id, created_at desc, id);

commit;
