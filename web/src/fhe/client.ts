import type { Address, Hex, WalletClient } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { publicClient, RPC_URL } from "@/live/chain";
import { permitWindow } from "./permit";

/**
 * The only door to decryption on this site. Every "refused" the UI shows is the raw error from a real
 * `userDecrypt` attempt made here, never a decision taken before the call.
 *
 * - ok: the value came back.
 * - refused: decryption was denied for this address. With relayer-sdk 0.4.5 this comes from the SDK reading the on-chain
 *   ACL (`persistAllowed(handle, user)`) before it contacts Zama's relayer; `raw` is the SDK's message verbatim.
 * - declined: the wallet owner rejected the signature prompt (EIP-1193 4001). Nothing was sent; this is not a refusal.
 * - unavailable: network failure, relayer error or the 15 s timeout. `raw` says which.
 */
export type Outcome<T> =
  | { kind: "ok"; value: T }
  | { kind: "refused"; raw: string }
  | { kind: "declined" }
  | { kind: "unavailable"; raw: string };

export type DecryptSigner =
  | { kind: "local"; privateKey: Hex }
  | { kind: "wallet"; walletClient: WalletClient; account: Address };

export type Clear = bigint | boolean;

export interface FheClient {
  publicDecrypt(handles: Hex[]): Promise<Outcome<Record<Hex, Clear>>>;
  /** One signature covers all `handles`; the outcome is for the request as a whole. */
  userDecrypt(handles: Hex[], contract: Address, signer: DecryptSigner): Promise<Outcome<Record<Hex, Clear>>>;
}

/** Budget for one relayer request (measured on chain 97: a user-decrypt round trip takes several seconds, sometimes >15 s). */
export const TIMEOUT_MS = 30_000;
/** Budget for the one-time SDK load: ~5 MB of WASM plus the network's FHE public key, on a cold connection. */
export const LOAD_TIMEOUT_MS = 60_000;

/** relayer-sdk 0.4.5 ships no BSC preset; these are the chain-97 values from scripts/lib/fhe.ts (copied, not imported). */
export const BSC_TESTNET_FHE_CONFIG = {
  chainId: 97,
  gatewayChainId: 10901,
  relayerUrl: "https://relayer.testnet.zama.org",
  aclContractAddress: "0x9Adac873Ae2f737AF011f0778305Cff0B220ac36",
  kmsContractAddress: "0x1F7CAD0c05fDED5F988683AdfDB4F242b310cdcB",
  inputVerifierContractAddress: "0xDd378841F0125656b97818d9d371e1027Df4c424",
  verifyingContractAddressDecryption: "0x5D8BD78e2ea6bbE41f26dFe9fdaEAa349e077478",
  verifyingContractAddressInputVerification: "0x483b9dE06E4E4C7D35CCf5837A1668487406D955",
} as const;

/** The subset of the relayer-sdk instance this client uses (lets tests inject a fake). */
export interface SdkInstance {
  publicDecrypt(handles: string[]): Promise<{ clearValues: Record<string, unknown> }>;
  generateKeypair(): { publicKey: string; privateKey: string };
  createEIP712(publicKey: string, contracts: string[], start: number, days: number): {
    domain: Record<string, unknown>;
    types: Record<string, Array<{ name: string; type: string }>>;
    message: Record<string, unknown>;
  };
  userDecrypt(
    handles: { handle: string; contractAddress: string }[], privateKey: string, publicKey: string, signature: string,
    contracts: string[], user: string, start: number, days: number,
  ): Promise<Record<string, unknown>>;
}

class Timeout extends Error {}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  let t: ReturnType<typeof setTimeout>;
  return Promise.race([
    p.finally(() => clearTimeout(t)),
    new Promise<T>((_, reject) => { t = setTimeout(() => reject(new Timeout(`no answer within ${ms / 1000} s`)), ms); }),
  ]);
}

function message(e: unknown): string {
  if (e instanceof Error) return e.message;
  try { return JSON.stringify(e); } catch { return String(e); }
}

function isUserRejection(e: unknown): boolean {
  for (let cur = e as { code?: unknown; name?: unknown; cause?: unknown } | undefined, i = 0; cur && i < 5; cur = cur.cause as typeof cur, i++) {
    if (cur.code === 4001 || cur.name === "UserRejectedRequestError") return true;
  }
  return false;
}

/** Maps a thrown error from a decryption attempt to an outcome. Exported for tests. */
export function classify(e: unknown): Outcome<never> {
  if (isUserRejection(e)) return { kind: "declined" };
  const raw = message(e);
  if (e instanceof Timeout) return { kind: "unavailable", raw: `timeout: ${raw}` };
  if (/not authorized|not allowed|unauthori[sz]ed|forbidden|permission denied/i.test(raw)) return { kind: "refused", raw };
  return { kind: "unavailable", raw };
}

const toClear = (r: Record<string, unknown>): Record<Hex, Clear> =>
  Object.fromEntries(Object.entries(r).map(([k, v]) => [k.toLowerCase(), typeof v === "boolean" ? v : BigInt(v as bigint)])) as Record<Hex, Clear>;

type Permit = { keypair: { publicKey: string; privateKey: string }; start: number; days: number; signature: Hex };

export function fheClientFrom(
  getInstance: () => Promise<SdkInstance>,
  timeoutMs = TIMEOUT_MS,
  loadTimeoutMs = LOAD_TIMEOUT_MS,
  chainTime?: () => Promise<number>,
): FheClient {
  // One signed permit per (user, contract): a judge signs once to try every desk's net. Its window comes from
  // permitWindow, so a visitor whose clock is wrong is not refused for an expired permit.
  const permits = new Map<string, Permit>();
  return {
    async publicDecrypt(handles) {
      try {
        const inst = await withTimeout(getInstance(), loadTimeoutMs);
        const res = await withTimeout(inst.publicDecrypt(handles), timeoutMs);
        return { kind: "ok", value: toClear(res.clearValues) };
      } catch (e) {
        return classify(e);
      }
    },

    async userDecrypt(handles, contract, signer) {
      try {
        const inst = await withTimeout(getInstance(), loadTimeoutMs);
        const user = signer.kind === "local" ? privateKeyToAccount(signer.privateKey).address : signer.account;
        const cacheKey = `${user}:${contract}`.toLowerCase();
        let permit = permits.get(cacheKey);
        if (!permit) {
          const keypair = inst.generateKeypair();
          const chainNow = chainTime ? await withTimeout(chainTime(), timeoutMs).catch(() => undefined) : undefined;
          const { start, days } = permitWindow(Math.floor(Date.now() / 1000), chainNow);
          const eip712 = inst.createEIP712(keypair.publicKey, [contract], start, days);
          const typed = {
            domain: eip712.domain,
            types: { UserDecryptRequestVerification: eip712.types.UserDecryptRequestVerification },
            primaryType: "UserDecryptRequestVerification",
            message: eip712.message,
          };
          const signature: Hex =
            signer.kind === "local"
              ? await privateKeyToAccount(signer.privateKey).signTypedData(typed as never)
              : // No timeout on the wallet prompt: a person may take a while to read it.
                await signer.walletClient.signTypedData({ account: signer.account, ...typed } as never);
          permit = { keypair, start, days, signature };
          permits.set(cacheKey, permit);
        }
        const { keypair, start, days, signature } = permit;
        const res = await withTimeout(
          inst.userDecrypt(
            handles.map((handle) => ({ handle, contractAddress: contract })),
            keypair.privateKey, keypair.publicKey, signature.replace(/^0x/, ""), [contract], user, start, days,
          ),
          timeoutMs,
        );
        return { kind: "ok", value: toClear(res) };
      } catch (e) {
        return classify(e);
      }
    },
  };
}

let instancePromise: Promise<SdkInstance> | null = null;

/** Loads the browser relayer-sdk (WASM, ~5 MB) on first use and reuses the instance. */
export function loadSdkInstance(): Promise<SdkInstance> {
  instancePromise ??= (async () => {
    const sdk = await import("@zama-fhe/relayer-sdk/web");
    await sdk.initSDK();
    return (await sdk.createInstance({ ...BSC_TESTNET_FHE_CONFIG, network: RPC_URL })) as unknown as SdkInstance;
  })().catch((e) => {
    instancePromise = null; // let a retry start over
    throw e;
  });
  return instancePromise;
}

let shared: FheClient | null = null;
export function fheClient(): FheClient {
  shared ??= fheClientFrom(loadSdkInstance, TIMEOUT_MS, LOAD_TIMEOUT_MS, async () =>
    Number((await publicClient().getBlock()).timestamp));
  return shared;
}
