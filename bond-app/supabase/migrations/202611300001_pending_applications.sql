begin;

alter table public.applications enable row level security;
drop policy if exists applications_start_pending on public.applications;
create policy applications_start_pending on public.applications
  as restrictive for insert to public
  with check (status = 'pending');

commit;
