// Pure ACL audit: rebuilds "who can decrypt what" from Zama host ACL events. No I/O.
export type AclEvent =
  | { kind: "Allowed"; caller: `0x${string}`; account: `0x${string}`; handle: `0x${string}` }
  | { kind: "AllowedForDecryption"; caller: `0x${string}`; handles: `0x${string}`[] };

export type AuditInput = {
  source: "recorded-local" | "live"; // recorded-local = forge run on chain 31337
  chainId: number; // 31337 or 97
  nettle: `0x${string}`;
  token: `0x${string}`;
  round: number;
  members: `0x${string}`[]; // in round order (desk A..E)
  publishTotals: boolean;
  contracts: `0x${string}`[]; // addresses that have code (excluded from the EOA set): at least nettle, token
  events: AclEvent[]; // every Allowed / AllowedForDecryption from the round's first tx to its last, in order
};

export type Verdict = { rule: string; ok: boolean; detail: string };

export type MemberAudit = {
  member: `0x${string}`;
  count: number;
  expected: number;
  ok: boolean;
  handles: `0x${string}`[];
};

export type AuditResult = {
  members: MemberAudit[];
  outsiders: { account: `0x${string}`; handles: `0x${string}`[] }[]; // non-member EOAs with grants
  contractGrants: { account: `0x${string}`; handles: `0x${string}`[] }[]; // informational
  publicHandles: `0x${string}`[];
  totalPairs: number; // distinct (handle, EOA) pairs
  verdicts: Verdict[];
  ok: boolean;
};

const lc = (s: string) => s.toLowerCase() as `0x${string}`;

export function expectedPerMember(n: number): number {
  // 2 nets + 2(n-1) pair-match bits + 2 transferred handles + 2 balance handles
  return 2 + 2 * (n - 1) + 4;
}

export function runAudit(input: AuditInput): AuditResult {
  const memberSet = new Set(input.members.map(lc));
  const contractSet = new Set(input.contracts.map(lc));
  const byAccount = new Map<`0x${string}`, Set<`0x${string}`>>();
  const pub = new Set<`0x${string}`>();

  for (const e of input.events) {
    if (e.kind === "Allowed") {
      const a = lc(e.account);
      if (!byAccount.has(a)) byAccount.set(a, new Set());
      byAccount.get(a)!.add(lc(e.handle));
    } else {
      for (const h of e.handles) pub.add(lc(h));
    }
  }

  const expected = expectedPerMember(input.members.length);
  const members: MemberAudit[] = input.members.map((m) => {
    const handles = [...(byAccount.get(lc(m)) ?? [])];
    return { member: m, count: handles.length, expected, ok: handles.length === expected, handles };
  });

  const outsiders: AuditResult["outsiders"] = [];
  const contractGrants: AuditResult["contractGrants"] = [];
  let totalPairs = 0;
  for (const [account, hs] of byAccount) {
    if (contractSet.has(account)) {
      contractGrants.push({ account, handles: [...hs] });
    } else {
      totalPairs += hs.size;
      if (!memberSet.has(account)) outsiders.push({ account, handles: [...hs] });
    }
  }

  const publicHandles = [...pub];
  const wantPublic = input.publishTotals ? 4 : 2;
  const bad = members.filter((m) => !m.ok);
  const verdicts: Verdict[] = [
    {
      rule: "PER_MEMBER_EXACT",
      ok: bad.length === 0,
      detail:
        bad.length === 0
          ? `every member has exactly ${expected} decryptable handles`
          : `${bad.length} member(s) differ from ${expected}: ${bad.map((b) => `${b.member} has ${b.count}`).join(", ")}`,
    },
    {
      rule: "NO_OUTSIDER_GRANTS",
      ok: outsiders.length === 0,
      detail:
        outsiders.length === 0
          ? "no non-member account can decrypt any handle"
          : `${outsiders.length} outsider(s): ${outsiders.map((o) => o.account).join(", ")}`,
    },
    {
      rule: "PUBLIC_SET_SIZE",
      ok: publicHandles.length === wantPublic,
      detail: `${publicHandles.length} publicly decryptable handles, expected ${wantPublic}`,
    },
  ];
  return { members, outsiders, contractGrants, publicHandles, totalPairs, verdicts, ok: verdicts.every((v) => v.ok) };
}
