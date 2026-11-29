-- Phase 7: owner KPIs and customers. SECURITY INVOKER: RLS (is_admin) decides what comes back.
-- Only confirmed / ready / picked-up orders count, by pickup date in Cairo.

create or replace function public.admin_kpis(p_from date, p_to date) returns jsonb
language sql stable security invoker set search_path = public as $$
with
bounds as (
  select (p_from::timestamp at time zone 'Africa/Cairo') as a,
         ((p_to + 1)::timestamp at time zone 'Africa/Cairo') as b
),
o as (
  select o.* from orders o, bounds
  where o.status in ('confirmed', 'ready', 'picked_up') and o.pickup_at >= bounds.a and o.pickup_at < bounds.b
),
li as (
  select oi.*, o.phone, o.pickup_at from order_items oi join o on o.id = oi.order_id
),
la as (
  select a.*, li.qty as drink_qty, li.name_snapshot as drink_name
  from order_item_addons a join li on li.id = a.order_item_id
),
lines as (
  select li.id, li.name_snapshot as name, li.menu_item_id, li.qty,
         li.qty * li.price_snapshot as drink_rev,
         li.qty * coalesce(li.unit_cost_snapshot, 0) as drink_cost,
         li.qty * coalesce((select sum(la.price_snapshot) from la where la.order_item_id = li.id), 0) as addon_rev,
         li.qty * coalesce((select sum(coalesce(la.unit_cost_snapshot, 0)) from la where la.order_item_id = li.id), 0) as addon_cost
  from li
),
-- Stock actually used by these orders (net of returns), at the cost when it was taken out.
used as (
  select m.ingredient_id, -sum(m.change) as qty, -sum(m.change * m.unit_cost) as cost
  from stock_movements m join o on o.id = m.order_id
  where m.reason in ('order', 'order_cancelled')
  group by m.ingredient_id
),
mv_period as (
  select m.* from stock_movements m, bounds where m.created_at >= bounds.a and m.created_at < bounds.b
),
days as (
  select d::date as day from generate_series(p_from, p_to, interval '1 day') d
),
totals as (
  select count(*) as orders, coalesce(sum(total), 0) as revenue from o
),
cust as (
  select o.phone,
         (array_agg(o.customer_name order by o.created_at desc))[1] as name,
         count(*) as orders, sum(o.total) as revenue,
         (select min(x.pickup_at) from orders x where x.phone = o.phone and x.status in ('confirmed', 'ready', 'picked_up')) as first_ever
  from o group by o.phone
)
select jsonb_build_object(
  'sales', jsonb_build_object(
    'orders', (select orders from totals),
    'revenue', (select revenue from totals),
    'drinks', coalesce((select sum(qty) from lines), 0),
    'by_day', (
      select coalesce(jsonb_agg(jsonb_build_object('day', d.day, 'revenue', coalesce(x.revenue, 0), 'orders', coalesce(x.orders, 0),
                                                   'cost', coalesce(c.cost, 0)) order by d.day), '[]'::jsonb)
      from days d
      left join (select (pickup_at at time zone 'Africa/Cairo')::date as day, sum(total) as revenue, count(*) as orders from o group by 1) x on x.day = d.day
      left join (select (li.pickup_at at time zone 'Africa/Cairo')::date as day, sum(l.drink_cost + l.addon_cost) as cost
                 from lines l join li on li.id = l.id group by 1) c on c.day = d.day),
    'by_hour', (
      select coalesce(jsonb_agg(jsonb_build_object('hour', h, 'orders', n, 'drinks', dr) order by h), '[]'::jsonb)
      from (select extract(hour from o.pickup_at at time zone 'Africa/Cairo')::int as h, count(*) as n, sum(o.drinks_count) as dr from o group by 1) t)
  ),
  'cost', jsonb_build_object(
    'cogs', coalesce((select sum(drink_cost + addon_cost) from lines), 0),
    'ingredients', coalesce((select sum(u.cost) from used u join ingredients i on i.id = u.ingredient_id where i.kind = 'ingredient'), 0),
    'packaging', coalesce((select sum(u.cost) from used u join ingredients i on i.id = u.ingredient_id where i.kind = 'packaging'), 0),
    'restock_spend', coalesce((select sum(change * unit_cost) from mv_period where reason = 'restock'), 0),
    'waste_cost', coalesce((select -sum(change * unit_cost) from mv_period where reason = 'waste'), 0)
  ),
  'consumption', (
    select coalesce(jsonb_agg(jsonb_build_object('name', i.name, 'unit', i.unit, 'kind', i.kind,
                                                 'qty', coalesce(u.qty, 0), 'cost', coalesce(u.cost, 0),
                                                 'waste_qty', coalesce(w.qty, 0), 'waste_cost', coalesce(w.cost, 0))
                              order by coalesce(u.cost, 0) desc), '[]'::jsonb)
    from ingredients i
    left join used u on u.ingredient_id = i.id
    left join (select ingredient_id, -sum(change) as qty, -sum(change * unit_cost) as cost from mv_period where reason = 'waste' group by 1) w
      on w.ingredient_id = i.id
    where u.qty is not null or w.qty is not null
  ),
  'customers', jsonb_build_object(
    'unique', (select count(*) from cust),
    'new', (select count(*) from cust, bounds where cust.first_ever >= bounds.a),
    'returning', (select count(*) from cust, bounds where cust.first_ever < bounds.a),
    'new_revenue', coalesce((select sum(revenue) from cust, bounds where cust.first_ever >= bounds.a), 0),
    'returning_revenue', coalesce((select sum(revenue) from cust, bounds where cust.first_ever < bounds.a), 0),
    'repeat', (select count(*) from cust where orders >= 2),
    'top', (select coalesce(jsonb_agg(jsonb_build_object('name', name, 'phone', phone, 'orders', orders, 'revenue', revenue)
                                      order by revenue desc), '[]'::jsonb)
            from (select * from cust order by revenue desc limit 10) t)
  ),
  'products', (
    select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name, 'category', m.category, 'status', m.status,
                                                 'qty', coalesce(s.qty, 0), 'revenue', coalesce(s.rev, 0), 'cost', coalesce(s.cost, 0))
                              order by coalesce(s.qty, 0) desc, m.sort_order), '[]'::jsonb)
    from menu_items m
    left join (select menu_item_id, sum(qty) as qty, sum(drink_rev + addon_rev) as rev, sum(drink_cost + addon_cost) as cost
               from lines group by menu_item_id) s on s.menu_item_id = m.id
    where m.status = 'active' or s.qty is not null
  ),
  'addons', (
    select coalesce(jsonb_agg(jsonb_build_object('name', a.name_snapshot, 'drinks', a.n, 'revenue', a.rev,
                                                 'by_drink', a.by_drink) order by a.n desc), '[]'::jsonb)
    from (
      select la.name_snapshot, sum(la.drink_qty) as n, sum(la.drink_qty * la.price_snapshot) as rev,
             (select jsonb_object_agg(d.drink_name, d.n)
              from (select la2.drink_name, sum(la2.drink_qty) as n from la la2 where la2.name_snapshot = la.name_snapshot group by 1) d) as by_drink
      from la group by la.name_snapshot
    ) a
  ),
  'drinks_by_name', (
    select coalesce(jsonb_object_agg(name, qty), '{}'::jsonb) from (select name, sum(qty) as qty from lines group by name) t
  )
);
$$;

-- Every customer (by phone) with lifetime stats from confirmed orders.
create or replace function public.admin_customers() returns jsonb
language sql stable security invoker set search_path = public as $$
  with o as (
    select * from orders where status in ('confirmed', 'ready', 'picked_up')
  ),
  fav as (
    select o.phone, oi.name_snapshot as name, sum(oi.qty) as n,
           row_number() over (partition by o.phone order by sum(oi.qty) desc, oi.name_snapshot) as rk
    from o join order_items oi on oi.order_id = o.id group by o.phone, oi.name_snapshot
  ),
  fav_addon as (
    select o.phone, a.name_snapshot as name, sum(oi.qty) as n,
           row_number() over (partition by o.phone order by sum(oi.qty) desc, a.name_snapshot) as rk
    from o join order_items oi on oi.order_id = o.id join order_item_addons a on a.order_item_id = oi.id
    group by o.phone, a.name_snapshot
  )
  select coalesce(jsonb_agg(c order by c->>'last_order' desc), '[]'::jsonb)
  from (
    select jsonb_build_object(
      'phone', o.phone,
      'name', (array_agg(o.customer_name order by o.created_at desc))[1],
      'orders', count(*),
      'spent', sum(o.total),
      'first_order', min(o.pickup_at),
      'last_order', max(o.pickup_at),
      'favorite', (select f.name from fav f where f.phone = o.phone and f.rk = 1),
      'favorite_addon', (select f.name from fav_addon f where f.phone = o.phone and f.rk = 1)
    ) as c
    from o group by o.phone
  ) t;
$$;

revoke execute on function public.admin_kpis(date, date) from public, anon;
revoke execute on function public.admin_customers() from public, anon;
grant execute on function public.admin_kpis(date, date) to authenticated;
grant execute on function public.admin_customers() to authenticated;
