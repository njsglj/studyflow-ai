-- STAGING ONLY: run after staging_bootstrap.sql and all numbered migrations.
-- Do not run this file against production. No media objects are inserted directly.
begin;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 values('course-videos','course-videos',false,50000000,array['video/mp4'])
 on conflict(id) do update set public=false,file_size_limit=50000000,allowed_mime_types=array['video/mp4'];

-- Constrain stored paths to the owning teacher and course.
create or replace function public.studyflow_staging_video_path_guard()
returns trigger language plpgsql security definer set search_path='' as $$
declare owner_id uuid;
begin
 if NEW.storage_path is null then return NEW; end if;
 select c.teacher_id into owner_id from public.courses c where c.id=NEW.course_id;
 if owner_id is null or NEW.storage_path !~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[^/]+[.]mp4$'
  or split_part(NEW.storage_path,'/',1)<>owner_id::text
  or split_part(NEW.storage_path,'/',2)<>NEW.course_id::text then
  raise exception 'Invalid private video storage path' using errcode='22023';
 end if;
 return NEW;
end;
$$;
revoke all on function public.studyflow_staging_video_path_guard() from public,anon,authenticated;
drop trigger if exists studyflow_staging_video_path on public.videos;
create trigger studyflow_staging_video_path before insert or update on public.videos
 for each row execute function public.studyflow_staging_video_path_guard();

-- Explicitly restrict student read to a published course with current enrollment.
drop policy if exists studyflow_videos_read on public.videos;
create policy studyflow_videos_read on public.videos for select to authenticated using(
 public.can_manage_course(course_id) or (public.get_user_role()='student' and exists(
  select 1 from public.courses c join public.enrollments e on e.course_id=c.id
  where c.id=videos.course_id and c.is_published and e.student_id=auth.uid()
 ))
);
create or replace function public.studyflow_staging_storage_owner(p_path text)
returns boolean language sql stable security definer set search_path='' as $$
 select coalesce(p_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[^/]+[.]mp4$' and exists(
  select 1 from public.courses c where c.id::text=split_part(p_path,'/',2)
   and c.teacher_id::text=split_part(p_path,'/',1)
   and public.can_manage_course(c.id)
 ),false);
$$;
create or replace function public.studyflow_staging_storage_read(p_path text)
returns boolean language sql stable security definer set search_path='' as $$
 select public.studyflow_staging_storage_owner(p_path) or coalesce(
  public.get_user_role()='student' and exists(
   select 1 from public.videos v join public.courses c on c.id=v.course_id
   join public.enrollments e on e.course_id=c.id
   where v.storage_path=p_path and c.is_published and e.student_id=auth.uid()
    and c.teacher_id::text=split_part(p_path,'/',1)
    and c.id::text=split_part(p_path,'/',2)
  ),false);
$$;
revoke all on function public.studyflow_staging_storage_owner(text),public.studyflow_staging_storage_read(text) from public,anon,authenticated;
grant execute on function public.studyflow_staging_storage_owner(text),public.studyflow_staging_storage_read(text) to authenticated;
drop policy if exists studyflow_staging_video_select on storage.objects;
drop policy if exists studyflow_staging_video_insert on storage.objects;
drop policy if exists studyflow_staging_video_delete on storage.objects;
create policy studyflow_staging_video_select on storage.objects for select to authenticated
 using(bucket_id='course-videos' and public.studyflow_staging_storage_read(name));
create policy studyflow_staging_video_insert on storage.objects for insert to authenticated
 with check(bucket_id='course-videos' and public.studyflow_staging_storage_owner(name));
create policy studyflow_staging_video_delete on storage.objects for delete to authenticated
 using(bucket_id='course-videos' and public.studyflow_staging_storage_owner(name));
commit;
