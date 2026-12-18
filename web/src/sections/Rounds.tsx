import { PHASES, ROUNDS } from "@/demo/sample";
import { Card, Sample, SectionHead } from "./ui";

export function Rounds() {
  return (
    <section id="rounds" aria-labelledby="rounds-title" className="py-16 sm:py-24">
      <SectionHead eyebrow="02 · Rounds" title="Two rounds, two outcomes">
        <p id="rounds-title" className="sr-only">Rounds</p>
        Each round walks the same lifecycle. The on-chain trail will list every transaction in order.
      </SectionHead>
      <div className="grid gap-6 md:grid-cols-2">
        {ROUNDS.map((r) => {
          const ok = r.outcome === "Settled";
          return (
            <Card key={r.id} className="flex flex-col">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-lg font-semibold">Round {r.id}</h3>
                <span className="flex items-center gap-2">
                  <Sample />
                  <span className={`num rounded-full border px-2.5 py-0.5 text-xs ${ok ? "border-net/40 text-net" : "border-lock/40 text-lock"}`}>
                    {r.outcome}
                  </span>
                </span>
              </div>
              <p className="mb-5 text-[14px] leading-relaxed text-muted">
                {r.summary}
              </p>
              <ol className="space-y-0">
                {PHASES.filter((p) => r.trail.includes(p)).map((p, i, arr) => {
                  const last = i === arr.length - 1;
                  return (
                    <li key={p} className="relative flex gap-3 pb-4 last:pb-0">
                      {!last && <span className="absolute left-[5px] top-4 h-[calc(100%-8px)] w-px bg-hair" aria-hidden="true" />}
                      <span
                        className={`mt-1.5 h-[11px] w-[11px] flex-none rounded-full border ${
                          last ? (ok ? "border-net bg-net" : "border-lock bg-lock") : "border-muted/60 bg-bg"
                        }`}
                        aria-hidden="true"
                      />
                      <div className="min-w-0">
                        <p className="num text-[13px]">{p}</p>
                        <p className="text-xs text-muted">tx hash appears after testnet deploy</p>
                      </div>
                    </li>
                  );
                })}
              </ol>
            </Card>
          );
        })}
      </div>
    </section>
  );
}
