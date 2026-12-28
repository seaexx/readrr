-- =====================================================
-- 025: Block objectionable language in what users write
-- =====================================================
-- App Store guideline 1.2 asks apps with user content for a way to filter
-- objectionable material, alongside reporting and blocking. This rejects slurs,
-- sexually explicit terms and threats in captions, comments, messages, swap
-- requests, meetup names, ratings and profiles.
--
-- Enforced here so it covers every app version. Book titles, authors and
-- descriptions are not checked: they come from Google Books, and real books use
-- strong words. Ordinary swearing is allowed, and words readers might use
-- innocently (surnames, idioms, book titles) are only matched when aimed at someone.
--
-- To change the list (no app update needed):
--   insert into moderation.blocked_terms values ('pattern');
--   delete from moderation.blocked_terms where pattern = 'pattern';
-- Patterns are regular expressions matched against whole words, after
-- lowercasing and undoing common swaps like @ for a and 1 for i.
-- =====================================================

-- Not exposed through the API
CREATE SCHEMA IF NOT EXISTS moderation;
REVOKE ALL ON SCHEMA moderation FROM PUBLIC, anon, authenticated;

CREATE TABLE IF NOT EXISTS moderation.blocked_terms (pattern TEXT PRIMARY KEY);
ALTER TABLE moderation.blocked_terms ENABLE ROW LEVEL SECURITY;

INSERT INTO moderation.blocked_terms (pattern) VALUES
  -- slurs
  ('nigg(er|a|uh)s?'), ('sand ?nigg\w*'), ('fag(got)?s?'), ('faggy'), ('kikes?'), ('(you|ur|dirty|stupid|fucking) chinks?'), ('chinky'),
  ('gooks?'), ('wetbacks?'), ('trann(y|ies)'), ('pak(i|ies|is)'), ('spics?'), ('ragheads?'),
  ('towelheads?'), ('golliwogs?'), ('retard(s|ed)?'), ('beaners?'),
  -- sexually explicit
  ('blow ?jobs?'), ('hand ?jobs?'), ('rim ?jobs?'), ('cum ?(shots?|sluts?|dump)'), ('gang ?bang\w*'),
  ('porn(o|hub)?'), ('hentai'), ('dick ?pics?'), ('nudes'), ('send nudes?'), ('deep ?throat\w*'),
  ('cunts?'), ('jizz'), ('creampies?'), ('onlyfans'), ('horny'), ('milfs?'), ('butt ?plugs?'),
  ('dildos?'), ('child porn\w*'), ('cp links?'),
  -- threats and abuse
  ('kys'), ('kill (your|ur) ?self'), ('(please|just|should) (go (and )?)?die'), ('hang yourself'),
  ('(i ?ll|i will|gonna|going to) (kill|rape|stab|shoot) (you|u)'), ('rape (you|u)'),
  ('fuck (you|u|off)'), ('(you|ur|dirty|stupid|fucking|little) (a )?(whore|slut)s?'), ('you re (a )?(whore|slut)s?')
ON CONFLICT DO NOTHING;

CREATE OR REPLACE FUNCTION moderation.is_objectionable(input TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  cleaned TEXT;
  terms TEXT;
BEGIN
  IF input IS NULL OR input = '' THEN
    RETURN FALSE;
  END IF;

  cleaned := lower(input);
  cleaned := translate(cleaned, '@$013457', 'asoieast');
  -- "i'll" and "username_like_this" become separate words; soooo -> so
  cleaned := regexp_replace(cleaned, '[^a-z]+', ' ', 'g');
  cleaned := regexp_replace(cleaned, '(.)\1{2,}', '\1', 'g');

  SELECT string_agg(pattern, '|') INTO terms FROM moderation.blocked_terms;
  RETURN terms IS NOT NULL AND cleaned ~ ('\m(' || terms || ')\M');
END;
$$;

-- Trigger arguments name the columns to check
CREATE OR REPLACE FUNCTION moderation.reject_objectionable()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  written JSONB := to_jsonb(NEW);
  col TEXT;
BEGIN
  FOREACH col IN ARRAY TG_ARGV LOOP
    IF moderation.is_objectionable(written ->> col) THEN
      RAISE EXCEPTION 'This includes language we don''t allow on Readrr. Please reword it and try again.'
        USING ERRCODE = 'P0001', HINT = 'objectionable_content';
    END IF;
  END LOOP;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION moderation.is_objectionable(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION moderation.reject_objectionable() FROM PUBLIC;

DROP TRIGGER IF EXISTS word_filter ON public.posts;
CREATE TRIGGER word_filter BEFORE INSERT OR UPDATE OF caption ON public.posts
  FOR EACH ROW EXECUTE FUNCTION moderation.reject_objectionable('caption');

DROP TRIGGER IF EXISTS word_filter ON public.comments;
CREATE TRIGGER word_filter BEFORE INSERT OR UPDATE OF content ON public.comments
  FOR EACH ROW EXECUTE FUNCTION moderation.reject_objectionable('content');

DROP TRIGGER IF EXISTS word_filter ON public.messages;
CREATE TRIGGER word_filter BEFORE INSERT OR UPDATE OF content ON public.messages
  FOR EACH ROW EXECUTE FUNCTION moderation.reject_objectionable('content');

DROP TRIGGER IF EXISTS word_filter ON public.swaps;
CREATE TRIGGER word_filter BEFORE INSERT OR UPDATE OF request_message, meetup_venue_name ON public.swaps
  FOR EACH ROW EXECUTE FUNCTION moderation.reject_objectionable('request_message', 'meetup_venue_name');

DROP TRIGGER IF EXISTS word_filter ON public.ratings;
CREATE TRIGGER word_filter BEFORE INSERT OR UPDATE OF comment ON public.ratings
  FOR EACH ROW EXECUTE FUNCTION moderation.reject_objectionable('comment');

DROP TRIGGER IF EXISTS word_filter ON public.users;
CREATE TRIGGER word_filter BEFORE INSERT OR UPDATE OF username, bio, city ON public.users
  FOR EACH ROW EXECUTE FUNCTION moderation.reject_objectionable('username', 'bio', 'city');
