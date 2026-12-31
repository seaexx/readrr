-- =====================================================
-- 029: Keep emails, locations and push tokens out of reach
-- =====================================================
-- Every signed-in user could read every profile row, which included the email,
-- saved location and push token, and every listing row, which included the exact
-- place it was posted from. Those now live in the `private` schema, which the
-- API does not expose.
--
-- App versions already on people's phones keep working: they still write to
-- users.location, users.fcm_token and posts.location, and triggers move the value
-- into `private` and leave the column empty. So those columns must stay, always
-- NULL. Emails are not copied anywhere: auth.users already has them.
--
-- Pushes used to be sent by the sender's phone, which needed the other person's
-- token. They are now sent from here whenever a notification row is added. Older
-- versions find no token and send nothing, so nobody gets a push twice.
-- =====================================================

CREATE EXTENSION IF NOT EXISTS pg_net;

CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon, authenticated;

-- References auth.users, not public.users, because the row is written while the
-- profile is still being inserted.
CREATE TABLE private.user_details (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  location extensions.geography(Point, 4326),
  push_token TEXT UNIQUE
);
CREATE INDEX idx_user_details_location ON private.user_details USING gist (location);

-- Deferred for the same reason: the post doesn't exist until the insert finishes.
CREATE TABLE private.post_locations (
  post_id UUID PRIMARY KEY REFERENCES public.posts(id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED,
  location extensions.geography(Point, 4326) NOT NULL
);
CREATE INDEX idx_post_locations_location ON private.post_locations USING gist (location);

ALTER TABLE private.user_details ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.post_locations ENABLE ROW LEVEL SECURITY;

-- 1. Move what is there now
INSERT INTO private.user_details (user_id, location, push_token)
SELECT id, location, fcm_token FROM public.users
WHERE location IS NOT NULL OR fcm_token IS NOT NULL;

INSERT INTO private.post_locations (post_id, location)
SELECT id, location FROM public.posts WHERE location IS NOT NULL;
SET CONSTRAINTS ALL IMMEDIATE; -- check the links now, or the ALTERs below are refused
SET CONSTRAINTS ALL DEFERRED;

DO $$
BEGIN
  IF (SELECT COUNT(*) FROM public.users WHERE location IS NOT NULL)
       <> (SELECT COUNT(*) FROM private.user_details WHERE location IS NOT NULL)
     OR (SELECT COUNT(*) FROM public.users WHERE fcm_token IS NOT NULL)
       <> (SELECT COUNT(*) FROM private.user_details WHERE push_token IS NOT NULL)
     OR (SELECT COUNT(*) FROM public.posts WHERE location IS NOT NULL)
       <> (SELECT COUNT(*) FROM private.post_locations) THEN
    RAISE EXCEPTION '029: not everything was copied';
  END IF;
END $$;

ALTER TABLE public.users ALTER COLUMN email DROP NOT NULL;
ALTER TABLE public.users DISABLE TRIGGER update_users_updated_at;
ALTER TABLE public.posts DISABLE TRIGGER update_posts_updated_at;
UPDATE public.users SET email = NULL, location = NULL, fcm_token = NULL;
UPDATE public.posts SET location = NULL WHERE location IS NOT NULL;
ALTER TABLE public.users ENABLE TRIGGER update_users_updated_at;
ALTER TABLE public.posts ENABLE TRIGGER update_posts_updated_at;

-- 2. Move whatever the app writes from now on
CREATE OR REPLACE FUNCTION private.keep_user_details()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
BEGIN
  IF NEW.location IS NOT NULL THEN
    INSERT INTO private.user_details (user_id, location) VALUES (NEW.id, NEW.location)
    ON CONFLICT (user_id) DO UPDATE SET location = EXCLUDED.location;
  END IF;

  IF NEW.fcm_token IS NOT NULL THEN
    -- One phone, one account: whoever signed in last gets its notifications.
    UPDATE private.user_details SET push_token = NULL
    WHERE push_token = NEW.fcm_token AND user_id <> NEW.id;
    INSERT INTO private.user_details (user_id, push_token) VALUES (NEW.id, NEW.fcm_token)
    ON CONFLICT (user_id) DO UPDATE SET push_token = EXCLUDED.push_token;
  END IF;

  NEW.email := NULL;
  NEW.location := NULL;
  NEW.fcm_token := NULL;
  RETURN NEW;
END;
$$;

CREATE TRIGGER keep_user_details BEFORE INSERT OR UPDATE ON public.users
  FOR EACH ROW EXECUTE FUNCTION private.keep_user_details();

CREATE OR REPLACE FUNCTION private.keep_post_location()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
BEGIN
  IF NEW.location IS NOT NULL THEN
    -- An insert that reuses an existing id can be skipped (ON CONFLICT DO NOTHING)
    -- after this has run, so it must not touch the other listing's location.
    IF TG_OP = 'UPDATE' OR NOT EXISTS (SELECT 1 FROM public.posts WHERE id = NEW.id) THEN
      INSERT INTO private.post_locations (post_id, location) VALUES (NEW.id, NEW.location)
      ON CONFLICT (post_id) DO UPDATE SET location = EXCLUDED.location;
    END IF;
    NEW.location := NULL;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER keep_post_location BEFORE INSERT OR UPDATE ON public.posts
  FOR EACH ROW EXECUTE FUNCTION private.keep_post_location();

-- 3. What the app may still ask for about the caller
-- A picked city is only rough, so it never replaces a location from the phone.
CREATE OR REPLACE FUNCTION public.save_city_location(lat DOUBLE PRECISION, lon DOUBLE PRECISION)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
  INSERT INTO private.user_details (user_id, location)
  SELECT auth.uid(), ST_SetSRID(ST_MakePoint(lon, lat), 4326)::geography
  WHERE auth.uid() IS NOT NULL
  ON CONFLICT (user_id) DO UPDATE
    SET location = COALESCE(private.user_details.location, EXCLUDED.location);
$$;

-- Called on sign-out, so a signed-out phone stops getting that account's pushes.
CREATE OR REPLACE FUNCTION public.remove_push_token(token TEXT)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  UPDATE private.user_details SET push_token = NULL
  WHERE user_id = auth.uid() AND push_token = token;
$$;

REVOKE ALL ON FUNCTION public.save_city_location(DOUBLE PRECISION, DOUBLE PRECISION) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.remove_push_token(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_city_location(DOUBLE PRECISION, DOUBLE PRECISION) TO authenticated;
GRANT EXECUTE ON FUNCTION public.remove_push_token(TEXT) TO authenticated;

-- 4. Distances
-- An exact distance gives the exact place away: ask from three spots and draw the
-- circles. So distances are measured to the centre of a grid square of roughly a
-- kilometre, and the radius check uses that point too.
CREATE OR REPLACE FUNCTION private.approx(loc extensions.geography)
RETURNS extensions.geography
LANGUAGE sql
IMMUTABLE
SET search_path = public, extensions
AS $$
  SELECT ST_SnapToGrid(loc::geometry, 0.01)::geography;
$$;

-- Unused by the app, and both gave out positions.
DROP FUNCTION IF EXISTS public.get_nearby_users(DOUBLE PRECISION, DOUBLE PRECISION, DOUBLE PRECISION);
DROP FUNCTION IF EXISTS public.get_nearby_posts(DOUBLE PRECISION, DOUBLE PRECISION, DOUBLE PRECISION, INT, INT);

CREATE OR REPLACE FUNCTION public.get_nearby_swap_posts(
  user_lat DOUBLE PRECISION,
  user_lon DOUBLE PRECISION,
  radius_miles DOUBLE PRECISION DEFAULT 25,
  result_limit INT DEFAULT 20,
  result_offset INT DEFAULT 0,
  blocked_ids UUID[] DEFAULT '{}'
)
RETURNS TABLE (
  id UUID,
  user_id UUID,
  title TEXT,
  author TEXT,
  isbn TEXT,
  cover_image_url TEXT,
  image_url TEXT,
  cover_url TEXT,
  post_type TEXT,
  condition TEXT,
  genre TEXT,
  swap_type TEXT,
  availability TEXT,
  created_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ,
  distance_miles DOUBLE PRECISION,
  username TEXT,
  avatar_url TEXT
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  origin GEOGRAPHY;
BEGIN
  origin := ST_SetSRID(ST_MakePoint(user_lon, user_lat), 4326)::geography;

  RETURN QUERY
  SELECT
    p.id,
    p.user_id,
    p.title,
    p.author,
    p.isbn,
    p.cover_image_url,
    p.image_url,
    p.cover_url,
    p.post_type,
    p.condition,
    p.genre,
    p.swap_type,
    p.availability,
    p.created_at,
    p.updated_at,
    ST_Distance(private.approx(l.location), origin) / 1609.34 AS distance_miles,
    u.username,
    u.avatar_url
  FROM public.posts p
  JOIN private.post_locations l ON l.post_id = p.id
  JOIN public.users u ON u.id = p.user_id
  WHERE p.post_type = 'swap'
    AND p.availability = 'available'
    -- The first check only narrows the search with the index (one mile spare).
    AND ST_DWithin(l.location, origin, (radius_miles + 1) * 1609.34)
    AND ST_DWithin(private.approx(l.location), origin, radius_miles * 1609.34)
    AND (blocked_ids IS NULL OR array_length(blocked_ids, 1) IS NULL OR NOT (p.user_id = ANY(blocked_ids)))
  -- Listings can now share a distance, so the order needs a tie-breaker for paging.
  ORDER BY distance_miles ASC, p.created_at DESC, p.id
  LIMIT result_limit OFFSET result_offset;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_wishlist_match_recipients(
  new_post_id UUID,
  radius_miles DOUBLE PRECISION DEFAULT 25
)
RETURNS TABLE (
  user_id UUID,
  distance_miles DOUBLE PRECISION
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  p_user_id  UUID;
  p_title    TEXT;
  p_location GEOGRAPHY;
  p_type     TEXT;
  norm_title TEXT;
BEGIN
  SELECT p.user_id, p.title, l.location, p.post_type
    INTO p_user_id, p_title, p_location, p_type
  FROM public.posts p
  LEFT JOIN private.post_locations l ON l.post_id = p.id
  WHERE p.id = new_post_id;

  -- Only the person who listed the book may ask, and only swap posts with a
  -- location can match.
  IF NOT FOUND OR p_user_id IS DISTINCT FROM auth.uid()
     OR p_type <> 'swap' OR p_location IS NULL THEN
    RETURN;
  END IF;

  -- Same normalization the app uses (shelfService.normalizeTitle):
  -- lowercase, trim, collapse internal whitespace.
  norm_title := lower(btrim(regexp_replace(coalesce(p_title, ''), '\s+', ' ', 'g')));
  IF norm_title = '' THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT
    d.user_id,
    ST_Distance(private.approx(d.location), p_location) / 1609.34 AS distance_miles
  FROM private.user_details d
  WHERE d.user_id <> p_user_id
    AND ST_DWithin(private.approx(d.location), p_location, radius_miles * 1609.34)
    AND d.user_id NOT IN (SELECT get_blocked_user_ids(p_user_id))
    AND EXISTS (
      SELECT 1
      FROM public.shelf_items si
      WHERE si.user_id = d.user_id
        AND si.shelf = 'want_to_read'
        AND lower(btrim(regexp_replace(coalesce(si.title, ''), '\s+', ' ', 'g'))) = norm_title
    )
  ORDER BY distance_miles ASC;
END;
$$;

-- 5. Send pushes from the database
CREATE OR REPLACE FUNCTION private.send_push()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  token TEXT;
BEGIN
  SELECT push_token INTO token FROM private.user_details WHERE user_id = NEW.user_id;
  IF token IS NOT NULL THEN
    PERFORM net.http_post(
      url := 'https://exp.host/--/api/v2/push/send',
      headers := '{"Content-Type": "application/json", "Accept": "application/json"}'::jsonb,
      body := jsonb_build_object(
        'to', token,
        'title', NEW.title,
        'body', NEW.body,
        'data', COALESCE(NEW.data, '{}'::jsonb),
        'sound', 'default',
        'priority', 'high'
      )
    );
  END IF;
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN
  -- A failed push must never lose the in-app notification.
  RAISE WARNING 'push not sent: %', SQLERRM;
  RETURN NULL;
END;
$$;

CREATE TRIGGER send_push AFTER INSERT ON public.notifications
  FOR EACH ROW EXECUTE FUNCTION private.send_push();

-- People who have blocked each other can't notify each other either.
DROP POLICY IF EXISTS "Authenticated users can insert notifications" ON public.notifications;
CREATE POLICY "Authenticated users can insert notifications"
  ON public.notifications FOR INSERT
  WITH CHECK (
    auth.role() = 'authenticated'
    AND user_id NOT IN (SELECT get_blocked_user_ids(auth.uid()))
  );
