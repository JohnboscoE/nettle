import { COPY } from "@/demo/sample";

export function PreviewBanner() {
  return (
    <div
      role="note"
      className="border-b border-hair bg-gross/[0.07] px-4 py-2 text-[12.5px] leading-snug text-fg/90 sm:px-8"
    >
      <span className="num mr-2 inline-block h-1.5 w-1.5 rounded-full bg-gross align-middle" aria-hidden="true" />
      {COPY.banner}
    </div>
  );
}
