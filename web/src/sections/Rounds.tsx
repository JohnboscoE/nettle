import { ChevronRight, ExternalLink, TriangleAlert } from "lucide-react";
import { DEPLOYMENT, addressUrl, deskLabel, groupByPhase, txUrl, type RoundRecord } from "@/live/chain";
import { useLivePhases } from "@/live/context";
import type { Phase } from "@/demo/sample";
import { Card, SectionHead } from "./ui";

const EXPECTED: Record<RoundRecord["kind"], Phase> = { settled: "Settled", failed: "Failed" };

const SUMMARY: Record<RoundRecord["kind"], string> = {
  settled:
    "All five books matched. Nets were computed under encryption, debtors paid into the pool and creditors were paid out. Totals were published for this round.",
  failed:
    "Books disagreed on one pair, so no net was ever computed and nothing moved. Desk C's entry for what B owes it was off by one unit.",
};

const short = (h: string) => `${h.slice(0, 8)}…${h.slice(-6)}`;

function subjectLabel(subject?: string): string {
  if (!subject) return "";
  if (subject === "true" || subject === "false") return `proof: ${subject}`;
  const [addr, side] = subject.split(":");
  return side ? `${deskLabel(addr)} · ${side} row` : deskLabel(addr);
}

function PhaseBadge({ round, live }: { round: RoundRecord; live: ReturnType<typeof useLivePhases>[number] }) {
  if (!live || live.state === "loading") {
    return <span className="num rounded-full border border-hair px-2.5 py-0.5 text-xs text-muted">reading chain…</span>;
  }
  if (live.state === "error") {
    return <span className="num rounded-full border border-hair px-2.5 py-0.5 text-xs text-muted" title={live.raw}>chain unreachable</span>;
  }
  const ok = live.value === "Settled";
  const bad = live.value === "Failed" || live.value === "Unwound";
  return (
    <span
      data-testid={`phase-${round.id}`}
      className={`num rounded-full border px-2.5 py-0.5 text-xs ${ok ? "border-net/40 text-net" : bad ? "border-lock/40 text-lock" : "border-hair text-fg"}`}
    >
      {live.value}
    </span>
  );
}

export function Rounds() {
  const rounds = DEPLOYMENT.rounds;
  const phases = useLivePhases(rounds.map((r) => r.id));

  return (
    <section id="rounds" aria-labelledby="rounds-title" className="py-16 sm:py-24">
      <SectionHead eyebrow="02 · Rounds" title="Two rounds, two outcomes, all on chain">
        <p id="rounds-title" className="sr-only">Rounds</p>
        Both rounds ran on BNB Chain testnet against{" "}
        <a className="num text-fg underline decoration-hair underline-offset-4 hover:decoration-net" href={addressUrl(DEPLOYMENT.nettle)} target="_blank" rel="noreferrer">
          Nettle {short(DEPLOYMENT.nettle)}
        </a>
        . The phase badge is read live from the contract; every transaction links to BscScan.
      </SectionHead>
      <div className="grid gap-6 md:grid-cols-2">
        {rounds.map((r) => {
          const live = phases[r.id];
          const stale = live?.state === "ok" && live.value !== EXPECTED[r.kind];
          const groups = groupByPhase(r.txs);
          return (
            <Card key={r.id} className="flex flex-col">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-lg font-semibold">Round {r.id}</h3>
                <PhaseBadge round={r} live={live} />
              </div>
              {stale && live?.state === "ok" && (
                <p role="alert" className="mb-4 flex items-start gap-2 rounded-xl border border-lock/40 bg-lock/10 p-3 text-sm text-lock">
                  <TriangleAlert className="mt-0.5 h-4 w-4 flex-none" aria-hidden="true" />
                  The chain says {live.value}, but this round was recorded as {EXPECTED[r.kind]}. The live phase is shown.
                </p>
              )}
              <p className="mb-2 text-[14px] leading-relaxed text-muted">{SUMMARY[r.kind]}</p>
              <p className="num mb-5 text-xs text-muted">
                {r.txs.length} transactions · blocks {r.fromBlock.toLocaleString("en-US")}–{r.toBlock.toLocaleString("en-US")}
              </p>
              <ol className="space-y-0">
                {groups.map((g, i) => {
                  const last = i === groups.length - 1;
                  return (
                    <li key={g.phase} className="relative flex gap-3 pb-4 last:pb-0" data-testid="phase-group">
                      {!last && <span className="absolute left-[5px] top-4 h-[calc(100%-8px)] w-px bg-hair" aria-hidden="true" />}
                      <span className="mt-1.5 h-[11px] w-[11px] flex-none rounded-full border border-muted/60 bg-bg" aria-hidden="true" />
                      <details className="min-w-0 flex-1 group">
                        <summary className="num flex cursor-pointer list-none items-center gap-1 text-[13px] marker:hidden [&::-webkit-details-marker]:hidden">
                          <ChevronRight className="h-3.5 w-3.5 text-muted transition-transform group-open:rotate-90" aria-hidden="true" />
                          {g.phase} <span className="text-muted">· {g.txs.length} tx{g.txs.length > 1 ? "s" : ""}</span>
                        </summary>
                        <ul className="mt-2 space-y-1.5">
                          {g.txs.map((t) => (
                            <li key={t.hash} className="flex flex-wrap items-baseline gap-x-2 text-xs">
                              <span className="num text-fg/90">{t.action}</span>
                              <span className="text-muted">{subjectLabel(t.subject)}</span>
                              <a
                                href={txUrl(t.hash)}
                                target="_blank"
                                rel="noreferrer"
                                className="num inline-flex items-center gap-1 text-muted underline decoration-hair underline-offset-2 hover:text-net"
                              >
                                {short(t.hash)}
                                <ExternalLink className="h-3 w-3" aria-hidden="true" />
                              </a>
                            </li>
                          ))}
                        </ul>
                      </details>
                    </li>
                  );
                })}
                <li className="relative flex gap-3">
                  <span
                    className={`mt-1.5 h-[11px] w-[11px] flex-none rounded-full border ${r.kind === "settled" ? "border-net bg-net" : "border-lock bg-lock"}`}
                    aria-hidden="true"
                  />
                  <p className="num text-[13px]">{EXPECTED[r.kind]}</p>
                </li>
              </ol>
            </Card>
          );
        })}
      </div>
    </section>
  );
}
