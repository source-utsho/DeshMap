-- Which e-GP tender each World Bank award notice or BPPA report is about (core.tender_match,
-- copied from the warehouse's matchers), usable matches only (World Bank W1/W2 without conflict,
-- BPPA T1/T2/T3/T3V). Round 2, R1: a matched record joins its e-GP work instead of making a new one.
select source, source_key, tender_id, tier
from core.tender_match
where usable
