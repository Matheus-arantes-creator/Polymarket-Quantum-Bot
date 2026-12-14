/**
 * This component is ONLY rendered when PRIVY_ENABLED is true,
 * meaning PrivyProvider is guaranteed to be in the React tree.
 */
import { useEffect } from "react";
import { usePrivy, useWallets } from "@privy-io/react-auth";

interface Props {
  setEmbeddedAddress: (v: string | null) => void;
  setAccessToken: (v: string | null) => void;
  useExternal: boolean;
  setUseExternal: (v: boolean) => void;
  externalFrom: string;
  setExternalFrom: (v: string) => void;
  embeddedLabel: string;
  externalLabel: string;
}

const WALLET_RE = /^0x[a-fA-F0-9]{40}$/;

export function PrivyWalletPicker({
  setEmbeddedAddress,
  setAccessToken,
  useExternal,
  setUseExternal,
  externalFrom,
  setExternalFrom,
  embeddedLabel,
  externalLabel,
}: Props) {
  const { getAccessToken } = usePrivy();
  const { wallets } = useWallets();

  const embedded = wallets.find((w) => w.walletClientType === "privy");

  useEffect(() => {
    setEmbeddedAddress(embedded ? embedded.address : null);
  }, [embedded?.address, setEmbeddedAddress]);

  useEffect(() => {
    getAccessToken()
      .then((tok) => setAccessToken(tok))
      .catch(() => setAccessToken(null));
  }, [getAccessToken, setAccessToken]);

  const externalOk = WALLET_RE.test(externalFrom.trim());

  return (
    <div className="wallet-section">
      {embedded ? (
        <div className="radio-group">
          <label className="radio-opt">
            <input
              type="radio"
              name="wallet-src"
              checked={!useExternal}
              onChange={() => setUseExternal(false)}
            />
            {embeddedLabel}: <code>{embedded.address}</code>
          </label>
          <label className="radio-opt">
            <input
              type="radio"
              name="wallet-src"
              checked={useExternal}
              onChange={() => setUseExternal(true)}
            />
            {externalLabel}
          </label>
        </div>
      ) : (
        <p className="meta-line">{externalLabel}</p>
      )}
      {(useExternal || !embedded) ? (
        <label>
          <input
            value={externalFrom}
            onChange={(event) => setExternalFrom(event.target.value)}
            autoComplete="off"
            placeholder="0x..."
          />
          {externalFrom.length > 0 && !externalOk ? (
            <span className="warn">Endereço 0x inválido</span>
          ) : null}
        </label>
      ) : null}
    </div>
  );
}
