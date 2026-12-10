-- DDM relief allocation orders (index): programme, title, date, links and the districts and
-- upazilas the order names. Round 2, R1: record kind relief_order (R-<id>).
-- Left out: text_excerpt (the order's text: it names MPs and private persons), pages,
-- text_status (bookkeeping). Orders about MPs' or constituencies' allocations are not shown
-- (12_sources.sql). relief_allocation (rows read by a vision model, with people's names) is not
-- copied.
select id, program, title, order_date, fiscal_year, pdf_url, detail_url,
       districts_mentioned, upazilas_mentioned, scraped_at
from public.relief_orders
