-- Staging first. Separate tables avoid overwriting legacy short_videos records.
begin;
create table public.studyflow_short_clips (
  id uuid primary key default gen_random_uuid(),
  video_id uuid not null references public.videos(id) on delete cascade,
  uploader_id uuid not null references public.profiles(id),
  title text not null check(char_length(btrim(title)) between 1 and 120),
  category text not null check(char_length(btrim(category)) between 1 and 40),
  description text not null default '' check(char_length(description)<=500),
  script text not null default '' check(char_length(script)<=2000),
  start_seconds integer not null check(start_seconds>=0),
  end_seconds integer not null check(end_seconds>start_seconds and end_seconds::bigint-start_seconds<=60),
  status text not null default 'draft' check(status in ('draft','pending','approved','rejected')),
  review_comment text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table public.studyflow_short_clip_reviews (
  id uuid primary key default gen_random_uuid(),
  clip_id uuid not null references public.studyflow_short_clips(id) on delete cascade,
  reviewer_id uuid not null references public.profiles(id),
  decision text not null check(decision in ('approved','rejected')),
  comment text not null check(char_length(comment)<=500),
  reviewed_at timestamptz not null default now()
);
alter table public.studyflow_short_clips enable row level security;
alter table public.studyflow_short_clip_reviews enable row level security;
revoke all on public.studyflow_short_clips,public.studyflow_short_clip_reviews from public,anon,authenticated;
create index studyflow_short_clips_video_idx on public.studyflow_short_clips(video_id);
create index studyflow_short_clips_status_idx on public.studyflow_short_clips(status,updated_at desc);

create function public.studyflow_short_clip_list(p_offset integer default 0)
returns table(id uuid,video_id uuid,course_id uuid,course_title text,title text,category text,
 description text,script text,start_seconds integer,end_seconds integer,status text,review_comment text)
language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null then raise exception 'Access denied' using errcode='42501'; end if;
 if p_offset is null or p_offset<0 or p_offset>10000 then raise exception 'Invalid page' using errcode='22023'; end if;
 return query select s.id,s.video_id,c.id,c.title,s.title,s.category,s.description,s.script,
   s.start_seconds,s.end_seconds,s.status,
   case when public.get_user_role()='student' then '' else s.review_comment end
 from public.studyflow_short_clips s join public.videos v on v.id=s.video_id
 join public.courses c on c.id=v.course_id
 where (
   public.get_user_role()='admin'
   or (public.get_user_role()='teacher' and c.teacher_id=auth.uid())
   or (public.get_user_role()='student' and s.status='approved' and c.is_published
     and exists(select 1 from public.enrollments e where e.course_id=c.id and e.student_id=auth.uid()))
 )
 order by s.updated_at desc,s.id limit 50 offset p_offset;
end;
$$;

create function public.studyflow_short_clip_save(p_id uuid,p_course_id uuid,p_video_id uuid,
 p_title text,p_category text,p_description text,p_script text,p_start integer,p_end integer)
returns uuid language plpgsql security definer set search_path='' as $$
declare saved uuid;
begin
 perform public.studyflow_require_roster_owner(p_course_id);
 if not exists(select 1 from public.videos v where v.id=p_video_id and v.course_id=p_course_id
   and v.storage_path is not null and (v.duration_seconds is null or v.duration_seconds=0 or p_end<=v.duration_seconds))
 then raise exception 'Invalid source video' using errcode='22023'; end if;
 if p_title is null or char_length(btrim(p_title)) not between 1 and 120
   or p_category is null or char_length(btrim(p_category)) not between 1 and 40
   or p_description is null or char_length(p_description)>500
   or p_script is null or char_length(p_script)>2000
   or p_start is null or p_end is null or p_start<0 or p_end<=p_start or p_end::bigint-p_start>60
 then raise exception 'Invalid clip' using errcode='22023'; end if;
 if p_id is null then
   insert into public.studyflow_short_clips(video_id,uploader_id,title,category,description,script,start_seconds,end_seconds)
   values(p_video_id,auth.uid(),btrim(p_title),btrim(p_category),p_description,p_script,p_start,p_end)
   returning id into saved;
 else
   update public.studyflow_short_clips s set video_id=p_video_id,title=btrim(p_title),
     category=btrim(p_category),description=p_description,script=p_script,start_seconds=p_start,
     end_seconds=p_end,status='draft',review_comment='',updated_at=now()
   where s.id=p_id and s.status in ('draft','rejected') and exists(
     select 1 from public.videos v where v.id=s.video_id and v.course_id=p_course_id
   ) returning s.id into saved;
   if saved is null then raise exception 'Clip not editable' using errcode='42501'; end if;
 end if;
 return saved;
end;
$$;

create function public.studyflow_short_clip_submit(p_id uuid)
returns boolean language plpgsql security definer set search_path='' as $$
declare changed integer;
begin
 update public.studyflow_short_clips s set status='pending',review_comment='',updated_at=now()
 where s.id=p_id and s.status in ('draft','rejected')
 and public.get_user_role()='teacher' and exists(
   select 1 from public.videos v join public.courses c on c.id=v.course_id
   where v.id=s.video_id and c.teacher_id=auth.uid()
 );
 get diagnostics changed=row_count;
 return changed=1;
end;
$$;

create function public.studyflow_short_clip_review(p_id uuid,p_decision text,p_comment text)
returns boolean language plpgsql security definer set search_path='' as $$
declare changed integer;
begin
 if auth.uid() is null or public.get_user_role() is distinct from 'admin' then
   raise exception 'Admin required' using errcode='42501';
 end if;
 if p_decision is null or p_decision not in ('approved','rejected') or p_comment is null
    or char_length(p_comment)>500 or (p_decision='rejected' and btrim(p_comment)='')
 then raise exception 'Invalid review' using errcode='22023'; end if;
 update public.studyflow_short_clips s set status=p_decision,review_comment=btrim(p_comment),updated_at=now()
 where s.id=p_id and (s.status='pending' or (s.status='approved' and p_decision='rejected'));
 get diagnostics changed=row_count;
 if changed=1 then
   insert into public.studyflow_short_clip_reviews(clip_id,reviewer_id,decision,comment)
   values(p_id,auth.uid(),p_decision,btrim(p_comment));
 end if;
 return changed=1;
end;
$$;

revoke all on function public.studyflow_short_clip_list(integer),
 public.studyflow_short_clip_save(uuid,uuid,uuid,text,text,text,text,integer,integer),
 public.studyflow_short_clip_submit(uuid),public.studyflow_short_clip_review(uuid,text,text)
 from public,anon,authenticated;
grant execute on function public.studyflow_short_clip_list(integer),
 public.studyflow_short_clip_save(uuid,uuid,uuid,text,text,text,text,integer,integer),
 public.studyflow_short_clip_submit(uuid),public.studyflow_short_clip_review(uuid,text,text)
 to authenticated;
commit;
