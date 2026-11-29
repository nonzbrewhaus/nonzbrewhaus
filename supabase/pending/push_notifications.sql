-- Phone notifications for the owner: new orders and receipts to review.
-- The database posts {title, body, url, subscriptions} to the website's /api/push-hook, which signs and
-- sends the Web Push messages. The shared secret lives in Supabase Vault as 'push_hook_secret'
-- (and in Vercel as PUSH_HOOK_SECRET); it is never stored in this repo.

create table push_subscriptions (
  id         uuid primary key default gen_random_uuid(),
  endpoint   text not null unique check (endpoint ~ '^https://'),
  p256dh     text not null,
  auth       text not null,
  user_agent text not null default '',
  created_at timestamptz not null default now()
);
alter table push_subscriptions enable row level security;
create policy admin_all on push_subscriptions for all to authenticated using (is_admin()) with check (is_admin());
grant select, insert, update, delete on push_subscriptions to authenticated;

create or replace function public.push_notify(p_title text, p_body text, p_url text, p_tag text) returns void
language plpgsql security definer set search_path = public as $$
declare v_secret text; v_subs jsonb;
begin
  select coalesce(jsonb_agg(jsonb_build_object('endpoint', endpoint, 'p256dh', p256dh, 'auth', auth)), '[]'::jsonb)
    into v_subs from push_subscriptions;
  if v_subs = '[]'::jsonb then return; end if;
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'push_hook_secret';
  if v_secret is null then return; end if;
  perform net.http_post(
    url := 'https://nonzbrewhaus-6fz7.vercel.app/api/push-hook',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-hook-secret', v_secret),
    body := jsonb_build_object('title', p_title, 'body', p_body, 'url', p_url, 'tag', p_tag, 'subscriptions', v_subs),
    timeout_milliseconds := 10000);
end;
$$;
revoke execute on function public.push_notify(text, text, text, text) from public, anon, authenticated;

create or replace function public.on_order_push() returns trigger
language plpgsql security definer set search_path = public as $$
declare o orders; v_when text; v_total text;
begin
  -- Re-read the row: the new-order trigger is deferred to commit, after create_order has set the total.
  select * into o from orders where id = new.id;
  if o.id is null then return null; end if;
  v_when  := to_char(o.pickup_at at time zone 'Africa/Cairo', 'Dy DD Mon, FMHH12:MI AM');
  v_total := case when o.total = trunc(o.total) then trunc(o.total)::text else o.total::text end;

  if tg_op = 'INSERT' then
    perform push_notify(
      '🛎 New order #' || o.code,
      o.customer_name || ' · ' || o.drinks_count || case when o.drinks_count = 1 then ' drink' else ' drinks' end
        || ' · ' || v_total || ' EGP · ' || v_when || ' · waiting for payment',
      '/admin/search?q=' || o.code, 'order-' || o.code);
  elsif new.status = 'payment_submitted' and old.status is distinct from 'payment_submitted' then
    perform push_notify(
      '💳 Receipt to check #' || o.code,
      o.customer_name || ' sent ' || v_total || ' EGP · pickup ' || v_when || ' · tap to review',
      '/admin/payments', 'order-' || o.code);
  end if;
  return null;
end;
$$;
revoke execute on function public.on_order_push() from public, anon, authenticated;

create constraint trigger orders_push_new after insert on orders
  deferrable initially deferred for each row execute function public.on_order_push();
create trigger orders_push_receipt after update of status on orders
  for each row execute function public.on_order_push();

-- The website reports phones that unsubscribed (push service says 404/410) so they're removed.
create or replace function public.push_prune(p_secret text, p_endpoints text[]) returns int
language plpgsql security definer set search_path = public as $$
declare v_secret text; v_n int;
begin
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'push_hook_secret';
  if v_secret is null or p_secret is distinct from v_secret then raise exception 'NOT_ALLOWED'; end if;
  delete from push_subscriptions where endpoint = any(p_endpoints);
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;
revoke execute on function public.push_prune(text, text[]) from public;
grant execute on function public.push_prune(text, text[]) to anon, authenticated;
