// A sheet takes one history entry of its own, so that the phone's Back closes it and stays on the page.

/**
 * Called when the sheet opens, with the mark its entry is known by. An entry of the sheet's from before
 * (the browser's Forward, a page loaded again) is taken over.
 *
 * The `#…` goes from the page's own address: it has brought the reader there, and with it Chrome jumps to that
 * place again when the sheet closes, however far they have gone since. By the browser's own method, because
 * Next's router would draw the page again under the sheet; the sheet's closing tells it the address.
 *
 * `__NA` is the router's mark. The page's own entry has none after a tap on a link within the page
 * (#record-…); without it the router would take the sheet's address for the page's.
 */
export function takeEntry(mark: string, address?: string): void {
  const { pathname, search, hash } = window.location;
  if (history.state?.[mark] !== true) {
    if (hash) History.prototype.replaceState.call(history, history.state, '', pathname + search);
    history.pushState({ ...history.state, __NA: true, [mark]: true }, '', address);
  } else if (address) history.replaceState(history.state, '', address);
}
