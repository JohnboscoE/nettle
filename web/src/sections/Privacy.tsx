import { Card, SectionHead } from "./ui";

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
          Audited from real access-list events: in a 5-desk round each desk can decrypt exactly 14 values; nothing else is readable.
        </p>
        <p className="mt-2 text-xs text-muted">70 pairs audited.</p>
      </Card>
    </section>
  );
}
