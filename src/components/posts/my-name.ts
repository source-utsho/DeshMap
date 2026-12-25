// The name a post will stand under, asked while the finger is still on "Post" (GET /api/auth/account).
// No page holds it: the phone keeps the pages it has seen, and is often shared.

/** A tap that did not open the sheet (the finger moved on) is not asked for again within this time. */
const FRESH_MS = 10_000;

let asked: { at: number; answer: Promise<Response> } | null = null;

export function askName(): void {
  if (asked && Date.now() - asked.at < FRESH_MS) return;
  const answer = fetch('/api/auth/account', { credentials: 'same-origin', cache: 'no-store', signal: AbortSignal.timeout?.(15_000) });
  asked = { at: Date.now(), answer };
  // Only a name is kept. Who was nobody at the tap may have signed in by the time it is taken: with a passkey that is a matter of seconds.
  const forget = () => {
    if (asked?.answer === answer) asked = null;
  };
  answer.then((got) => got.ok || forget(), forget);
}

/** The answer to that question, for one reader; asked now, if nobody has. */
export function takeName(): Promise<Response> {
  askName();
  const { answer } = asked!;
  asked = null;
  return answer;
}
