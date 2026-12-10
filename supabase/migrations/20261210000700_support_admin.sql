-- Apply in staging first. Separate tables preserve legacy notifications/reports.
begin;
create table public.studyflow_notices (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references public.profiles(id) on delete cascade,
 kind text not null check(kind in ('course','review','support','announcement','account')),
 title text not null,
 message text not null,
 is_read boolean not null default false,
 created_at timestamptz not null default now()
);
create index studyflow_notices_user_idx on public.studyflow_notices(user_id,is_read,created_at desc);
create table public.studyflow_support_cases (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references public.profiles(id),
 title text not null check(char_length(btrim(title)) between 1 and 120),
 description text not null check(char_length(btrim(description)) between 1 and 2000),
 status text not null default 'open' check(status in ('open','processing','resolved')),
 admin_reply text not null default '',
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create index studyflow_support_cases_user_idx on public.studyflow_support_cases(user_id,updated_at desc);
create table public.studyflow_support_events (
 id uuid primary key default gen_random_uuid(),
 case_id uuid not null references public.studyflow_support_cases(id) on delete cascade,
 reviewer_id uuid not null references public.profiles(id),
 status text not null,
 reply text not null,
 created_at timestamptz not null default now()
);
create table public.studyflow_announcements (
 id uuid primary key default gen_random_uuid(),
 author_id uuid not null references public.profiles(id),
 title text not null,
 message text not null,
 audience text not null check(audience in ('all','student','teacher','admin')),
 created_at timestamptz not null default now()
);
create table public.studyflow_role_audit (
 id uuid primary key default gen_random_uuid(),
 actor_id uuid not null references public.profiles(id),
 target_id uuid not null references public.profiles(id),
 old_role text not null,
 new_role text not null,
 created_at timestamptz not null default now()
);
alter table public.studyflow_notices enable row level security;
alter table public.studyflow_support_cases enable row level security;
alter table public.studyflow_support_events enable row level security;
alter table public.studyflow_announcements enable row level security;
alter table public.studyflow_role_audit enable row level security;
revoke all on public.studyflow_notices,public.studyflow_support_cases,public.studyflow_support_events,
 public.studyflow_announcements,public.studyflow_role_audit from public,anon,authenticated;

create function public.studyflow_require_admin()
returns void language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or public.get_user_role() is distinct from 'admin' then
  raise exception 'Admin required' using errcode='42501';
 end if;
end;
$$;
create function public.studyflow_notice_count()
returns bigint language sql stable security definer set search_path='' as $$
 select count(*) from public.studyflow_notices n where n.user_id=auth.uid() and not n.is_read;
$$;
create function public.studyflow_notice_list(p_offset integer default 0)
returns table(id uuid,kind text,title text,message text,is_read boolean,created_at timestamptz)
language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null then raise exception 'Access denied' using errcode='42501'; end if;
 if p_offset is null or p_offset<0 or p_offset>10000 then raise exception 'Invalid page' using errcode='22023'; end if;
 return query select n.id,n.kind,n.title,n.message,n.is_read,n.created_at
 from public.studyflow_notices n where n.user_id=auth.uid()
 order by n.created_at desc,n.id limit 30 offset p_offset;
end;
$$;
create function public.studyflow_notice_read(p_id uuid,p_all boolean default false)
returns integer language plpgsql security definer set search_path='' as $$
declare changed integer;
begin
 if auth.uid() is null then raise exception 'Access denied' using errcode='42501'; end if;
 update public.studyflow_notices n set is_read=true
 where n.user_id=auth.uid() and not n.is_read and (p_all is true or n.id=p_id);
 get diagnostics changed=row_count;
 return changed;
end;
$$;

create function public.studyflow_support_create(p_title text,p_description text)
returns uuid language plpgsql security definer set search_path='' as $$
declare saved uuid;
begin
 if auth.uid() is null or coalesce(public.get_user_role(),'') not in ('student','teacher','admin') then
  raise exception 'Access denied' using errcode='42501';
 end if;
 if p_title is null or char_length(btrim(p_title)) not between 1 and 120
   or p_description is null or char_length(btrim(p_description)) not between 1 and 2000 then
  raise exception 'Invalid report' using errcode='22023';
 end if;
 perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text,42));
 if (select count(*) from public.studyflow_support_cases c where c.user_id=auth.uid()
    and c.created_at>now()-interval '1 hour')>=5 then
  raise exception 'Report rate limit' using errcode='22023';
 end if;
 insert into public.studyflow_support_cases(user_id,title,description)
 values(auth.uid(),btrim(p_title),btrim(p_description)) returning id into saved;
 insert into public.studyflow_notices(user_id,kind,title,message)
 select p.id,'support','新問題回報', '有新的問題回報，請前往後台處理。' from public.profiles p where p.role='admin';
 return saved;
end;
$$;
create function public.studyflow_support_list(p_offset integer default 0)
returns table(id uuid,user_id uuid,title text,description text,status text,admin_reply text,created_at timestamptz,updated_at timestamptz)
language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null then raise exception 'Access denied' using errcode='42501'; end if;
 if p_offset is null or p_offset<0 or p_offset>10000 then raise exception 'Invalid page' using errcode='22023'; end if;
 return query select c.id,c.user_id,c.title,c.description,c.status,c.admin_reply,c.created_at,c.updated_at
 from public.studyflow_support_cases c where c.user_id=auth.uid() or public.get_user_role()='admin'
 order by c.updated_at desc,c.id limit 30 offset p_offset;
end;
$$;
create function public.studyflow_support_reply(p_id uuid,p_status text,p_reply text)
returns boolean language plpgsql security definer set search_path='' as $$
declare recipient uuid;
begin
 perform public.studyflow_require_admin();
 if p_status is null or p_status not in ('open','processing','resolved') or p_reply is null
   or char_length(btrim(p_reply)) not between 1 and 2000 then
  raise exception 'Invalid reply' using errcode='22023';
 end if;
 update public.studyflow_support_cases c set status=p_status,admin_reply=btrim(p_reply),updated_at=now()
 where c.id=p_id returning c.user_id into recipient;
 if not found then return false; end if;
 insert into public.studyflow_support_events(case_id,reviewer_id,status,reply) values(p_id,auth.uid(),p_status,btrim(p_reply));
 insert into public.studyflow_notices(user_id,kind,title,message)
 values(recipient,'support','問題回報已更新','管理員已更新處理狀態及回覆，請前往問題回報查看。');
 return true;
end;
$$;

create function public.studyflow_announce(p_title text,p_message text,p_audience text)
returns integer language plpgsql security definer set search_path='' as $$
declare sent integer;
begin
 perform public.studyflow_require_admin();
 if p_title is null or char_length(btrim(p_title)) not between 1 and 120
  or p_message is null or char_length(btrim(p_message)) not between 1 and 2000
  or p_audience is null or p_audience not in ('all','student','teacher','admin') then
  raise exception 'Invalid announcement' using errcode='22023';
 end if;
 perform pg_advisory_xact_lock(hashtextextended('studyflow_announce',42));
 if (select count(*) from public.studyflow_announcements a where a.created_at>now()-interval '1 hour')>=5 then
  raise exception 'Announcement rate limit' using errcode='22023';
 end if;
 insert into public.studyflow_announcements(author_id,title,message,audience)
 values(auth.uid(),btrim(p_title),btrim(p_message),p_audience);
 insert into public.studyflow_notices(user_id,kind,title,message)
 select p.id,'announcement',btrim(p_title),btrim(p_message)
 from public.profiles p where p_audience='all' or p.role=p_audience;
 get diagnostics sent=row_count;
 return sent;
end;
$$;

create function public.studyflow_admin_users(p_offset integer default 0,p_role text default 'all',p_search text default '')
returns table(id uuid,full_name text,role text,created_at timestamptz)
language plpgsql stable security definer set search_path='' as $$
begin
 perform public.studyflow_require_admin();
 if p_offset is null or p_offset<0 or p_offset>10000 or p_role is null or p_role not in ('all','student','teacher','admin')
  or p_search is null or char_length(p_search)>120 then raise exception 'Invalid filter' using errcode='22023'; end if;
 return query select p.id,p.full_name,p.role,p.created_at from public.profiles p
 where (p_role='all' or p.role=p_role) and (btrim(p_search)='' or strpos(lower(coalesce(p.full_name,'')),lower(btrim(p_search)))>0 or p.id::text=btrim(p_search))
 order by p.created_at desc nulls last,p.id limit 30 offset p_offset;
end;
$$;
create function public.studyflow_admin_change_role(p_target uuid,p_role text)
returns boolean language plpgsql security definer set search_path='' as $$
declare previous text;
begin
 perform public.studyflow_require_admin();
 if p_target is null or p_target=auth.uid() or p_role is null or p_role not in ('student','teacher') then
  raise exception 'Restricted role change' using errcode='42501';
 end if;
 select p.role into previous from public.profiles p where p.id=p_target for update;
 if not found or previous not in ('student','teacher') then raise exception 'Restricted account' using errcode='42501'; end if;
 if previous=p_role then return false; end if;
 if previous='teacher' and exists(select 1 from public.courses c where c.teacher_id=p_target) then
  raise exception 'Teacher owns courses' using errcode='22023';
 end if;
 update public.profiles set role=p_role where id=p_target;
 insert into public.studyflow_role_audit(actor_id,target_id,old_role,new_role) values(auth.uid(),p_target,previous,p_role);
 insert into public.studyflow_notices(user_id,kind,title,message) values(p_target,'account','帳號角色已更新','請重新登入以更新角色介面。');
 return true;
end;
$$;

revoke all on function public.studyflow_require_admin() from public,anon,authenticated;
revoke all on function public.studyflow_notice_count(),public.studyflow_notice_list(integer),public.studyflow_notice_read(uuid,boolean),
 public.studyflow_support_create(text,text),public.studyflow_support_list(integer),public.studyflow_support_reply(uuid,text,text),
 public.studyflow_announce(text,text,text),public.studyflow_admin_users(integer,text,text),public.studyflow_admin_change_role(uuid,text)
 from public,anon,authenticated;
grant execute on function public.studyflow_notice_count(),public.studyflow_notice_list(integer),public.studyflow_notice_read(uuid,boolean),
 public.studyflow_support_create(text,text),public.studyflow_support_list(integer),public.studyflow_support_reply(uuid,text,text),
 public.studyflow_announce(text,text,text),public.studyflow_admin_users(integer,text,text),public.studyflow_admin_change_role(uuid,text)
 to authenticated;
commit;
