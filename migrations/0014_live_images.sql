-- Migration number: 0014 	 2026-12-03
-- Live photos: a photo saved in the dashboard shows on the website at once, without waiting for a
-- rebuild (lib/server/live-images.ts, lib/live-images.ts).
--   live_images  one row per photo place whose photo changed: place id (c<id> collection card,
--                s<id> type, p<id> design, site:<slot>), its photo now as JSON (NULL: no photo),
--                and the content version it was worked out at (the build includes every row up to
--                the version it was made from).
--   content_state.live_version  the content version whose photos were last published, so the
--                scheduled run can redo a refresh that a save could not finish.
-- The places that differ from the running build are published as one object in the MEDIA bucket
-- (live/images.json); page views read only that object, never this table.
-- No content changes: the content version stays the same.
CREATE TABLE live_images (
  place TEXT PRIMARY KEY,
  value TEXT,
  version INTEGER NOT NULL
);
CREATE INDEX live_images_version ON live_images (version);
ALTER TABLE content_state ADD COLUMN live_version INTEGER NOT NULL DEFAULT 0;
