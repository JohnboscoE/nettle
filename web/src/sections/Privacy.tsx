import { ShieldAlert } from "lucide-react";
import { DEPLOYMENT, txUrl } from "@/live/chain";
import { Card, SectionHead } from "./ui";

import { DESKS, NETS } from "@/demo/sample";

const FAILED = DEPLOYMENT.rounds.find((r) => r.kind === "failed")!;

/** payIn gas in the settled round for a desk that owes and one that is owed, both strictly between the first and last
 *  caller (whose position is public). Same derivation as scripts/gas-by-direction.ts. */
export function payInGasBySide(): { owes: number; owed: number } | null {
  const settled = DEPLOYMENT.rounds.find((r) => r.kind === "settled");
  if (!settled) return null;
  const txs = settled.txs.filter((t) => t.action === "payIn").sort((a, b) => a.block - b.block).slice(1, -1);
  const side = (t: (typeof txs)[number]) => {
    const i = DEPLOYMENT.desks.findIndex((d) => (t.subject ?? "").toLowerCase().startsWith(d.address.toLowerCase()));
    return i < 0 ? null : NETS[DESKS[i]] < 0n ? "owes" : "owed";
  };
  const owes = txs.find((t) => side(t) === "owes"), owed = txs.find((t) => side(t) === "owed");
  return owes && owed ? { owes: owes.gasUsed, owed: owed.gasUsed } : null;
}
const GAS = payInGasBySide();
const fmtGas = (g: number) => g.toLocaleString("en-US");
const FAILED_REVEAL = FAILED.txs.find((t) => t.action === "finalizeReconciliation")!;

/** The attacker Nettle is built against, and what each attempt gets. Same rows as the README's attacker table. */
const ATTACKS: Array<{ tries: string; result: string; where: string; href?: string }> = [
  { tries: "Read another desk's net with its own valid key", result: "Refused by the on-chain access list", where: "Try it in the desk switcher" },
  { tries: "Read the books from calldata on BscScan", result: "Rows are ciphertext handles plus a proof; no amounts", where: "Any submitRow in the Rounds trail" },
  { tries: "Tell debtors from creditors by their transfers", result: "Every desk pays in once and is paid out once, all amounts encrypted", where: "payIn / payOut in the Rounds trail" },
  ...(GAS
    ? [{
        tries: "Tell debtors from creditors by the gas they pay",
        result: GAS.owes === GAS.owed
          ? `Same gas: pay-in cost ${fmtGas(GAS.owes)} for a desk that owes and for one that is owed`
          : `Pay-in cost ${fmtGas(GAS.owes)} for a desk that owes and ${fmtGas(GAS.owed)} for one that is owed`,
        where: "Round 0 receipts in the Rounds trail",
      }]
    : []),
  { tries: "Find anyone else holding a decrypt grant", result: "None: every grant goes to a member", where: "Run the live audit below" },
  { tries: "Under-report what it owes", result: "The two books disagree, the round fails, nothing moves", where: "Round 1: one unit off", href: txUrl(FAILED_REVEAL.hash) },
];

const ROWS: Array<{ what: string; who: string; note?: string }> = [
  { what: "A desk's own net", who: "That desk only" },
  { what: "Whether a pair of books matched", who: "The two parties to that pair" },
  { what: "Books reconcile, and everyone paid", who: "Public" },
  { what: "Total gross and total net", who: "Public, only if the round opted in to publishing totals" },
  { what: "Everything else: every obligation, every edge, every other desk's net or direction", who: "Nobody" },
];

export function Privacy() {
  return (
    <section id="privacy" aria-labelledby="privacy-title" className="py-16 sm:py-24">
      <SectionHead eyebrow="05 · Privacy model" title="Who can decrypt what">
        <p id="privacy-title" className="sr-only">Privacy model</p>
        Access is granted per value on-chain. Nothing here relies on keeping a key secret.
      </SectionHead>
      <Card className="mb-6">
        <div className="mb-3 flex items-center gap-2 text-lock">
          <ShieldAlert className="h-4 w-4" aria-hidden="true" />
          <h3 className="text-sm font-medium">The attacker: a rival desk, or anyone watching the chain, after a desk&apos;s exposure</h3>
        </div>
        <p className="mb-4 text-[13.5px] leading-relaxed text-muted">
          Whom a desk owes, how much, whether it is short of cash: on a public chain, gross settlement publishes all of it. What that attacker can try here:
        </p>
        <ul className="space-y-3" data-testid="attacks">
          {ATTACKS.map((a) => (
            <li key={a.tries} className="grid gap-1 border-t border-hair pt-3 text-[14px] first:border-0 first:pt-0 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] sm:gap-4">
              <span>{a.tries}</span>
              <span className="text-muted">
                <span className="text-fg">{a.result}.</span>{" "}
                {a.href ? (
                  <a href={a.href} target="_blank" rel="noreferrer" className="text-net underline decoration-hair underline-offset-2">{a.where}</a>
                ) : (
                  a.where
                )}
              </span>
            </li>
          ))}
        </ul>
        <p className="mt-4 text-xs leading-relaxed text-muted">
          What it can still do: stall a round until its deadline (anyone may then expire it), or fail a round with a deliberate mismatch, which is provable only to its counterparty. With totals published, a coalition of all but two desks can learn the remaining pair&apos;s total; totals are opt-in per round.
        </p>
      </Card>
      <Card className="overflow-hidden p-0 sm:p-0">
        <table className="w-full border-collapse text-left text-[14px]">
          <thead>
            <tr className="border-b border-hair text-xs text-muted">
              <th scope="col" className="px-5 py-3 font-normal">Value</th>
              <th scope="col" className="px-5 py-3 font-normal">Who can decrypt it</th>
            </tr>
          </thead>
          <tbody>
            {ROWS.map((r) => (
              <tr key={r.what} className="border-b border-hair last:border-0 align-top">
                <td className="px-5 py-3.5">{r.what}</td>
                <td className="px-5 py-3.5 text-muted">{r.who}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      <Card className="mt-6">
        <p className="num mb-2 text-xs uppercase tracking-[0.14em] text-net">ACL audit</p>
        <p className="text-[15px] leading-relaxed">
          Audited from the access-list events on BSC testnet: in round 0 each of the 5 desks can decrypt exactly 14 values, and nobody else can decrypt anything.
        </p>
        <p className="mt-2 text-xs text-muted">70 grants audited, 0 to outsiders. Re-run it live in the audit section below.</p>
      </Card>
    </section>
  );
}
