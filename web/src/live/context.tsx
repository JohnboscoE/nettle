import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { liveChain, type ChainReader } from "./chain";
import { fheClient, type FheClient } from "@/fhe/client";
import type { Phase } from "@/demo/sample";

export type Live = { chain: ChainReader; fhe: FheClient };

const LiveContext = createContext<Live | null>(null);

export function LiveProvider({ value, children }: { value?: Live; children: ReactNode }) {
  const [live] = useState<Live>(() => value ?? { chain: liveChain(), fhe: fheClient() });
  return <LiveContext.Provider value={live}>{children}</LiveContext.Provider>;
}

export function useLive(): Live {
  const v = useContext(LiveContext);
  if (!v) throw new Error("useLive outside LiveProvider");
  return v;
}

export type Loadable<T> = { state: "loading" } | { state: "ok"; value: T } | { state: "error"; raw: string };

/** The live phase of each round, read from the chain once on mount. */
export function useLivePhases(ids: number[]): Record<number, Loadable<Phase>> {
  const { chain } = useLive();
  const key = ids.join(",");
  const [phases, setPhases] = useState<Record<number, Loadable<Phase>>>(() =>
    Object.fromEntries(ids.map((id) => [id, { state: "loading" }])),
  );
  useEffect(() => {
    let live = true;
    for (const id of ids) {
      chain.phaseOf(id).then(
        (p) => live && setPhases((s) => ({ ...s, [id]: { state: "ok", value: p } })),
        (e: unknown) => live && setPhases((s) => ({ ...s, [id]: { state: "error", raw: e instanceof Error ? e.message.split("\n")[0] : String(e) } })),
      );
    }
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chain, key]);
  return phases;
}
