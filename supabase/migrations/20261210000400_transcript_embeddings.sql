-- Staging first. Requires pgvector in the extensions schema and the existing course tables.
begin;
create schema if not exists extensions;
create extension if not exists vector with schema extensions;
create table if not exists public.studyflow_transcript_embeddings (
  transcript_id uuid primary key references public.transcripts(id) on delete cascade,
  source_hash text not null,
  embedding extensions.vector(1536) not null,
  indexed_at timestamptz not null default now()
);
alter table public.studyflow_transcript_embeddings enable row level security;
revoke all on public.studyflow_transcript_embeddings from public, anon, authenticated;

-- Explicit ownership and visibility checks are required because these are SECURITY DEFINER RPCs.
create or replace function public.studyflow_embedding_pending(p_course_id uuid)
returns table(transcript_id uuid, content text, source_hash text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.studyflow_require_roster_owner(p_course_id);
  return query
    select t.id, t.content, md5(t.content)
    from public.transcripts t join public.videos v on v.id=t.video_id
    left join public.studyflow_transcript_embeddings e on e.transcript_id=t.id
    where v.course_id=p_course_id and char_length(btrim(t.content)) between 1 and 1200
      and (e.transcript_id is null or e.source_hash is distinct from md5(t.content))
    order by t.id limit 8;
end;
$$;

create or replace function public.studyflow_embedding_store(
  p_course_id uuid, p_transcript_id uuid, p_source_hash text, p_embedding extensions.vector
)
returns boolean language plpgsql security definer set search_path = '' as $$
declare current_hash text;
begin
  perform public.studyflow_require_roster_owner(p_course_id);
  if p_embedding is null or extensions.vector_dims(p_embedding) <> 1536
     or extensions.vector_norm(p_embedding) <= 0 then
    raise exception 'Invalid embedding' using errcode='22023';
  end if;
  select md5(t.content) into current_hash from public.transcripts t
    join public.videos v on v.id=t.video_id
    where t.id=p_transcript_id and v.course_id=p_course_id for update of t;
  if not found or current_hash is distinct from p_source_hash then return false; end if;
  insert into public.studyflow_transcript_embeddings(transcript_id,source_hash,embedding)
    values(p_transcript_id,current_hash,p_embedding)
    on conflict(transcript_id) do update set source_hash=excluded.source_hash,
      embedding=excluded.embedding,indexed_at=now();
  return true;
end;
$$;

create or replace function public.studyflow_embedding_match(
  p_course_id uuid, p_embedding extensions.vector
)
returns table(segment_id uuid, video_id uuid, title text, start_seconds integer, content text, similarity double precision)
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or not exists (
    select 1 from public.courses c where c.id=p_course_id and (
      public.get_user_role()='admin'
      or (public.get_user_role()='teacher' and c.teacher_id=auth.uid())
      or (public.get_user_role()='student' and c.is_published and exists (
        select 1 from public.enrollments e where e.course_id=c.id and e.student_id=auth.uid()
      ))
    )
  ) then raise exception 'Course access denied' using errcode='42501'; end if;
  if p_embedding is null or extensions.vector_dims(p_embedding) <> 1536
    or extensions.vector_norm(p_embedding) <= 0 then
    raise exception 'Invalid embedding' using errcode='22023';
  end if;
  return query
    select t.id,t.video_id,coalesce(t.title,v.title),t.start_seconds,t.content,
      1-(e.embedding operator(extensions.<=>) p_embedding)
    from public.studyflow_transcript_embeddings e
    join public.transcripts t on t.id=e.transcript_id join public.videos v on v.id=t.video_id
    where v.course_id=p_course_id and e.source_hash=md5(t.content)
      and (e.embedding operator(extensions.<=>) p_embedding) <= 0.45
    order by e.embedding operator(extensions.<=>) p_embedding,t.id limit 4;
end;
$$;

revoke all on function public.studyflow_embedding_pending(uuid),
  public.studyflow_embedding_store(uuid,uuid,text,extensions.vector),
  public.studyflow_embedding_match(uuid,extensions.vector) from public, anon, authenticated;
grant execute on function public.studyflow_embedding_pending(uuid),
  public.studyflow_embedding_store(uuid,uuid,text,extensions.vector),
  public.studyflow_embedding_match(uuid,extensions.vector) to authenticated;
commit;
