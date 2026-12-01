-- Track page: find a customer's orders by mobile number (owner's choice: the number alone is enough).
-- Only the last 14 days, newest first, max 10, so old history can't be looked up.
-- Phone rules match create_order: 01xxxxxxxxx, 201xxxxxxxxx or 00201xxxxxxxxx → +201xxxxxxxxx.
create or replace function public.orders_by_phone(p_phone text)
returns table (code text, pickup_at timestamptz, status order_status, drinks int, total numeric)
language plpgsql stable security definer set search_path = public as $$
declare
  v_digits text := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
  v_phone text;
begin
  if v_digits ~ '^0020' then v_digits := substr(v_digits, 3); end if;
  if v_digits ~ '^01[0125][0-9]{8}$' then v_phone := '+2' || v_digits;
  elsif v_digits ~ '^201[0125][0-9]{8}$' then v_phone := '+' || v_digits;
  else return; end if;

  return query
    select o.code, o.pickup_at, o.status, o.drinks_count, o.total
    from orders o
    where o.phone = v_phone and o.created_at > now() - interval '14 days'
    order by o.pickup_at desc
    limit 10;
end;
$$;

revoke execute on function public.orders_by_phone(text) from public;
grant execute on function public.orders_by_phone(text) to anon, authenticated;
