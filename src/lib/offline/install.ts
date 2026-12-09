// Installing DeshMap (docs/SPEC.md §11 "Installable"). Chromium browsers offer the install with a
// `beforeinstallprompt` event, often before any component that could show a button exists, so it
// is caught here as the page starts (registerServiceWorker) and kept until someone asks for it.
// Browser only.

export interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let deferred: InstallPromptEvent | null = null;
const listeners = new Set<() => void>();
let listening = false;

function notify(): void {
  for (const listener of listeners) listener();
}

export function captureInstallPrompt(): void {
  if (listening || typeof window === 'undefined') return;
  listening = true;
  window.addEventListener('beforeinstallprompt', (event) => {
    // Not the browser's own mini-bar: DeshMap offers it where it helps (/following).
    event.preventDefault();
    deferred = event as InstallPromptEvent;
    notify();
  });
  window.addEventListener('appinstalled', () => {
    deferred = null;
    notify();
  });
}

/** For useSyncExternalStore: whether the browser offers to install now. */
export function subscribeInstall(onChange: () => void): () => void {
  listeners.add(onChange);
  return () => listeners.delete(onChange);
}

export function canInstall(): boolean {
  return deferred !== null;
}

/** Shows the browser's install dialog; true when the person installed. */
export async function promptInstall(): Promise<boolean> {
  const event = deferred;
  if (!event) return false;
  deferred = null;
  notify();
  await event.prompt();
  const choice = await event.userChoice;
  return choice.outcome === 'accepted';
}
