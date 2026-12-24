// /data: where DeshMap's information comes from, how often it is refreshed, how places are found
// (docs/SPEC.md §12). No download and no API (card ND1). Long explanations belong in the page's own
// server-only content module, not here: everything in a namespace sent to the browser costs every visitor bytes.

export const data = {
  'page.title': 'তথ্য কোথা থেকে আসে',
  'page.intro': 'দেশম্যাপের তথ্যের উৎস, কত দিন পরপর হালনাগাদ হয়, আর কাজের জায়গা কতটা নিশ্চিত।',
} as const satisfies Record<string, string>;
