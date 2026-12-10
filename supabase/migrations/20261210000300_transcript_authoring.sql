-- Apply in staging after existing course migrations. No broad transcript INSERT grants.
begin;
create or replace function public.studyflow_add_transcript(
  p_course_id uuid, p_video_id uuid, p_title text, p_content text,
  p_start_seconds integer, p_end_seconds integer, p_keywords text[]
)
returns table(id uuid, video_id uuid, title text, content text, start_seconds integer)
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or public.get_user_role() is distinct from 'teacher'
    or not exists (
      select 1 from public.videos v join public.courses c on c.id = v.course_id
      where v.id = p_video_id and c.id = p_course_id and c.teacher_id = auth.uid()
    ) then
    raise exception 'Course video access denied' using errcode = '42501';
  end if;
  if p_title is null or char_length(btrim(p_title)) not between 1 and 200
    or p_content is null or char_length(btrim(p_content)) not between 1 and 1200
    or p_start_seconds is null or p_start_seconds < 0
    or p_end_seconds is null or p_end_seconds <= p_start_seconds
    or coalesce(cardinality(p_keywords), 0) > 12
    or exists (select 1 from unnest(coalesce(p_keywords, '{}'::text[])) k where k is null or char_length(btrim(k)) not between 1 and 60)
  then
    raise exception 'Invalid transcript fields' using errcode = '22023';
  end if;
  if exists (select 1 from public.videos v where v.id = p_video_id and v.duration_seconds > 0 and p_end_seconds > v.duration_seconds) then
    raise exception 'Timestamp exceeds video duration' using errcode = '22023';
  end if;
  return query
    insert into public.transcripts as t (video_id, title, content, keywords, start_seconds, end_seconds)
    values (p_video_id, btrim(p_title), btrim(p_content), coalesce(p_keywords, '{}'::text[]), p_start_seconds, p_end_seconds)
    returning t.id, t.video_id, t.title, t.content, t.start_seconds;
end;
$$;
revoke all on function public.studyflow_add_transcript(uuid,uuid,text,text,integer,integer,text[]) from public, anon, authenticated;
grant execute on function public.studyflow_add_transcript(uuid,uuid,text,text,integer,integer,text[]) to authenticated;
commit;
