-- Night cut-off: from 23:00 (Cairo), pickups before 10:30 the next morning can't be booked.
-- The owner can reopen those early slots for one morning from the admin Today board (early_open_on).
-- slot_availability feeds both the /time page and create_order, so this one filter covers both.
alter table settings add column early_open_on date;

create or replace function public.slot_availability()
returns table (pickup_at timestamptz, day date, shift shift_kind, start_time time, end_time time,
               orders_left int, drinks_left int, max_orders int, max_drinks int)
language sql stable security definer set search_path = public as $$
  with cfg as (
    select timezone as tz, booking_days_ahead, early_open_on,
           (now() at time zone timezone)::date as today,
           (now() at time zone timezone) as local_now
    from settings where id = 1
  ),
  days as (
    select (cfg.today + i) as day from cfg, generate_series(0, cfg.booking_days_ahead) i
    where (cfg.today + i) not in (select date from blocked_dates)
  ),
  slots as (
    select d.day, r.shift, r.max_orders_per_slot, r.max_drinks_per_slot, r.slot_minutes,
           gs.ts as local_start,
           gs.ts at time zone (select tz from cfg) as pickup_at
    from days d
    join schedule_rules r on r.weekday = extract(dow from d.day)::int and r.is_open
    cross join lateral generate_series(
      d.day + r.open_time,
      d.day + r.close_time - make_interval(mins => r.slot_minutes),
      make_interval(mins => r.slot_minutes)) gs(ts)
  ),
  used as (
    select o.pickup_at, count(*)::int as n_orders, sum(o.drinks_count)::int as n_drinks
    from orders o where order_holds_slot(o) group by o.pickup_at
  )
  select s.pickup_at, s.day, s.shift, s.local_start::time,
         (s.local_start + make_interval(mins => s.slot_minutes))::time,
         greatest(s.max_orders_per_slot - coalesce(u.n_orders, 0), 0),
         greatest(s.max_drinks_per_slot - coalesce(u.n_drinks, 0), 0),
         s.max_orders_per_slot, s.max_drinks_per_slot
  from slots s cross join cfg left join used u on u.pickup_at = s.pickup_at
  -- Bookable until 10 minutes before the slot ends.
  where s.pickup_at + make_interval(mins => s.slot_minutes) > now() + interval '10 minutes'
    -- Night cut-off (mirrored in src/lib/cairo.ts cutoffMorning).
    and not (s.local_start < s.day + time '10:30'
             and cfg.local_now >= (s.day - 1) + time '23:00'
             and cfg.early_open_on is distinct from s.day)
  order by s.pickup_at;
$$;
