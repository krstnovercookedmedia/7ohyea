-- Live chat enhancements: pre-chat capture + agent context.
alter table public.chat_conversations add column if not exists topic   text;  -- what they need help with
alter table public.chat_conversations add column if not exists page    text;  -- page they started chat on
alter table public.chat_conversations add column if not exists context text;  -- cart summary at chat start
