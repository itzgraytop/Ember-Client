import type { EmberBridgeApi } from '../preload/index';

declare global {
  interface Window {
    ember: EmberBridgeApi;
  }
}

export {};
