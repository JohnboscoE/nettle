import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { keccak256, toHex, type Address, type Hex } from "viem";
import type { ReactNode } from "react";
import { PreviewBanner } from "./PreviewBanner";
import { HowNetting } from "./HowNetting";
import { Rounds } from "./Rounds";
import { DeskSwitcher } from "./DeskSwitcher";
import { Verify } from "./Verify";
import { COPY, NETS, GROSS, TOTAL_NET, PHASES, type Phase } from "@/demo/sample";
import { DEMO_DESKS, DEPLOYMENT, type ChainReader } from "@/live/chain";
import { LiveProvider } from "@/live/context";
import { fheClientFrom, type SdkInstance } from "@/fhe/client";

const H = (s: string) => keccak256(toHex(s));
const lc = (a: string) => a.toLowerCase();
const [A, B, C] = DEMO_DESKS.map((d) => d.address);
const LETTER: Record<string, keyof typeof NETS> = Object.fromEntries(DEMO_DESKS.map((d, i) => [lc(d.address), "ABCDE"[i] as keyof typeof NETS]));

/** handle -> who may decrypt it, and its clear value; "public" for publicly decryptable handles. */
const handles = new Map<Hex, { allowed: string[] | "public"; value: bigint | boolean }>();
function reg(h: Hex, allowed: string[] | "public", value: bigint | boolean): Hex {
  handles.set(h, { allowed, value });
  return h;
}

function fakeChain(phases: Record<number, Phase> = { 0: "Settled", 1: "Failed" }): ChainReader & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    phaseOf: async (r) => phases[r],
    totalsOf: async (r) => ({ gross: reg(H(`g${r}`), "public", GROSS), net: reg(H(`n${r}`), "public", TOTAL_NET) }),
    netOf: async (r, d) => {
      calls.push(`netOf:${r}:${lc(d)}`);
      const n = NETS[LETTER[lc(d)]];
      return {
        netDebit: reg(H(`nd${r}${lc(d)}`), [lc(d)], n < 0n ? -n : 0n),
        netCredit: reg(H(`nc${r}${lc(d)}`), [lc(d)], n > 0n ? n : 0n),
      };
    },
    pairMatchOf: async (r, a, b) => reg(H(`pm${r}${lc(a)}${lc(b)}`), [lc(a), lc(b)], !(lc(a) === lc(B) && lc(b) === lc(C))),
    allMatchedOf: async (r) => reg(H(`am${r}`), "public", true),
    allPaidOf: async (r) => reg(H(`ap${r}`), "public", true),
  };
}

/** A stand-in for relayer-sdk that enforces the access list the way the real SDK reports it. */
function fakeSdk(log: { user: string; handles: string[] }[] = []): SdkInstance {
  return {
    publicDecrypt: async (hs) => ({
      clearValues: Object.fromEntries(hs.map((h) => {
        const e = handles.get(h as Hex)!;
        if (e.allowed !== "public") throw new Error(`Handle ${h} is not allowed for public decryption!`);
        return [h, e.value];
      })),
    }),
    generateKeypair: () => ({ publicKey: "pub", privateKey: "priv" }),
    createEIP712: () => ({
      domain: { name: "Decryption", version: "1", chainId: 97, verifyingContract: "0x5D8BD78e2ea6bbE41f26dFe9fdaEAa349e077478" },
      types: { UserDecryptRequestVerification: [{ name: "publicKey", type: "bytes" }] },
      message: { publicKey: "0x1234" },
    }),
    userDecrypt: async (pairs, _p, _q, _s, _c, user) => {
      log.push({ user: lc(user), handles: pairs.map((p) => p.handle) });
      return Object.fromEntries(pairs.map(({ handle }) => {
        const e = handles.get(handle as Hex)!;
        if (e.allowed === "public" || !e.allowed.includes(lc(user))) {
          throw new Error(`User address ${user} is not authorized to user decrypt handle ${handle}!`);
        }
        return [handle, e.value];
      }));
    },
  };
}

function withLive(ui: ReactNode, opts: { chain?: ChainReader; log?: { user: string; handles: string[] }[] } = {}) {
  const chain = opts.chain ?? fakeChain();
  return render(<LiveProvider value={{ chain, fhe: fheClientFrom(async () => fakeSdk(opts.log)) }}>{ui}</LiveProvider>);
}

describe("exact copy", () => {
  it("banner says the data is live", () => {
    render(<PreviewBanner />);
    expect(screen.getByText(
      "Live on BNB Chain testnet (97). The five desks and their books are constructed for this demo; both rounds really ran on chain on 21 Dec 2026: phases are read from the contract, every transaction links to BscScan, and every decryption here is a real request.",
    )).toBeInTheDocument();
  });
  it("explainer", () => {
    render(<HowNetting />);
    expect(screen.getByText(
      "Netting: if A owes B $100, B owes C $100 and C owes A $100, nobody needs to move anything.",
    )).toBeInTheDocument();
    expect(COPY.explainer).toContain("nobody needs to move anything");
  });
  it("thesis copy is exact", () => {
    withLive(<DeskSwitcher />);
    expect(screen.getByText(
      "These demo keys are public on purpose. Their secrecy is not what protects the nets — the on-chain access list is. Try it with your own wallet below.",
    )).toBeInTheDocument();
  });
});

describe("Rounds", () => {
  it("groups txs by phase in lifecycle order", async () => {
    withLive(<Rounds />);
    const groups = screen.getAllByTestId("phase-group").map((g) => g.querySelector("summary")!.textContent!.split(" ")[0]);
    const round0 = groups.slice(0, 8);
    expect(round0).toEqual(["Proposed", "Submitting", "Reconciling", "RevealPending", "Netting", "PayingIn", "PaymentRevealPending", "PayingOut"]);
    expect(groups.slice(8)).toEqual(["Proposed", "Submitting", "Reconciling", "RevealPending"]);
    for (const p of groups) expect(PHASES).toContain(p);
  });
  it("every tx links to testnet.bscscan.com/tx/<hash>", () => {
    const { container } = withLive(<Rounds />);
    const txLinks = [...container.querySelectorAll("a")].filter((a) => a.href.includes("/tx/"));
    const total = DEPLOYMENT.rounds.reduce((s, r) => s + r.txs.length, 0);
    expect(txLinks).toHaveLength(total);
    const hashes = new Set(DEPLOYMENT.rounds.flatMap((r) => r.txs.map((t) => t.hash)));
    for (const a of txLinks) {
      expect(a.href).toMatch(/^https:\/\/testnet\.bscscan\.com\/tx\/0x[0-9a-f]{64}$/);
      expect(hashes.has(a.href.split("/tx/")[1] as Hex)).toBe(true);
    }
  });
  it("shows the live phase read from the chain", async () => {
    withLive(<Rounds />);
    expect(await screen.findByTestId("phase-0")).toHaveTextContent("Settled");
    expect(await screen.findByTestId("phase-1")).toHaveTextContent("Failed");
    expect(screen.queryByRole("alert")).toBeNull();
  });
  it("live phase overrides json kind", async () => {
    withLive(<Rounds />, { chain: fakeChain({ 0: "Failed", 1: "Failed" }) });
    expect(await screen.findByTestId("phase-0")).toHaveTextContent("Failed");
    expect(screen.getByRole("alert")).toHaveTextContent("The chain says Failed, but this round was recorded as Settled");
  });
  it("failed round explains that no net was ever computed", () => {
    withLive(<Rounds />);
    expect(screen.getByText(/Books disagreed on one pair, so no net was ever computed and nothing moved\./)).toBeInTheDocument();
  });
});

describe("DeskSwitcher", () => {
  it("own net decrypts for the selected desk", async () => {
    const user = userEvent.setup();
    withLive(<DeskSwitcher />);
    await user.click(screen.getByRole("button", { name: "Decrypt desk A's net" }));
    expect(await screen.findByText("You owe $80,000")).toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: "C" }));
    await user.click(screen.getByRole("button", { name: "Decrypt desk C's net" }));
    expect(await screen.findByText("You are owed $100,000")).toBeInTheDocument();
  });

  it("reading another desk's net calls userDecrypt and shows the raw refusal", async () => {
    const user = userEvent.setup();
    const log: { user: string; handles: string[] }[] = [];
    withLive(<DeskSwitcher />, { log });
    await user.click(screen.getByRole("radio", { name: "C" }));
    const tiles = screen.getAllByTestId("locked-tile");
    expect(tiles).toHaveLength(4);
    expect(screen.getByText("Desk C's key asks to decrypt desk A's net")).toBeInTheDocument();
    await user.click(within(tiles[0]).getByRole("button", { name: "Try it" }));
    const refusal = await within(tiles[0]).findByTestId("refusal");
    // The call really went out: desk C's key, desk A's handle.
    expect(log).toHaveLength(1);
    expect(log[0].user).toBe(lc(C));
    expect(log[0].handles).toEqual([H(`nd0${lc(A)}`)]);
    expect(refusal).toHaveTextContent(`User address ${C} is not authorized to user decrypt handle ${H(`nd0${lc(A)}`)}!`);
  });

  it("failed round shows only this desk's mismatched pairs", async () => {
    const user = userEvent.setup();
    withLive(<DeskSwitcher />);
    await user.click(screen.getByRole("radio", { name: "Round 1" }));
    await user.click(screen.getByRole("button", { name: "Check desk A's pairs" }));
    expect(await screen.findByText("Your pairs matched")).toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: "B" }));
    await user.click(screen.getByRole("button", { name: "Check desk B's pairs" }));
    expect(await screen.findByText("B→C disagreed")).toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: "C" }));
    await user.click(screen.getByRole("button", { name: "Check desk C's pairs" }));
    expect(await screen.findByText("B→C disagreed")).toBeInTheDocument();
  });
});

type Req = { method: string; params?: unknown[] };
function mockWallet(opts: { chainId: number; rejectSign?: boolean }) {
  const account: Address = "0x00000000000000000000000000000000000a11CE";
  let chainId = opts.chainId;
  const seen: string[] = [];
  const provider = {
    request: async ({ method }: Req) => {
      seen.push(method);
      switch (method) {
        case "eth_requestAccounts":
        case "eth_accounts":
          return [account];
        case "eth_chainId":
          return toHex(chainId);
        case "wallet_switchEthereumChain":
          chainId = 97;
          return null;
        case "eth_signTypedData_v4":
          if (opts.rejectSign) throw Object.assign(new Error("User rejected the request."), { code: 4001 });
          return `0x${"11".repeat(65)}`;
        case "eth_sendTransaction":
        case "eth_sendRawTransaction":
          throw new Error("the verify panel must never send a transaction");
        default:
          throw new Error(`unexpected ${method}`);
      }
    },
  };
  (window as unknown as { ethereum?: unknown }).ethereum = provider;
  return { account, seen };
}

describe("Verify", () => {
  afterEach(() => { delete (window as unknown as { ethereum?: unknown }).ethereum; });

  it("states that no transaction and no gas was used", () => {
    withLive(<Verify />);
    expect(screen.getByTestId("no-gas")).toHaveTextContent("Verification sends no transaction and costs no gas.");
  });

  it("renders without window.ethereum", () => {
    withLive(<Verify />);
    expect(screen.getByTestId("no-wallet")).toHaveTextContent("needs a browser wallet");
    expect(screen.getByRole("button", { name: "Read the public results" })).toBeInTheDocument();
  });

  it("reads public bits and totals without connecting", async () => {
    const user = userEvent.setup();
    withLive(<Verify />);
    await user.click(screen.getByRole("button", { name: "Read the public results" }));
    const facts = await screen.findByTestId("public-facts");
    expect(facts).toHaveTextContent("Books reconciletrue");
    expect(facts).toHaveTextContent("Everyone paidtrue");
    expect(facts).toHaveTextContent("$4,200,000");
    expect(facts).toHaveTextContent("$180,000");
  });

  it("prompts network switch when chainId != 97", async () => {
    const user = userEvent.setup();
    const w = mockWallet({ chainId: 56 });
    withLive(<Verify />);
    await user.click(screen.getByRole("button", { name: "Connect wallet" }));
    expect(await screen.findByTestId("switch-network")).toHaveTextContent("Your wallet is on chain 56");
    expect(screen.queryByRole("button", { name: "Try every desk's net" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Switch to BNB Chain testnet" }));
    expect(await screen.findByRole("button", { name: "Try every desk's net" })).toBeInTheDocument();
    expect(w.seen).toContain("wallet_switchEthereumChain");
  });

  it("connected wallet attempting each desk's net shows refused per desk, signing once", async () => {
    const user = userEvent.setup();
    const log: { user: string; handles: string[] }[] = [];
    const w = mockWallet({ chainId: 97 });
    withLive(<Verify />, { log });
    await user.click(screen.getByRole("button", { name: "Connect wallet" }));
    await user.click(await screen.findByRole("button", { name: "Try every desk's net" }));
    await screen.findAllByText("refused");
    expect(await screen.findAllByText("refused")).toHaveLength(5);
    expect(log.map((l) => l.user)).toEqual(Array(5).fill(lc(w.account)));
    expect(w.seen.filter((m) => m === "eth_signTypedData_v4")).toHaveLength(1);
    expect(w.seen.some((m) => m.startsWith("eth_send"))).toBe(false);
  });

  it("distinguishes user-rejected signature from ACL refusal", async () => {
    const user = userEvent.setup();
    const log: { user: string; handles: string[] }[] = [];
    mockWallet({ chainId: 97, rejectSign: true });
    withLive(<Verify />, { log });
    await user.click(screen.getByRole("button", { name: "Connect wallet" }));
    await user.click(await screen.findByRole("button", { name: "Try every desk's net" }));
    expect(await screen.findByText(/You declined to sign — nothing was sent\. This is not a refusal from the access list\./)).toBeInTheDocument();
    expect(screen.queryByText("refused")).toBeNull();
    expect(log).toHaveLength(0); // nothing reached the relayer
    expect(screen.getAllByTestId("wallet-attempt")).toHaveLength(1); // stopped after the first "no"
  });
});

describe("who it is for, and the attacker", () => {
  it("states the audience and what Nettle does not do", () => {
    render(<HowNetting />);
    expect(screen.getByTestId("audience")).toHaveTextContent("They already know their own payables and receivables.");
    expect(screen.getByTestId("does-not")).toHaveTextContent("Nettle does not discover prices, match trades, lend, or settle disputes.");
  });
  it("lists the attacker's attempts, with round 1's failed reveal linked on BscScan", async () => {
    const { Privacy } = await import("./Privacy");
    const { container } = render(<Privacy />);
    expect(within(screen.getByTestId("attacks")).getAllByRole("listitem")).toHaveLength(6);
    const reveal = DEPLOYMENT.rounds.find((r) => r.kind === "failed")!.txs.find((t) => t.action === "finalizeReconciliation")!;
    expect([...container.querySelectorAll("a")].map((a) => a.href)).toContain(`https://testnet.bscscan.com/tx/${reveal.hash}`);
  });
});

describe("gas by direction", () => {
  it("reads equal pay-in gas for a desk that owes and one that is owed from the round 0 receipts", async () => {
    const { payInGasBySide, Privacy } = await import("./Privacy");
    expect(payInGasBySide()).toEqual({ owes: 542535, owed: 542535 });
    render(<Privacy />);
    expect(screen.getByTestId("attacks")).toHaveTextContent("Same gas: pay-in cost 542,535 for a desk that owes and for one that is owed");
  });
});
