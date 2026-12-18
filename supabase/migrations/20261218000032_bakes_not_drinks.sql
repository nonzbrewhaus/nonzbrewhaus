-- Bakes no longer count as drinks: a slot's drink limit only counts drinks (an order still takes one order place).
-- Plus bakes_left() so the basket can't hold more pieces than are left.
alter table orders drop constraint orders_drinks_count_check;
alter table orders add constraint orders_drinks_count_check check (drinks_count >= 0);

-- Upcoming orders: take bakes out of their drink count so slots free up.
update orders o set drinks_count = (
  select coalesce(sum(oi.qty), 0) from order_items oi join menu_items m on m.id = oi.menu_item_id
  where oi.order_id = o.id and m.category::text <> 'crumbs')
where o.pickup_at >= now() and exists (
  select 1 from order_items oi join menu_items m on m.id = oi.menu_item_id where oi.order_id = o.id and m.category::text = 'crumbs');

-- Pieces left per active bake (unpaid orders already count as taken). Public: it's what the menu shows anyway.
create or replace function public.bakes_left()
returns table (item_id uuid, pieces_left int)
language sql stable security definer set search_path = public as $$
  select m.id, greatest(floor(min(s.available / n.qty)), 0)::int
  from menu_items m
  join recipes r on r.menu_item_id = m.id and r.is_active
  cross join lateral recipe_needs(r.id) n
  join inventory_status s on s.id = n.ingredient_id and s.track_stock
  where m.category::text = 'crumbs' and m.status = 'active'
  group by m.id;
$$;
revoke execute on function public.bakes_left() from public;
grant execute on function public.bakes_left() to anon, authenticated;

-- create_order: same as 20261214000031, but drinks_count / slot limit count drinks only.
create or replace function public.create_order(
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
  v_pieces int;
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
  v_by_cat jsonb := '{}';  -- line totals per menu section, for section-only promo codes
  v_deal_pct int;
  v_deal numeric := 0;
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
  select coalesce(sum((l->>'qty')::int), 0) into v_pieces from jsonb_array_elements(p_items) l;
  if v_pieces < 1 or v_pieces > 30 then raise exception 'INVALID_ITEMS'; end if;
  -- Bakes don't take drink capacity: only drinks count toward a slot's drink limit.
  select coalesce(sum((l->>'qty')::int), 0) into v_drinks
  from jsonb_array_elements(p_items) l join menu_items m on m.id::text = l->>'item_id'
  where m.category::text <> 'crumbs';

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
    v_by_cat := v_by_cat || jsonb_build_object(v_item.category::text,
      coalesce((v_by_cat->>v_item.category::text)::numeric, 0) + v_unit * (v_line->>'qty')::int);
  end loop;

  -- Oh Crumbs items are counted pieces: refuse an order that would need more than is left.
  -- This order is already pending, so inventory_status counts it as reserved: going below 0 = not enough.
  if exists (select 1 from order_items oi join menu_items m on m.id = oi.menu_item_id
             where oi.order_id = v_order_id and m.category::text = 'crumbs') then
    perform pg_advisory_xact_lock(hashtextextended('crumbs-stock', 0));  -- two orders for the last piece: one waits
    if exists (
      select 1 from order_items oi
      join menu_items m on m.id = oi.menu_item_id and m.category::text = 'crumbs'
      join recipes r on r.menu_item_id = m.id and r.is_active
      cross join lateral recipe_needs(r.id) n
      join inventory_status s on s.id = n.ingredient_id
      where oi.order_id = v_order_id and s.track_stock and s.available < 0
    ) then raise exception 'NOT_ENOUGH_STOCK'; end if;
  end if;

  if v_promo is not null then
    perform 1 from promo_codes where code = v_promo for update;  -- one order at a time per code (max uses)
    v_discount := promo_discount(v_promo, v_phone, v_total, v_by_cat);
  end if;

  -- Coffee + bake deal: every coffee (Coffee or Hot, with its add-ons) paired with a bake gets x% off the pair.
  -- Cheapest coffees pair with cheapest bakes. Same rule as bakeDealDiscount() in src/lib/booking.ts.
  select bake_deal_pct into v_deal_pct from settings where id = 1;
  if v_deal_pct > 0 then
    with u as (
      select m.category::text as c,
             oi.price_snapshot + coalesce((select sum(a.price_snapshot) from order_item_addons a where a.order_item_id = oi.id), 0) as p
      from order_items oi join menu_items m on m.id = oi.menu_item_id cross join generate_series(1, oi.qty)
      where oi.order_id = v_order_id
    ),
    cof as (select p, row_number() over (order by p) as n from u where c in ('coffee', 'hot')),
    bak as (select p, row_number() over (order by p) as n from u where c = 'crumbs')
    select round(coalesce(sum(cof.p + bak.p), 0) * v_deal_pct / 100) into v_deal from cof join bak using (n);
  end if;

  update orders set total = greatest(v_total - v_discount - v_deal, 0), discount = v_discount, deal_discount = v_deal, promo_code = v_promo
  where id = v_order_id;
  return v_code;
exception
  when invalid_text_representation then raise exception 'INVALID_ITEMS';
end;
$$;
