-- 1) In Supabase: Authentication > Users > Add user (the dealer's email and a password).
-- 2) Change the email below to match, then run this.
with d as (insert into dealerships (name) values ('Demo Motors') returning id),
m as (insert into members select u.id, d.id from auth.users u, d where u.email = 'CHANGE@example.com')
insert into cars (dealership_id, year, make, model, aliases)
select d.id, c.year, c.make, c.model, c.aliases from d, (values
  (2020, 'BMW', '320d', array['3 series']),
  (2019, 'Vauxhall', 'Corsa', array[]::text[]),
  (2018, 'Audi', 'A3', array[]::text[])
) as c(year, make, model, aliases);

-- This shows the forwarding address: put your leads domain after the @
select name, inbox_code || '@leads.YOURDOMAIN.co.uk' as forwarding_address from dealerships;
