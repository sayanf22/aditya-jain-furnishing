-- Migration number: 0003 	 2026-11-24
-- The form now asks "Type of Enquiry" (Homeowner, Interior Designer, Architect, ...). The visitor's
-- choice is kept as written; customer_type stays B2C / B2B (derived from it) so older enquiries and
-- the dashboard's Home / Business split keep working. "Interested In" keeps using category_name.
ALTER TABLE enquiries ADD COLUMN enquiry_type TEXT;
