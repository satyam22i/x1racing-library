
-- ============================================================================
-- COMMUNITY LIBRARY — RESERVATIONS MIGRATION
-- Part 2 of the X1Racing assignment.
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. RESERVATIONS TABLE
-- ----------------------------------------------------------------------------

CREATE TABLE public.reservations (
    id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    member_id    uuid NOT NULL REFERENCES public.members(id) ON DELETE CASCADE,
    book_id      uuid NOT NULL REFERENCES public.books(id) ON DELETE CASCADE,
    status       text NOT NULL DEFAULT 'waiting'
                 CHECK (status IN ('waiting', 'notified', 'fulfilled', 'cancelled')),
    created_at   timestamptz NOT NULL DEFAULT now(),
    notified_at  timestamptz,
    fulfilled_at timestamptz,
    cancelled_at timestamptz
);

-- ----------------------------------------------------------------------------
-- 2. PREVENT DUPLICATE OPEN RESERVATIONS
-- A member can have only one active reservation for the same book.
-- ----------------------------------------------------------------------------

CREATE UNIQUE INDEX idx_reservations_unique_open
ON public.reservations (member_id, book_id)
WHERE status IN ('waiting', 'notified');

-- ----------------------------------------------------------------------------
-- 3. PERFORMANCE INDEXES
-- ----------------------------------------------------------------------------

CREATE INDEX idx_reservations_book
ON public.reservations (book_id);

CREATE INDEX idx_reservations_member
ON public.reservations (member_id);

CREATE INDEX idx_reservations_waiting
ON public.reservations (created_at)
WHERE status = 'waiting';

-- ----------------------------------------------------------------------------
-- 4. ROW LEVEL SECURITY
-- ----------------------------------------------------------------------------

ALTER TABLE public.reservations ENABLE ROW LEVEL SECURITY;

-- Members can see only their own reservations.
CREATE POLICY reservations_own_read
ON public.reservations
FOR SELECT
USING (auth.uid() = member_id);

-- Members can create reservations for themselves.
CREATE POLICY reservations_own_insert
ON public.reservations
FOR INSERT
WITH CHECK (auth.uid() = member_id);

-- Members can update only their own reservations.
CREATE POLICY reservations_own_update
ON public.reservations
FOR UPDATE
USING (auth.uid() = member_id)
WITH CHECK (auth.uid() = member_id);

-- ----------------------------------------------------------------------------
-- 5. VERIFY BOOK IS CURRENTLY UNAVAILABLE BEFORE RESERVATION
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.check_book_unavailable()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_copies_total integer;
    v_active_loans integer;
BEGIN
    SELECT copies_total
    INTO v_copies_total
    FROM public.books
    WHERE id = NEW.book_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Book does not exist';
    END IF;

    SELECT COUNT(*)
    INTO v_active_loans
    FROM public.loans
    WHERE book_id = NEW.book_id
      AND returned_on IS NULL;

    IF v_active_loans < v_copies_total THEN
        RAISE EXCEPTION 'Book is currently available. Reservation not required.';
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_check_book_unavailable
BEFORE INSERT ON public.reservations
FOR EACH ROW
EXECUTE FUNCTION public.check_book_unavailable();

-- ----------------------------------------------------------------------------
-- 6. NOTIFY NEXT MEMBER WHEN A BOOK IS RETURNED
-- Marks the oldest waiting reservation as notified.
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.notify_next_reservation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_reservation_id uuid;
BEGIN
    IF OLD.returned_on IS NULL AND NEW.returned_on IS NOT NULL THEN

        SELECT id
        INTO v_reservation_id
        FROM public.reservations
        WHERE book_id = NEW.book_id
          AND status = 'waiting'
        ORDER BY created_at ASC, id ASC
        LIMIT 1
        FOR UPDATE;

        IF v_reservation_id IS NOT NULL THEN
            UPDATE public.reservations
            SET status = 'notified',
                notified_at = now()
            WHERE id = v_reservation_id;
        END IF;

    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_notify_next_reservation
AFTER UPDATE OF returned_on ON public.loans
FOR EACH ROW
EXECUTE FUNCTION public.notify_next_reservation();

-- ----------------------------------------------------------------------------
-- 7. VERIFICATION BLOCK
-- ----------------------------------------------------------------------------

DO $$
DECLARE
    v_ok boolean;
BEGIN

    -- Check 1: Table and foreign keys.
    SELECT
        to_regclass('public.reservations') IS NOT NULL
        AND (
            SELECT COUNT(*)
            FROM information_schema.table_constraints
            WHERE table_schema = 'public'
              AND table_name = 'reservations'
              AND constraint_type = 'FOREIGN KEY'
        ) = 2
    INTO v_ok;

    RAISE NOTICE '[1/3] reservations table and foreign keys ........ %',
        CASE WHEN v_ok THEN 'PASS' ELSE 'FAIL' END;

    IF NOT v_ok THEN
        RAISE EXCEPTION 'Reservation table verification failed';
    END IF;

    -- Check 2: RLS and policies.
    SELECT
        (
            SELECT relrowsecurity
            FROM pg_class
            WHERE oid = 'public.reservations'::regclass
        )
        AND (
            SELECT COUNT(*)
            FROM pg_policies
            WHERE schemaname = 'public'
              AND tablename = 'reservations'
        ) >= 3
    INTO v_ok;

    RAISE NOTICE '[2/3] RLS and member policies ................. %',
        CASE WHEN v_ok THEN 'PASS' ELSE 'FAIL' END;

    IF NOT v_ok THEN
        RAISE EXCEPTION 'RLS verification failed';
    END IF;

    -- Check 3: Duplicate prevention and notification trigger.
    SELECT
        EXISTS (
            SELECT 1
            FROM pg_indexes
            WHERE schemaname = 'public'
              AND indexname = 'idx_reservations_unique_open'
              AND indexdef ILIKE '%UNIQUE%'
        )
        AND EXISTS (
            SELECT 1
            FROM pg_trigger
            WHERE tgname = 'trg_notify_next_reservation'
              AND NOT tgisinternal
        )
        AND EXISTS (
            SELECT 1
            FROM pg_trigger
            WHERE tgname = 'trg_check_book_unavailable'
              AND NOT tgisinternal
        )
    INTO v_ok;

    RAISE NOTICE '[3/3] Duplicate prevention and notification .. %',
        CASE WHEN v_ok THEN 'PASS' ELSE 'FAIL' END;

    IF NOT v_ok THEN
        RAISE EXCEPTION 'Reservation rules verification failed';
    END IF;

END;
$$;

COMMIT;
