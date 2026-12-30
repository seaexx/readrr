-- =====================================================
-- 026: End an accepted swap without swapping
-- =====================================================
-- Until now the only way out of an accepted swap was to mark it complete, which
-- counted a swap that never happened, asked for ratings and hid the listing.
-- Either person can now end it. The swap becomes 'cancelled': no swap is
-- counted, the listing is untouched, and messages stop because sending needs an
-- 'accepted' swap. The same person can request the book again later (021).
-- =====================================================

ALTER TABLE public.swaps
  ADD COLUMN IF NOT EXISTS ended_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS ended_at TIMESTAMPTZ;

-- Reasons are kept apart from swaps because both people can read the swap row,
-- and we tell the person ending it that the reason stays private. RLS with no
-- policies: only the function below writes here, and only the team can read it.
CREATE TABLE IF NOT EXISTS public.swap_end_reasons (
  swap_id UUID PRIMARY KEY REFERENCES public.swaps(id) ON DELETE CASCADE,
  reason TEXT NOT NULL CHECK (reason IN ('wrong_book', 'no_time', 'no_reply', 'changed_mind')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE public.swap_end_reasons ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.swap_end_reasons FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.end_swap(swap_uuid UUID, end_reason TEXT)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  s public.swaps%ROWTYPE;
  caller UUID := auth.uid();
BEGIN
  IF caller IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  -- Locked so ending and confirming at the same moment can't both win.
  SELECT * INTO s FROM public.swaps WHERE id = swap_uuid FOR UPDATE;

  IF NOT FOUND OR caller NOT IN (s.requester_id, s.owner_id) THEN
    RAISE EXCEPTION 'Swap not found';
  END IF;

  IF s.status <> 'accepted' THEN
    RAISE EXCEPTION 'Swap is not in progress';
  END IF;

  UPDATE public.swaps
  SET status = 'cancelled', ended_by = caller, ended_at = NOW()
  WHERE id = swap_uuid;

  INSERT INTO public.swap_end_reasons (swap_id, reason) VALUES (swap_uuid, end_reason);
END;
$$;

REVOKE ALL ON FUNCTION public.end_swap(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.end_swap(UUID, TEXT) TO authenticated;
