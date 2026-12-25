// How a run of the checks ends (reconcile.ts): what failed decides the exit status; a notice (a line that
// is printed and blocks nothing, ./about.ts) is neither passed nor failed and is counted by itself, so
// that "0 failed" does not hide it.

export type Counted = { name: string; ok: boolean; notice?: boolean };

export function summarise(checks: Counted[]): { failed: number; notices: string[]; line: string } {
  const notices = checks.filter((c) => c.notice).map((c) => c.name);
  const judged = checks.filter((c) => !c.notice);
  const failed = judged.filter((c) => !c.ok).length;
  return { failed, notices, line: `${judged.length - failed} passed, ${failed} failed, ${notices.length} ABOUT-HERE not blocking` };
}
