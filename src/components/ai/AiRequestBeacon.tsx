'use client';

// Renders nothing visible. Once the page is shown in a browser, asks for a plain explanation of this
// work (./actions.ts). Only a real view counts: prefetches and crawlers run no script.

import { useEffect } from 'react';
import { requestAiText } from './actions';

export function AiRequestBeacon({ recordId, sourceHash }: { recordId: string; sourceHash: string }) {
  useEffect(() => {
    let done = false;
    // After the page settles, so the request never competes with what the visitor came to see.
    const timer = window.setTimeout(() => {
      if (done) return;
      done = true;
      requestAiText(recordId).catch(() => {});
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [recordId]);
  return <span hidden data-testid="ai-pending" data-record-id={recordId} data-source-hash={sourceHash} />;
}
