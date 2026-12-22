import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Audit } from "./Audit";
import type { AuditInput } from "@/audit/aclAudit";

const a = (n: number) => `0x${n.toString(16).padStart(40, "0")}` as `0x${string}`;
const h = (n: number) => `0x${n.toString(16).padStart(64, "0")}` as `0x${string}`;

function fixture(extraOutsider = false): AuditInput {
  const members = [1, 2, 3, 4, 5].map(a);
  const events: AuditInput["events"] = [];
  let k = 1;
  for (const m of members) for (let i = 0; i < 14; i++) events.push({ kind: "Allowed", caller: a(100), account: m, handle: h(k++) });
  if (extraOutsider) events.push({ kind: "Allowed", caller: a(100), account: a(999), handle: h(1) });
  events.push({ kind: "AllowedForDecryption", caller: a(100), handles: [9001, 9002, 9003, 9004].map(h) });
  return { source: "recorded-local", chainId: 31337, nettle: a(100), token: a(101), round: 0, members, publishTotals: true, contracts: [a(100), a(101)], events };
}

describe("Audit", () => {
  it("replay renders 5 passing rows and 0 outsiders", async () => {
    render(<Audit loadRecorded={async () => fixture()} />);
    await userEvent.click(screen.getByRole("button", { name: "Replay the local recording" }));
    const rows = await screen.findAllByTestId("desk-row");
    expect(rows).toHaveLength(5);
    rows.forEach((r) => expect(r).toHaveTextContent("14 / 14"));
    expect(screen.getAllByLabelText("pass")).toHaveLength(5);
    expect(screen.getByText(/Outsiders:/)).toHaveTextContent("Outsiders: 0");
    expect(screen.getByTestId("audit-source")).toHaveTextContent("source: recorded · chain 31337");
  });
  it("failing fixture renders a failed verdict", async () => {
    render(<Audit loadRecorded={async () => fixture(true)} />);
    await userEvent.click(screen.getByRole("button", { name: "Replay the local recording" }));
    await screen.findAllByTestId("desk-row");
    expect(screen.getByText(/Outsiders:/)).toHaveTextContent("Outsiders: 1");
    expect(screen.getAllByTestId("verdict").some((v) => v.textContent!.includes("✗"))).toBe(true);
  });
  it("live run audits the events the loader read from chain 97", async () => {
    const live = { ...fixture(), source: "live", chainId: 97 } as AuditInput;
    render(<Audit loadRecorded={async () => null} loadLive={async () => live} />);
    await userEvent.click(screen.getByRole("button", { name: "Run live on BSC testnet" }));
    const rows = await screen.findAllByTestId("desk-row");
    expect(rows).toHaveLength(5);
    expect(screen.getByTestId("audit-source")).toHaveTextContent("source: live · chain 97");
  });
  it("live run failure is reported, not hidden", async () => {
    render(<Audit loadRecorded={async () => null} loadLive={async () => { throw new Error("fetch failed"); }} />);
    await userEvent.click(screen.getByRole("button", { name: "Run live on BSC testnet" }));
    expect(await screen.findByText(/Could not read BSC testnet/)).toHaveTextContent("fetch failed");
    expect(screen.queryAllByTestId("desk-row")).toHaveLength(0);
  });
  it("shows a notice when the recorded file is absent", async () => {
    render(<Audit loadRecorded={async () => null} />);
    await userEvent.click(screen.getByRole("button", { name: "Replay the local recording" }));
    expect(await screen.findByText("recorded file not generated yet")).toBeInTheDocument();
  });
});
