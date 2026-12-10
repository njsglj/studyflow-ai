-- Staging first. LINE integration uses dedicated RPCs; no browser access to LINE identities.
begin;
create table public.studyflow_line_links (
 user_id uuid primary key references public.profiles(id) on delete cascade,
 line_id text unique not null,
 linked_at timestamptz not null default now()
);
create table public.studyflow_line_codes (
 line_id text primary key,
 code_hash text unique not null,
 expires_at timestamptz not null
);
create table public.studyflow_line_events (
 event_id text primary key,
 created_at timestamptz not null default now()
);
alter table public.studyflow_line_links enable row level security;
alter table public.studyflow_line_codes enable row level security;
alter table public.studyflow_line_events enable row level security;
revoke all on public.studyflow_line_links,public.studyflow_line_codes,public.studyflow_line_events from public,anon,authenticated;

create function public.studyflow_line_issue(p_line_id text,p_hash text)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 if p_line_id is null or p_line_id !~ '^U[0-9a-fA-F]{32}$' or p_hash is null or p_hash !~ '^[0-9a-f]{64}$' then
  raise exception 'Invalid link code' using errcode='22023';
 end if;
 perform pg_advisory_xact_lock(hashtextextended(p_line_id,81));
 if exists(select 1 from public.studyflow_line_links l where l.line_id=p_line_id) then return false; end if;
 if exists(select 1 from public.studyflow_line_codes c where c.line_id=p_line_id and c.expires_at>now()-interval '0 seconds') then return false; end if;
 delete from public.studyflow_line_codes where expires_at<=now();
 insert into public.studyflow_line_codes(line_id,code_hash,expires_at) values(p_line_id,p_hash,now()+interval '5 minutes');
 return true;
end;
$$;
create function public.studyflow_line_bind(p_hash text)
returns boolean language plpgsql security definer set search_path='' as $$
declare candidate text;
begin
 if auth.uid() is null or public.get_user_role() is distinct from 'student' then raise exception 'Student required' using errcode='42501'; end if;
 if p_hash is null or p_hash !~ '^[0-9a-f]{64}$' then raise exception 'Invalid code' using errcode='22023'; end if;
 delete from public.studyflow_line_codes c where c.code_hash=p_hash and c.expires_at>now() returning c.line_id into candidate;
 if not found then return false; end if;
 insert into public.studyflow_line_links(user_id,line_id) values(auth.uid(),candidate)
 on conflict do nothing;
 return found;
end;
$$;
create function public.studyflow_line_status()
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.studyflow_line_links l where l.user_id=auth.uid());
$$;
create function public.studyflow_line_unlink()
returns boolean language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null then raise exception 'Login required' using errcode='42501'; end if;
 delete from public.studyflow_line_links l where l.user_id=auth.uid();
 return found;
end;
$$;
create function public.studyflow_line_forget(p_line_id text)
returns void language plpgsql security definer set search_path='' as $$
begin
 delete from public.studyflow_line_codes c where c.line_id=p_line_id;
 delete from public.studyflow_line_links l where l.line_id=p_line_id;
end;
$$;
create function public.studyflow_line_event(p_event_id text)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 if p_event_id is null or char_length(p_event_id) not between 1 and 100 then return false; end if;
 delete from public.studyflow_line_events where created_at<now()-interval '7 days';
 insert into public.studyflow_line_events(event_id) values(p_event_id) on conflict do nothing;
 return found;
end;
$$;
create function public.studyflow_line_courses(p_line_id text)
returns table(id uuid,title text)
language sql stable security definer set search_path='' as $$
 select c.id,c.title from public.studyflow_line_links l
 join public.profiles p on p.id=l.user_id and p.role='student'
 join public.enrollments e on e.student_id=l.user_id
 join public.courses c on c.id=e.course_id and c.is_published
 where l.line_id=p_line_id order by c.title,c.id limit 20;
$$;
create function public.studyflow_line_transcripts(p_line_id text,p_course_id uuid)
returns table(id uuid,video_id uuid,title text,content text,keywords text[],start_seconds integer)
language sql stable security definer set search_path='' as $$
 select t.id,t.video_id,coalesce(t.title,v.title),t.content,t.keywords,t.start_seconds
 from public.studyflow_line_links l join public.profiles p on p.id=l.user_id and p.role='student'
 join public.enrollments e on e.student_id=l.user_id and e.course_id=p_course_id
 join public.courses c on c.id=e.course_id and c.is_published
 join public.videos v on v.course_id=c.id join public.transcripts t on t.video_id=v.id
 where l.line_id=p_line_id order by t.start_seconds,t.id limit 500;
$$;
create function public.studyflow_line_notice_summary(p_line_id text)
returns bigint language sql stable security definer set search_path='' as $$
 select count(*) from public.studyflow_line_links l join public.profiles p on p.id=l.user_id and p.role='student'
 join public.studyflow_notices n on n.user_id=l.user_id and not n.is_read where l.line_id=p_line_id;
$$;
create function public.studyflow_line_is_linked(p_line_id text)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.studyflow_line_links l join public.profiles p on p.id=l.user_id and p.role='student' where l.line_id=p_line_id);
$$;
revoke all on function public.studyflow_line_issue(text,text),public.studyflow_line_forget(text),public.studyflow_line_event(text),
 public.studyflow_line_courses(text),public.studyflow_line_transcripts(text,uuid),public.studyflow_line_notice_summary(text),public.studyflow_line_is_linked(text)
 from public,anon,authenticated;
grant execute on function public.studyflow_line_issue(text,text),public.studyflow_line_forget(text),public.studyflow_line_event(text),
 public.studyflow_line_courses(text),public.studyflow_line_transcripts(text,uuid),public.studyflow_line_notice_summary(text),public.studyflow_line_is_linked(text)
 to service_role;
revoke all on function public.studyflow_line_bind(text),public.studyflow_line_status(),public.studyflow_line_unlink() from public,anon,authenticated;
grant execute on function public.studyflow_line_bind(text),public.studyflow_line_status(),public.studyflow_line_unlink() to authenticated;
-- A privileged role change revokes LINE access; re-promotion to student requires fresh consent.
create function public.studyflow_line_role_changed()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if NEW.role is distinct from OLD.role and NEW.role is distinct from 'student' then
  delete from public.studyflow_line_links l where l.user_id=NEW.id;
 end if;
 return null;
end;
$$;
create trigger studyflow_line_role_revoke after update of role on public.profiles
 for each row execute function public.studyflow_line_role_changed();
revoke all on function public.studyflow_line_role_changed() from public,anon,authenticated;
commit;
