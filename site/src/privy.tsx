import { PrivyProvider } from "@privy-io/react-auth";
import { type ReactNode } from "react";
import { polygon } from "viem/chains";

const APP_ID = import.meta.env.VITE_PRIVY_APP_ID as string | undefined;

export const PRIVY_ENABLED = typeof APP_ID === "string" && APP_ID.length > 0;

export function MaybePrivyProvider({ children }: { children: ReactNode }) {
  if (!PRIVY_ENABLED) return <>{children}</>;
  return (
    <PrivyProvider
      appId={APP_ID as string}
      config={{
        loginMethods: ["email", "google", "wallet"],
        appearance: {
          theme: "dark",
          accentColor: "#35C9C0",
        },
        embeddedWallets: {
          ethereum: {
            createOnLogin: "all-users",
          },
        },
        supportedChains: [polygon],
      }}
    >
      {children}
    </PrivyProvider>
  );
}
