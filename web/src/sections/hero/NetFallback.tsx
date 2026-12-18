import { DESKS, NET_FLOWS, POOL } from './particles';

/** Static SVG of the net flows: used for reduced-motion and when WebGL is unavailable. */
export function NetFallback() {
  const cx = 200, cy = 150, R = 105;
  const pts = [...DESKS.map((_, k) => {
    const a = Math.PI / 2 - (k * 2 * Math.PI) / 5;
    return [cx + R * Math.cos(a), cy - R * Math.sin(a)] as const;
  }), [cx, cy] as const];
  return (
    <svg
      viewBox="0 0 400 300"
      role="img"
      aria-label="Net settlement flows through a central pool: A, B and D pay in; C and E are paid out"
      className="absolute inset-0 h-full w-full object-contain md:translate-x-[18%] max-md:translate-y-[18%] max-md:scale-90"
      preserveAspectRatio="xMidYMid meet"
    >
      <defs>
        <marker id="hero-arrow" viewBox="0 0 8 8" refX="6" refY="4" markerWidth="5" markerHeight="5" orient="auto">
          <path d="M0 0L8 4L0 8z" fill="#5eead4" />
        </marker>
      </defs>
      {NET_FLOWS.map((f, i) => {
        const [x1, y1] = pts[f.from];
        const [x2, y2] = pts[f.to];
        return (
          <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke="#5eead4" strokeOpacity={0.7}
            strokeWidth={1 + f.amount / 40000} strokeLinecap="round" markerEnd="url(#hero-arrow)" />
        );
      })}
      {pts.map(([x, y], i) => (
        <g key={i}>
          <circle cx={x} cy={y} r={i === POOL ? 11 : 8} fill="#05070d" stroke="#5eead4" strokeWidth={1.5} />
          <text x={x} y={y + 3.5} textAnchor="middle" fontSize="10" fill="#e6ebf5"
            style={{ fontFamily: "'Geist Mono Variable', ui-monospace, monospace" }}>
            {i === POOL ? 'P' : DESKS[i]}
          </text>
        </g>
      ))}
    </svg>
  );
}
