/** A small typed event emitter: `on` returns the function that removes the handler. */
export class Emitter<Events extends Record<string, unknown>> {
  private handlers: { [K in keyof Events]?: Set<(payload: Events[K]) => void> } = {};

  on<K extends keyof Events>(event: K, handler: (payload: Events[K]) => void): () => void {
    const set = (this.handlers[event] ??= new Set());
    set.add(handler);
    return () => {
      set.delete(handler);
    };
  }

  emit<K extends keyof Events>(event: K, payload: Events[K]): void {
    // Copied first: a handler may remove itself (or another) while the event is being delivered.
    for (const handler of [...(this.handlers[event] ?? [])]) handler(payload);
  }

  clear(): void {
    this.handlers = {};
  }
}
