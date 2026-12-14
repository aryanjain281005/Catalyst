-- Questions only the owner can answer, and a record of what our checks refused.
alter table public.sequences add column open_questions jsonb not null default '[]';
alter table public.ai_generations add column rejections jsonb not null default '[]';
alter table public.ai_generations add column caught int not null default 0;
create index on public.ai_generations (business_id, created_at);
