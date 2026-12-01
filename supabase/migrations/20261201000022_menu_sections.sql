-- New menu sections from the updated menu: "Hot" and "Sip Something Else" (key: other).
-- Kept in step with CATEGORIES in src/lib/booking.ts.
alter type menu_category add value if not exists 'hot';
alter type menu_category add value if not exists 'other';
