import { recoverTypedDataAddress, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { classify, fheClientFrom, type SdkInstance } from "./client";

const KEY: Hex = "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d"; // throwaway test key
const CONTRACT = "0xf81Dd583820Ba69Ec8E5cef4C326b6dA7aD9D6A2" as const;
const HANDLE: Hex = "0x2eeb3630f8fa0aa5b1c7a1e5093a888d8c7359997dff00000000000000610500";
// The SDK's message for a denied handle, as recorded on chain 97 on 2026-12-21 (docs/decryption-refusal.md).
const REAL_REFUSAL =
  "User address 0x6DDB7ceE8dfCaEfD9137BA1015CB9B72dD8641FF is not authorized to user decrypt handle 0x2eeb3630f8fa0aa5b1c7a1e5093a888d8c7359997dff00000000000000610500!";

function fakeSdk(over: Partial<SdkInstance> = {}): SdkInstance {
  return {
    publicDecrypt: async (hs) => ({ clearValues: Object.fromEntries(hs.map((h) => [h, 7n])) }),
    generateKeypair: () => ({ publicKey: "pub", privateKey: "priv" }),
    createEIP712: () => ({
      domain: { name: "Decryption", version: "1", chainId: 97, verifyingContract: "0x5D8BD78e2ea6bbE41f26dFe9fdaEAa349e077478" },
      types: { UserDecryptRequestVerification: [{ name: "publicKey", type: "bytes" }, { name: "startTimestamp", type: "uint256" }] },
      message: { publicKey: "0x1234", startTimestamp: 1n },
    }),
    userDecrypt: async (pairs) => Object.fromEntries(pairs.map((p) => [p.handle, 80_000_000_000n])),
    ...over,
  };
}

describe("FheClient", () => {
  it("maps ACL denial to refused with raw message", async () => {
    const c = fheClientFrom(async () => fakeSdk({ userDecrypt: async () => { throw new Error(REAL_REFUSAL); } }));
    const out = await c.userDecrypt([HANDLE], CONTRACT, { kind: "local", privateKey: KEY });
    expect(out).toEqual({ kind: "refused", raw: REAL_REFUSAL });
  });

  it("maps 4001 to declined", async () => {
    const walletClient = { signTypedData: async () => { throw Object.assign(new Error("User rejected the request."), { code: 4001 }); } };
    const c = fheClientFrom(async () => fakeSdk());
    const out = await c.userDecrypt([HANDLE], CONTRACT, { kind: "wallet", walletClient: walletClient as never, account: privateKeyToAccount(KEY).address });
    expect(out).toEqual({ kind: "declined" });
    expect(classify({ cause: { code: 4001 } })).toEqual({ kind: "declined" });
  });

  it("fheClient times out after 30s on a relayer request", async () => {
    vi.useFakeTimers();
    try {
      const c = fheClientFrom(async () => fakeSdk({ publicDecrypt: () => new Promise(() => {}) }));
      const p = c.publicDecrypt([HANDLE]);
      await vi.advanceTimersByTimeAsync(29_000);
      let settled = false;
      p.then(() => { settled = true; });
      await vi.advanceTimersByTimeAsync(0);
      expect(settled).toBe(false);
      await vi.advanceTimersByTimeAsync(1_000);
      const out = await p;
      expect(out.kind).toBe("unavailable");
      expect(out.kind === "unavailable" && out.raw).toContain("timeout");
    } finally {
      vi.useRealTimers();
    }
  });

  it("local signer signs EIP-712 permit with the desk key", async () => {
    let seen: { signature: string; user: string } | null = null;
    const sdk = fakeSdk({
      userDecrypt: async (pairs, _priv, _pub, signature, _c, user) => {
        seen = { signature, user };
        return Object.fromEntries(pairs.map((p) => [p.handle, 1n]));
      },
    });
    const out = await fheClientFrom(async () => sdk).userDecrypt([HANDLE], CONTRACT, { kind: "local", privateKey: KEY });
    expect(out).toEqual({ kind: "ok", value: { [HANDLE]: 1n } });
    const e = sdk.createEIP712("pub", [CONTRACT], 0, 1);
    const signer = await recoverTypedDataAddress({
      domain: e.domain, types: e.types, primaryType: "UserDecryptRequestVerification", message: e.message,
      signature: `0x${seen!.signature}`,
    } as never);
    expect(signer).toBe(privateKeyToAccount(KEY).address);
    expect(seen!.user).toBe(privateKeyToAccount(KEY).address);
  });

  it("signs and sends a permit window taken from chain time when the local clock is slow", async () => {
    const chainNow = 1_798_011_640, local = chainNow - 102_573; // 28.5 h slow, as on 2026-12-23
    vi.useFakeTimers({ now: local * 1000, toFake: ["Date"] });
    try {
      const signed: Array<[number, number]> = [], sent: Array<[number, number]> = [];
      const sdk = fakeSdk({
        createEIP712: (pk, cs, start, days) => { signed.push([start, days]); return fakeSdk().createEIP712(pk, cs, start, days); },
        userDecrypt: async (pairs, _a, _b, _c, _d, _e, start, days) => { sent.push([start, days]); return Object.fromEntries(pairs.map((p) => [p.handle, 1n])); },
      });
      const out = await fheClientFrom(async () => sdk, 1000, 1000, async () => chainNow)
        .userDecrypt([HANDLE], CONTRACT, { kind: "local", privateKey: KEY });
      expect(out.kind).toBe("ok");
      expect(sent).toEqual(signed);
      const [start, days] = signed[0];
      expect(start).toBeLessThanOrEqual(local);
      expect(start + days * 86_400).toBeGreaterThan(chainNow + 86_400 - 61);
    } finally {
      vi.useRealTimers();
    }
  });

  it("other failures are unavailable, not refused", () => {
    expect(classify(new Error("fetch failed"))).toEqual({ kind: "unavailable", raw: "fetch failed" });
  });
});
