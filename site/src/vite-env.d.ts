/// <reference types="vite/client" />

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
