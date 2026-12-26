// Seeds the two demo rounds on BSC testnet and records every transaction in deployments/97.json.
//   npx tsx scripts/seed-rounds.ts
// Against another deployment file, e.g. the Nettle that settles in the hackathon's cUSDCMock (settled round only):
//   SEED_FILE=deployments/97-cusdcmock.json SEED_ROUNDS=settled npx tsx scripts/seed-rounds.ts
// When the file names an `underlying` ERC-20, setup mints it (public test mint), wraps the same amount for every desk
// into the confidential token, and approves Nettle; the wrapped amounts are public but identical, so they say nothing.
// Resumable: progress is read from the on-chain phase plus the recorded txs, so a rerun continues where it stopped.
import "dotenv/config";
import { readFileSync, writeFileSync } from "node:fs";
import { createPublicClient, http, toHex, formatEther, keccak256, encodeFunctionData, parseAbi, type Abi, type Address, type Hex } from "viem";
import { privateKeyToAccount, type PrivateKeyAccount } from "viem/accounts";
import { bscTestnet } from "viem/chains";
import { BSC_TESTNET_RPC, createFhe } from "./lib/fhe";
import { demoMatrix, failingOverride, rowFor } from "./demo-matrix";

const FILE = process.env.SEED_FILE ?? "deployments/97.json";
const ROUNDS = (process.env.SEED_ROUNDS ?? "settled,failed").split(",") as ("settled" | "failed")[];
const PHASES = ["Proposed", "Submitting", "Reconciling", "RevealPending", "Netting", "PayingIn", "PaymentRevealPending",
  "PayingOut", "Refunding", "Settled", "Unwound", "Failed"] as const;
const MIN_DEPLOYER_BALANCE = 20_000_000_000_000_000n; // 0.02 tBNB
const MINT = 1_000_000n * 1_000_000n;

type Tx = { phase: string; action: string; by: Address; subject?: string; hash: Hex; block: number; gasUsed: number };
type Round = { id: number; kind: "settled" | "failed"; members?: Address[]; publishTotals: boolean; fromBlock: number; toBlock?: number; txs: Tx[] };
type Deployment = { chainId: 97; token: Address; underlying?: Address; nettle: Address; deployBlock: number;
  desks: { label: string; address: Address }[]; setup: Tx[]; rounds: Round[] };

const nettleAbi = JSON.parse(readFileSync("out/Nettle.sol/Nettle.json", "utf8")).abi as Abi;
const tokenAbi = JSON.parse(readFileSync("out/TestUSD.sol/TestUSD.json", "utf8")).abi as Abi;
const erc20Abi = parseAbi(["function mint(address to, uint256 amount)", "function approve(address spender, uint256 amount) returns (bool)"]);
const wrapperAbi = parseAbi(["function wrap(address to, uint256 amount)"]);
const pk = (n: string) => { const v = process.env[n]; if (!v) throw new Error(`missing env ${n}`); return v as Hex; };
const deployer = privateKeyToAccount(pk("DEPLOYER_PK"));
const deskKeys = ["DESK1_PK", "DESK2_PK", "DESK3_PK", "DESK4_PK", "DESK5_PK"].map(pk);
const desks = deskKeys.map((k) => privateKeyToAccount(k));
const transport = http(BSC_TESTNET_RPC, { retryCount: 8, retryDelay: 1500 });
// The public RPC sometimes reports a gas price of 0; a tx priced from that never mines. Price every tx explicitly.
const GAS_PRICE = 100_000_000n; // 0.1 gwei, the BSC testnet floor
const BSC_TX_GAS_CAP = 16_777_216n;
const pub = createPublicClient({ chain: bscTestnet, transport });

const dep: Deployment = JSON.parse(readFileSync(FILE, "utf8"));
dep.desks = desks.map((d, i) => ({ label: `Desk ${"ABCDE"[i]}`, address: d.address }));
dep.setup ??= [];
dep.rounds ??= [];
const save = () => writeFileSync(FILE, JSON.stringify(dep, null, 2) + "\n");

async function send(log: Tx[], phase: string, action: string, by: PrivateKeyAccount, address: Address, abi: Abi,
  functionName: string, args: unknown[], subject?: string) {
  if ((await pub.getBalance({ address: deployer.address })) < MIN_DEPLOYER_BALANCE) throw new Error("deployer below 0.02 tBNB — stopping");
  const data = encodeFunctionData({ abi, functionName, args } as never);
  // estimateGas simulates the call first: a reverting step fails here and costs nothing.
  const est = await pub.estimateGas({ account: by.address, to: address, data });
  const gas = (est * 12n) / 10n > BSC_TX_GAS_CAP ? BSC_TX_GAS_CAP : (est * 12n) / 10n;
  const nonce = await pub.getTransactionCount({ address: by.address, blockTag: "pending" });
  const raw = await by.signTransaction({ chainId: 97, type: "legacy", to: address, data, gas, gasPrice: GAS_PRICE, nonce });
  const hash = keccak256(raw);
  // Re-sending the same signed bytes is idempotent, so retrying on a flaky RPC cannot double-spend.
  for (let i = 0; ; i++) {
    try { await pub.sendRawTransaction({ serializedTransaction: raw }); break; } catch (e) {
      const msg = String((e as Error).message);
      if (/already known|nonce too low|known transaction/i.test(msg)) break;
      if (i >= 4) throw e;
      await new Promise((res) => setTimeout(res, 3000));
    }
  }
  const r = await pub.waitForTransactionReceipt({ hash, timeout: 180_000, retryCount: 20 });
  if (r.status !== "success") throw new Error(`${action} reverted: ${hash}`);
  log.push({ phase, action, by: by.address, ...(subject ? { subject } : {}), hash, block: Number(r.blockNumber), gasUsed: Number(r.gasUsed) });
  save();
  console.log(`${phase.padEnd(21)} ${action.padEnd(22)} ${(subject ?? "").slice(0, 14).padEnd(14)} gas ${String(r.gasUsed).padStart(9)} ${hash}`);
  return r;
}
const done = (log: Tx[], action: string, subject?: string) => log.some((t) => t.action === action && t.subject === subject);
const read = <T>(functionName: string, args: unknown[]) =>
  pub.readContract({ address: dep.nettle, abi: nettleAbi, functionName, args }) as Promise<T>;

async function setup() {
  for (const d of desks) {
    const s = d.address.slice(0, 10);
    if (dep.underlying) {
      if (!done(dep.setup, "mintUnderlying", s)) await send(dep.setup, "Setup", "mintUnderlying", deployer, dep.underlying, erc20Abi, "mint", [d.address, MINT], s);
      if (!done(dep.setup, "approve", s)) await send(dep.setup, "Setup", "approve", d, dep.underlying, erc20Abi, "approve", [dep.token, MINT], s);
      if (!done(dep.setup, "wrap", s)) await send(dep.setup, "Setup", "wrap", d, dep.token, wrapperAbi, "wrap", [d.address, MINT], s);
    } else if (!done(dep.setup, "mint", s)) await send(dep.setup, "Setup", "mint", deployer, dep.token, tokenAbi, "mint", [d.address, MINT], s);
    if (!done(dep.setup, "setOperator", s))
      await send(dep.setup, "Setup", "setOperator", d, dep.token, tokenAbi, "setOperator", [dep.nettle, 281474976710655], s);
  }
}

async function publicBit(handle: Hex): Promise<{ clear: boolean; proof: Hex }> {
  const { instance } = await createFhe(pk("DEPLOYER_PK"));
  const res = await instance.publicDecrypt([handle]);
  const clear = Object.values(res.clearValues)[0] as boolean;
  return { clear, proof: res.decryptionProof };
}

async function runRound(kind: "settled" | "failed") {
  let rd = dep.rounds.find((x) => x.kind === kind);
  if (!rd) {
    const id = Number(await read<bigint>("roundCount", []));
    const log: Tx[] = [];
    const rc = await send(log, "Proposed", "createRound", deployer, dep.nettle, nettleAbi, "createRound",
      [desks.map((d) => d.address), true, 86400]);
    rd = { id, kind, members: desks.map((d) => d.address), publishTotals: true, fromBlock: Number(rc.blockNumber), txs: log };
    dep.rounds.push(rd);
    save();
  }
  const r = BigInt(rd.id);
  const override = kind === "failed" ? failingOverride : undefined;
  for (;;) {
    const phase = PHASES[Number(await read<number>("phaseOf", [r]))];
    const L = rd.txs;
    if (phase === "Proposed") {
      for (const d of desks) if (!done(L, "accept", d.address)) await send(L, phase, "accept", d, dep.nettle, nettleAbi, "accept", [r], d.address);
    } else if (phase === "Submitting") {
      for (const [i, d] of desks.entries()) {
        for (const isDebtorRow of [true, false]) {
          const subject = `${d.address}:${isDebtorRow ? "debtor" : "creditor"}`;
          if (done(L, "submitRow", subject)) continue;
          const { instance } = await createFhe(deskKeys[i]);
          const input = instance.createEncryptedInput(dep.nettle, d.address);
          for (const v of rowFor(demoMatrix, i, isDebtorRow, override)) input.add64(v);
          const { handles, inputProof } = await input.encrypt();
          await send(L, phase, "submitRow", d, dep.nettle, nettleAbi, "submitRow",
            [r, handles.map((h) => toHex(h)), toHex(inputProof), isDebtorRow], subject);
        }
      }
    } else if (phase === "Reconciling") {
      for (const d of desks) if (!done(L, "reconcileRow", d.address))
        await send(L, phase, "reconcileRow", deployer, dep.nettle, nettleAbi, "reconcileRow", [r, d.address], d.address);
    } else if (phase === "RevealPending") {
      const { clear, proof } = await publicBit(await read<Hex>("allMatchedOf", [r]));
      console.log(`allMatched decrypts to ${clear}`);
      await send(L, phase, "finalizeReconciliation", deployer, dep.nettle, nettleAbi, "finalizeReconciliation", [r, clear, proof], String(clear));
    } else if (phase === "Netting") {
      for (const d of desks) if (!done(L, "computeNet", d.address))
        await send(L, phase, "computeNet", deployer, dep.nettle, nettleAbi, "computeNet", [r, d.address], d.address);
    } else if (phase === "PayingIn") {
      for (const d of desks) if (!done(L, "payIn", d.address))
        await send(L, phase, "payIn", deployer, dep.nettle, nettleAbi, "payIn", [r, d.address], d.address);
    } else if (phase === "PaymentRevealPending") {
      const { clear, proof } = await publicBit(await read<Hex>("allPaidOf", [r]));
      console.log(`allPaid decrypts to ${clear}`);
      await send(L, phase, "finalizePayIn", deployer, dep.nettle, nettleAbi, "finalizePayIn", [r, clear, proof], String(clear));
    } else if (phase === "PayingOut") {
      for (const d of desks) if (!done(L, "payOut", d.address))
        await send(L, phase, "payOut", deployer, dep.nettle, nettleAbi, "payOut", [r, d.address], d.address);
    } else {
      rd.toBlock = Math.max(...L.map((t) => t.block));
      save();
      console.log(`round ${rd.id} (${kind}) ended in ${phase}`);
      return phase;
    }
  }
}

async function main() {
  console.log(`deployer ${deployer.address} balance ${formatEther(await pub.getBalance({ address: deployer.address }))} tBNB`);
  await setup();
  const want = { settled: "Settled", failed: "Failed" } as const;
  for (const kind of ROUNDS) {
    const p = await runRound(kind);
    if (p !== want[kind]) throw new Error(`unexpected outcome for the ${kind} round: ${p}`);
  }
  console.log(`deployer balance now ${formatEther(await pub.getBalance({ address: deployer.address }))} tBNB`);
}

main().catch((e) => { console.error(e); process.exit(1); });
