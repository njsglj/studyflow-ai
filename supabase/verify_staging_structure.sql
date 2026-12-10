-- READ-ONLY preflight. Run in the isolated staging Supabase SQL Editor.
-- A true result means the named structural check passed, not that RLS behavior is proven.
with expected_tables(name) as (
 values ('profiles'),('courses'),('enrollments'),('videos'),('transcripts'),('qa_history'),
 ('learning_progress'),('studyflow_transcript_embeddings'),('studyflow_short_clips'),
 ('studyflow_short_clip_reviews'),('studyflow_notices'),('studyflow_support_cases'),
 ('studyflow_support_events'),('studyflow_announcements'),('studyflow_role_audit'),
 ('studyflow_line_links'),('studyflow_line_codes'),('studyflow_line_events')
), expected_functions(signature) as (
 values ('public.studyflow_course_roster(uuid)'),('public.studyflow_enroll_student(uuid,uuid)'),
 ('public.studyflow_remove_student(uuid,uuid)'),('public.studyflow_add_transcript(uuid,uuid,text,text,integer,integer,text[])'),
 ('public.studyflow_import_subtitles(uuid,uuid,jsonb)'),('public.studyflow_embedding_pending(uuid)'),
 ('public.studyflow_short_clip_list(integer)'),('public.studyflow_short_clip_submit(uuid)'),
 ('public.studyflow_short_clip_review(uuid,text,text)'),('public.studyflow_notice_count()'),
 ('public.studyflow_notice_list(integer)'),('public.studyflow_notice_read(uuid,boolean)'),
 ('public.studyflow_support_create(text,text)'),('public.studyflow_support_reply(uuid,text,text)'),
 ('public.studyflow_announce(text,text,text)'),('public.studyflow_admin_users(integer,text,text)'),
 ('public.studyflow_admin_change_role(uuid,text)'),('public.studyflow_line_bind(text)'),
 ('public.studyflow_line_status()'),('public.studyflow_line_unlink()')
), checks as (
 select 'table + RLS: '||t.name as check_name,
   coalesce(c.relrowsecurity,false) as passed
 from expected_tables t left join pg_class c on c.oid=to_regclass('public.'||t.name)
 union all
 select 'RPC exists: '||f.signature, to_regprocedure(f.signature) is not null from expected_functions f
 union all
 select 'profiles.role not directly writable by authenticated',
   case when to_regclass('public.profiles') is not null
   then not has_column_privilege('authenticated','public.profiles','role','UPDATE') else false end
 union all
 select 'profiles.role not directly writable by anon',
   case when to_regclass('public.profiles') is not null
   then not has_column_privilege('anon','public.profiles','role','UPDATE') else false end
 union all
 select 'pgvector installed in extensions schema',exists(
   select 1 from pg_extension e join pg_namespace n on n.oid=e.extnamespace where e.extname='vector' and n.nspname='extensions')
 union all
 select 'private MP4 bucket',exists(select 1 from storage.buckets b where b.id='course-videos'
   and not b.public and b.file_size_limit<=50000000 and b.allowed_mime_types=array['video/mp4'])
 union all
 select 'staging Storage policies: select/insert/delete',count(*)=3
 from pg_policies where schemaname='storage' and tablename='objects'
   and policyname in ('studyflow_staging_video_select','studyflow_staging_video_insert','studyflow_staging_video_delete')
 union all
 select 'LINE private RPC not callable by authenticated',
   case when to_regprocedure('public.studyflow_line_transcripts(text,uuid)') is not null
   then not has_function_privilege('authenticated','public.studyflow_line_transcripts(text,uuid)','EXECUTE') else false end
 union all
 select 'LINE private RPC not callable by anon',
   case when to_regprocedure('public.studyflow_line_transcripts(text,uuid)') is not null
   then not has_function_privilege('anon','public.studyflow_line_transcripts(text,uuid)','EXECUTE') else false end
)
select check_name,case when passed then 'PASS' else 'FAIL' end as result
from checks order by passed nulls first,check_name;
