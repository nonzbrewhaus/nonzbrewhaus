-- Updated menu (design canvas + Nonzz_Brew_Haus_Financials.xlsx, 1 Dec):
-- new drinks with their sheet recipes (active), new ingredients at sheet prices, menu order and prices as designed,
-- "Espresso shot" add-on renamed "Extra Shot". Existing drinks keep their recipes; only price/sort/category are aligned.
insert into ingredients (name, kind, unit, avg_unit_cost) values
  ('Vanilla extract', 'ingredient', 'ml', round(100.0 / 30, 4)),
  ('Salted caramel sauce', 'ingredient', 'g', round(69.0 / 180, 4)),
  ('Brown sugar syrup', 'ingredient', 'g', round(60.0 / 250, 4)),
  ('V7 (can)', 'ingredient', 'pcs', 15),
  ('Passion fruit', 'ingredient', 'g', round(370.0 / 1300, 4))
on conflict do nothing;

update addons set name = 'Extra Shot' where name = 'Espresso shot';

do $$
declare v_item uuid; v_r uuid;
begin
  update menu_items set category = 'coffee', price = 135, sort_order = 1 where name = 'The Nour Signature';
  if not found then raise exception 'missing drink: %', 'The Nour Signature'; end if;
  update menu_items set category = 'coffee', price = 125, sort_order = 2 where name = 'Classic Spanish Latte';
  if not found then raise exception 'missing drink: %', 'Classic Spanish Latte'; end if;
  update menu_items set category = 'coffee', price = 150, sort_order = 3 where name = 'Iced Pumpkin Spice Latte';
  if not found then raise exception 'missing drink: %', 'Iced Pumpkin Spice Latte'; end if;
  update menu_items set category = 'coffee', price = 125, sort_order = 4 where name = 'Iced Latte';
  if not found then raise exception 'missing drink: %', 'Iced Latte'; end if;
  if exists (select 1 from menu_items where name = 'Iced Americano') then raise exception 'already added: %', 'Iced Americano'; end if;
  insert into menu_items (category, name, price, sort_order, status) values ('coffee', 'Iced Americano', 100, 5, 'active') returning id into v_item;
  insert into recipes (menu_item_id, name, is_active) values (v_item, 'From financials sheet (1 Dec)', true) returning id into v_r;
  insert into recipe_lines (recipe_id, ingredient_id, qty) select v_r, id, 18.0 from ingredients where name = 'Espresso beans';
  insert into recipe_lines (recipe_id, ingredient_id, qty) select v_r, id, 1.0 from ingredients where name = 'Cup 16 oz';
  insert into recipe_lines (recipe_id, ingredient_id, qty) select v_r, id, 1.0 from ingredients where name = 'Straw';
  insert into recipe_lines (recipe_id, ingredient_id, qty) select v_r, id, 1.0 from ingredients where name = 'Lid';
  insert into recipe_lines (recipe_id, ingredient_id, qty) select v_r, id, 150.0 from ingredients where name = 'Ice';
  insert into recipe_lines (recipe_id, ingredient_id, qty) select v_r, id, 1.0 from ingredients where name = 'Sticker';
  update menu_items set category = 'coffee', price = 125, sort_order = 6 where name = 'Iced White Mocha Latte';
  if not found then raise exception 'missing drink: %', 'Iced White Mocha Latte'; end if;
  if exists (select 1 from menu_items where name = 'Brown Sugar Shaken Latte') then raise exception 'already added: %', 'Brown Sugar Shaken Latte'; end if;
  insert into menu_items (category, name, price, sort_order, status) values ('coffee', 'Brown Sugar Shaken Latte', 140, 7, 'active') returning id into v_item;
  insert into recipes (menu_item_id, name, is_active) values (v_item, 'From financials sheet (1 Dec)', true) returning id into v_r;
  insert into recipe_lines (recipe_id, ingredient_id, qty) select v_r, id, 18.0 from ingredients where name = 'Espresso beans';
  insert into recipe_lines (recipe_id, ingredient_id, qty) select v_r, id, 150.0 from ingredients where name = 'Full-cream milk';
  insert into recipe_lines (recipe_id, ingredient_id, qty) select v_r, id, 1.0 from ingredients where name = 'Cup 16 oz';
  insert into recipe_lines (recipe_id, ingredient_id, qty) select v_r, id, 1.0 from ingredients where name = 'Straw';
  insert into recipe_lines (recipe_id, ingredient_id, qty) select v_r, id, 1.0 from ingredients where name = 'Lid';
  insert into recipe_lines (recipe_id, ingredient_id, qty) select v_r, id, 150.0 from ingredients where name = 'Ice';
  insert into recipe_lines (recipe_id, ingredient_id, qty) select v_r, id, 1.0 from ingredients where name = 'Sticker';
  insert into recipe_lines (recipe_id, ingredient_id, qty) select v_r, id, 20 from ingredients where name = 'Brown sugar syrup';
  if exists (select 1 from menu_items where name = 'Salted Cloud Latte') then raise exception 'already added: %', 'Salted Cloud Latte'; end if;
  insert into menu_items (category, name, price, sort_order, status) values ('coffee', 'Salted Cloud Latte', 145, 8, 'active') returning id into v_item;
  insert into recipes (menu_item_id, name, is_active) values (v_item, 'From financials sheet (1 Dec)', true) returning id into v_r;
  insert into recipe_lines (recipe_id, ingredient_id, qty) select v_r, id, 18.0 from ingredients where name = 'Espresso beans';
  insert into recipe_lines (recipe_id, ingredient_id, qty) select v_r, id, 150.0 from ingredients where name = 'Full-cream milk';
  insert into recipe_lines (recipe_id, ingredient_id, qty) select v_r, id, 1.0 from ingredients where name = 'Cup 16 oz';
  insert into recipe_lines (recipe_id, ingredient_id, qty) select v_r, id, 1.0 from ingredients where name = 'Straw';
  insert into recipe_lines (recipe_id, ingredient_id, qty) select v_r, id, 60.0 from ingredients where name = 'Heavy cream';
  insert into recipe_lines (recipe_id, ingredient_id, qty) select v_r, id, 0.15 from ingredients where name = 'Vanilla extract';
  insert into recipe_lines (recipe_id, ingredient_id, qty) select v_r, id, 1.0 from ingredients where name = 'Lid';
  insert into recipe_lines (recipe_id, ingredient_id, qty) select v_r, id, 150.0 from ingredients where name = 'Ice';
  insert into recipe_lines (recipe_id, ingredient_id, qty) select v_r, id, 1.0 from ingredients where name = 'Sticker';
  insert into recipe_lines (recipe_id, ingredient_id, qty) select v_r, id, 20.0 from ingredients where name = 'Salted caramel sauce';
  insert into recipe_lines (recipe_id, ingredient_id, qty) select v_r, id, 0.5 from ingredients where name = 'Sea salt';
  if exists (select 1 from menu_items where name = 'Iced Salted Caramel Latte') then raise exception 'already added: %', 'Iced Salted Caramel Latte'; end if;
  insert into menu_items (category, name, price, sort_order, status) values ('coffee', 'Iced Salted Caramel Latte', 135, 9, 'active') returning id into v_item;
  insert into recipes (menu_item_id, name, is_active) values (v_item, 'From financials sheet (1 Dec)', true) returning id into v_r;
  insert into recipe_lines (recipe_id, ingredient_id, qty) select v_r, id, 18.0 from ingredients where name = 'Espresso beans';
  insert into recipe_lines (recipe_id, ingredient_id, qty) select v_r, id, 150.0 from ingredients where name = 'Full-cream milk';
  insert into recipe_lines (recipe_id, ingredient_id, qty) select v_r, id, 1.0 from ingredients where name = 'Cup 16 oz';
  insert into recipe_lines (recipe_id, ingredient_id, qty) select v_r, id, 1.0 from ingredients where name = 'Straw';
  insert into recipe_lines (recipe_id, ingredient_id, qty) select v_r, id, 1.0 from ingredients where name = 'Lid';
  insert into recipe_lines (recipe_id, ingredient_id, qty) select v_r, id, 150.0 from ingredients where name = 'Ice';
  insert into recipe_lines (recipe_id, ingredient_id, qty) select v_r, id, 1.0 from ingredients where name = 'Sticker';
  insert into recipe_lines (recipe_id, ingredient_id, qty) select v_r, id, 20.0 from ingredients where name = 'Salted caramel sauce';
  update menu_items set category = 'coffee', price = 125, sort_order = 10 where name = 'Iced Sea Salt Vanilla Latte';
  if not found then raise exception 'missing drink: %', 'Iced Sea Salt Vanilla Latte'; end if;
  update menu_items set category = 'coffee', price = 165, sort_order = 11 where name = 'Iced Sea Salt Maple Latte';
  if not found then raise exception 'missing drink: %', 'Iced Sea Salt Maple Latte'; end if;
  if exists (select 1 from menu_items where name = 'Hot Spanish Latte') then raise exception 'already added: %', 'Hot Spanish Latte'; end if;
  insert into menu_items (category, name, price, sort_order, status) values ('hot', 'Hot Spanish Latte', 120, 20, 'active') returning id into v_item;
  insert into recipes (menu_item_id, name, is_active) values (v_item, 'From financials sheet (1 Dec)', true) returning id into v_r;
  insert into recipe_lines (recipe_id, ingredient_id, qty) select v_r, id, 18.0 from ingredients where name = 'Espresso beans';
  insert into recipe_lines (recipe_id, ingredient_id, qty) select v_r, id, 150.0 from ingredients where name = 'Full-cream milk';
  insert into recipe_lines (recipe_id, ingredient_id, qty) select v_r, id, 1.0 from ingredients where name = 'Cup 16 oz';
  insert into recipe_lines (recipe_id, ingredient_id, qty) select v_r, id, 15.38 from ingredients where name = 'Sweetened condensed milk';
  insert into recipe_lines (recipe_id, ingredient_id, qty) select v_r, id, 1.0 from ingredients where name = 'Lid';
  insert into recipe_lines (recipe_id, ingredient_id, qty) select v_r, id, 1.0 from ingredients where name = 'Sticker';
  if exists (select 1 from menu_items where name = 'Hot Latte') then raise exception 'already added: %', 'Hot Latte'; end if;
  insert into menu_items (category, name, price, sort_order, status) values ('hot', 'Hot Latte', 115, 21, 'active') returning id into v_item;
  insert into recipes (menu_item_id, name, is_active) values (v_item, 'From financials sheet (1 Dec)', true) returning id into v_r;
  insert into recipe_lines (recipe_id, ingredient_id, qty) select v_r, id, 18.0 from ingredients where name = 'Espresso beans';
  insert into recipe_lines (recipe_id, ingredient_id, qty) select v_r, id, 150.0 from ingredients where name = 'Full-cream milk';
  insert into recipe_lines (recipe_id, ingredient_id, qty) select v_r, id, 1.0 from ingredients where name = 'Cup 16 oz';
  insert into recipe_lines (recipe_id, ingredient_id, qty) select v_r, id, 1.0 from ingredients where name = 'Lid';
  insert into recipe_lines (recipe_id, ingredient_id, qty) select v_r, id, 1.0 from ingredients where name = 'Sticker';
  if exists (select 1 from menu_items where name = 'Cappuccino') then raise exception 'already added: %', 'Cappuccino'; end if;
  insert into menu_items (category, name, price, sort_order, status) values ('hot', 'Cappuccino', 115, 22, 'active') returning id into v_item;
  insert into recipes (menu_item_id, name, is_active) values (v_item, 'From financials sheet (1 Dec)', true) returning id into v_r;
  insert into recipe_lines (recipe_id, ingredient_id, qty) select v_r, id, 18.0 from ingredients where name = 'Espresso beans';
  insert into recipe_lines (recipe_id, ingredient_id, qty) select v_r, id, 150.0 from ingredients where name = 'Full-cream milk';
  insert into recipe_lines (recipe_id, ingredient_id, qty) select v_r, id, 1.0 from ingredients where name = 'Cup 16 oz';
  insert into recipe_lines (recipe_id, ingredient_id, qty) select v_r, id, 1.0 from ingredients where name = 'Lid';
  insert into recipe_lines (recipe_id, ingredient_id, qty) select v_r, id, 1.0 from ingredients where name = 'Sticker';
  if exists (select 1 from menu_items where name = 'Hot Salted Caramel Latte') then raise exception 'already added: %', 'Hot Salted Caramel Latte'; end if;
  insert into menu_items (category, name, price, sort_order, status) values ('hot', 'Hot Salted Caramel Latte', 130, 23, 'active') returning id into v_item;
  insert into recipes (menu_item_id, name, is_active) values (v_item, 'From financials sheet (1 Dec)', true) returning id into v_r;
  insert into recipe_lines (recipe_id, ingredient_id, qty) select v_r, id, 18.0 from ingredients where name = 'Espresso beans';
  insert into recipe_lines (recipe_id, ingredient_id, qty) select v_r, id, 150.0 from ingredients where name = 'Full-cream milk';
  insert into recipe_lines (recipe_id, ingredient_id, qty) select v_r, id, 1.0 from ingredients where name = 'Cup 16 oz';
  insert into recipe_lines (recipe_id, ingredient_id, qty) select v_r, id, 1.0 from ingredients where name = 'Lid';
  insert into recipe_lines (recipe_id, ingredient_id, qty) select v_r, id, 1.0 from ingredients where name = 'Sticker';
  insert into recipe_lines (recipe_id, ingredient_id, qty) select v_r, id, 20.0 from ingredients where name = 'Salted caramel sauce';
  update menu_items set category = 'matcha', price = 165, sort_order = 30 where name = 'Iced Sea Salt Vanilla Matcha';
  if not found then raise exception 'missing drink: %', 'Iced Sea Salt Vanilla Matcha'; end if;
  if exists (select 1 from menu_items where name = 'Iced Sea Salt Maple Matcha') then raise exception 'already added: %', 'Iced Sea Salt Maple Matcha'; end if;
  insert into menu_items (category, name, price, sort_order, status) values ('matcha', 'Iced Sea Salt Maple Matcha', 185, 31, 'active') returning id into v_item;
  insert into recipes (menu_item_id, name, is_active) values (v_item, 'From financials sheet (1 Dec)', true) returning id into v_r;
  insert into recipe_lines (recipe_id, ingredient_id, qty) select v_r, id, 160.0 from ingredients where name = 'Full-cream milk';
  insert into recipe_lines (recipe_id, ingredient_id, qty) select v_r, id, 1.0 from ingredients where name = 'Cup 16 oz';
  insert into recipe_lines (recipe_id, ingredient_id, qty) select v_r, id, 1.0 from ingredients where name = 'Straw';
  insert into recipe_lines (recipe_id, ingredient_id, qty) select v_r, id, 15.0 from ingredients where name = 'Maple syrup';
  insert into recipe_lines (recipe_id, ingredient_id, qty) select v_r, id, 4.0 from ingredients where name = 'Matcha powder';
  insert into recipe_lines (recipe_id, ingredient_id, qty) select v_r, id, 1.0 from ingredients where name = 'Lid';
  insert into recipe_lines (recipe_id, ingredient_id, qty) select v_r, id, 150.0 from ingredients where name = 'Ice';
  insert into recipe_lines (recipe_id, ingredient_id, qty) select v_r, id, 1.0 from ingredients where name = 'Sticker';
  insert into recipe_lines (recipe_id, ingredient_id, qty) select v_r, id, 0.5 from ingredients where name = 'Sea salt';
  update menu_items set category = 'matcha', price = 165, sort_order = 32 where name = 'Iced Spanish Matcha';
  if not found then raise exception 'missing drink: %', 'Iced Spanish Matcha'; end if;
  update menu_items set category = 'matcha', price = 150, sort_order = 33 where name = 'Iced Matcha';
  if not found then raise exception 'missing drink: %', 'Iced Matcha'; end if;
  if exists (select 1 from menu_items where name = 'Iced Passion Fruit Mojito') then raise exception 'already added: %', 'Iced Passion Fruit Mojito'; end if;
  insert into menu_items (category, name, price, sort_order, status) values ('other', 'Iced Passion Fruit Mojito', 105, 40, 'active') returning id into v_item;
  insert into recipes (menu_item_id, name, is_active) values (v_item, 'From financials sheet (1 Dec)', true) returning id into v_r;
  insert into recipe_lines (recipe_id, ingredient_id, qty) select v_r, id, 1.0 from ingredients where name = 'Cup 16 oz';
  insert into recipe_lines (recipe_id, ingredient_id, qty) select v_r, id, 1.0 from ingredients where name = 'Straw';
  insert into recipe_lines (recipe_id, ingredient_id, qty) select v_r, id, 1.0 from ingredients where name = 'Lid';
  insert into recipe_lines (recipe_id, ingredient_id, qty) select v_r, id, 150.0 from ingredients where name = 'Ice';
  insert into recipe_lines (recipe_id, ingredient_id, qty) select v_r, id, 1.0 from ingredients where name = 'V7 (can)';
  insert into recipe_lines (recipe_id, ingredient_id, qty) select v_r, id, 1.0 from ingredients where name = 'Sticker';
  insert into recipe_lines (recipe_id, ingredient_id, qty) select v_r, id, 35.0 from ingredients where name = 'Passion fruit';
end $$;
