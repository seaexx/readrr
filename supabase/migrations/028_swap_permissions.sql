-- =====================================================
-- 028: Limit what people can change on swaps, ratings, messages and profiles
-- =====================================================
-- RLS let either person change any column of a swap through the API: accept
-- their own request, or mark a swap completed that never happened. Ratings
-- didn't check for a completed swap, either person could rewrite the other's
-- messages, and anyone could set their own swap count and star rating.
--
-- The guards only apply to requests made as a signed-in user. SECURITY DEFINER
-- functions (confirm_swap_complete, end_swap, the counters) run as their owner
-- and pass through, so the guard functions must stay SECURITY INVOKER.
-- =====================================================

CREATE OR REPLACE FUNCTION public.guard_swap_insert()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  offered public.posts%ROWTYPE;
BEGIN
  IF current_user NOT IN ('authenticated', 'anon') THEN
    RETURN NEW;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.posts
    WHERE id = NEW.post_id AND user_id = NEW.owner_id
      AND post_type = 'swap' AND availability = 'available'
  ) THEN
    RAISE EXCEPTION 'This book is no longer available to swap.';
  END IF;

  IF NEW.offered_post_id IS NOT NULL THEN
    SELECT * INTO offered FROM public.posts
    WHERE id = NEW.offered_post_id AND user_id = NEW.requester_id
      AND post_type = 'swap' AND availability = 'available';
    IF NOT FOUND THEN
      RAISE EXCEPTION 'The book you''re offering is no longer listed. Please choose another.';
    END IF;
    NEW.offered_title := offered.title;
    NEW.offered_author := offered.author;
    NEW.offered_cover_url := COALESCE(offered.cover_image_url, offered.image_url);
  END IF;

  -- A request starts clean, whatever was sent.
  NEW.requester_confirmed_complete := FALSE;
  NEW.owner_confirmed_complete := FALSE;
  NEW.accepted_at := NULL;
  NEW.completed_at := NULL;
  NEW.ended_by := NULL;
  NEW.ended_at := NULL;
  NEW.meetup_status := 'none';
  NEW.meetup_proposed_by := NULL;
  NEW.meetup_venue_name := NULL;
  NEW.meetup_venue_address := NULL;
  NEW.meetup_venue_category := NULL;
  NEW.meetup_proposed_at := NULL;
  NEW.meetup_agreed_at := NULL;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.guard_swap_update()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  caller UUID := auth.uid();
  -- Everything a user may change directly; the rest must stay as it was.
  editable TEXT[] := ARRAY[
    'status', 'accepted_at', 'updated_at',
    'meetup_status', 'meetup_proposed_by', 'meetup_venue_name', 'meetup_venue_address',
    'meetup_venue_category', 'meetup_proposed_at', 'meetup_agreed_at'
  ];
  meetup_changed BOOLEAN;
BEGIN
  IF current_user NOT IN ('authenticated', 'anon') THEN
    RETURN NEW;
  END IF;

  IF (to_jsonb(NEW) - editable) IS DISTINCT FROM (to_jsonb(OLD) - editable) THEN
    RAISE EXCEPTION 'That change to a swap is not allowed';
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status AND NOT (
    OLD.status = 'pending' AND (
      (caller = OLD.owner_id AND NEW.status IN ('accepted', 'declined'))
      OR (caller = OLD.requester_id AND NEW.status = 'cancelled')
    )
  ) THEN
    RAISE EXCEPTION 'That change to a swap is not allowed';
  END IF;

  IF NEW.status = 'accepted' AND OLD.status = 'pending' THEN
    NEW.accepted_at := NOW();
  ELSE
    NEW.accepted_at := OLD.accepted_at;
  END IF;

  meetup_changed := ROW(NEW.meetup_status, NEW.meetup_proposed_by, NEW.meetup_venue_name,
      NEW.meetup_venue_address, NEW.meetup_venue_category)
    IS DISTINCT FROM ROW(OLD.meetup_status, OLD.meetup_proposed_by, OLD.meetup_venue_name,
      OLD.meetup_venue_address, OLD.meetup_venue_category);

  IF meetup_changed THEN
    IF OLD.status <> 'accepted' THEN
      RAISE EXCEPTION 'Swap is not in progress';
    END IF;
    IF NEW.meetup_status = 'proposed' AND NEW.meetup_proposed_by IS DISTINCT FROM caller THEN
      RAISE EXCEPTION 'That change to a swap is not allowed';
    END IF;
    -- Agreeing: only to the other person's suggestion, exactly as they made it.
    IF NEW.meetup_status = 'agreed' AND (
      OLD.meetup_status <> 'proposed'
      OR OLD.meetup_proposed_by IS NOT DISTINCT FROM caller
      OR ROW(NEW.meetup_proposed_by, NEW.meetup_venue_name, NEW.meetup_venue_address, NEW.meetup_venue_category)
        IS DISTINCT FROM
        ROW(OLD.meetup_proposed_by, OLD.meetup_venue_name, OLD.meetup_venue_address, OLD.meetup_venue_category)
    ) THEN
      RAISE EXCEPTION 'That change to a swap is not allowed';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS guard_swap_insert ON public.swaps;
CREATE TRIGGER guard_swap_insert BEFORE INSERT ON public.swaps
  FOR EACH ROW EXECUTE FUNCTION public.guard_swap_insert();

DROP TRIGGER IF EXISTS guard_swap_update ON public.swaps;
CREATE TRIGGER guard_swap_update BEFORE UPDATE ON public.swaps
  FOR EACH ROW EXECUTE FUNCTION public.guard_swap_update();

-- Deleting a swap also deletes its chat and ratings for both people, so a
-- requester could erase a bad rating. Only an unanswered request can go.
DROP POLICY IF EXISTS "Requesters can delete their swap requests" ON public.swaps;
CREATE POLICY "Requesters can delete their swap requests"
ON public.swaps FOR DELETE
USING (auth.uid() = requester_id AND status = 'pending');

-- Rate the other person, once a swap between you is completed.
DROP POLICY IF EXISTS "ratings_insert" ON public.ratings;
CREATE POLICY "ratings_insert" ON public.ratings
FOR INSERT WITH CHECK (
  auth.uid() = rater_id
  AND EXISTS (
    SELECT 1 FROM public.swaps s
    WHERE s.id = ratings.swap_id
      AND s.status = 'completed'
      AND ((s.requester_id = rater_id AND s.owner_id = rated_id)
        OR (s.owner_id = rater_id AND s.requester_id = rated_id))
  )
);

-- Messages can be marked read, not rewritten.
REVOKE UPDATE ON public.messages FROM anon, authenticated;
GRANT UPDATE (is_read, read_at) ON public.messages TO authenticated;

-- Earned and billing fields on a profile. Kept as they were instead of raising,
-- so saving a profile never fails because of them.
CREATE OR REPLACE FUNCTION public.guard_user_stats()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF current_user NOT IN ('authenticated', 'anon') THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    NEW.avg_rating := 0;
    NEW.total_swaps := 0;
    NEW.subscription_status := 'inactive';
    NEW.stripe_customer_id := NULL;
  ELSE
    NEW.avg_rating := OLD.avg_rating;
    NEW.total_swaps := OLD.total_swaps;
    NEW.subscription_status := OLD.subscription_status;
    NEW.stripe_customer_id := OLD.stripe_customer_id;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS guard_user_stats ON public.users;
CREATE TRIGGER guard_user_stats BEFORE INSERT OR UPDATE ON public.users
  FOR EACH ROW EXECUTE FUNCTION public.guard_user_stats();
