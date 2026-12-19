-- Reviews: the star rating the customer gave on Google (1 to 5), shown as stars on Home.
-- NULL means no stars are shown (the reviews added before this change).
ALTER TABLE testimonials ADD COLUMN rating INTEGER CHECK (rating IS NULL OR rating BETWEEN 1 AND 5);
