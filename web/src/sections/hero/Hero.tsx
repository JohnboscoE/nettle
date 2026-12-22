import { Suspense, lazy, useEffect, useState } from 'react';
import '@fontsource-variable/geist-mono';
import { NetFallback } from './NetFallback';
import { GROSS_TOTAL, NET_TOTAL, REDUCTION_PCT, STAGES } from './particles';

const ParticleField = lazy(() => import('./ParticleField').then((m) => ({ default: m.ParticleField })));

const AMBER = '#f5b14c';
const MINT = '#5eead4';
const MONO: React.CSSProperties = {
  fontFamily: "'Geist Mono Variable', ui-monospace, SFMono-Regular, monospace",
  fontVariantNumeric: 'tabular-nums',
};
const usd = (n: number) => '$' + n.toLocaleString('en-US');

function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false,
  );
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const on = () => setReduced(mq.matches);
    mq.addEventListener?.('change', on);
    return () => mq.removeEventListener?.('change', on);
  }, []);
  return reduced;
}

function Tile({ label, value, color }: { label: string; value: string; color: string }) {
  return (
    <div className="rounded-2xl border px-4 py-3 text-left" style={{ borderColor: 'rgba(255,255,255,0.08)', background: 'rgba(255,255,255,0.03)' }}>
      <div className="flex items-center justify-between gap-3 text-[10px] uppercase tracking-[0.14em]" style={{ ...MONO, color: '#8b95a8' }}>
        <span>{label}</span>
        <span className="normal-case tracking-normal opacity-80">round 0</span>
      </div>
      <div className="mt-1 text-xl font-medium md:text-3xl" style={{ ...MONO, color }}>{value}</div>
    </div>
  );
}

export function Hero() {
  const reduced = useReducedMotion();
  const [failed, setFailed] = useState(false);
  const [stage, setStage] = useState(0);
  const animated = !reduced && !failed;
  const shown = animated ? stage : 2;
  const cur = STAGES[shown];

  return (
    <section
      id="top"
      className="relative isolate flex min-h-[100svh] w-full overflow-hidden"
      style={{ background: 'radial-gradient(ellipse 70% 60% at 70% 45%, rgba(94,234,212,0.06), transparent 70%), #05070d', color: '#e6ebf5' }}
    >
      {animated ? (
        <Suspense fallback={<div className="absolute inset-0" aria-hidden="true" />}>
          <ParticleField stage={stage} onAdvance={setStage} onUnsupported={() => setFailed(true)} />
        </Suspense>
      ) : (
        <NetFallback />
      )}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,rgba(5,7,13,0.9),rgba(5,7,13,0.7)_55%,rgba(5,7,13,0.15))] md:bg-[linear-gradient(90deg,rgba(5,7,13,0.94),rgba(5,7,13,0.78)_38%,rgba(5,7,13,0)_70%)]"
      />

      <div className="relative z-10 flex w-full flex-col items-center justify-center px-6 pb-32 pt-16 text-center md:items-start md:px-14 md:pb-24 md:text-left">
        <div className="max-w-2xl">
          <h1 className="text-[1.7rem] font-semibold leading-[1.15] tracking-tight md:text-5xl md:leading-[1.1]">
            Five desks owed each other <span style={{ color: AMBER }}>$4.2M</span>. Netting moved{' '}
            <span style={{ color: MINT }}>$180k</span>. Nobody learned who owed whom.
          </h1>

          <div className="mt-6 grid grid-cols-2 gap-3 md:max-w-md">
            <Tile label="Gross" value={usd(GROSS_TOTAL)} color={AMBER} />
            <Tile label="Net" value={usd(NET_TOTAL)} color={MINT} />
          </div>
          <p className="mt-3 text-sm" style={{ ...MONO, color: '#8b95a8' }}>
            <span style={{ color: MINT }}>{'\u2212' + REDUCTION_PCT.toFixed(1)}%</span> moved
          </p>

          <div className="mt-6 flex flex-col items-stretch gap-3 sm:flex-row md:items-center">
            <a
              href="#how"
              className="rounded-full px-5 py-3 text-center text-sm font-medium transition-opacity hover:opacity-90"
              style={{ background: MINT, color: '#05070d' }}
            >
              See how it works
            </a>
            <a
              href="#desks"
              className="rounded-full border px-5 py-3 text-center text-sm font-medium transition-colors hover:bg-white/5"
              style={{ borderColor: 'rgba(255,255,255,0.16)', color: '#e6ebf5' }}
            >
              Check the privacy claim
            </a>
          </div>
        </div>
      </div>

      <div className="absolute bottom-6 left-0 right-0 z-10 flex flex-col items-center gap-3 px-6 md:flex-row md:items-center md:justify-between md:px-14">
        <div
          aria-live="polite"
          className="rounded-full border px-4 py-2 text-xs md:text-sm"
          style={{ ...MONO, borderColor: 'rgba(255,255,255,0.08)', background: 'rgba(5,7,13,0.65)', color: cur.color, backdropFilter: 'blur(8px)' }}
        >
          {cur.caption}
        </div>
        {animated && (
          <nav aria-label="Animation stage" className="flex gap-1.5">
            {STAGES.map((s, i) => (
              <button
                key={s.key}
                type="button"
                aria-current={i === shown ? 'step' : undefined}
                onClick={() => setStage(i)}
                className="flex items-center gap-2 rounded-full border px-3 py-1.5 text-[11px] transition-colors"
                style={{
                  ...MONO,
                  borderColor: i === shown ? s.color : 'rgba(255,255,255,0.08)',
                  color: i === shown ? '#e6ebf5' : '#8b95a8',
                  background: 'rgba(5,7,13,0.55)',
                }}
              >
                <span className="inline-block h-1.5 w-1.5 rounded-full" style={{ background: s.color, opacity: i === shown ? 1 : 0.4 }} />
                {i + 1} {s.label}
              </button>
            ))}
          </nav>
        )}
      </div>
    </section>
  );
}
