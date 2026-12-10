-- Run first in staging. Existing duplicate enrollment pairs must be resolved before applying.
begin;
create unique index if not exists studyflow_enrollment_pair_idx
  on public.enrollments (course_id, student_id);

-- Internal guard: this feature is intentionally restricted to the owner teacher.
create or replace function public.studyflow_require_roster_owner(p_course_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or public.get_user_role() is distinct from 'teacher'
     or not exists (select 1 from public.courses c where c.id = p_course_id and c.teacher_id = auth.uid()) then
    raise exception 'Course access denied' using errcode = '42501';
  end if;
end;
$$;

create or replace function public.studyflow_course_roster(p_course_id uuid)
returns table(student_id uuid, full_name text, enrolled_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.studyflow_require_roster_owner(p_course_id);
  return query select e.student_id, p.full_name, e.enrolled_at
    from public.enrollments e join public.profiles p on p.id = e.student_id
    where e.course_id = p_course_id
    order by e.enrolled_at, e.student_id;
end;
$$;

create or replace function public.studyflow_enroll_student(p_course_id uuid, p_student_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare changed integer;
begin
  perform public.studyflow_require_roster_owner(p_course_id);
  if not exists (select 1 from public.profiles p where p.id = p_student_id and p.role = 'student') then
    raise exception 'Invalid student ID' using errcode = '22023';
  end if;
  insert into public.enrollments(course_id, student_id)
    values (p_course_id, p_student_id)
    on conflict (course_id, student_id) do nothing;
  get diagnostics changed = row_count;
  return changed = 1;
end;
$$;

create or replace function public.studyflow_remove_student(p_course_id uuid, p_student_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare changed integer;
begin
  perform public.studyflow_require_roster_owner(p_course_id);
  delete from public.enrollments e where e.course_id = p_course_id and e.student_id = p_student_id;
  get diagnostics changed = row_count;
  return changed = 1;
end;
$$;

revoke all on function public.studyflow_require_roster_owner(uuid) from public, anon, authenticated;
revoke all on function public.studyflow_course_roster(uuid), public.studyflow_enroll_student(uuid,uuid),
  public.studyflow_remove_student(uuid,uuid) from public, anon, authenticated;
grant execute on function public.studyflow_course_roster(uuid), public.studyflow_enroll_student(uuid,uuid),
  public.studyflow_remove_student(uuid,uuid) to authenticated;
commit;
