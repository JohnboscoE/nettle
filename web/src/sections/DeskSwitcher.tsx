import { useState } from "react";
import { KeyRound, Lock, RotateCw } from "lucide-react";
import type { Hex } from "viem";
import { COPY } from "@/demo/sample";
import { formatUsd } from "@/format";
import { cn } from "@/lib/utils";
import { DEMO_DESKS, DEPLOYMENT, type DemoDesk } from "@/live/chain";
import { useLive } from "@/live/context";
import type { Clear, Outcome } from "@/fhe/client";
import { Card, SectionHead } from "./ui";

export function netLine(net: bigint): string {
  if (net < 0n) return `You owe ${formatUsd(-net)}`;
  if (net > 0n) return `You are owed ${formatUsd(net)}`;
  return "You net to zero";
}

const LETTERS = ["A", "B", "C", "D", "E"] as const;
type Letter = (typeof LETTERS)[number];
const deskOf = (l: Letter): DemoDesk => DEMO_DESKS[LETTERS.indexOf(l)];

function Segmented<T extends string>({
  label, options, value, onChange, render,
}: {
  label: string; options: readonly T[]; value: T; onChange: (v: T) => void; render?: (v: T) => string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-full border border-hair bg-white/[0.03] p-1">
      {options.map((o) => (
        <button
          key={o}
          type="button"
          role="radio"
          aria-checked={value === o}
          onClick={() => onChange(o)}
          className={cn(
            "num min-h-10 min-w-10 rounded-full px-3.5 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-net",
            value === o ? "bg-net/15 text-net" : "text-muted hover:text-fg",
          )}
        >
          {render ? render(o) : o}
        </button>
      ))}
    </div>
  );
}

/** Re-orders a decryption result to match the requested handles (the relayer keys results by handle, order not promised). */
async function inOrder(handles: Hex[], p: Promise<Outcome<Record<Hex, Clear>>>): Promise<Outcome<Clear[]>> {
  const out = await p;
  if (out.kind !== "ok") return out;
  return { kind: "ok", value: handles.map((h) => out.value[h.toLowerCase() as Hex]) };
}

type Run<T> = { state: "idle" } | { state: "busy" } | { state: "done"; out: Outcome<T> };

/** Small state machine around one decryption attempt; results are cached per key. */
function useAttempts<T>() {
  const [runs, setRuns] = useState<Record<string, Run<T>>>({});
  const get = (k: string): Run<T> => runs[k] ?? { state: "idle" };
  async function start(k: string, attempt: () => Promise<Outcome<T>>) {
    setRuns((s) => ({ ...s, [k]: { state: "busy" } }));
    const out = await attempt();
    setRuns((s) => ({ ...s, [k]: { state: "done", out } }));
  }
  return { get, start };
}

function ActionButton({ busy, onClick, children }: { busy: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={busy}
      className="inline-flex min-h-10 items-center gap-2 rounded-full border border-hair bg-net/10 px-4 text-sm text-net hover:bg-net/15 disabled:opacity-60"
    >
      {busy ? <RotateCw className="h-4 w-4 animate-spin" aria-hidden="true" /> : <KeyRound className="h-4 w-4" aria-hidden="true" />}
      {busy ? "Asking the relayer… (first time: loading the decryption library, up to a minute)" : children}
    </button>
  );
}

function Unavailable({ raw, retry }: { raw: string; retry: () => void }) {
  return (
    <div role="status" className="text-sm">
      <p className="text-fg">Relayer unavailable. The BscScan trail above still works.</p>
      <p className="num mt-1 break-all text-xs text-muted">{raw}</p>
      <button type="button" onClick={retry} className="mt-2 text-xs text-net underline underline-offset-2">Retry</button>
    </div>
  );
}

export function DeskSwitcher() {
  const { chain, fhe } = useLive();
  const [desk, setDesk] = useState<Letter>("A");
  const [roundId, setRoundId] = useState<0 | 1>(0);
  const own = useAttempts<Clear[]>();
  const cross = useAttempts<Clear[]>();

  const me = deskOf(desk);
  const others = LETTERS.filter((d) => d !== desk);
  const round = DEPLOYMENT.rounds.find((r) => r.id === roundId)!;
  const failed = round.kind === "failed";
  const ownKey = `${roundId}:${desk}`;
  const signer = { kind: "local" as const, privateKey: me.privateKey };

  async function decryptOwnNet() {
    const { netDebit, netCredit } = await chain.netOf(roundId, me.address);
    return inOrder([netDebit, netCredit], fhe.userDecrypt([netDebit, netCredit], DEPLOYMENT.nettle, signer));
  }

  async function decryptOwnPairs() {
    const handles: Hex[] = [];
    for (const o of others) {
      handles.push(await chain.pairMatchOf(roundId, me.address, deskOf(o).address));
      handles.push(await chain.pairMatchOf(roundId, deskOf(o).address, me.address));
    }
    return inOrder(handles, fhe.userDecrypt(handles, DEPLOYMENT.nettle, signer));
  }

  async function tryOther(o: Letter) {
    const { netDebit } = await chain.netOf(roundId, deskOf(o).address);
    // Deliberately asks with the CURRENT desk's key for ANOTHER desk's handle; the answer is whatever comes back.
    return inOrder([netDebit], fhe.userDecrypt([netDebit], DEPLOYMENT.nettle, signer));
  }

  const ownRun = own.get(ownKey);

  function renderOwn() {
    if (ownRun.state !== "done") {
      return (
        <div>
          <p className="mb-4 text-sm leading-relaxed text-muted">
            {failed
              ? `Desk ${desk}'s key asks the relayer whether each of its eight pairs matched. Only the two desks in a pair may read its result.`
              : `Desk ${desk}'s key signs a decryption request for its own net, read from the chain.`}
          </p>
          <ActionButton busy={ownRun.state === "busy"} onClick={() => own.start(ownKey, failed ? decryptOwnPairs : decryptOwnNet)}>
            {failed ? `Check desk ${desk}'s pairs` : `Decrypt desk ${desk}'s net`}
          </ActionButton>
        </div>
      );
    }
    const out = ownRun.out;
    if (out.kind === "unavailable") return <Unavailable raw={out.raw} retry={() => own.start(ownKey, failed ? decryptOwnPairs : decryptOwnNet)} />;
    if (out.kind !== "ok") {
      return <p className="num break-all text-sm text-lock">{out.kind === "refused" ? out.raw : "Signature declined."}</p>;
    }
    if (failed) {
      const bad: string[] = [];
      let i = 0;
      const vals = out.value;
      for (const o of others) {
        if (vals[i++] === false) bad.push(`${desk}→${o}`);
        if (vals[i++] === false) bad.push(`${o}→${desk}`);
      }
      return (
        <div>
          {bad.length ? (
            bad.map((p) => <p key={p} className="num text-2xl text-lock sm:text-3xl">{p} disagreed</p>)
          ) : (
            <p className="text-2xl font-semibold text-fg sm:text-3xl">Your pairs matched</p>
          )}
          <p className="mt-3 text-sm leading-relaxed text-muted">
            Decrypted live with desk {desk}&apos;s key. No net was computed in this round, so there is no net to decrypt.
          </p>
        </div>
      );
    }
    const [debit, credit] = out.value as bigint[];
    return (
      <div>
        <p className="num text-2xl text-net sm:text-3xl">{netLine(credit - debit)}</p>
        <p className="mt-3 text-sm leading-relaxed text-muted">Decrypted live from BSC testnet with desk {desk}&apos;s key, through the Zama relayer.</p>
      </div>
    );
  }

  return (
    <section id="desks" aria-labelledby="desks-title" className="py-16 sm:py-24">
      <SectionHead eyebrow="03 · Desk switcher" title="Each desk sees only its own net">
        <p id="desks-title" className="sr-only">Desk switcher</p>
        <p data-testid="thesis">{COPY.thesis}</p>
      </SectionHead>

      <div className="mb-6 flex flex-wrap items-center gap-4">
        <Segmented label="Desk" options={LETTERS} value={desk} onChange={setDesk} render={(d) => d} />
        <Segmented label="Round" options={["0", "1"] as const} value={String(roundId) as "0" | "1"}
          onChange={(v) => setRoundId(v === "0" ? 0 : 1)} render={(v) => `Round ${v}`} />
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <Card>
          <div className="mb-4 flex items-center justify-between gap-2">
            <h3 className="num text-sm text-muted">Desk {desk} · Round {roundId}</h3>
            <span className="num rounded-full border border-net/30 px-2 py-0.5 text-[10px] uppercase tracking-wider text-net">live</span>
          </div>
          <div data-testid="own-view">{renderOwn()}</div>
        </Card>

        <div className="grid gap-3 sm:grid-cols-2" data-testid="locked-tiles">
          {others.map((o) => {
            const k = `${roundId}:${desk}->${o}`;
            const run = cross.get(k);
            return (
              <div key={o} className="rounded-[16px] border border-hair bg-white/[0.02] p-4" data-testid="locked-tile">
                <div className="mb-2 flex items-center gap-2 text-lock">
                  <Lock className="h-4 w-4" aria-hidden="true" />
                  <span className="num text-xs">Desk {o}&apos;s net</span>
                </div>
                {failed ? (
                  <p className="text-[13.5px] leading-snug text-muted">No net was computed in round 1, so there is nothing to ask for.</p>
                ) : run.state !== "done" ? (
                  <>
                    <p className="mb-3 text-[13.5px] leading-snug">{`Desk ${desk}'s key asks to decrypt desk ${o}'s net`}</p>
                    <ActionButton busy={run.state === "busy"} onClick={() => cross.start(k, () => tryOther(o))}>Try it</ActionButton>
                  </>
                ) : run.out.kind === "refused" ? (
                  <div data-testid="refusal">
                    <p className="text-[13px] text-lock">Refused. The SDK checked the on-chain access list; its answer, verbatim:</p>
                    <p className="num mt-2 break-all text-[11.5px] leading-snug text-muted">{run.out.raw}</p>
                  </div>
                ) : run.out.kind === "unavailable" ? (
                  <Unavailable raw={run.out.raw} retry={() => cross.start(k, () => tryOther(o))} />
                ) : run.out.kind === "ok" ? (
                  <p role="alert" className="text-[13px] text-lock">The relayer returned a value. This would be a privacy failure; please report it.</p>
                ) : (
                  <p className="text-[13px] text-muted">Signature declined.</p>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
