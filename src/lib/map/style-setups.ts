// When code that adds sources and layers to the map may run. Kept apart from the map engine (which
// imports MapLibre) so the rule can be tested without a browser.
//
// The rule: a setup runs as soon as a style is ready for sources and layers, and again every time a
// new style replaces it (a theme or language change), because a new style drops whatever was added
// to the old one. "Ready" is MapLibre's `style.load` event, not `map.isStyleLoaded()`: that one stays
// false until every tile has arrived, so a setup that waited on it would miss the first load.

export type StyleSetup<M> = (map: M) => void;

export class StyleSetups<M> {
  private readonly setups = new Set<StyleSetup<M>>();
  private ready = false;

  /**
   * @param map passed to every setup
   * @param afterRun called once after the setups each time a style becomes ready
   */
  constructor(
    private readonly map: M,
    private readonly afterRun: () => void = () => {},
  ) {}

  /** True between a style becoming ready and the next restyle starting. */
  get isReady(): boolean {
    return this.ready;
  }

  /** Runs `setup` now if a style is ready, and after every later style load. Returns the way to stop. */
  add(setup: StyleSetup<M>): () => void {
    this.setups.add(setup);
    if (this.ready) this.run(setup);
    return () => {
      this.setups.delete(setup);
    };
  }

  /** Call on MapLibre's `style.load`. */
  styleLoaded(): void {
    this.ready = true;
    for (const setup of this.setups) this.run(setup);
    this.afterRun();
  }

  /** Call just before replacing the style: until it has loaded, nothing may be added to it. */
  styleChanging(): void {
    this.ready = false;
  }

  /** Call when a restyle left the old style in place after all: it is ready as it was, nothing to redo. */
  resume(): void {
    this.ready = true;
  }

  clear(): void {
    this.setups.clear();
    this.ready = false;
  }

  private run(setup: StyleSetup<M>): void {
    // One broken layer must not take the others (or the map) down with it.
    try {
      setup(this.map);
    } catch (error) {
      console.error('[map] a style setup failed', error);
    }
  }
}
