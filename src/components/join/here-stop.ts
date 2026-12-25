// The word every tab's "Keep my area where I am" sender stops on (card C15 item 37; CLAUDE.md: no
// position is sent after "keep" is off, after sign-out or after deletion). Turning "keep" off,
// deleting the stored position, signing out and deleting the account say it to every other tab of
// this browser at once. The message is the bare word: no position, no account id. Browser storage is
// never used for it. Kept apart from here-now.ts so the account page can say it without loading the
// sender, which has its own listener (a lazy chunk). Whoever else reads the phone's position while it
// is open listens by `onHereStop` (the post camera, components/posts/post-cam.ts).

/** The channel's name (not here-now's event name, which marks that the sender was loaded). */
export const HERE_CHANNEL = 'dm-here-stop';
/** The one message on it. */
export const HERE_STOP = 'stop';

/** Tells every other tab's sender to stop. Nothing happens where the browser has no BroadcastChannel. */
export function broadcastHereStop(): void {
  try {
    const channel = new BroadcastChannel(HERE_CHANNEL);
    channel.postMessage(HERE_STOP);
    channel.close();
  } catch {
    // No BroadcastChannel: each sender asks the switch's state itself before it reads (here-now.ts).
  }
}

/** Calls `stop` when another tab says it. Gives back the way to listen no more. */
export function onHereStop(stop: () => void): () => void {
  let channel: BroadcastChannel;
  try {
    channel = new BroadcastChannel(HERE_CHANNEL);
  } catch {
    return () => {}; // No BroadcastChannel: a phone's tab in the back is hidden, and whoever listens here rests then.
  }
  channel.onmessage = (event: MessageEvent) => void (event.data === HERE_STOP && stop());
  return () => channel.close();
}
