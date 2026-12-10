-- Atomic batch import; identical previously imported cues are skipped.
begin;
create or replace function public.studyflow_import_subtitles(
  p_course_id uuid, p_video_id uuid, p_segments jsonb
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  item jsonb;
  inserted jsonb := '[]'::jsonb;
  new_row record;
  skipped integer := 0;
  start_s integer;
  end_s integer;
  body text;
begin
  perform public.studyflow_require_roster_owner(p_course_id);
  if not exists(select 1 from public.videos v where v.id=p_video_id and v.course_id=p_course_id)
  then raise exception 'Video access denied' using errcode='42501'; end if;
  if p_segments is null or jsonb_typeof(p_segments) <> 'array'
    or jsonb_array_length(p_segments) not between 1 and 100 then
    raise exception 'Invalid subtitle batch' using errcode='22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_video_id::text,0));
  for item in select value from jsonb_array_elements(p_segments) loop
    if jsonb_typeof(item) <> 'object'
      or jsonb_typeof(item->'content') is distinct from 'string'
      or jsonb_typeof(item->'title') is distinct from 'string'
      or jsonb_typeof(item->'start_seconds') is distinct from 'number'
      or jsonb_typeof(item->'end_seconds') is distinct from 'number'
      or (item->>'start_seconds') !~ '^[0-9]+$'
      or (item->>'end_seconds') !~ '^[0-9]+$' then
      raise exception 'Invalid subtitle cue' using errcode='22023';
    end if;
    start_s := (item->>'start_seconds')::integer;
    end_s := (item->>'end_seconds')::integer;
    body := btrim(item->>'content');
    if start_s < 0 or end_s <= start_s or char_length(body) not between 1 and 1200
      or char_length(btrim(item->>'title')) not between 1 and 200 then
      raise exception 'Invalid subtitle fields' using errcode='22023';
    end if;
    if exists(select 1 from public.transcripts t where t.video_id=p_video_id
      and t.start_seconds=start_s and t.end_seconds=end_s and t.content=body) then
      skipped := skipped + 1;
      continue;
    end if;
    select * into strict new_row from public.studyflow_add_transcript(
      p_course_id,p_video_id,item->>'title',body,start_s,end_s,'{}'::text[]
    );
    inserted := inserted || jsonb_build_array(to_jsonb(new_row));
  end loop;
  return jsonb_build_object('inserted',inserted,'skipped',skipped);
end;
$$;
revoke all on function public.studyflow_import_subtitles(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.studyflow_import_subtitles(uuid,uuid,jsonb) to authenticated;
commit;
