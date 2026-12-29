-- How DIPE already works, learned from its own spreadsheet: people pay by the
-- month or by the day, leave money on account, and come mornings or afternoons.

-- An import can be taken back while its clients have not been used yet.
create table imports (
  id integer generated always as identity primary key,
  file_name text not null,
  members integer not null,
  visits integer not null,
  at timestamptz not null default now(),
  by_staff integer not null references staff
);

alter table members
  add column shift text check (shift in ('am', 'pm')),
  -- Pays each time they come. Follows what they buy, so nobody has to keep it up to date.
  add column by_day boolean not null default false,
  add column import_id integer references imports;
create index members_import on members (import_id) where import_id is not null;

-- The plan someone buys when they join. It is offered first to whoever is new, and last to the rest.
alter table plans add column joining boolean not null default false;

-- A single day is not a membership that runs out: it says nothing about tomorrow.
alter table memberships
  add column day_pass boolean generated always as (unit = 'day' and ends_on = starts_on) stored;

-- Each client has one account: what they have paid, less what they have bought.
-- Money that is not for a plan stays in it, so a payment may stand on its own.
alter table payments alter column membership_id drop not null;
create index payments_member on payments (member_id);

-- What moves the account with no money received: something taken from the
-- fridge (negative), or what the old list says they had or owed.
create table adjustments (
  id integer generated always as identity primary key,
  request_id uuid not null unique,
  member_id integer not null references members,
  concept text not null check (length(trim(concept)) > 0),
  amount_cents integer not null check (amount_cents <> 0),
  day date not null,
  at timestamptz not null default now(),
  by_staff integer not null references staff,
  imported boolean not null default false,
  voided_at timestamptz,
  voided_by integer references staff,
  void_reason text,
  check ((voided_at is null) = (void_reason is null)),
  check ((voided_at is null) = (voided_by is null))
);
create index adjustments_member on adjustments (member_id);

-- The old list knows the day of each visit, but not the time or how the client stood.
alter table check_ins
  alter column at drop not null,
  alter column state drop not null,
  drop constraint check_ins_state_check,
  add constraint check_ins_state_check check (state in ('active', 'soon', 'today', 'paid', 'daily', 'expired', 'upcoming', 'none'));

alter table messages
  drop constraint messages_kind_check,
  add constraint messages_kind_check check (kind in ('soon', 'today', 'expired', 'receipt', 'deposit', 'welcome'));

-- The gym's own prices, as of December 2026. They are changed in the admin, under Planes.
insert into plans (name, price_cents, unit, count, joining)
select * from (values
  ('Inscripción y primer mes', 110000, 'month', 1, true),
  ('Mensualidad', 95000, 'month', 1, false),
  ('Pase por día', 10000, 'day', 1, false)
) as p (name, price_cents, unit, count, joining)
where not exists (select 1 from plans);
