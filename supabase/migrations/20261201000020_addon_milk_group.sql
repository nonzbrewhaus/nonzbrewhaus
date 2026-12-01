-- Milk add-ons (oat, coconut, skimmed…) are shown as one "Milk of choice" pick on the menu; the rest stay "Add-ons".
alter table addons add column is_milk boolean not null default false;
update addons set is_milk = true where name in ('Oat Milk', 'Coconut Milk', 'Skimmed Milk');
