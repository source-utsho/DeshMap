-- The warehouse's cleaned current debarment list (e-GP register + BPPA list), keyed for
-- matching to firm_contract.contractor_key. Nothing dropped.
select debarment_key, source, firm, firm_key, address, scope, debar_period, debar_from,
       debar_to, debarred_by, reason, is_active, is_stayed
from public.firm_debarment
