-- Generate notices in the same transaction as course/review changes.
begin;
create function public.studyflow_notify_enrollment()
returns trigger language plpgsql security definer set search_path='' as $$
declare course_title text;
begin
 if TG_OP='INSERT' then
  select c.title into course_title from public.courses c where c.id=NEW.course_id;
  insert into public.studyflow_notices(user_id,kind,title,message)
  values(NEW.student_id,'course','已加入課程','你已加入「'||coalesce(course_title,'課程')||'」，請於課程發布後觀看教材。');
 elsif TG_OP='DELETE' then
  select c.title into course_title from public.courses c where c.id=OLD.course_id;
  -- Avoid notifying deleted accounts during cascading deletes.
  if course_title is not null and exists(select 1 from public.profiles p where p.id=OLD.student_id) then
   insert into public.studyflow_notices(user_id,kind,title,message)
   values(OLD.student_id,'course','修課資格已更新','你已從「'||course_title||'」的修課名單移除。');
  end if;
 end if;
 return null;
end;
$$;
create trigger studyflow_enrollment_notice after insert or delete on public.enrollments
 for each row execute function public.studyflow_notify_enrollment();

create function public.studyflow_notify_course_published()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if NEW.is_published is true and OLD.is_published is distinct from true then
  insert into public.studyflow_notices(user_id,kind,title,message)
  select e.student_id,'course','課程已發布','「'||NEW.title||'」已發布，可以開始學習。'
  from public.enrollments e where e.course_id=NEW.id;
 end if;
 return null;
end;
$$;
create trigger studyflow_course_publish_notice after update of is_published on public.courses
 for each row execute function public.studyflow_notify_course_published();

create function public.studyflow_notify_short_review()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if NEW.status is distinct from OLD.status then
  if NEW.status='pending' then
   insert into public.studyflow_notices(user_id,kind,title,message)
   select p.id,'review','短影片待審核','有新的教學短影片投稿，請前往審核中心。' from public.profiles p where p.role='admin';
  elsif NEW.status in ('approved','rejected') then
   insert into public.studyflow_notices(user_id,kind,title,message)
   select c.teacher_id,'review',case when NEW.status='approved' then '短影片審核通過' else '短影片已退回' end,
    '「'||NEW.title||'」的審核狀態已更新，請前往投稿管理查看。'
   from public.videos v join public.courses c on c.id=v.course_id where v.id=NEW.video_id;
  end if;
 end if;
 return null;
end;
$$;
create trigger studyflow_short_review_notice after update of status on public.studyflow_short_clips
 for each row execute function public.studyflow_notify_short_review();

revoke all on function public.studyflow_notify_enrollment(),public.studyflow_notify_course_published(),
 public.studyflow_notify_short_review() from public,anon,authenticated;
commit;
