import { Wallet } from "lucide-react";
import { Card, SectionHead } from "./ui";

export function Verify() {
  return (
    <section id="verify" aria-labelledby="verify-title" className="py-16 sm:py-24">
      <SectionHead eyebrow="04 · Verify with your wallet" title="Check it yourself, at zero gas">
        <p id="verify-title" className="sr-only">Verify with your wallet</p>
        Verification sends no transaction and costs no gas. Your wallet signs one off-chain message, nothing is broadcast, and nothing about your wallet changes.
      </SectionHead>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <Card className="flex flex-col items-start gap-3">
          <button
            type="button"
            disabled
            className="inline-flex min-h-11 items-center gap-2 rounded-full border border-hair bg-white/[0.04] px-5 text-sm text-muted opacity-70"
          >
            <Wallet className="h-4 w-4" aria-hidden="true" />
            Connect wallet
          </button>
          <p className="text-xs text-muted">Available after testnet deploy</p>
        </Card>
        <Card>
          <h3 className="mb-3 text-sm font-medium">What the live check will do</h3>
          <ol className="list-decimal space-y-3 pl-5 text-[14px] leading-relaxed text-muted marker:text-muted/60">
            <li>Read the public bits straight from the chain: the books reconcile, and everyone paid.</li>
            <li>Attempt to decrypt each desk&apos;s net with your wallet. Each attempt is expected to be refused by the on-chain access list, because your address is not on it.</li>
            <li>Show you the relayer&apos;s answer verbatim. If you decline to sign, we say so; that is not a refusal.</li>
          </ol>
        </Card>
      </div>
    </section>
  );
}
