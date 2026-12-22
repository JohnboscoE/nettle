import { parseAbiItem, type Address, type PublicClient } from "viem";
import type { AclEvent, AuditInput } from "./aclAudit";

// Host ACL address on BSC testnet (chain 97).
// Source: node_modules/@fhevm/solidity/config/ZamaConfig.sol, _getBscTestnetConfig().ACLAddress
export const ACL_ADDRESS_97: Address = "0x9Adac873Ae2f737AF011f0778305Cff0B220ac36";

// Event ABIs from node_modules/@fhevm/forge/src/_host/_internal/interfaces/IACL.sol (shipped host ACL interface).
// Indexed: Allowed(caller, account); AllowedForDecryption(caller). handle / handlesList are non-indexed data.
// Verified on chain 97 (2026-12-20) against real logs from the ACL proxy: Allowed has 3 topics (sig, caller, account) and a
// 32-byte data word (handle), e.g. block 149523925; AllowedForDecryption has 2 topics (sig, caller) and an ABI-encoded
// bytes32[] in data, e.g. block 149524024. Matches the forge host interface below.
export const ALLOWED_EVENT = parseAbiItem("event Allowed(address indexed caller, address indexed account, bytes32 handle)");
export const ALLOWED_FOR_DECRYPTION_EVENT = parseAbiItem("event AllowedForDecryption(address indexed caller, bytes32[] handlesList)");

// Inclusive ranges of 1,000 blocks: the most the public RPCs that still serve old logs accept (97.rpc.thirdweb.com).
const CHUNK = 1000n;

export async function fetchLiveAuditInput(opts: {
  client: PublicClient;
  acl: Address;
  nettle: Address;
  token: Address;
  round: number;
  members: Address[];
  publishTotals: boolean;
  fromBlock: bigint;
  toBlock: bigint;
}): Promise<AuditInput> {
  const { client, acl, nettle, token } = opts;
  const callers = [nettle, token];
  const tagged: { block: bigint; idx: number; ev: AclEvent }[] = [];

  for (let from = opts.fromBlock; from <= opts.toBlock; from += CHUNK) {
    const to = from + CHUNK - 1n > opts.toBlock ? opts.toBlock : from + CHUNK - 1n;
    const [allowed, pub] = await Promise.all([
      client.getLogs({ address: acl, event: ALLOWED_EVENT, args: { caller: callers }, fromBlock: from, toBlock: to }),
      client.getLogs({ address: acl, event: ALLOWED_FOR_DECRYPTION_EVENT, args: { caller: callers }, fromBlock: from, toBlock: to }),
    ]);
    for (const l of allowed) {
      tagged.push({
        block: l.blockNumber, idx: l.logIndex,
        ev: { kind: "Allowed", caller: l.args.caller!.toLowerCase() as Address, account: l.args.account!.toLowerCase() as Address, handle: l.args.handle!.toLowerCase() as `0x${string}` },
      });
    }
    for (const l of pub) {
      tagged.push({
        block: l.blockNumber, idx: l.logIndex,
        ev: { kind: "AllowedForDecryption", caller: l.args.caller!.toLowerCase() as Address, handles: (l.args.handlesList ?? []).map((x) => x.toLowerCase() as `0x${string}`) },
      });
    }
  }
  tagged.sort((a, b) => (a.block === b.block ? a.idx - b.idx : a.block < b.block ? -1 : 1));
  const events = tagged.map((t) => t.ev);

  // Mark code-bearing accounts among all granted accounts.
  const accounts = new Set<Address>([nettle.toLowerCase() as Address, token.toLowerCase() as Address]);
  for (const e of events) if (e.kind === "Allowed") accounts.add(e.account);
  const contracts: Address[] = [];
  for (const acct of accounts) {
    const code = await client.getCode({ address: acct });
    if (code && code !== "0x") contracts.push(acct);
  }

  return {
    source: "live",
    chainId: 97,
    nettle: nettle.toLowerCase() as Address,
    token: token.toLowerCase() as Address,
    round: opts.round,
    members: opts.members.map((m) => m.toLowerCase() as Address),
    publishTotals: opts.publishTotals,
    contracts,
    events,
  };
}
