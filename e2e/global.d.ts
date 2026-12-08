import type { MapController } from '../src/lib/map/controller';

declare global {
  interface Window {
    /** Set by MapView once the map is ready. */
    __deshmap?: MapController;
  }
}

export {};
