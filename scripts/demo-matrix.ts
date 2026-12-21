// The headline demo matrix (6-decimal units). m[i][j] = what desk i owes desk j; desks A–E = 0–4.
const U = 1_000_000n;
const z = () => [0n, 0n, 0n, 0n, 0n];
export const demoMatrix: bigint[][] = (() => {
  const m = [z(), z(), z(), z(), z()];
  m[0][1] = 800_000n * U; m[1][2] = 800_000n * U; m[2][3] = 800_000n * U; m[3][4] = 800_000n * U; m[4][0] = 800_000n * U;
  m[0][2] = 100_000n * U; m[3][0] = 20_000n * U; m[1][4] = 80_000n * U;
  return m;
})();
export const GROSS = 4_200_000n * U;
export const NET = 180_000n * U;

/** Same books, except desk C's creditor-side entry for B→C is off by 1 unit: reconciliation must fail. */
export const failingOverride = { debtor: 1, creditor: 2, delta: 1n };

/** Row a desk submits: debtor row = what i owes each j; creditor row = what each j owes i. Self slot is 0 (ignored). */
export function rowFor(m: bigint[][], i: number, isDebtorRow: boolean, override?: typeof failingOverride): bigint[] {
  return m.map((_, j) => {
    if (j === i) return 0n;
    let v = isDebtorRow ? m[i][j] : m[j][i];
    if (override && !isDebtorRow && i === override.creditor && j === override.debtor) v += override.delta;
    return v;
  });
}
