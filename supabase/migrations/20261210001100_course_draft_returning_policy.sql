-- Use the row's ownership directly so INSERT/UPDATE RETURNING can see the new draft.
-- Preserve the existing published-course and administrator visibility.
alter policy studyflow_courses_read on public.courses
to authenticated
using (is_published or public.get_user_role()='admin'
  or (public.get_user_role()='teacher' and teacher_id=(select auth.uid())));
