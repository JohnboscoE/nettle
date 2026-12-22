import { useState } from "react";
import { BookCheck, KeyRound, RotateCw, Wallet } from "lucide-react";
import { createWalletClient, custom, type Address, type EIP1193Provider, type Hex, type WalletClient } from "viem";
import { bscTestnet } from "viem/chains";
import { formatUsd } from "@/format";
import { DEMO_DESKS, DEPLOYMENT } from "@/live/chain";
import { useLive } from "@/live/context";
import type { Outcome } from "@/fhe/client";
import { Card, SectionHead } from "./ui";

const SETTLED = DEPLOYMENT.rounds.find((r) => r.kind === "settled")!;

type PublicFacts = { matched: boolean; paid: boolean; gross: bigint; net: bigint };

function getProvider(): EIP1193Provider | undefined {
  return typeof window === "undefined" ? undefined : (window as unknown as { ethereum?: EIP1193Provider }).ethereum;
}

const isRejection = (e: unknown) => (e as { code?: number })?.code === 4001;

function Btn({ onClick, busy, children, icon }: { onClick: () => void; busy?: boolean; children: React.ReactNode; icon: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={busy}
      className="inline-flex min-h-11 items-center gap-2 rounded-full border border-hair bg-net/10 px-5 text-sm text-net hover:bg-net/15 disabled:opacity-60"
    >
      {busy ? <RotateCw className="h-4 w-4 animate-spin" aria-hidden="true" /> : icon}
      {children}
    </button>
  );
}

export function Verify() {
  const { chain, fhe } = useLive();
  const [facts, setFacts] = useState<{ state: "idle" | "busy" } | { state: "done"; out: Outcome<PublicFacts> }>({ state: "idle" });
  const [wallet, setWallet] = useState<{ client: WalletClient; account: Address; chainId: number } | null>(null);
  const [walletNote, setWalletNote] = useState<string | null>(null);
  const [attempts, setAttempts] = useState<Record<string, Outcome<unknown> | "busy">>({});
  const provider = getProvider();

  async function readPublic() {
    setFacts({ state: "busy" });
    try {
      const [matchedH, paidH, totals] = await Promise.all([
        chain.allMatchedOf(SETTLED.id), chain.allPaidOf(SETTLED.id), chain.totalsOf(SETTLED.id),
      ]);
      const hs: Hex[] = [matchedH, paidH, totals.gross, totals.net];
      const out = await fhe.publicDecrypt(hs);
      if (out.kind !== "ok") return setFacts({ state: "done", out });
      const v = (h: Hex) => out.value[h.toLowerCase() as Hex];
      setFacts({
        state: "done",
        out: { kind: "ok", value: { matched: v(matchedH) === true, paid: v(paidH) === true, gross: BigInt(v(totals.gross) as bigint), net: BigInt(v(totals.net) as bigint) } },
      });
    } catch (e) {
      setFacts({ state: "done", out: { kind: "unavailable", raw: e instanceof Error ? e.message.split("\n")[0] : String(e) } });
    }
  }

  async function connect() {
    if (!provider) return;
    setWalletNote(null);
    try {
      const client = createWalletClient({ chain: bscTestnet, transport: custom(provider) });
      const [account] = await client.requestAddresses();
      const chainId = await client.getChainId();
      setWallet({ client, account, chainId });
    } catch (e) {
      setWalletNote(isRejection(e) ? "You declined the connection. Nothing was shared." : `Could not connect: ${(e as Error).message}`);
    }
  }

  async function switchChain() {
    if (!wallet) return;
    try {
      await wallet.client.switchChain({ id: bscTestnet.id });
    } catch (e) {
      if (isRejection(e)) return setWalletNote("You declined the network switch.");
      try {
        await wallet.client.addChain({ chain: bscTestnet });
      } catch (e2) {
        return setWalletNote(isRejection(e2) ? "You declined adding BNB Chain testnet." : `Could not switch: ${(e2 as Error).message}`);
      }
    }
    setWallet({ ...wallet, chainId: await wallet.client.getChainId() });
  }

  async function tryAll() {
    if (!wallet) return;
    for (const d of DEMO_DESKS) {
      setAttempts((s) => ({ ...s, [d.label]: "busy" }));
      const { netDebit } = await chain.netOf(SETTLED.id, d.address);
      const out = await fhe.userDecrypt([netDebit], DEPLOYMENT.nettle, { kind: "wallet", walletClient: wallet.client, account: wallet.account });
      setAttempts((s) => ({ ...s, [d.label]: out }));
      if (out.kind === "declined") break; // do not keep prompting someone who said no
    }
  }

  const onChain97 = wallet?.chainId === 97;

  return (
    <section id="verify" aria-labelledby="verify-title" className="py-16 sm:py-24">
      <SectionHead eyebrow="04 · Verify with your wallet" title="Check it yourself, at zero gas">
        <p id="verify-title" className="sr-only">Verify with your wallet</p>
        <span data-testid="no-gas">
          Verification sends no transaction and costs no gas. Your wallet signs one off-chain message, nothing is broadcast, and nothing about your wallet changes.
        </span>
      </SectionHead>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <h3 className="mb-1 text-sm font-medium">1 · What anyone can read (no wallet)</h3>
          <p className="mb-4 text-[13.5px] leading-relaxed text-muted">
            Round {SETTLED.id} made four results public. This asks the Zama relayer to decrypt them, with their KMS signatures.
          </p>
          {facts.state !== "done" ? (
            <Btn onClick={readPublic} busy={facts.state === "busy"} icon={<BookCheck className="h-4 w-4" aria-hidden="true" />}>
              {facts.state === "busy" ? "Decrypting…" : "Read the public results"}
            </Btn>
          ) : facts.out.kind === "ok" ? (
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm" data-testid="public-facts">
              <dt className="text-muted">Books reconcile</dt><dd className="num text-net">{String(facts.out.value.matched)}</dd>
              <dt className="text-muted">Everyone paid</dt><dd className="num text-net">{String(facts.out.value.paid)}</dd>
              <dt className="text-muted">Gross owed</dt><dd className="num">{formatUsd(facts.out.value.gross)}</dd>
              <dt className="text-muted">Moved after netting</dt><dd className="num">{formatUsd(facts.out.value.net)}</dd>
            </dl>
          ) : (
            <div role="status" className="text-sm">
              <p>Relayer unavailable.</p>
              <p className="num mt-1 break-all text-xs text-muted">{facts.out.kind === "unavailable" || facts.out.kind === "refused" ? facts.out.raw : ""}</p>
              <button type="button" onClick={readPublic} className="mt-2 text-xs text-net underline underline-offset-2">Retry</button>
            </div>
          )}
        </Card>

        <Card>
          <h3 className="mb-1 text-sm font-medium">2 · Try to read a desk&apos;s net with your own wallet</h3>
          <p className="mb-4 text-[13.5px] leading-relaxed text-muted">
            Your address is not on any net&apos;s access list, so every attempt should be refused. You sign one decryption permit; we then ask for each desk&apos;s net and show the answer verbatim.
          </p>
          {!provider ? (
            <p data-testid="no-wallet" className="text-sm text-muted">
              This step needs a browser wallet such as MetaMask. Everything else on this page works without one.
            </p>
          ) : !wallet ? (
            <Btn onClick={connect} icon={<Wallet className="h-4 w-4" aria-hidden="true" />}>Connect wallet</Btn>
          ) : !onChain97 ? (
            <div data-testid="switch-network">
              <p className="mb-3 text-sm">Your wallet is on chain {wallet.chainId}. The permit must be signed on BNB Chain testnet (97).</p>
              <Btn onClick={switchChain} icon={<Wallet className="h-4 w-4" aria-hidden="true" />}>Switch to BNB Chain testnet</Btn>
            </div>
          ) : (
            <div>
              <p className="num mb-3 break-all text-xs text-muted">Connected: {wallet.account}</p>
              <Btn onClick={tryAll} busy={Object.values(attempts).includes("busy")} icon={<KeyRound className="h-4 w-4" aria-hidden="true" />}>
                Try every desk&apos;s net
              </Btn>
              <ul className="mt-4 space-y-2">
                {DEMO_DESKS.map((d) => {
                  const a = attempts[d.label];
                  if (!a) return null;
                  return (
                    <li key={d.label} className="text-sm" data-testid="wallet-attempt">
                      <span className="num mr-2">{d.label}</span>
                      {a === "busy" ? (
                        <span className="text-muted">asking…</span>
                      ) : a.kind === "refused" ? (
                        <><span className="text-lock">refused</span><span className="num mt-1 block break-all text-[11.5px] text-muted">{a.raw}</span></>
                      ) : a.kind === "declined" ? (
                        <span className="text-muted">You declined to sign — nothing was sent. This is not a refusal from the access list.</span>
                      ) : a.kind === "unavailable" ? (
                        <><span className="text-muted">relayer unavailable</span><span className="num mt-1 block break-all text-[11.5px] text-muted">{a.raw}</span></>
                      ) : (
                        <span role="alert" className="text-lock">A value came back. This would be a privacy failure; please report it.</span>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
          {walletNote && <p role="status" className="mt-3 text-sm text-muted">{walletNote}</p>}
        </Card>
      </div>
    </section>
  );
}
