-- Bake partners (Oh Crumbs): people who manage only the "Bakes by Oh Crumbs" section from /bakes.
-- They get no table access at all: everything goes through the functions below, which only touch
-- menu items in the 'crumbs' section and their own stock items. The owner (is_admin) can use them too.
create table bake_partners (
  email text primary key check (email = lower(email))
);
alter table bake_partners enable row level security;  -- no policies: read only through is_bake_partner()

create or replace function public.is_bake_partner() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from bake_partners where email = lower(coalesce(auth.jwt() ->> 'email', '')));
$$;
revoke execute on function public.is_bake_partner() from public, anon;
grant execute on function public.is_bake_partner() to authenticated;

-- The stock item behind a bake (made by on_crumbs_item_created); errors unless the caller may manage bakes.
create or replace function public.bake_stock_item(p_bake uuid) returns uuid
language plpgsql stable security definer set search_path = public as $$
declare v_ing uuid;
begin
  if not (is_bake_partner() or is_admin()) then raise exception 'NOT_ALLOWED'; end if;
  select l.ingredient_id into v_ing
  from menu_items m
  join recipes r on r.menu_item_id = m.id and r.is_active
  join recipe_lines l on l.recipe_id = r.id
  where m.id = p_bake and m.category::text = 'crumbs'
  limit 1;
  if v_ing is null then raise exception 'NOT_FOUND'; end if;
  return v_ing;
end;
$$;
revoke execute on function public.bake_stock_item(uuid) from public, anon, authenticated;

create or replace function public.bakes_overview()
returns table (id uuid, name text, description text, price numeric, status item_status, sort_order int,
               on_hand numeric, available numeric, sold_today bigint, sold_total bigint)
language plpgsql stable security definer set search_path = public as $$
begin
  if not (is_bake_partner() or is_admin()) then raise exception 'NOT_ALLOWED'; end if;
  return query
  select m.id, m.name, m.description, m.price, m.status, m.sort_order,
         coalesce(s.on_hand, 0), coalesce(s.available, 0),
         coalesce(sum(x.qty) filter (where (x.pickup_at at time zone 'Africa/Cairo')::date
                                           = (now() at time zone 'Africa/Cairo')::date), 0)::bigint,
         coalesce(sum(x.qty), 0)::bigint
  from menu_items m
  left join recipes r on r.menu_item_id = m.id and r.is_active
  left join recipe_lines l on l.recipe_id = r.id
  left join inventory_status s on s.id = l.ingredient_id
  left join (select oi.menu_item_id, oi.qty, o.pickup_at
             from order_items oi join orders o on o.id = oi.order_id
             where o.status in ('confirmed', 'ready', 'picked_up')) x on x.menu_item_id = m.id
  where m.category::text = 'crumbs' and m.status <> 'archived'
  group by m.id, s.on_hand, s.available
  order by m.sort_order, m.name;
end;
$$;
revoke execute on function public.bakes_overview() from public, anon;
grant execute on function public.bakes_overview() to authenticated;

-- Add (p_id null) or edit a bake. New bakes start Paused with 0 pieces (the trigger makes their stock item).
create or replace function public.bake_save(p_id uuid, p_name text, p_description text, p_price numeric, p_sort int)
returns void
language plpgsql security definer set search_path = public as $$
declare v_name text := btrim(coalesce(p_name, '')); v_ing uuid;
begin
  if not (is_bake_partner() or is_admin()) then raise exception 'NOT_ALLOWED'; end if;
  if length(v_name) not between 1 and 80 or length(coalesce(p_description, '')) > 200
     or p_price is null or p_price not between 0 and 10000 or p_sort is null or p_sort not between 0 and 999 then
    raise exception 'INVALID_INPUT';
  end if;
  if p_id is null then
    insert into menu_items (category, name, description, price, sort_order, status)
    values ('crumbs', v_name, btrim(coalesce(p_description, '')), p_price, p_sort, 'paused');
    return;
  end if;
  v_ing := bake_stock_item(p_id);
  update menu_items set name = v_name, description = btrim(coalesce(p_description, '')), price = p_price, sort_order = p_sort
  where id = p_id and category::text = 'crumbs';
  -- Keep the Inventory name in step, unless another stock item already has that name.
  update ingredients set name = v_name where id = v_ing and not exists (select 1 from ingredients where name = v_name);
end;
$$;
revoke execute on function public.bake_save(uuid, text, text, numeric, int) from public, anon;
grant execute on function public.bake_save(uuid, text, text, numeric, int) to authenticated;

-- On the menu / off the menu / removed.
create or replace function public.bake_set_status(p_id uuid, p_status text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform bake_stock_item(p_id);  -- checks access and that it's a bake
  if p_status not in ('active', 'paused', 'archived') then raise exception 'INVALID_INPUT'; end if;
  update menu_items set status = p_status::item_status where id = p_id;
end;
$$;
revoke execute on function public.bake_set_status(uuid, text) from public, anon;
grant execute on function public.bake_set_status(uuid, text) to authenticated;

-- 'add': baked more pieces. 'set': counted exactly this many (on hand, including ones in unpaid orders).
create or replace function public.bake_stock(p_id uuid, p_mode text, p_qty numeric) returns void
language plpgsql security definer set search_path = public as $$
declare v_ing uuid := bake_stock_item(p_id); v_on numeric; v_cost numeric;
begin
  if p_mode not in ('add', 'set') or p_qty is null or p_qty <> trunc(p_qty) or p_qty < 0 or p_qty > 1000
     or (p_mode = 'add' and p_qty = 0) then
    raise exception 'INVALID_INPUT';
  end if;
  select coalesce(sum(change), 0) into v_on from stock_movements where ingredient_id = v_ing;
  select avg_unit_cost into v_cost from ingredients where id = v_ing;
  if p_mode = 'add' then
    insert into stock_movements (ingredient_id, change, unit_cost, reason, note)
    values (v_ing, p_qty, v_cost, 'restock', 'Baked more (My bakes page)');
  elsif p_qty <> v_on then
    insert into stock_movements (ingredient_id, change, unit_cost, reason, note)
    values (v_ing, p_qty - v_on, v_cost, 'recount', 'Counted (My bakes page)');
  end if;
end;
$$;
revoke execute on function public.bake_stock(uuid, text, numeric) from public, anon;
grant execute on function public.bake_stock(uuid, text, numeric) to authenticated;
