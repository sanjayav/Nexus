/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_DEMO_PASSWORD?: string
  readonly VERCEL_API_URL?: string
  /** Mainland deployments: ICP 备案号 and 公安联网备案号 shown in public-page footers. */
  readonly VITE_CN_ICP?: string
  readonly VITE_CN_PSB?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
