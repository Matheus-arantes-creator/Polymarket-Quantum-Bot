/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_PRIVY_APP_ID?: string;
  readonly VITE_ENGINE_API_URL?: string;
  readonly VITE_PRIVY_KEY_QUORUM_ID?: string;
  readonly VITE_PRIVY_POLICY_ID?: string;
  readonly VITE_ENGINE_MOCK?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

interface EthereumProvider {
  request: (args: { method: string }) => Promise<string[]>;
}

interface Window {
  ethereum?: EthereumProvider;
}

declare module "qrcode" {
  export function toDataURL(
    text: string,
    options?: {
      margin?: number;
      width?: number;
      color?: { dark?: string; light?: string };
    },
  ): Promise<string>;
}
