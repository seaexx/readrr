-- =====================================================
-- 027: Offered book on requests, and "open to" on listings
-- =====================================================
-- A trade request never said which book was on offer, so owners had to accept
-- before finding out. Requests can now carry one, and a trade listing can say
-- what its owner would like. Both are optional, so older app versions keep
-- working. Apply before releasing an app version that sends these fields.
-- =====================================================

-- The title, author and cover are stored on the request so it still reads
-- properly if the offered listing is deleted. offered_post_id is set only when
-- the offer is one of the requester's own listings.
--
-- offered_post_id deliberately has no foreign key: a second swaps -> posts link
-- makes "post:posts(...)" ambiguous to the API, which would break the inbox and
-- chat in every app version already released. A trigger clears it instead.
ALTER TABLE public.swaps
  ADD COLUMN IF NOT EXISTS offered_post_id UUID,
  ADD COLUMN IF NOT EXISTS offered_title TEXT CHECK (char_length(offered_title) <= 500),
  ADD COLUMN IF NOT EXISTS offered_author TEXT CHECK (char_length(offered_author) <= 500),
  ADD COLUMN IF NOT EXISTS offered_cover_url TEXT CHECK (char_length(offered_cover_url) <= 1000);

CREATE INDEX IF NOT EXISTS idx_swaps_offered_post ON public.swaps(offered_post_id)
  WHERE offered_post_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.clear_offered_post()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.swaps SET offered_post_id = NULL WHERE offered_post_id = OLD.id;
  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS clear_offered_post ON public.posts;
CREATE TRIGGER clear_offered_post AFTER DELETE ON public.posts
  FOR EACH ROW EXECUTE FUNCTION public.clear_offered_post();

-- NULL = not said, empty = open to anything, otherwise up to three genres.
ALTER TABLE public.posts
  ADD COLUMN IF NOT EXISTS open_to_genres TEXT[] CHECK (cardinality(open_to_genres) <= 3),
  ADD COLUMN IF NOT EXISTS open_to_note TEXT CHECK (char_length(open_to_note) <= 140);

-- The note is written by users, so it goes through the word filter (025).
DROP TRIGGER IF EXISTS word_filter ON public.posts;
CREATE TRIGGER word_filter BEFORE INSERT OR UPDATE OF caption, open_to_note ON public.posts
  FOR EACH ROW EXECUTE FUNCTION moderation.reject_objectionable('caption', 'open_to_note');
