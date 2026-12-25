// A sheet takes one history entry of its own, so that the phone's Back closes it and stays on the page.

/**
 * Called when the sheet opens, with the mark its entry is known by. An entry of the sheet's from before
 * (the browser's Forward, a page loaded again) is taken over.
 *
 * `__NA` is the mark of Next's router. The page's own entry has none after a tap on a link within the page
 * (#record-…); without it the router would take the sheet's address for the page's.
 *
 * `manual`: the page stands still when the entry goes again. With a `#…` in its address Chrome jumps there
 * the first time, however far the reader has gone since. Nothing scrolls under a sheet, so nothing has to be
 * put back; a moment later the browser minds the place again, for a way back from another page.
 */
export function takeEntry(mark: string, address?: string): void {
  if (history.state?.[mark] !== true) {
    history.scrollRestoration = 'manual';
    history.pushState({ ...history.state, __NA: true, [mark]: true }, '', address);
    history.scrollRestoration = 'auto';
  } else if (address) history.replaceState(history.state, '', address);
  const gone = () => {
    if (history.state?.[mark] === true) return;
    window.removeEventListener('popstate', gone);
    setTimeout(() => (history.scrollRestoration = 'auto'), 100);
  };
  window.addEventListener('popstate', gone);
}
