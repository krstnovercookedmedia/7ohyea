-- Assign chat conversations to a team member.
alter table public.chat_conversations add column if not exists assigned_to text;
