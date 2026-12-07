-- Postgres-level guard: two live shows on one screen can never overlap,
-- including the screen's cleaning buffer after each show.
CREATE EXTENSION IF NOT EXISTS btree_gist;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION show_occupancy(starts timestamptz, ends timestamptz, buffer_min integer)
RETURNS tstzrange LANGUAGE sql IMMUTABLE AS $$
  SELECT tstzrange(starts, ends + make_interval(mins => buffer_min), '[)')
$$;
--> statement-breakpoint
ALTER TABLE "shows" ADD CONSTRAINT "shows_no_overlap"
  EXCLUDE USING gist (
    "screen_id" WITH =,
    show_occupancy("starts_at", "ends_at", "buffer_min") WITH &&
  ) WHERE ("status" <> 'cancelled');
