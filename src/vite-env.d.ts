/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** "off" for frontend-only projects. Written to .env by `init-project --no-backend`. */
  readonly VITE_BACKEND?: string;
  readonly VITE_BACKEND_URL?: string;
  readonly VITE_BACKEND_TOKEN?: string;
}
