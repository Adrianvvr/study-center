-- ============================================================================
-- Study Center — Esquema relacional para Supabase (Postgres + Auth + RLS)
-- Ejecutar este script una vez en el SQL Editor de tu proyecto Supabase.
-- Es idempotente: puede re-ejecutarse sin romper datos existentes.
-- ============================================================================

-- 1. Perfil de usuario (nombre visible, email y metadatos)
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  display_name text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own" on public.profiles
  for select using (auth.uid() = id);

drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own" on public.profiles
  for insert with check (auth.uid() = id);

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own" on public.profiles
  for update using (auth.uid() = id) with check (auth.uid() = id);

-- Trigger automático: crea la fila en public.profiles al registrarse en Auth
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, display_name)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''), split_part(coalesce(new.email, 'Usuario'), '@', 1))
  )
  on conflict (id) do update
    set email = excluded.email,
        display_name = case
          when excluded.display_name <> '' then excluded.display_name
          else public.profiles.display_name
        end,
        updated_at = now();
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 2. Ajustes por usuario (tema, paleta, disposición, pomodoro, alertas…)
create table if not exists public.user_settings (
  user_id uuid primary key references auth.users (id) on delete cascade,
  settings jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.user_settings enable row level security;

drop policy if exists "user_settings_own" on public.user_settings;
create policy "user_settings_own" on public.user_settings
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- 3. Asignaturas (incluye temario, etapas, simulacros y objetivo de vueltas)
create table if not exists public.subjects (
  user_id uuid not null references auth.users (id) on delete cascade,
  id text not null,
  name text not null,
  color text not null,
  progress integer not null default 0,
  target_vueltas integer not null default 1,
  topics jsonb not null default '[]'::jsonb,
  stages jsonb not null default '[]'::jsonb,
  practice jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

create index if not exists idx_subjects_user on public.subjects (user_id);
alter table public.subjects enable row level security;

drop policy if exists "subjects_own" on public.subjects;
create policy "subjects_own" on public.subjects
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- 4. Notas y apuntes
create table if not exists public.notes (
  user_id uuid not null references auth.users (id) on delete cascade,
  id text not null,
  subject_id text,
  title text not null default '',
  content text not null default '',
  content_html text,
  pinned boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

create index if not exists idx_notes_user_updated on public.notes (user_id, updated_at desc);
alter table public.notes enable row level security;

drop policy if exists "notes_own" on public.notes;
create policy "notes_own" on public.notes
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- 5. Recordatorios y exámenes
create table if not exists public.reminders (
  user_id uuid not null references auth.users (id) on delete cascade,
  id text not null,
  subject_id text,
  title text not null,
  date text,
  time text,
  is_exam boolean not null default false,
  done boolean not null default false,
  grade double precision,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

create index if not exists idx_reminders_user_date on public.reminders (user_id, date);
alter table public.reminders enable row level security;

drop policy if exists "reminders_own" on public.reminders;
create policy "reminders_own" on public.reminders
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- 6. Sesiones de estudio (Pomodoro)
create table if not exists public.study_sessions (
  user_id uuid not null references auth.users (id) on delete cascade,
  id text not null,
  subject_id text,
  date text not null,
  minutes integer not null,
  ended_at timestamptz not null,
  primary key (user_id, id)
);

create index if not exists idx_study_sessions_user_date on public.study_sessions (user_id, date desc);
alter table public.study_sessions enable row level security;

drop policy if exists "study_sessions_own" on public.study_sessions;
create policy "study_sessions_own" on public.study_sessions
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- 7. Agenda diaria (texto y lista de tareas)
create table if not exists public.agenda_days (
  user_id uuid not null references auth.users (id) on delete cascade,
  date text not null,
  text_content text not null default '',
  tasks jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, date)
);

alter table public.agenda_days enable row level security;

drop policy if exists "agenda_days_own" on public.agenda_days;
create policy "agenda_days_own" on public.agenda_days
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- 8. Metadatos de documentos PDF (binarios sincronizados vía Supabase Storage)
create table if not exists public.pdf_documents (
  user_id uuid not null references auth.users (id) on delete cascade,
  id text not null,
  subject_id text not null,
  name text not null,
  local_path text,
  storage_path text,
  size bigint not null default 0,
  pages integer,
  added_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

alter table public.pdf_documents
  add column if not exists storage_path text;

create index if not exists idx_pdf_documents_user_subject on public.pdf_documents (user_id, subject_id);
alter table public.pdf_documents enable row level security;

drop policy if exists "pdf_documents_own" on public.pdf_documents;
create policy "pdf_documents_own" on public.pdf_documents
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- 9. Anotaciones de PDFs (trazos, subrayados, textos e imágenes pegadas)
create table if not exists public.pdf_annotations (
  user_id uuid not null references auth.users (id) on delete cascade,
  doc_id text not null,
  annotations jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, doc_id)
);

alter table public.pdf_annotations enable row level security;

drop policy if exists "pdf_annotations_own" on public.pdf_annotations;
create policy "pdf_annotations_own" on public.pdf_annotations
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- 10. Publicación Realtime (para sincronización en vivo entre dispositivos abiertos)
do $$
begin
  alter publication supabase_realtime add table
    public.profiles,
    public.user_settings,
    public.subjects,
    public.notes,
    public.reminders,
    public.study_sessions,
    public.agenda_days,
    public.pdf_documents,
    public.pdf_annotations;
exception
  when duplicate_object then null;
  when undefined_object then null;
end $$;

-- 11. Bucket privado de Storage para PDFs (máximo 50 MB por archivo)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'study-pdfs',
  'study-pdfs',
  false,
  52428800,
  array['application/pdf']
)
on conflict (id) do update
  set public = false,
      file_size_limit = 52428800,
      allowed_mime_types = array['application/pdf'];

drop policy if exists "study_pdfs_select_own" on storage.objects;
create policy "study_pdfs_select_own" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'study-pdfs'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "study_pdfs_insert_own" on storage.objects;
create policy "study_pdfs_insert_own" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'study-pdfs'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "study_pdfs_update_own" on storage.objects;
create policy "study_pdfs_update_own" on storage.objects
  for update to authenticated
  using (
    bucket_id = 'study-pdfs'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'study-pdfs'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "study_pdfs_delete_own" on storage.objects;
create policy "study_pdfs_delete_own" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'study-pdfs'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
