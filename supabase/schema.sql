-- Moto Run leads inbox. Paste into the Supabase SQL Editor and run once.
create table dealerships (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  inbox_code text not null unique default substr(md5(gen_random_uuid()::text), 1, 12)
);
create table members (
  user_id uuid not null references auth.users(id) on delete cascade,
  dealership_id uuid not null references dealerships(id) on delete cascade,
  primary key (user_id, dealership_id)
);
create table cars (
  id uuid primary key default gen_random_uuid(),
  dealership_id uuid not null references dealerships(id) on delete cascade,
  year int not null,
  make text not null,
  model text not null,
  aliases text[] not null default '{}',   -- other names buyers use, e.g. '3 series'
  status text not null default 'available',
  unique (id, dealership_id)
);
create table leads (
  id uuid primary key default gen_random_uuid(),
  dealership_id uuid not null references dealerships(id) on delete cascade,
  kind text not null check (kind in ('email','paste','call')),
  source text not null,
  buyer_name text, buyer_email text, buyer_phone text,
  message text not null default '',
  car_id uuid,
  status text not null check (status in ('new','needs_checking','done')),
  check_reasons text[] not null default '{}',
  original jsonb,                          -- the email or text exactly as received
  external_id text,                        -- stops the same email being saved twice
  created_at timestamptz not null default now(),
  unique (dealership_id, external_id),
  -- a lead can only point at a car owned by the same dealership
  foreign key (car_id, dealership_id) references cars (id, dealership_id)
);

alter table dealerships enable row level security;
alter table members enable row level security;
alter table cars enable row level security;
alter table leads enable row level security;

create policy own_membership on members for select to authenticated
  using (user_id = auth.uid());
create policy own_dealership on dealerships for select to authenticated
  using (id in (select dealership_id from members where user_id = auth.uid()));
create policy own_cars on cars for select to authenticated
  using (dealership_id in (select dealership_id from members where user_id = auth.uid()));
create policy read_leads on leads for select to authenticated
  using (dealership_id in (select dealership_id from members where user_id = auth.uid()));
create policy add_leads on leads for insert to authenticated
  with check (kind in ('paste','call') and
    dealership_id in (select dealership_id from members where user_id = auth.uid()));
create policy update_leads on leads for update to authenticated
  using (dealership_id in (select dealership_id from members where user_id = auth.uid()))
  with check (dealership_id in (select dealership_id from members where user_id = auth.uid()));

revoke all on dealerships, members, cars, leads from anon, authenticated;
grant select on dealerships, members, cars, leads to authenticated;
grant insert on leads to authenticated;
grant update (car_id, status, buyer_name, buyer_email, buyer_phone, check_reasons) on leads to authenticated;
grant all on dealerships, members, cars, leads to service_role;
