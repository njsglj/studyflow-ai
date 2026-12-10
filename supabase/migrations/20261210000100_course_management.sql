-- Apply in an isolated staging project after the existing migrations.
-- Production already has course UPDATE policies; review its grants before applying.
begin;
grant update (title, description, is_published) on public.courses to authenticated;
drop policy if exists studyflow_teacher_course_update on public.courses;
create policy studyflow_teacher_course_update on public.courses
  for update to authenticated
  using (teacher_id = auth.uid() and public.get_user_role() = 'teacher')
  with check (teacher_id = auth.uid() and public.get_user_role() = 'teacher');
commit;
