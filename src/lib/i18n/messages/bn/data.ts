// /data: open data, the API guide, downloads, licences, how the data is made (docs/SPEC.md §12).
// Owner: the open-data session. Long explanations belong in the page's own server-only content
// module, not here: everything in a namespace sent to the browser costs every visitor bytes.

export const data = {
  'page.title': 'খোলা তথ্য',
  'page.intro': 'দেশম্যাপের সব তথ্য যে কেউ বিনা মূল্যে নামাতে আর নিজের কাজে ব্যবহার করতে পারেন: এক ফাইলে সব, এপিআই আর OCDS।',
} as const satisfies Record<string, string>;
