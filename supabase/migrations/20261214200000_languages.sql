-- Write to customers in English, Hindi or Hinglish. A lead can have their own language.
alter table public.businesses add column language text not null default 'english' check (language in ('english', 'hindi', 'hinglish'));
alter table public.leads add column language text check (language in ('english', 'hindi', 'hinglish'));
