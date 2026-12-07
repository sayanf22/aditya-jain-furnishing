-- Migration number: 0015 	 2026-12-07
-- How many times the current publish has been asked for. A site build can fail (for example a short
-- network error while it copies the content); the scheduled run then asks again, at most 3 times for the
-- same changes, 15 minutes apart, so a failed build is retried by itself but a broken one cannot loop.
-- A new change starts the count again. No content changes.
ALTER TABLE content_state ADD COLUMN publish_attempts INTEGER NOT NULL DEFAULT 0;
