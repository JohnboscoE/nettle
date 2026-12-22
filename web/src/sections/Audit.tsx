import { useState } from "react";
import { runAudit, type AuditInput, type AuditResult } from "@/audit/aclAudit";
import { fetchLiveAuditInput, ACL_ADDRESS_97 } from "@/audit/live";
import { DEPLOYMENT, logsClient } from "@/live/chain";
import { Card, SectionHead } from "./ui";

const SETTLED = DEPLOYMENT.rounds.find((r) => r.kind === "settled")!;

/** Reads round 0's ACL events from BSC testnet (block range from deployments/97.json) for the same audit code. */
async function defaultLoadLive(): Promise<AuditInput> {
  return fetchLiveAuditInput({
    client: logsClient(),
    acl: ACL_ADDRESS_97,
    nettle: DEPLOYMENT.nettle,
    token: DEPLOYMENT.token,
    round: SETTLED.id,
    members: SETTLED.members,
    publishTotals: SETTLED.publishTotals,
    fromBlock: BigInt(SETTLED.fromBlock),
    toBlock: BigInt(SETTLED.toBlock),
  });
}

// Guarded: if the recorded file has not been generated yet, the glob is simply empty.
const recorded = import.meta.glob("../audit/recorded-31337.json", { import: "default" }) as Record<
  string,
  () => Promise<AuditInput>
>;

async function defaultLoad(): Promise<AuditInput | null> {
  const loader = Object.values(recorded)[0];
  if (!loader) return null;
  try {
    return await loader();
  } catch {
    return null;
  }
}

const short = (h: string) => `${h.slice(0, 10)}…${h.slice(-6)}`;

export function Audit({
  loadRecorded = defaultLoad,
  loadLive = defaultLoadLive,
}: {
  loadRecorded?: () => Promise<AuditInput | null>;
  loadLive?: () => Promise<AuditInput>;
}) {
  const [result, setResult] = useState<AuditResult | null>(null);
  const [source, setSource] = useState<"recorded" | "live" | null>(null);
  const [missing, setMissing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [liveError, setLiveError] = useState<string | null>(null);

  async function runLive() {
    setBusy(true);
    setLiveError(null);
    try {
      const input = await loadLive();
      setResult(runAudit(input));
      setSource("live");
      setMissing(false);
    } catch (e) {
      setLiveError(e instanceof Error ? e.message.split("\n")[0] : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function replay() {
    setBusy(true);
    const input = await loadRecorded();
    setBusy(false);
    if (!input) {
      setMissing(true);
      setResult(null);
      return;
    }
    setMissing(false);
    setResult(runAudit(input));
    setSource("recorded");
  }

  return (
    <section id="audit" aria-labelledby="audit-title" className="py-16 sm:py-24">
      <SectionHead eyebrow="06 · Audit" title="Audit the access list">
        <p id="audit-title" className="sr-only">Audit the access list</p>
        Every decrypt permission is an on-chain event. This reads them and rebuilds who can decrypt what — no wallet, no trust in us.
      </SectionHead>
      <Card>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={runLive}
            disabled={busy}
            className="rounded-xl border border-hair bg-net/15 px-4 py-2.5 text-sm font-medium text-net min-h-11"
          >
            Run live on BSC testnet
          </button>
          <button
            type="button"
            onClick={replay}
            disabled={busy}
            className="rounded-xl border border-hair px-4 py-2.5 text-sm text-muted min-h-11"
          >
            Replay the local recording
          </button>
          {busy && <span className="text-xs text-muted">Reading ACL events…</span>}
        </div>
        <p className="num mt-3 text-xs text-muted">
          Live: round {SETTLED.id}&apos;s ACL events on chain 97, blocks {SETTLED.fromBlock.toLocaleString("en-US")}–{SETTLED.toBlock.toLocaleString("en-US")}.
          Recorded: the same audit over a local forge run (chain 31337).
        </p>
        {liveError && (
          <p role="status" className="mt-4 text-sm text-muted">
            Could not read BSC testnet: <span className="num break-all">{liveError}</span>
          </p>
        )}
        {result && source && (
          <p className="num mt-4 text-xs uppercase tracking-wider text-muted" data-testid="audit-source">
            {source === "live" ? "source: live · chain 97" : "source: recorded · chain 31337"}
          </p>
        )}

        {missing && <p role="status" className="mt-4 text-sm text-muted">recorded file not generated yet</p>}

        {result && (
          <div className="mt-5" data-testid="audit-result">
            <table className="w-full border-collapse text-left text-[14px]">
              <thead>
                <tr className="border-b border-hair text-xs text-muted">
                  <th scope="col" className="py-2 font-normal">Desk</th>
                  <th scope="col" className="py-2 font-normal">Grants</th>
                  <th scope="col" className="py-2 font-normal"><span className="sr-only">Result</span></th>
                </tr>
              </thead>
              <tbody>
                {result.members.map((m, i) => (
                  <tr key={m.member} data-testid="desk-row" className="border-b border-hair last:border-0">
                    <td className="py-2.5">Desk {String.fromCharCode(65 + i)}</td>
                    <td className="num py-2.5">{m.count} / {m.expected}</td>
                    <td className={`py-2.5 ${m.ok ? "text-net" : "text-red-400"}`} aria-label={m.ok ? "pass" : "fail"}>
                      {m.ok ? "✓" : "✗"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-4 text-sm">Outsiders: <span className="num">{result.outsiders.length}</span></p>
            <p className="mt-1 text-sm">
              Public handles: <span className="num">{result.publicHandles.length}</span>
              <span className="num ml-2 text-xs text-muted">{result.publicHandles.map(short).join(" · ")}</span>
            </p>
            <ul className="mt-4 space-y-1.5 text-sm">
              {result.verdicts.map((v) => (
                <li key={v.rule} data-testid="verdict">
                  <span className={v.ok ? "text-net" : "text-red-400"}>{v.ok ? "✓" : "✗"}</span>{" "}
                  <span className="num">{v.rule}</span> <span className="text-muted">{v.detail}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </Card>
    </section>
  );
}
