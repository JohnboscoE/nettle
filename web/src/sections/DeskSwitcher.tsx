import { useState } from "react";
import { Lock } from "lucide-react";
import { COPY, DESKS, NETS, ROUNDS, type Desk } from "@/demo/sample";
import { formatUsd } from "@/format";
import { cn } from "@/lib/utils";
import { Card, Sample, SectionHead } from "./ui";

export function netLine(net: bigint): string {
  if (net < 0n) return `You owe ${formatUsd(-net)}`;
  if (net > 0n) return `You are owed ${formatUsd(net)}`;
  return "You net to zero";
}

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

export function DeskSwitcher() {
  const [desk, setDesk] = useState<Desk>("A");
  const [roundId, setRoundId] = useState<0 | 1>(0);
  const others = DESKS.filter((d) => d !== desk);
  const failed = ROUNDS[roundId].outcome === "Failed";
  const mine = ROUNDS[roundId].mismatched.filter(([a, b]) => a === desk || b === desk);

  return (
    <section id="desks" aria-labelledby="desks-title" className="py-16 sm:py-24">
      <SectionHead eyebrow="03 · Desk switcher" title="Each desk sees only its own net">
        <p id="desks-title" className="sr-only">Desk switcher</p>
        <p data-testid="thesis">{COPY.thesis}</p>
      </SectionHead>

      <div className="mb-6 flex flex-wrap items-center gap-4">
        <Segmented label="Desk" options={DESKS} value={desk} onChange={setDesk} render={(d) => d} />
        <Segmented label="Round" options={["0", "1"] as const} value={String(roundId) as "0" | "1"}
          onChange={(v) => setRoundId(v === "0" ? 0 : 1)} render={(v) => `Round ${v}`} />
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <Card>
          <div className="mb-4 flex items-center justify-between gap-2">
            <h3 className="num text-sm text-muted">Desk {desk} · Round {roundId}</h3>
            <Sample />
          </div>
          {failed ? (
            <div data-testid="own-view">
              {mine.length ? (
                mine.map(([a, b]) => (
                  <p key={a + b} className="num text-2xl text-lock sm:text-3xl">{a}→{b} disagreed</p>
                ))
              ) : (
                <p className="text-2xl font-semibold text-fg sm:text-3xl">Your pairs matched</p>
              )}
              <p className="mt-3 text-sm leading-relaxed text-muted">
                No net was computed for this round, so there is nothing to decrypt. Desks only learn whether their own pairs matched.
              </p>
            </div>
          ) : (
            <div data-testid="own-view">
              <p className="num text-2xl text-net sm:text-3xl">{netLine(NETS[desk])}</p>
              <p className="mt-3 text-sm leading-relaxed text-muted">
                Sample value. Live, desk {desk}&apos;s key decrypts this from the chain through the Zama relayer.
              </p>
            </div>
          )}
        </Card>

        <div className="grid gap-3 sm:grid-cols-2" data-testid="locked-tiles">
          {others.map((o) => (
            <div key={o} className="rounded-[16px] border border-hair bg-white/[0.02] p-4" data-testid="locked-tile">
              <div className="mb-2 flex items-center gap-2 text-lock">
                <Lock className="h-4 w-4" aria-hidden="true" />
                <span className="num text-xs">Desk {o}&apos;s net</span>
              </div>
              <p className="text-[13.5px] leading-snug">
                {`Desk ${desk}'s key asks the Zama relayer to decrypt desk ${o}'s net`}
              </p>
              <p className="mt-2 text-xs text-muted">Live check available after testnet deploy</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
