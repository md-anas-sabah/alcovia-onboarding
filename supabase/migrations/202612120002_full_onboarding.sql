-- Alcovia Onboarding Engine: Stages 4-6, Adaptive Questionnaire & Templates

alter table public.onboardings
  add column if not exists parent_form_data jsonb,
  add column if not exists apk_sent_at timestamptz,
  add column if not exists first_login_at timestamptz,
  add column if not exists questionnaire_version_id uuid,
  add column if not exists questionnaire_completed_at timestamptz;

create table if not exists public.questionnaire_versions (
  id uuid primary key default gen_random_uuid(),
  version_number integer not null,
  is_published boolean not null default true,
  questions jsonb not null,
  branching_rules jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.questionnaire_responses (
  onboarding_id uuid primary key references public.onboardings(id) on delete cascade,
  version_id uuid not null references public.questionnaire_versions(id),
  answers jsonb not null default '{}'::jsonb,
  completed_at timestamptz,
  updated_at timestamptz not null default now()
);

create table if not exists public.message_templates (
  key text primary key,
  subject text not null,
  body text not null,
  updated_at timestamptz not null default now()
);

insert into public.message_templates (key, subject, body)
values
  ('SEND_PARENT_FORM_LINK', 'Complete your Alcovia onboarding', 'Hi {{parent_name}}, please complete onboarding for {{student_name}}: {{link}}'),
  ('SEND_APK_LINK', 'Download the Alcovia App', 'Hi, download the Alcovia APK to activate {{student_name}}: https://alcovia.example/app.apk'),
  ('ENGAGEMENT_NUDGE', 'Daily Study Log Reminder', 'Hi {{student_name}}, remember to submit your daily study log in the Alcovia app!')
on conflict (key) do nothing;

insert into public.questionnaire_versions (version_number, is_published, questions, branching_rules)
select
  1,
  true,
  '[
    {"id":"q_grade","text":"Which grade is the student currently in?","type":"single_choice","options":["9th","10th","11th","12th"]},
    {"id":"q_exam_prep","text":"Is the student preparing for a competitive exam (JEE / NEET / SAT)?","type":"single_choice","options":["yes","no"]},
    {"id":"q_exam_target","text":"Which competitive exam are they targeting?","type":"single_choice","options":["JEE","NEET","SAT","Other"]},
    {"id":"q_exam_hours","text":"How many hours per week are dedicated to exam prep?","type":"single_choice","options":["<5","5-10","10+"]},
    {"id":"q_goal","text":"What is the primary goal for this term?","type":"text"}
  ]'::jsonb,
  '[
    {"id":"rule_no_exam","if_question_id":"q_exam_prep","equals_value":"no","hide_question_ids":["q_exam_target","q_exam_hours"]}
  ]'::jsonb
where not exists (select 1 from public.questionnaire_versions);

grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;
