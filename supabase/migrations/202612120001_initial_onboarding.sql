-- Alcovia Onboarding Engine: Initial Schema & RPCs
-- Run in Supabase SQL Editor or via `supabase db push`

create extension if not exists pgcrypto;

-- 1. Global configuration & shared demo clock
create table if not exists public.app_config (
  id text primary key default 'default',
  reminder_interval_hours integer not null default 4,
  quiet_hours_start_ist integer not null default 8,   -- 8:00 AM inclusive
  quiet_hours_end_ist integer not null default 20,    -- 8:00 PM exclusive
  max_reminders integer not null default 6,
  escalation_after_reminders integer not null default 3,
  form_token_ttl_hours integer not null default 72,
  demo_now_override timestamptz,
  updated_at timestamptz not null default now()
);

insert into public.app_config (id)
values ('default')
on conflict (id) do nothing;

-- 2. Customer Relations Officers (CROs)
create table if not exists public.cros (
  id text primary key,
  name text not null,
  email text not null,
  phone text not null
);

insert into public.cros (id, name, email, phone)
values
  ('cro_ananya', 'Ananya Verma', 'ananya.cro@alcovia.example', '+919800000001'),
  ('cro_rohan', 'Rohan Mehta', 'rohan.cro@alcovia.example', '+919800000002')
on conflict (id) do nothing;

-- 3. Onboardings (one active record per enrollment_key)
create table if not exists public.onboardings (
  id uuid primary key default gen_random_uuid(),
  enrollment_key text not null unique,
  source text not null check (source in ('payment_webhook', 'admin_trial')),
  stage text not null check (stage in ('TRIGGERED', 'AWAITING_PARENT_FORM', 'FORM_SUBMITTED', 'ACTIVE', 'ESCALATED')),
  stage_entered_at timestamptz not null default now(),
  is_paused boolean not null default false,
  student_name text not null,
  parent_name text not null,
  parent_email text not null,
  parent_phone text not null,
  student_phone text,
  cro_id text not null references public.cros(id),
  form_token_hash text,
  form_token_expires_at timestamptz,
  reminder_count integer not null default 0,
  needs_attention boolean not null default false,
  attention_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_onboardings_stage on public.onboardings(stage);
create index if not exists idx_onboardings_token_hash on public.onboardings(form_token_hash);

-- 4. Inbound events (event-level deduplication)
create table if not exists public.inbound_events (
  event_key text primary key,
  enrollment_key text not null,
  source text not null,
  payload jsonb not null default '{}'::jsonb,
  onboarding_id uuid references public.onboardings(id) on delete set null,
  created_at timestamptz not null default now()
);

-- 5. Transactional outbox jobs
create table if not exists public.outbox_jobs (
  id uuid primary key default gen_random_uuid(),
  onboarding_id uuid not null references public.onboardings(id) on delete cascade,
  job_type text not null,
  channel text not null check (channel in ('email', 'sms', 'whatsapp', 'internal_cro')),
  recipient text not null,
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'PENDING' check (status in ('PENDING', 'PROCESSING', 'COMPLETED', 'FAILED_EXHAUSTED', 'CANCELLED')),
  due_at timestamptz not null,
  attempts integer not null default 0,
  max_attempts integer not null default 3,
  locked_until timestamptz,
  locked_by text,
  last_error text,
  delivery_key text not null unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_outbox_due on public.outbox_jobs(status, due_at);
create index if not exists idx_outbox_onboarding on public.outbox_jobs(onboarding_id);

-- 6. Delivery receipts (idempotency barrier for mock/real senders)
create table if not exists public.delivery_receipts (
  delivery_key text primary key,
  job_id uuid not null references public.outbox_jobs(id) on delete cascade,
  onboarding_id uuid not null references public.onboardings(id) on delete cascade,
  channel text not null,
  recipient text not null,
  status text not null check (status in ('DELIVERED', 'FAILED')),
  provider_message_id text,
  error_message text,
  attempt_number integer not null,
  delivered_at timestamptz not null default now()
);

-- 7. Notification history (operator-facing audit log)
create table if not exists public.notification_history (
  id uuid primary key default gen_random_uuid(),
  onboarding_id uuid not null references public.onboardings(id) on delete cascade,
  job_id uuid references public.outbox_jobs(id) on delete set null,
  channel text not null,
  recipient text not null,
  message_type text not null,
  status text not null check (status in ('DELIVERED', 'FAILED', 'DEFERRED', 'FALLBACK_QUEUED')),
  detail text,
  created_at timestamptz not null default now()
);

create index if not exists idx_notif_onboarding on public.notification_history(onboarding_id, created_at desc);

-- RPC: Atomically deduplicate event, create/find onboarding, and enqueue initial outbox jobs
create or replace function public.start_onboarding_tx(
  p_event_key text,
  p_enrollment_key text,
  p_source text,
  p_student_name text,
  p_parent_name text,
  p_parent_email text,
  p_parent_phone text,
  p_student_phone text,
  p_cro_id text,
  p_form_token_hash text,
  p_form_token_expires_at timestamptz,
  p_form_link_path text,
  p_now timestamptz,
  p_first_reminder_due_at timestamptz,
  p_payload jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
as $$
declare
  v_existing_event public.inbound_events%rowtype;
  v_onboarding public.onboardings%rowtype;
  v_created boolean := false;
begin
  -- 1. Event-level deduplication
  select * into v_existing_event
  from public.inbound_events
  where event_key = p_event_key;

  if found then
    return jsonb_build_object(
      'deduplicated', true,
      'created', false,
      'onboarding_id', v_existing_event.onboarding_id
    );
  end if;

  -- 2. Enrollment-level convergence (payment & trial share enrollment_key)
  select * into v_onboarding
  from public.onboardings
  where enrollment_key = p_enrollment_key
  for update;

  if not found then
    insert into public.onboardings (
      enrollment_key,
      source,
      stage,
      stage_entered_at,
      student_name,
      parent_name,
      parent_email,
      parent_phone,
      student_phone,
      cro_id,
      form_token_hash,
      form_token_expires_at,
      created_at,
      updated_at
    )
    values (
      p_enrollment_key,
      p_source,
      'AWAITING_PARENT_FORM',
      p_now,
      p_student_name,
      p_parent_name,
      p_parent_email,
      p_parent_phone,
      p_student_phone,
      p_cro_id,
      p_form_token_hash,
      p_form_token_expires_at,
      p_now,
      p_now
    )
    returning * into v_onboarding;

    v_created := true;

    -- 3. Enqueue initial outbox jobs in the same transaction
    insert into public.outbox_jobs (
      onboarding_id, job_type, channel, recipient, payload, due_at, delivery_key, created_at, updated_at
    ) values
      (
        v_onboarding.id,
        'SEND_PARENT_FORM_LINK',
        'email',
        p_parent_email,
        jsonb_build_object('student_name', p_student_name, 'parent_name', p_parent_name, 'form_link_path', p_form_link_path),
        p_now,
        v_onboarding.id || ':SEND_PARENT_FORM_LINK:email:0',
        p_now,
        p_now
      ),
      (
        v_onboarding.id,
        'SEND_PARENT_FORM_LINK',
        'sms',
        p_parent_phone,
        jsonb_build_object('student_name', p_student_name, 'parent_name', p_parent_name, 'form_link_path', p_form_link_path),
        p_now,
        v_onboarding.id || ':SEND_PARENT_FORM_LINK:sms:0',
        p_now,
        p_now
      ),
      (
        v_onboarding.id,
        'NOTIFY_CRO_NEW_ONBOARDING',
        'internal_cro',
        p_cro_id,
        jsonb_build_object('student_name', p_student_name, 'parent_name', p_parent_name, 'source', p_source),
        p_now,
        v_onboarding.id || ':NOTIFY_CRO_NEW_ONBOARDING:internal_cro:0',
        p_now,
        p_now
      ),
      (
        v_onboarding.id,
        'REMIND_PARENT_FORM',
        'email',
        p_parent_email,
        jsonb_build_object('student_name', p_student_name, 'parent_name', p_parent_name, 'form_link_path', p_form_link_path, 'reminder_seq', 1),
        p_first_reminder_due_at,
        v_onboarding.id || ':REMIND_PARENT_FORM:email:1',
        p_now,
        p_now
      ),
      (
        v_onboarding.id,
        'REMIND_CRO_FORM',
        'internal_cro',
        p_cro_id,
        jsonb_build_object('student_name', p_student_name, 'parent_name', p_parent_name, 'reminder_seq', 1),
        p_first_reminder_due_at,
        v_onboarding.id || ':REMIND_CRO_FORM:internal_cro:1',
        p_now,
        p_now
      );
  end if;

  -- 4. Record inbound event
  insert into public.inbound_events (event_key, enrollment_key, source, payload, onboarding_id, created_at)
  values (p_event_key, p_enrollment_key, p_source, p_payload, v_onboarding.id, p_now);

  return jsonb_build_object(
    'deduplicated', false,
    'created', v_created,
    'onboarding_id', v_onboarding.id
  );
end;
$$;

-- RPC: Atomically claim due outbox jobs with a recoverable lease
create or replace function public.claim_outbox_jobs(
  p_worker_id text,
  p_now timestamptz,
  p_limit integer default 10,
  p_lease_seconds integer default 60
)
returns setof public.outbox_jobs
language plpgsql
security definer
as $$
begin
  return query
  with candidate as (
    select id
    from public.outbox_jobs
    where (
      (status = 'PENDING' and due_at <= p_now)
      or (status = 'PROCESSING' and locked_until is not null and locked_until < p_now)
    )
    order by due_at asc, created_at asc
    limit p_limit
    for update skip locked
  )
  update public.outbox_jobs j
  set
    status = 'PROCESSING',
    locked_by = p_worker_id,
    locked_until = p_now + make_interval(secs => p_lease_seconds),
    updated_at = p_now
  from candidate
  where j.id = candidate.id
  returning j.*;
end;
$$;
