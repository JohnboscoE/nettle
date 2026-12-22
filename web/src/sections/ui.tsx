import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div className={cn("rounded-[18px] border border-hair bg-white/[0.03] p-5 sm:p-6", className)}>{children}</div>
  );
}

export function SectionHead({ eyebrow, title, children }: { eyebrow: string; title: string; children?: ReactNode }) {
  return (
    <header className="mb-8 max-w-2xl">
      <p className="num mb-2 text-xs uppercase tracking-[0.14em] text-muted">{eyebrow}</p>
      <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">{title}</h2>
      {children && <div className="mt-3 text-[15px] leading-relaxed text-muted">{children}</div>}
    </header>
  );
}

export function Sample({ className, label = "sample" }: { className?: string; label?: string }) {
  return (
    <span className={cn("num rounded-full border border-hair px-2 py-0.5 text-[10px] uppercase tracking-wider text-muted", className)}>
      {label}
    </span>
  );
}
