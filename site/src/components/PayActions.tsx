import { useEffect, useRef } from "react";
import { useDepositFunds, useWallets } from "@privy-io/react-auth";
import type { Lang } from "../i18n/types";
import { encodeTransfer, POLYGON_CHAIN, usdcUnits } from "../usdc";

interface Order {
  order_id: string;
  price_usdc: string;
  from_wallet: string;
  receiving_wallet: string;
  usdc: string;
  status: string;
  balance_units?: string | null;
}

interface Props {
  order: Order;
  lang: Lang;
  payUsdc: string;
  payCard: string;
  partner: string;
  waiting: string;
  busy: boolean;
  cardArmed: boolean;
  onHash: (hash: string) => void;
  onArmCard: () => void;
  onError: () => void;
  showUsdc?: boolean;
  showCard?: boolean;
}

export function PayActions({ order, lang, payUsdc, payCard, partner, waiting, busy, cardArmed, onHash, onArmCard, onError, showUsdc = true, showCard = true }: Props) {
  const { wallets } = useWallets();
  const { depositFunds } = useDepositFunds();
  const sent = useRef(false);
  const embedded = wallets.find((wallet) => wallet.walletClientType === "privy");

  async function sendUsdc() {
    if (sent.current || busy) return;
    const units = usdcUnits(order.price_usdc);
    const data = encodeTransfer(order.receiving_wallet, units);
    const from = order.from_wallet;
    try {
      const wallet = wallets.find((item) => item.address.toLowerCase() === from.toLowerCase()) ?? embedded;
      if (!wallet) {
        const eth = (window as unknown as { ethereum?: { request: (args: unknown) => Promise<unknown> } }).ethereum;
        if (!eth) {
          onError();
          return;
        }
        await eth.request({ method: "wallet_switchEthereumChain", params: [{ chainId: POLYGON_CHAIN }] }).catch(() => undefined);
        const hash = await eth.request({
          method: "eth_sendTransaction",
          params: [{ from, to: order.usdc, data, value: "0x0" }],
        });
        if (typeof hash === "string") {
          sent.current = true;
          onHash(hash);
        }
        return;
      }
      const provider = await wallet.getEthereumProvider();
      await provider.request({ method: "wallet_switchEthereumChain", params: [{ chainId: POLYGON_CHAIN }] }).catch(() => undefined);
      const hash = await provider.request({
        method: "eth_sendTransaction",
        params: [{ from: wallet.address, to: order.usdc, data, value: "0x0" }],
      });
      if (typeof hash === "string") {
        sent.current = true;
        onHash(hash);
      }
    } catch {
      onError();
    }
  }

  useEffect(() => {
    if (!cardArmed || sent.current) return;
    const have = order.balance_units ? BigInt(order.balance_units) : 0n;
    if (have >= usdcUnits(order.price_usdc)) {
      void sendUsdc();
    }
    // sendUsdc fecha sobre a ordem atual
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cardArmed, order.balance_units, order.price_usdc]);

  async function openCard() {
    onArmCard();
    const address = embedded?.address ?? order.from_wallet;
    try {
      await depositFunds({
        destination: { asset: "usdc", chain: "polygon", wallet: address },
        fiat: {
          source: { defaultAsset: lang === "pt" ? "brl" : "usd" },
          defaultAmount: order.price_usdc,
          environment: "production",
        },
      });
    } catch {
      /* o cliente fechou o modal ou o parceiro recusou */
    }
  }

  return (
    <div className="stack">
      {showUsdc ? (
        <button className="btn block" type="button" disabled={busy} onClick={() => { void sendUsdc(); }}>
          {payUsdc}
        </button>
      ) : null}
      {showCard ? (
        <button className="ghost block" type="button" disabled={busy} onClick={() => { void openCard(); }}>
          {payCard}
        </button>
      ) : null}
      {showCard ? <p className="meta-line">{partner}</p> : null}
      {cardArmed && showCard ? <p>{waiting}</p> : null}
    </div>
  );
}
