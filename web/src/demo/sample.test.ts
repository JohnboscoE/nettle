import { DESKS, GROSS, NETS, OWED_BY_DEBTORS, OWED_TO_CREDITORS, TOTAL_NET } from "./sample";
import { formatUsd } from "@/format";

describe("sample data", () => {
  it("nets computed from the matrix match the brief", () => {
    const usd = (n: bigint) => n / 1_000_000n;
    expect(Object.fromEntries(DESKS.map((d) => [d, usd(NETS[d])]))).toEqual({
      A: -80_000n, B: -80_000n, C: 100_000n, D: -20_000n, E: 80_000n,
    });
    expect(formatUsd(GROSS)).toBe("$4,200,000");
    expect(formatUsd(TOTAL_NET)).toBe("$180,000");
  });
  it("conserves value", () => {
    expect(DESKS.reduce((s, d) => s + NETS[d], 0n)).toBe(0n);
    expect(OWED_BY_DEBTORS).toBe(OWED_TO_CREDITORS);
  });
});
