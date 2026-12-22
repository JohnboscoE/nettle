import { useState } from "react";
import { Lock, Scale, Send } from "lucide-react";
import { COPY, DESKS, GROSS, MATRIX, NETS, TOTAL_NET } from "@/demo/sample";
import { formatUsd } from "@/format";
import { Card, Sample, SectionHead } from "./ui";

const NODES = { A: { x: 150, y: 28 }, B: { x: 270, y: 196 }, C: { x: 30, y: 196 } } as const;
const EDGES: Array<["A" | "B" | "C", "A" | "B" | "C"]> = [["A", "B"], ["B", "C"], ["C", "A"]];

function CycleDemo() {
  const [netted, setNetted] = useState(false);
  const r = 22;
  return (
    <Card className="flex flex-col items-center gap-4">
      <svg viewBox="0 0 300 230" className="w-full max-w-[340px]" role="img"
        aria-label={netted ? "Three desks, no arrows: nothing moves" : "A owes B 100, B owes C 100, C owes A 100"}>
        <defs>
          <marker id="arrow-gross" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M0 0 L10 5 L0 10 z" fill="#f5b14c" />
          </marker>
        </defs>
        {EDGES.map(([a, b]) => {
          const p = NODES[a], q = NODES[b];
          const dx = q.x - p.x, dy = q.y - p.y, len = Math.hypot(dx, dy);
          const ux = dx / len, uy = dy / len;
          const x1 = p.x + ux * (r + 4), y1 = p.y + uy * (r + 4);
          const x2 = q.x - ux * (r + 8), y2 = q.y - uy * (r + 8);
          const mx = (x1 + x2) / 2 - uy * 14, my = (y1 + y2) / 2 + ux * 14;
          return (
            <g key={a + b} style={{ transition: "opacity 700ms ease", opacity: netted ? 0 : 1 }} data-testid="cycle-arrow">
              <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#f5b14c" strokeWidth="2" markerEnd="url(#arrow-gross)" />
              <text x={mx} y={my} fill="#f5b14c" fontSize="12" textAnchor="middle" dominantBaseline="middle"
                style={{ fontFamily: "var(--font-mono)" }}>$100</text>
            </g>
          );
        })}
        {(Object.keys(NODES) as Array<keyof typeof NODES>).map((k) => (
          <g key={k}>
            <circle cx={NODES[k].x} cy={NODES[k].y} r={r} fill="#0a0e18" stroke={netted ? "#5eead4" : "rgba(255,255,255,0.25)"}
              style={{ transition: "stroke 700ms ease" }} />
            <text x={NODES[k].x} y={NODES[k].y} fill="#e6ebf5" fontSize="14" textAnchor="middle" dominantBaseline="central"
              style={{ fontFamily: "var(--font-mono)" }}>{k}</text>
          </g>
        ))}
        <text x="150" y="130" textAnchor="middle" fill="#5eead4" fontSize="14"
          style={{ fontFamily: "var(--font-mono)", transition: "opacity 700ms ease 300ms", opacity: netted ? 1 : 0 }}>
          nothing moves
        </text>
      </svg>
      <button
        type="button"
        aria-pressed={netted}
        onClick={() => setNetted((v) => !v)}
        className="min-h-11 rounded-full border border-net/40 bg-net/10 px-5 text-sm font-medium text-net transition-colors hover:bg-net/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-net"
      >
        {netted ? "Show the debts again" : "Net it"}
      </button>
    </Card>
  );
}

const ONCHAIN_STEPS = [
  { Icon: Lock, text: "Each desk submits both sides of its books, encrypted." },
  { Icon: Scale, text: "The contract checks every pair matches \u2014 without decrypting it." },
  { Icon: Send, text: "Only each desk's net moves, through one pool, so transfers look alike." },
];

const k = (n: bigint) => (n === 0n ? "·" : `${n / 1_000_000_000n}k`);

export function HowNetting() {
  return (
    <section id="how" aria-labelledby="how-title" className="py-16 sm:py-24">
      <SectionHead eyebrow="01 · How netting works" title="Cancel the loops, move only the remainder">
        <p id="how-title" className="sr-only">How netting works</p>
        <p data-testid="explainer">{COPY.explainer}</p>
        <p className="mt-3" data-testid="audience">{COPY.audience}</p>
        <p className="mt-2 text-[13.5px]" data-testid="does-not">{COPY.doesNot}</p>
      </SectionHead>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <CycleDemo />
        <Card className="flex flex-col justify-between gap-6">
          <p className="text-[15px] leading-relaxed text-muted">
            Real books are messier than a clean loop. Five desks, eight obligations, one tangle. The same idea
            applies: only each desk&apos;s overall balance has to move.
          </p>
          <div>
            <h3 className="num mb-3 text-xs uppercase tracking-[0.14em] text-muted">What Nettle does on-chain</h3>
            <ol className="space-y-3">
              {ONCHAIN_STEPS.map(({ Icon, text }, i) => (
                <li key={text} className="flex items-start gap-3 rounded-xl border border-hair bg-white/[0.02] p-3.5">
                  <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-net/30 bg-net/10 text-net">
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <p className="text-[15px] leading-snug text-foreground">
                    <span className="num mr-2 text-xs text-muted">{i + 1}</span>
                    {text}
                  </p>
                </li>
              ))}
            </ol>
          </div>
        </Card>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Card>
          <div className="mb-3 flex items-center justify-between gap-2">
            <h3 className="text-sm font-medium text-gross">Gross: who owes whom</h3>
            <Sample label="seed input" />
          </div>
          <div className="overflow-x-auto">
            <table className="num w-full border-collapse text-center text-[13px]">
              <caption className="sr-only">Gross obligations, debtor rows to creditor columns, in thousands of dollars</caption>
              <thead>
                <tr className="text-muted">
                  <th scope="col" className="p-1.5 text-left font-normal">owes →</th>
                  {DESKS.map((d) => <th key={d} scope="col" className="p-1.5 font-normal">{d}</th>)}
                </tr>
              </thead>
              <tbody>
                {DESKS.map((a) => (
                  <tr key={a} className="border-t border-hair">
                    <th scope="row" className="p-1.5 text-left font-normal text-muted">{a}</th>
                    {DESKS.map((b) => (
                      <td key={b} className={MATRIX[a][b] === 0n ? "p-1.5 text-muted/40" : "p-1.5 text-gross"}
                        aria-label={`${a} owes ${b} ${formatUsd(MATRIX[a][b])}`}>
                        {k(MATRIX[a][b])}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="num mt-3 text-sm text-gross">gross {formatUsd(GROSS)}</p>
          <p className="mt-2 text-xs leading-relaxed text-muted">
            The books the seed script encrypted and submitted for round 0. On chain these entries exist only as ciphertexts.
          </p>
        </Card>

        <Card>
          <div className="mb-3 flex items-center justify-between gap-2">
            <h3 className="text-sm font-medium text-net">Net: what actually moves</h3>
            <Sample label="from the input" />
          </div>
          <ul className="num space-y-2 text-[13px]">
            {DESKS.map((d) => {
              const n = NETS[d];
              return (
                <li key={d} className="flex items-center justify-between border-t border-hair pt-2 first:border-0 first:pt-0">
                  <span className="text-muted">Desk {d}</span>
                  <span className="text-net">
                    {n < 0n ? `owes ${formatUsd(-n)}` : n > 0n ? `owed ${formatUsd(n)}` : "nets to zero"}
                  </span>
                </li>
              );
            })}
          </ul>
          <p className="num mt-3 text-sm text-net">moved {formatUsd(TOTAL_NET)}</p>
          <p className="mt-2 text-xs leading-relaxed text-muted">
            Worked out here from the input. The desk switcher below decrypts each desk&apos;s net as the chain computed it.
          </p>
        </Card>
      </div>
    </section>
  );
}
