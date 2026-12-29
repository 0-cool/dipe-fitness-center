-- DIPE Fitness Center, phase 2: people, plans, memberships, money and visits.
-- Money is whole centavos. Days are calendar days in Santo Domingo, worked out by the app.

create table staff (
  id integer generated always as identity primary key,
  name text not null check (length(trim(name)) > 0),
  username text not null unique check (username ~ '^[a-z0-9._-]{3,30}$'),
  password_hash text not null,
  role text not null check (role in ('owner', 'desk')),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  last_login_at timestamptz
);

-- Only a hash of each session's key is kept, so a copy of this table opens nothing.
create table sessions (
  key_hash text primary key,
  staff_id integer not null references staff on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index sessions_staff on sessions (staff_id);

create table login_attempts (
  id bigint generated always as identity primary key,
  username text not null,
  ip text not null,
  at timestamptz not null default now()
);
create index login_attempts_at on login_attempts (at);

create table plans (
  id integer generated always as identity primary key,
  name text not null check (length(trim(name)) > 0),
  price_cents integer not null check (price_cents >= 0),
  unit text not null check (unit in ('day', 'week', 'month')),
  count integer not null check (count between 1 and 366),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index plans_name on plans (lower(name)) where active;

-- Member numbers start at 1001: short enough to say at the desk.
create table members (
  id integer generated always as identity (start with 1001) primary key,
  name text not null check (length(trim(name)) > 1),
  phone text check (phone ~ '^[0-9]{8,15}$'),
  whatsapp_ok_at timestamptz,
  birthday date,
  emergency_contact text,
  notes text,
  search text generated always as (translate(lower(name), 'áéíóúüñÁÉÍÓÚÜÑ', 'aeiouunaeiouun')) stored,
  created_at timestamptz not null default now(),
  created_by integer references staff,
  archived_at timestamptz
);
create index members_phone on members (phone);

-- What was sold, as it was sold: later changes to a plan do not rewrite history.
create table memberships (
  id integer generated always as identity primary key,
  request_id uuid not null unique,
  member_id integer not null references members,
  plan_id integer not null references plans,
  plan_name text not null,
  price_cents integer not null check (price_cents >= 0),
  unit text not null check (unit in ('day', 'week', 'month')),
  starts_on date not null,
  ends_on date not null,
  anchor_day integer not null check (anchor_day between 1 and 31),
  -- Brought over from the list the gym kept before: paid for elsewhere, so it has no price here.
  imported boolean not null default false,
  created_at timestamptz not null default now(),
  created_by integer not null references staff,
  cancelled_at timestamptz,
  cancelled_by integer references staff,
  cancel_reason text,
  check (ends_on >= starts_on),
  check ((cancelled_at is null) = (cancel_reason is null))
);
create index memberships_member on memberships (member_id, ends_on) where cancelled_at is null;
create index memberships_ends_on on memberships (ends_on) where cancelled_at is null;

create table payments (
  id integer generated always as identity primary key,
  request_id uuid not null unique,
  member_id integer not null references members,
  membership_id integer not null references memberships,
  amount_cents integer not null check (amount_cents > 0),
  method text not null check (method in ('cash', 'transfer', 'card')),
  reference text,
  day date not null,
  paid_at timestamptz not null default now(),
  received_by integer not null references staff,
  voided_at timestamptz,
  voided_by integer references staff,
  void_reason text,
  check ((voided_at is null) = (void_reason is null)),
  check ((voided_at is null) = (voided_by is null))
);
create index payments_day on payments (day);
create index payments_membership on payments (membership_id);

create table check_ins (
  id bigint generated always as identity primary key,
  member_id integer not null references members,
  day date not null,
  at timestamptz not null default now(),
  by_staff integer not null references staff,
  -- How the member stood on entering, so letting someone in unpaid leaves a trace.
  state text not null check (state in ('active', 'soon', 'today', 'expired', 'upcoming', 'none'))
);
create index check_ins_day on check_ins (day, at);
create index check_ins_member on check_ins (member_id, day);

create table messages (
  id bigint generated always as identity primary key,
  member_id integer not null references members,
  membership_id integer references memberships,
  kind text not null check (kind in ('soon', 'today', 'expired', 'receipt', 'welcome')),
  body text not null,
  at timestamptz not null default now(),
  by_staff integer not null references staff
);
create index messages_member on messages (member_id, at);

create table settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by integer references staff
);

-- Who did what that others may need to explain later.
create table activity (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  staff_id integer not null references staff,
  member_id integer references members,
  action text not null,
  detail text not null
);
create index activity_at on activity (at);

-- Payments are never edited or deleted, only voided, whoever is asking.
create function payments_are_permanent() returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Payments cannot be deleted. Void them instead.';
  end if;
  if (new.id, new.request_id, new.member_id, new.membership_id, new.amount_cents, new.method, new.day, new.paid_at, new.received_by)
     is distinct from
     (old.id, old.request_id, old.member_id, old.membership_id, old.amount_cents, old.method, old.day, old.paid_at, old.received_by)
     or old.voided_at is not null then
    raise exception 'Payments cannot be changed. Void them instead.';
  end if;
  return new;
end
$$;
create trigger payments_are_permanent before update or delete on payments
  for each row execute function payments_are_permanent();
