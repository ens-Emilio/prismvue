/// <reference types="vite/client" />

export {};

declare global {
  interface ImportMetaEnv {
    readonly VITE_APP_URL: string;
    readonly VITE_PLAYGROUND_URL: string;
    readonly VITE_WEBSOCKET_URL: string;
    readonly VITE_POCKETBASE_URL: string;
  }

  interface ImportMeta {
    readonly env: ImportMetaEnv;
  }
}
