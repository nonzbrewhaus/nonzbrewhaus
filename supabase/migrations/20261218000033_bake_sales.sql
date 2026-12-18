-- My bakes page: cost per piece (set by the partner), and who bought what with the partner's payout.
-- Payout rule (owner's choice): the coffee + bake deal is split half and half, so the partner's share
-- of an order's deal_discount is half of it.

-- bake_save gains p_cost: what one piece costs to make (stored as the stock item's cost).
drop function public.bake_save(uuid, text, text, numeric, int);
create function public.bake_save(p_id uuid, p_name text, p_description text, p_price numeric, p_sort int, p_cost numeric default null)
returns void
language plpgsql security definer set search_path = public as $$
declare v_name text := btrim(coalesce(p_name, '')); v_id uuid := p_id; v_ing uuid;
begin
  if not (is_bake_partner() or is_admin()) then raise exception 'NOT_ALLOWED'; end if;
  if length(v_name) not between 1 and 80 or length(coalesce(p_description, '')) > 200
     or p_price is null or p_price not between 0 and 10000 or p_sort is null or p_sort not between 0 and 999
     or (p_cost is not null and p_cost not between 0 and 10000) then
    raise exception 'INVALID_INPUT';
  end if;
  if v_id is null then
    insert into menu_items (category, name, description, price, sort_order, status)
    values ('crumbs', v_name, btrim(coalesce(p_description, '')), p_price, p_sort, 'paused')
    returning id into v_id;  -- the trigger makes its stock item
    v_ing := bake_stock_item(v_id);
  else
    v_ing := bake_stock_item(v_id);
    update menu_items set name = v_name, description = btrim(coalesce(p_description, '')), price = p_price, sort_order = p_sort
    where id = v_id and category::text = 'crumbs';
    -- Keep the Inventory name in step, unless another stock item already has that name.
    update ingredients set name = v_name where id = v_ing and not exists (select 1 from ingredients where name = v_name);
  end if;
  if p_cost is not null then update ingredients set avg_unit_cost = p_cost where id = v_ing; end if;
end;
$$;
revoke execute on function public.bake_save(uuid, text, text, numeric, int, numeric) from public, anon;
grant execute on function public.bake_save(uuid, text, text, numeric, int, numeric) to authenticated;

-- Overview: same as before plus cost_each.
drop function public.bakes_overview();
create function public.bakes_overview()
returns table (id uuid, name text, description text, price numeric, status item_status, sort_order int,
               on_hand numeric, available numeric, sold_today bigint, sold_total bigint, cost_each numeric)
language plpgsql stable security definer set search_path = public as $$
begin
  if not (is_bake_partner() or is_admin()) then raise exception 'NOT_ALLOWED'; end if;
  return query
  select m.id, m.name, m.description, m.price, m.status, m.sort_order,
         coalesce(s.on_hand, 0), coalesce(s.available, 0),
         coalesce(sum(x.qty) filter (where (x.pickup_at at time zone 'Africa/Cairo')::date
                                           = (now() at time zone 'Africa/Cairo')::date), 0)::bigint,
         coalesce(sum(x.qty), 0)::bigint,
         coalesce(s.avg_unit_cost, 0)
  from menu_items m
  left join recipes r on r.menu_item_id = m.id and r.is_active
  left join recipe_lines l on l.recipe_id = r.id
  left join inventory_status s on s.id = l.ingredient_id
  left join (select oi.menu_item_id, oi.qty, o.pickup_at
             from order_items oi join orders o on o.id = oi.order_id
             where o.status in ('confirmed', 'ready', 'picked_up')) x on x.menu_item_id = m.id
  where m.category::text = 'crumbs' and m.status <> 'archived'
  group by m.id, s.on_hand, s.available, s.avg_unit_cost
  order by m.sort_order, m.name;
end;
$$;
revoke execute on function public.bakes_overview() from public, anon;
grant execute on function public.bakes_overview() to authenticated;

-- Paid orders with bakes, picked up from p_days days ago onwards: one row per bake line.
-- Customer = first name only. deal_share = the partner's half of that order's coffee + bake deal (per order, repeated per line).
create function public.bake_sales(p_days int default 7)
returns table (order_code text, pickup_at timestamptz, customer text, status text,
               bake text, qty int, price numeric, cost_each numeric, deal_share numeric)
language plpgsql stable security definer set search_path = public as $$
begin
  if not (is_bake_partner() or is_admin()) then raise exception 'NOT_ALLOWED'; end if;
  if p_days is null or p_days not between 0 and 90 then raise exception 'INVALID_INPUT'; end if;
  return query
  select o.code, o.pickup_at, split_part(btrim(o.customer_name), ' ', 1), o.status::text,
         oi.name_snapshot, oi.qty, oi.price_snapshot,
         coalesce((select i.avg_unit_cost from recipes r join recipe_lines l on l.recipe_id = r.id
                   join ingredients i on i.id = l.ingredient_id
                   where r.menu_item_id = oi.menu_item_id and r.is_active limit 1), 0),
         o.deal_discount / 2
  from orders o
  join order_items oi on oi.order_id = o.id
  join menu_items m on m.id = oi.menu_item_id and m.category::text = 'crumbs'
  where o.status in ('confirmed', 'ready', 'picked_up')
    and (o.pickup_at at time zone 'Africa/Cairo')::date >= (now() at time zone 'Africa/Cairo')::date - p_days
  order by o.pickup_at desc, oi.id;
end;
$$;
revoke execute on function public.bake_sales(int) from public, anon;
grant execute on function public.bake_sales(int) to authenticated;
