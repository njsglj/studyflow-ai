-- Run once in an empty, dedicated Supabase staging project before the numbered migrations.
begin;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  role text not null default 'student' check (role in ('student', 'teacher', 'admin')),
  avatar_url text,
  created_at timestamptz default now()
);
create table public.courses (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.profiles(id),
  title text not null,
  description text,
  cover_url text,
  is_published boolean not null default false,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);
create table public.enrollments (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  enrolled_at timestamptz default now(),
  unique (course_id, student_id)
);
create table public.videos (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  title text not null,
  video_url text,
  storage_path text,
  duration_seconds integer default 0 check (duration_seconds >= 0),
  sort_order integer default 0,
  created_at timestamptz default now()
);
create table public.transcripts (
  id uuid primary key default gen_random_uuid(),
  video_id uuid not null references public.videos(id) on delete cascade,
  title text,
  content text not null,
  keywords text[] default '{}',
  start_seconds integer not null check (start_seconds >= 0),
  end_seconds integer not null check (end_seconds >= start_seconds),
  created_at timestamptz default now()
);
create table public.qa_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete cascade,
  video_id uuid references public.videos(id) on delete set null,
  question text not null,
  answer text not null,
  citations jsonb not null default '[]',
  created_at timestamptz default now()
);
create table public.learning_progress (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete cascade,
  video_id uuid not null references public.videos(id) on delete cascade,
  watched_seconds integer not null default 0 check (watched_seconds >= 0),
  progress_percent numeric(5,2) default 0 check (progress_percent between 0 and 100),
  is_completed boolean default false,
  updated_at timestamptz default now(),
  unique (student_id, video_id)
);

revoke all on public.profiles, public.courses, public.enrollments, public.videos,
  public.transcripts, public.qa_history, public.learning_progress from public, anon, authenticated;
alter table public.profiles enable row level security;
alter table public.courses enable row level security;
alter table public.enrollments enable row level security;
alter table public.videos enable row level security;
alter table public.transcripts enable row level security;
alter table public.qa_history enable row level security;
alter table public.learning_progress enable row level security;

create function public.get_user_role() returns text
language sql stable security definer set search_path = '' as $$
  select role from public.profiles where id = auth.uid();
$$;

create function public.can_manage_course(p_course_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(public.get_user_role() = 'admin' or (
    public.get_user_role() = 'teacher' and exists (
      select 1 from public.courses where id = p_course_id and teacher_id = auth.uid()
    )
  ), false);
$$;

revoke all on function public.get_user_role(), public.can_manage_course(uuid) from public, anon;
grant execute on function public.get_user_role(), public.can_manage_course(uuid) to authenticated;
grant select on public.profiles, public.courses, public.videos, public.transcripts, public.enrollments to authenticated;
grant insert on public.courses, public.videos to authenticated;

create policy studyflow_profiles_read on public.profiles for select to authenticated
  using (id = auth.uid() or public.get_user_role() = 'admin');
create policy studyflow_courses_read on public.courses for select to authenticated
  using (is_published or public.can_manage_course(id));
create policy studyflow_courses_insert on public.courses for insert to authenticated
  with check (teacher_id = auth.uid() and public.get_user_role() in ('teacher', 'admin'));
create policy studyflow_enrollments_read on public.enrollments for select to authenticated
  using (student_id = auth.uid() or public.can_manage_course(course_id));
create policy studyflow_videos_read on public.videos for select to authenticated
  using (public.can_manage_course(course_id) or exists (
    select 1 from public.courses c join public.enrollments e on e.course_id = c.id
    where c.id = videos.course_id and c.is_published and e.student_id = auth.uid()
  ));
create policy studyflow_videos_insert on public.videos for insert to authenticated
  with check (public.can_manage_course(course_id));
create policy studyflow_transcripts_read on public.transcripts for select to authenticated
  using (exists (select 1 from public.videos v where v.id = transcripts.video_id));

create function public.studyflow_create_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, full_name) values (
    new.id, coalesce(nullif(new.raw_user_meta_data->>'full_name', ''), split_part(new.email, '@', 1), 'Student')
  );
  return new;
end;
$$;

revoke all on function public.studyflow_create_profile() from public, anon, authenticated;
create trigger studyflow_auth_profile after insert on auth.users
  for each row execute function public.studyflow_create_profile();

commit;
