/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly DROPBOX_APP_KEY?: string;
  readonly VITE_COMMIT_HASH?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
