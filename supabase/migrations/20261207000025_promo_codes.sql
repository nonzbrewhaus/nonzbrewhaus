-- Promo codes: % or fixed EGP off the order, each with optional expiry, max total uses,
-- once per customer (phone) and minimum order. Rules live in promo_discount(), used by both
-- create_order (authoritative, row-locked) and check_promo (checkout preview).

create table promo_codes (
  code              text primary key check (code ~ '^[A-Z0-9]{3,20}$'),
  kind              text not null check (kind in ('percent', 'fixed')),
  amount            numeric(10,2) not null check (amount > 0 and (kind <> 'percent' or amount <= 100)),
  active            boolean not null default true,
  expires_on        date,                                   -- last day it works (Cairo), inclusive
  max_uses          int check (max_uses > 0),
  once_per_customer boolean not null default false,
  min_order         numeric(10,2) check (min_order >= 0),
  created_at        timestamptz not null default now()
);
alter table promo_codes enable row level security;
create policy admin_all on promo_codes for all to authenticated using (is_admin()) with check (is_admin());
grant select, insert, update on promo_codes to authenticated;  -- no delete: used codes stay for history

alter table orders
  add column promo_code text references promo_codes(code),
  add column discount numeric(10,2) not null default 0 check (discount >= 0);

-- Discount for p_total (whole EGP) or raises PROMO_INVALID / PROMO_EXPIRED / PROMO_MIN_ORDER /
-- PROMO_USED_UP / PROMO_ALREADY_USED. Uses = orders that still hold their slot (expired/cancelled don't count).
create or replace function public.promo_discount(p_code text, p_phone text, p_total numeric)
returns numeric language plpgsql stable security definer set search_path = public as $$
declare
  p promo_codes%rowtype;
  v_today date;
begin
  select * into p from promo_codes where code = upper(btrim(coalesce(p_code, '')));
  if not found or not p.active then raise exception 'PROMO_INVALID'; end if;
  select (now() at time zone timezone)::date into v_today from settings where id = 1;
  if p.expires_on is not null and v_today > p.expires_on then raise exception 'PROMO_EXPIRED'; end if;
  if p.min_order is not null and p_total < p.min_order then raise exception 'PROMO_MIN_ORDER'; end if;
  if p.max_uses is not null
     and (select count(*) from orders o where o.promo_code = p.code and order_holds_slot(o)) >= p.max_uses then
    raise exception 'PROMO_USED_UP';
  end if;
  if p.once_per_customer and p_phone is not null
     and exists (select 1 from orders o where o.promo_code = p.code and o.phone = p_phone and order_holds_slot(o)) then
    raise exception 'PROMO_ALREADY_USED';
  end if;
  return case p.kind when 'percent' then round(p_total * p.amount / 100) else least(p.amount, p_total) end;
end;
$$;
revoke execute on function public.promo_discount(text, text, numeric) from public, anon, authenticated;

-- Checkout preview: {code, discount} or {error, min_order}. create_order re-checks everything.
create or replace function public.check_promo(p_code text, p_phone text, p_total numeric)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_digits text := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  v_phone  text;
  v_min    numeric;
begin
  if v_digits ~ '^0020' then v_digits := substr(v_digits, 3); end if;
  if v_digits ~ '^01[0125][0-9]{8}$' then v_phone := '+2' || v_digits;
  elsif v_digits ~ '^201[0125][0-9]{8}$' then v_phone := '+' || v_digits; end if;
  if p_total is null or p_total < 0 or p_total > 100000 then return jsonb_build_object('error', 'PROMO_INVALID'); end if;
  return jsonb_build_object('code', upper(btrim(p_code)), 'discount', promo_discount(p_code, v_phone, p_total));
exception when raise_exception then
  select min_order into v_min from promo_codes where code = upper(btrim(coalesce(p_code, '')));
  return jsonb_build_object('error', sqlerrm, 'min_order', v_min);
end;
$$;
revoke execute on function public.check_promo(text, text, numeric) from public;
grant execute on function public.check_promo(text, text, numeric) to anon, authenticated;

-- create_order gains p_promo (optional). Same body as 20261127000016_item_notes, plus the promo block.
drop function public.create_order(text, text, timestamptz, jsonb, text);
create function public.create_order(
  p_name text, p_phone text, p_pickup_at timestamptz, p_items jsonb, p_notes text default '', p_promo text default '')
returns text
language plpgsql security definer set search_path = public as $$
declare
  v_name   text := btrim(coalesce(p_name, ''));
  v_notes  text := btrim(coalesce(p_notes, ''));
  v_digits text := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  v_phone  text;
  v_slot   record;
  v_drinks int;
  v_line   jsonb;
  v_item   menu_items%rowtype;
  v_addon  addons%rowtype;
  v_addon_id text;
  v_order_id uuid;
  v_item_row uuid;
  v_total  numeric := 0;
  v_unit   numeric;
  v_code   text;
  v_bytes  bytea;
  v_hold   int;
  v_sold_out uuid[];
  v_note   text;
  v_promo  text := nullif(upper(btrim(coalesce(p_promo, ''))), '');
  v_discount numeric := 0;
  i int;
begin
  if length(v_name) < 1 or length(v_name) > 80 then raise exception 'INVALID_NAME'; end if;
  if length(v_notes) > 500 then raise exception 'INVALID_NOTES'; end if;

  if v_digits ~ '^0020' then v_digits := substr(v_digits, 3); end if;
  if v_digits ~ '^01[0125][0-9]{8}$' then v_phone := '+2' || v_digits;
  elsif v_digits ~ '^201[0125][0-9]{8}$' then v_phone := '+' || v_digits;
  else raise exception 'INVALID_PHONE'; end if;

  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) not between 1 and 20 then
    raise exception 'INVALID_ITEMS';
  end if;
  select coalesce(sum((l->>'qty')::int), 0) into v_drinks from jsonb_array_elements(p_items) l;
  if v_drinks < 1 or v_drinks > 30 then raise exception 'INVALID_ITEMS'; end if;

  perform pg_advisory_xact_lock(hashtextextended('slot:' || p_pickup_at::text, 0));

  select * into v_slot from slot_availability() a where a.pickup_at = p_pickup_at;
  if not found then raise exception 'SLOT_UNAVAILABLE'; end if;
  if v_slot.orders_left < 1 or v_slot.drinks_left < v_drinks then raise exception 'SLOT_FULL'; end if;

  if (select count(*) from orders o where o.phone = v_phone and o.status = 'pending_payment' and o.expires_at > now()) >= 2 then
    raise exception 'TOO_MANY_PENDING';
  end if;

  select hold_minutes into v_hold from settings where id = 1;
  select coalesce(array_agg(product_id), '{}') into v_sold_out from sold_out_products();

  loop
    v_bytes := extensions.gen_random_bytes(8);
    v_code := '';
    for i in 0..7 loop
      v_code := v_code || substr('ABCDEFGHJKMNPQRSTUVWXYZ23456789', 1 + (get_byte(v_bytes, i) % 31), 1);
    end loop;
    exit when not exists (select 1 from orders where code = v_code);
  end loop;

  insert into orders (code, customer_name, phone, pickup_at, drinks_count, total, notes, expires_at)
  values (v_code, v_name, v_phone, p_pickup_at, v_drinks, 0, v_notes, now() + make_interval(mins => v_hold))
  returning id into v_order_id;

  for v_line in select * from jsonb_array_elements(p_items) loop
    if (v_line->>'qty')::int not between 1 and 10 then raise exception 'INVALID_ITEMS'; end if;
    v_note := btrim(coalesce(v_line->>'note', ''));
    if length(v_note) > 120 then raise exception 'INVALID_NOTES'; end if;

    select * into v_item from menu_items where id = (v_line->>'item_id')::uuid and status = 'active';
    if not found or v_item.id = any(v_sold_out) then raise exception 'ITEM_UNAVAILABLE'; end if;

    insert into order_items (order_id, menu_item_id, name_snapshot, price_snapshot, qty, note)
    values (v_order_id, v_item.id, v_item.name, v_item.price, (v_line->>'qty')::int, v_note)
    returning id into v_item_row;
    v_unit := v_item.price;

    if jsonb_typeof(coalesce(v_line->'addon_ids', '[]'::jsonb)) <> 'array'
       or jsonb_array_length(coalesce(v_line->'addon_ids', '[]'::jsonb)) > 5 then
      raise exception 'INVALID_ITEMS';
    end if;
    for v_addon_id in select distinct jsonb_array_elements_text(coalesce(v_line->'addon_ids', '[]'::jsonb)) loop
      select * into v_addon from addons where id = v_addon_id::uuid and status = 'active';
      if not found or v_addon.id = any(v_sold_out) then raise exception 'ITEM_UNAVAILABLE'; end if;
      insert into order_item_addons (order_item_id, addon_id, name_snapshot, price_snapshot)
      values (v_item_row, v_addon.id, v_addon.name, v_addon.price);
      v_unit := v_unit + v_addon.price;
    end loop;

    v_total := v_total + v_unit * (v_line->>'qty')::int;
  end loop;

  if v_promo is not null then
    perform 1 from promo_codes where code = v_promo for update;  -- one order at a time per code (max uses)
    v_discount := promo_discount(v_promo, v_phone, v_total);
  end if;

  update orders set total = v_total - v_discount, discount = v_discount, promo_code = v_promo where id = v_order_id;
  return v_code;
exception
  when invalid_text_representation then raise exception 'INVALID_ITEMS';
end;
$$;
revoke execute on function public.create_order(text, text, timestamptz, jsonb, text, text) from public;
grant execute on function public.create_order(text, text, timestamptz, jsonb, text, text) to anon, authenticated;

-- Order JSON for the customer page and the admin board: add discount + promo code.
create or replace function public.get_order(p_code text)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'code', o.code,
    'name', o.customer_name,
    'status', case when o.status = 'pending_payment' and o.expires_at <= now() then 'expired' else o.status::text end,
    'pickup_at', o.pickup_at,
    'expires_at', o.expires_at,
    'total', o.total,
    'discount', o.discount,
    'promo_code', o.promo_code,
    'drinks', o.drinks_count,
    'notes', o.notes,
    'has_proof', o.payment_proof_path is not null,
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'name', oi.name_snapshot, 'price', oi.price_snapshot, 'qty', oi.qty, 'note', oi.note,
        'addons', coalesce((select jsonb_agg(jsonb_build_object('name', a.name_snapshot, 'price', a.price_snapshot))
                            from order_item_addons a where a.order_item_id = oi.id), '[]'::jsonb)
      ) order by oi.id)
      from order_items oi where oi.order_id = o.id), '[]'::jsonb)
  )
  from orders o
  where p_code ~ '^[A-HJ-NP-Z2-9]{8}$' and o.code = p_code;
$$;

create or replace function public.admin_order_json(o orders)
returns jsonb language sql stable set search_path = public as $$
  select jsonb_build_object(
    'id', o.id, 'code', o.code, 'name', o.customer_name, 'phone', o.phone,
    'status', o.status, 'pickup_at', o.pickup_at, 'expires_at', o.expires_at,
    'total', o.total, 'discount', o.discount, 'promo_code', o.promo_code,
    'drinks', o.drinks_count, 'notes', o.notes,
    'proof', o.payment_proof_path, 'created_at', o.created_at,
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'name', oi.name_snapshot, 'qty', oi.qty, 'price', oi.price_snapshot, 'note', oi.note,
        'addons', coalesce((select jsonb_agg(a.name_snapshot) from order_item_addons a where a.order_item_id = oi.id), '[]'::jsonb)
      ) order by oi.id)
      from order_items oi where oi.order_id = o.id), '[]'::jsonb));
$$;
