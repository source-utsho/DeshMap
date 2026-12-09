// /data: open data, the API guide, downloads, licences, how the data is made (docs/SPEC.md §12).
// Owner: the open-data session. Long explanations belong in the page's own server-only content
// module, not here: everything in a namespace sent to the browser costs every visitor bytes.

export const data = {
  'page.title': 'খোলা তথ্য',
  'page.intro': 'দেশম্যাপের সব তথ্য বিনা মূল্যে ব্যবহার করা যায়। নির্দেশিকা, ডাউনলোড আর লাইসেন্সের কথা এখানে থাকবে।',
} as const satisfies Record<string, string>;
