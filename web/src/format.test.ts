import { formatUsd } from "./format";

describe("formatUsd", () => {
  it("formats 6-decimal units as USD", () => {
    expect(formatUsd(4_200_000_000_000n)).toBe("$4,200,000");
    expect(formatUsd(0n)).toBe("$0");
    expect(formatUsd(-80_000_000_000n)).toBe("-$80,000");
  });
});
