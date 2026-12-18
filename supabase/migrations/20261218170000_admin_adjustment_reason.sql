-- Adds a ledger reason for admin score adjustments.
-- Kept in its own migration so the new enum value is committed before later
-- migrations reference it.
alter type public.ledger_reason add value if not exists 'adminAdjustment';
