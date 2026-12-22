import { createPublicClient, http, parseAbi, type Address, type Hex, type PublicClient } from "viem";
import { bscTestnet } from "viem/chains";
import deploymentJson from "./deployment-97.json";
import desksJson from "@/demo/desks.json";
import { PHASES, type Phase } from "@/demo/sample";

/** The record `scripts/seed-rounds.ts` wrote while running the demo rounds on BSC testnet (a copy of deployments/97.json). */
export type Tx = { phase: Phase | "Setup"; action: string; by: Address; subject?: string; hash: Hex; block: number; gasUsed: number };
export type RoundRecord = {
  id: number;
  kind: "settled" | "failed";
  members: Address[];
  publishTotals: boolean;
  fromBlock: number;
  toBlock: number;
  txs: Tx[];
};
export type Deployment = {
  chainId: 97;
  token: Address;
  nettle: Address;
  deployBlock: number;
  deployTxs: { TestUSD: { hash: Hex; gasUsed: number }; Nettle: { hash: Hex; gasUsed: number } };
  desks: { label: string; address: Address }[];
  setup: Tx[];
  rounds: RoundRecord[];
};
export const DEPLOYMENT = deploymentJson as unknown as Deployment;

export type DemoDesk = { label: string; address: Address; privateKey: Hex };
/** Public demo keys (see the notice inside desks.json). Desk A–E, in member order. */
export const DEMO_DESKS = (desksJson as { desks: DemoDesk[] }).desks;

export const RPC_URL = "https://bsc-testnet-rpc.publicnode.com";
/** publicnode prunes old logs ("pruned history unavailable" within hours), so ACL event reads use an RPC that keeps them. */
export const LOGS_RPC_URL = "https://97.rpc.thirdweb.com";
export const EXPLORER = "https://testnet.bscscan.com";
export const txUrl = (hash: string) => `${EXPLORER}/tx/${hash}`;
export const addressUrl = (addr: string) => `${EXPLORER}/address/${addr}`;

export const NETTLE_ABI = parseAbi([
  "function phaseOf(uint256 r) view returns (uint8)",
  "function totalsOf(uint256 r) view returns (bytes32 gross, bytes32 net)",
  "function netOf(uint256 r, address p) view returns (bytes32 netDebit, bytes32 netCredit)",
  "function pairMatchOf(uint256 r, address debtor, address creditor) view returns (bytes32)",
  "function allMatchedOf(uint256 r) view returns (bytes32)",
  "function allPaidOf(uint256 r) view returns (bytes32)",
]);

let client: PublicClient | null = null;
export function publicClient(): PublicClient {
  client ??= createPublicClient({ chain: bscTestnet, transport: http(RPC_URL, { retryCount: 3, timeout: 15_000 }) }) as PublicClient;
  return client;
}

let logs: PublicClient | null = null;
export function logsClient(): PublicClient {
  logs ??= createPublicClient({ chain: bscTestnet, transport: http(LOGS_RPC_URL, { retryCount: 3, timeout: 20_000 }) }) as PublicClient;
  return logs;
}

/** The narrow read surface the UI uses, so tests can swap in a fake chain. */
export interface ChainReader {
  phaseOf(r: number): Promise<Phase>;
  totalsOf(r: number): Promise<{ gross: Hex; net: Hex }>;
  netOf(r: number, desk: Address): Promise<{ netDebit: Hex; netCredit: Hex }>;
  pairMatchOf(r: number, debtor: Address, creditor: Address): Promise<Hex>;
  allMatchedOf(r: number): Promise<Hex>;
  allPaidOf(r: number): Promise<Hex>;
}

export function liveChain(c: PublicClient = publicClient(), nettle: Address = DEPLOYMENT.nettle): ChainReader {
  const read = <T>(functionName: string, args: unknown[]) =>
    c.readContract({ address: nettle, abi: NETTLE_ABI, functionName, args } as never) as Promise<T>;
  return {
    phaseOf: async (r) => PHASES[Number(await read<number>("phaseOf", [BigInt(r)]))] ?? "Proposed",
    totalsOf: async (r) => { const [gross, net] = await read<[Hex, Hex]>("totalsOf", [BigInt(r)]); return { gross, net }; },
    netOf: async (r, d) => { const [netDebit, netCredit] = await read<[Hex, Hex]>("netOf", [BigInt(r), d]); return { netDebit, netCredit }; },
    pairMatchOf: (r, a, b) => read<Hex>("pairMatchOf", [BigInt(r), a, b]),
    allMatchedOf: (r) => read<Hex>("allMatchedOf", [BigInt(r)]),
    allPaidOf: (r) => read<Hex>("allPaidOf", [BigInt(r)]),
  };
}

/** Transactions of one round grouped by phase, in lifecycle order (phases the round never reached are omitted). */
export function groupByPhase(txs: Tx[]): { phase: Phase; txs: Tx[] }[] {
  return PHASES.map((phase) => ({ phase, txs: txs.filter((t) => t.phase === phase) })).filter((g) => g.txs.length > 0);
}

export const deskLabel = (addr: string): string =>
  DEPLOYMENT.desks.find((d) => d.address.toLowerCase() === addr.toLowerCase())?.label ?? `${addr.slice(0, 6)}…${addr.slice(-4)}`;
