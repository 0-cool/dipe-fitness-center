-- What DIPE sells besides training: drinks at a fixed price, and clothes whose
-- price changes with each piece. It keeps no stock, only what was sold.

create table products (
  id integer generated always as identity primary key,
  name text not null check (length(trim(name)) > 0),
  price_cents integer not null check (price_cents > 0),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index products_name on products (lower(name)) where active;

-- One sale, with everything someone took at once. It was either paid on the spot
-- or left on a client's account, where the adjustment with the same request_id
-- takes it off.
create table sales (
  id integer generated always as identity primary key,
  request_id uuid not null unique,
  concept text not null check (length(trim(concept)) > 0),
  total_cents integer not null check (total_cents > 0),
  method text check (method in ('cash', 'transfer', 'card')),
  member_id integer references members,
  day date not null,
  sold_at timestamptz not null default now(),
  sold_by integer not null references staff,
  voided_at timestamptz,
  voided_by integer references staff,
  void_reason text,
  check ((method is null) = (member_id is not null)),
  check ((voided_at is null) = (void_reason is null)),
  check ((voided_at is null) = (voided_by is null))
);
create index sales_day on sales (day);
create index sales_member on sales (member_id) where member_id is not null;

-- Each thing in a sale, as it was sold: later changes to a product do not rewrite
-- history. With no product, someone wrote down what it was and what it cost.
create table sale_items (
  id integer generated always as identity primary key,
  sale_id integer not null references sales,
  product_id integer references products,
  name text not null check (length(trim(name)) > 0),
  quantity integer not null check (quantity between 1 and 99),
  price_cents integer not null check (price_cents > 0)
);
create index sale_items_sale on sale_items (sale_id);

-- Like payments, sales are never edited or deleted, only voided, whoever is asking.
create function sales_are_permanent() returns trigger language plpgsql as $$
begin
  if tg_table_name = 'sales' and tg_op = 'UPDATE' then
    if old.voided_at is null
       and (new.id, new.request_id, new.concept, new.total_cents, new.method, new.member_id, new.day, new.sold_at, new.sold_by)
       is not distinct from
       (old.id, old.request_id, old.concept, old.total_cents, old.method, old.member_id, old.day, old.sold_at, old.sold_by) then
      return new;
    end if;
  end if;
  raise exception 'Sales cannot be changed or deleted. Void them instead.';
end
$$;
create trigger sales_are_permanent before update or delete on sales
  for each row execute function sales_are_permanent();
create trigger sale_items_are_permanent before update or delete on sale_items
  for each row execute function sales_are_permanent();

-- Everything the till has received, whether it came from a client or from the counter.
create view takings as
  select 'payment' as kind, p.id, p.member_id, s.plan_name as concept, p.amount_cents, p.method, p.reference,
    p.day, p.paid_at as at, p.received_by, p.voided_at, p.voided_by, p.void_reason
  from payments p left join memberships s on s.id = p.membership_id
  union all
  select 'sale', id, null, concept, total_cents, method, null, day, sold_at, sold_by, voided_at, voided_by, void_reason
  from sales where method is not null;
