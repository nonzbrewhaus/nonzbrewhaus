-- Gold "NEW" star after a drink's name on the menu (owner toggles it in admin Menu).
-- Starts on the drinks starred in the updated menu design.
alter table menu_items add column is_new boolean not null default false;
update menu_items set is_new = true where name in (
  'Brown Sugar Shaken Latte', 'Salted Cloud Latte', 'Iced Salted Caramel Latte', 'Iced Sea Salt Maple Latte',
  'Hot Spanish Latte', 'Hot Latte', 'Cappuccino', 'Hot Salted Caramel Latte',
  'Iced Sea Salt Maple Matcha', 'Iced Passion Fruit Mojito');
