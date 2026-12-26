/** The demo books (the matrix the seed script encrypted for round 0) and shared copy. Nets and gross are derived from the matrix. */
export const DESKS = ["A", "B", "C", "D", "E"] as const;
export type Desk = (typeof DESKS)[number];

const usd = (n: number) => BigInt(n) * 1_000_000n;

/** debtor -> creditor, token units (6 decimals). */
export const OBLIGATIONS: ReadonlyArray<{ from: Desk; to: Desk; amount: bigint }> = [
  { from: "A", to: "B", amount: usd(800_000) },
  { from: "B", to: "C", amount: usd(800_000) },
  { from: "C", to: "D", amount: usd(800_000) },
  { from: "D", to: "E", amount: usd(800_000) },
  { from: "E", to: "A", amount: usd(800_000) },
  { from: "A", to: "C", amount: usd(100_000) },
  { from: "D", to: "A", amount: usd(20_000) },
  { from: "B", to: "E", amount: usd(80_000) },
];

/** matrix[debtor][creditor] */
export function buildMatrix(): Record<Desk, Record<Desk, bigint>> {
  const m = {} as Record<Desk, Record<Desk, bigint>>;
  for (const a of DESKS) {
    m[a] = {} as Record<Desk, bigint>;
    for (const b of DESKS) m[a][b] = 0n;
  }
  for (const o of OBLIGATIONS) m[o.from][o.to] += o.amount;
  return m;
}
export const MATRIX = buildMatrix();

export const GROSS: bigint = DESKS.reduce(
  (s, a) => s + DESKS.reduce((t, b) => t + MATRIX[a][b], 0n),
  0n,
);

/** Positive = owed to the desk (creditor); negative = the desk owes. */
export const NETS: Record<Desk, bigint> = Object.fromEntries(
  DESKS.map((d) => [
    d,
    DESKS.reduce((s, o) => s + MATRIX[o][d] - MATRIX[d][o], 0n),
  ]),
) as Record<Desk, bigint>;

export const OWED_BY_DEBTORS: bigint = DESKS.reduce((s, d) => (NETS[d] < 0n ? s - NETS[d] : s), 0n);
export const OWED_TO_CREDITORS: bigint = DESKS.reduce((s, d) => (NETS[d] > 0n ? s + NETS[d] : s), 0n);
/** Σ|net| across debtors = total moved through the pool. */
export const TOTAL_NET: bigint = OWED_TO_CREDITORS;

export const PHASES = [
  "Proposed",
  "Submitting",
  "Reconciling",
  "RevealPending",
  "Netting",
  "PayingIn",
  "PaymentRevealPending",
  "PayingOut",
  "Refunding",
  "Settled",
  "Unwound",
  "Failed",
] as const;
export type Phase = (typeof PHASES)[number];

export type RoundSample = {
  id: number;
  outcome: "Settled" | "Failed";
  publishTotals: boolean;
  /** phases the round passed through, lifecycle order */
  trail: Phase[];
  summary: string;
  /** pairs (debtor->creditor) whose two books disagreed */
  mismatched: Array<[Desk, Desk]>;
};

export const ROUNDS: RoundSample[] = [
  {
    id: 0,
    outcome: "Settled",
    publishTotals: true,
    trail: ["Proposed", "Submitting", "Reconciling", "RevealPending", "Netting", "PayingIn", "PaymentRevealPending", "PayingOut", "Settled"],
    summary: "Settled with totals published: gross and total net are public for this round.",
    mismatched: [],
  },
  {
    id: 1,
    outcome: "Failed",
    publishTotals: false,
    trail: ["Proposed", "Submitting", "Reconciling", "RevealPending", "Failed"],
    summary: "Books disagreed on one pair, so no net was ever computed and nothing moved.",
    mismatched: [["B", "C"]],
  },
];

/** Net payments into / out of the pool, derived from the nets. */
export const POOL_FLOWS = DESKS.filter((d) => NETS[d] !== 0n).map((d) => ({
  desk: d,
  direction: NETS[d] < 0n ? ("in" as const) : ("out" as const),
  amount: NETS[d] < 0n ? -NETS[d] : NETS[d],
}));

export const COPY = {
  explainer: "Netting: if A owes B $100, B owes C $100 and C owes A $100, nobody needs to move anything.",
  thesis:
    "These demo keys are public on purpose. Their secrecy is not what protects the nets — the on-chain access list is. Try it with your own wallet below.",
  banner:
    "Live on BNB Chain testnet (97). The five desks and their books are constructed for this demo; both rounds really ran on chain on 21 Dec 2026: phases are read from the contract, every transaction links to BscScan, and every decryption here is a real request.",
  audience:
    "For the treasury or operations team at a trading desk that ends each period owing stablecoins to some counterparties and being owed by others. They already know their own payables and receivables.",
  doesNot:
    "Nettle does not discover prices, match trades, lend, or settle disputes. If two desks' books disagree, the round fails and nothing moves. It does not hide who takes part.",
  hero: "Five desks owed each other $4.2M. Netting moved $180k. Nobody learned who owed whom.",
} as const;
