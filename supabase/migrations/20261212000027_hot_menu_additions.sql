-- Menu design update (12 Dec): Hot section renamed without the "Hot" prefix, four new hot drinks, and Karak.
-- Everything here stays paused + hidden (the owner switches the hot menu on). Karak has no recipe yet, so the
-- admin won't let it go live until one is added.
update menu_items set name = 'Spanish Latte'        where name = 'Hot Spanish Latte';
update menu_items set name = 'Latte'                where name = 'Hot Latte';
update menu_items set name = 'Salted Caramel Latte' where name = 'Hot Salted Caramel Latte';

do $$
declare
  v_item uuid; v_r uuid; d record; l record;
begin
  for d in select * from (values
      ('Pumpkin Spice Latte',    145, 24, '[["Espresso beans",18],["Full-cream milk",150],["Pumpkin spice sauce",25]]'::jsonb, '12'),
      ('Sea Salt Vanilla Latte', 120, 25, '[["Espresso beans",18],["Full-cream milk",150],["Vanilla syrup",15.4],["Sea salt",0.5]]'::jsonb, '12'),
      ('Espresso',                65, 26, '[["Espresso beans",18]]'::jsonb, '4'),
      ('Cortado',                 85, 27, '[["Espresso beans",18],["Full-cream milk",60]]'::jsonb, '4')
    ) t(name, price, sort, lines, oz) loop
    if exists (select 1 from menu_items where name = d.name) then raise exception 'already added: %', d.name; end if;
    insert into menu_items (category, name, price, sort_order, status, paused_display, is_new)
    values ('hot', d.name, d.price, d.sort, 'paused', 'hidden', true) returning id into v_item;
    insert into recipes (menu_item_id, name, is_active) values (v_item, 'From menu update (12 Dec)', true) returning id into v_r;
    -- Drink ingredients, then the hot packaging every hot drink uses.
    for l in select x->>0 as ing, (x->>1)::numeric as qty from jsonb_array_elements(d.lines) x
             union all select 'Hot cup ' || d.oz || ' oz', 1 union all select 'Hot lid ' || d.oz || ' oz', 1
             union all select 'Sticker', 1 union all select 'Sugar packet', 1 union all select 'Wooden stirrer', 1 loop
      insert into recipe_lines (recipe_id, ingredient_id, qty)
      select v_r, id, l.qty from ingredients where name = l.ing;
      if not found then raise exception 'missing ingredient: %', l.ing; end if;
    end loop;
  end loop;

  if exists (select 1 from menu_items where name = 'Karak') then raise exception 'already added: Karak'; end if;
  insert into menu_items (category, name, price, sort_order, status, paused_display, is_new)
  values ('other', 'Karak', 80, 41, 'paused', 'hidden', true);
end $$;
