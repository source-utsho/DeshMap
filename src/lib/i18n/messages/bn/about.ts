// /about and /corrections. Long text belongs in the page's server-only content, not here (see data.ts).

export const about = {
  'page.title': 'দেশম্যাপ সম্পর্কে',
  'corrections.title': 'ভুল জানান বা জবাব দিন',
} as const satisfies Record<string, string>;
