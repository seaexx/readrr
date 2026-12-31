-- 030: Allow "Poor" as a book condition. The app has always offered it, but the
-- live constraint left it out, so listing a book in poor condition failed.
ALTER TABLE public.posts DROP CONSTRAINT IF EXISTS posts_condition_check;
ALTER TABLE public.posts ADD CONSTRAINT posts_condition_check
  CHECK (condition IS NULL OR condition IN ('new', 'like_new', 'good', 'acceptable', 'poor'));
