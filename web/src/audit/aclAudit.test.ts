import { runAudit, expectedPerMember, type AuditInput } from "./aclAudit";

const a = (n: number) => `0x${n.toString(16).padStart(40, "0")}` as `0x${string}`;
const h = (n: number) => `0x${n.toString(16).padStart(64, "0")}` as `0x${string}`;

function fixture(n = 2, publish = true): AuditInput {
  const members = Array.from({ length: n }, (_, i) => a(i + 1));
  const events: AuditInput["events"] = [];
  let k = 1;
  members.forEach((m) => {
    for (let i = 0; i < expectedPerMember(n); i++) {
      const hh = h(k++);
      events.push({ kind: "Allowed", caller: a(100), account: m, handle: hh });
      events.push({ kind: "Allowed", caller: a(100), account: m, handle: hh }); // repeat ignored
    }
  });
  events.push({ kind: "Allowed", caller: a(100), account: a(100), handle: h(k++) }); // contract self-grant
  events.push({ kind: "AllowedForDecryption", caller: a(100), handles: Array.from({ length: publish ? 4 : 2 }, (_, i) => h(9000 + i)) });
  return { source: "recorded-local", chainId: 31337, nettle: a(100), token: a(101), round: 0, members, publishTotals: publish, contracts: [a(100), a(101)], events };
}

describe("runAudit", () => {
  it("expected count formula gives 14 at n=5", () => expect(expectedPerMember(5)).toBe(14));
  it("passes a clean round, dedupes repeats, reports contracts separately", () => {
    const r = runAudit(fixture());
    expect(r.ok).toBe(true);
    expect(r.members.every((m) => m.count === 8 && m.ok)).toBe(true);
    expect(r.totalPairs).toBe(16);
    expect(r.outsiders).toHaveLength(0);
    expect(r.contractGrants).toHaveLength(1);
    expect(r.publicHandles).toHaveLength(4);
  });
  it("fails NO_OUTSIDER_GRANTS on an outsider grant", () => {
    const f = fixture();
    f.events.push({ kind: "Allowed", caller: a(100), account: a(777), handle: h(1) });
    const r = runAudit(f);
    expect(r.verdicts.find((v) => v.rule === "NO_OUTSIDER_GRANTS")!.ok).toBe(false);
    expect(r.outsiders[0].account).toBe(a(777));
    expect(r.ok).toBe(false);
  });
  it("fails PUBLIC_SET_SIZE on an extra public handle", () => {
    const f = fixture();
    f.events.push({ kind: "AllowedForDecryption", caller: a(100), handles: [h(9999)] });
    expect(runAudit(f).verdicts.find((v) => v.rule === "PUBLIC_SET_SIZE")!.ok).toBe(false);
  });
  it("expects 2 public handles when totals are not published", () => {
    expect(runAudit(fixture(2, false)).ok).toBe(true);
  });
  it("fails PER_MEMBER_EXACT when a member lacks a grant", () => {
    const f = fixture();
    f.events = f.events.filter((e) => !(e.kind === "Allowed" && e.handle === h(1)));
    const r = runAudit(f);
    expect(r.verdicts.find((v) => v.rule === "PER_MEMBER_EXACT")!.ok).toBe(false);
  });
});
