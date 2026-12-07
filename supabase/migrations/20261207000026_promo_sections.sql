-- Promo codes can be limited to one menu section (coffee / hot / matcha / other); null = all drinks.
-- A section code discounts only that section's drinks (with their add-ons); minimum order still uses the whole order.
alter table promo_codes add column category menu_category;

drop function public.promo_discount(text, text, numeric);
create function public.promo_discount(p_code text, p_phone text, p_total numeric, p_by_category jsonb default null)
returns numeric language plpgsql stable security definer set search_path = public as $$
declare
  p promo_codes%rowtype;
  v_today date;
  v_base numeric;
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
  v_base := case when p.category is null then p_total
                 else coalesce((coalesce(p_by_category, '{}'::jsonb)->>p.category::text)::numeric, 0) end;
  if v_base <= 0 then raise exception 'PROMO_NOT_APPLICABLE'; end if;
  return case p.kind when 'percent' then round(v_base * p.amount / 100) else least(p.amount, v_base) end;
end;
$$;
revoke execute on function public.promo_discount(text, text, numeric, jsonb) from public, anon, authenticated;

-- p_by_category: the basket's totals per section, e.g. {"coffee": 250, "matcha": 165} (preview only).
drop function public.check_promo(text, text, numeric);
create function public.check_promo(p_code text, p_phone text, p_total numeric, p_by_category jsonb default null)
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
  if p_by_category is not null and jsonb_typeof(p_by_category) <> 'object' then return jsonb_build_object('error', 'PROMO_INVALID'); end if;
  return jsonb_build_object('code', upper(btrim(p_code)), 'discount', promo_discount(p_code, v_phone, p_total, p_by_category));
exception when raise_exception or invalid_text_representation then
  select min_order into v_min from promo_codes where code = upper(btrim(coalesce(p_code, '')));
  return jsonb_build_object('error', case when sqlerrm like 'PROMO_%' then sqlerrm else 'PROMO_INVALID' end, 'min_order', v_min);
end;
$$;
revoke execute on function public.check_promo(text, text, numeric, jsonb) from public;
grant execute on function public.check_promo(text, text, numeric, jsonb) to anon, authenticated;

-- create_order: totals per section feed promo_discount (same body as 20261207000025 otherwise).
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
    v_by_cat := v_by_cat || jsonb_build_object(v_item.category::text,
      coalesce((v_by_cat->>v_item.category::text)::numeric, 0) + v_unit * (v_line->>'qty')::int);
  end loop;

  if v_promo is not null then
    perform 1 from promo_codes where code = v_promo for update;  -- one order at a time per code (max uses)
    v_discount := promo_discount(v_promo, v_phone, v_total, v_by_cat);
  end if;

  update orders set total = v_total - v_discount, discount = v_discount, promo_code = v_promo where id = v_order_id;
  return v_code;
exception
  when invalid_text_representation then raise exception 'INVALID_ITEMS';
end;
$$;
