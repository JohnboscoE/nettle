import { useEffect, useMemo, useState } from "react";
import { BadgeCheck, EyeOff, ListChecks, GitMerge, House, Layers, Menu, Users, X } from "lucide-react";
import {
  LiquidGlassExpandableSidebar,
  type GlassNavGroup,
} from "@/components/ui/liquid-glass-expandable-sidebar";
import { HeroSlot } from "@/sections/HeroSlot";
import { PreviewBanner } from "@/sections/PreviewBanner";
import { HowNetting } from "@/sections/HowNetting";
import { Rounds } from "@/sections/Rounds";
import { DeskSwitcher } from "@/sections/DeskSwitcher";
import { Verify } from "@/sections/Verify";
import { Privacy } from "@/sections/Privacy";
import { Audit } from "@/sections/Audit";

const ids = ["top", "how", "rounds", "desks", "verify", "privacy", "audit"] as const;

const GROUPS: GlassNavGroup[] = [
  {
    items: [
      { id: "top", label: "Overview", href: "#top", icon: <House /> },
      { id: "how", label: "How netting works", href: "#how", icon: <GitMerge /> },
      { id: "rounds", label: "Rounds", href: "#rounds", icon: <Layers /> },
      { id: "desks", label: "Desk switcher", href: "#desks", icon: <Users /> },
      { id: "verify", label: "Verify with your wallet", href: "#verify", icon: <BadgeCheck /> },
      { id: "privacy", label: "Privacy model", href: "#privacy", icon: <EyeOff /> },
      { id: "audit", label: "Audit the access list", href: "#audit", icon: <ListChecks /> },
    ],
  },
];

const BRAND = {
  name: "Nettle",
  tagline: "Confidential netting",
  mark: <span className="num text-sm font-semibold">N</span>,
};
const ACCOUNT = { name: "Testnet · chain 97", detail: "live", initials: "97" };

function useActiveSection() {
  const [active, setActive] = useState<string>("top");
  useEffect(() => {
    const els = ids.map((i) => document.getElementById(i)).filter((e): e is HTMLElement => !!e);
    const io = new IntersectionObserver(
      (entries) => {
        const hit = entries.filter((e) => e.isIntersecting).sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
        if (hit) setActive(hit.target.id);
      },
      { rootMargin: "-35% 0px -55% 0px", threshold: [0, 0.01, 0.5, 1] },
    );
    els.forEach((e) => io.observe(e));
    return () => io.disconnect();
  }, []);
  return active;
}

export function App() {
  const active = useActiveSection();
  const [expanded, setExpanded] = useState(() => typeof window === "undefined" || window.innerWidth >= 1024);
  const [menuOpen, setMenuOpen] = useState(false);
  const groups = useMemo(() => GROUPS, []);

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMenuOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menuOpen]);

  return (
    <div className="relative min-h-svh">
      <div className="glow-bg" aria-hidden="true" />

      {/* Desktop and tablet sidebar */}
      <div className="fixed left-3 top-3 z-50 hidden md:block" style={{ ["--gn-sidebar-inset" as string]: "24px" }}>
        <LiquidGlassExpandableSidebar
          groups={groups}
          activeId={active}
          brand={BRAND}
          account={ACCOUNT}
          expanded={expanded}
          onExpandedChange={setExpanded}
          label="Sections"
        />
      </div>

      {/* Mobile overlay */}
      {menuOpen && (
        <div className="fixed inset-0 z-[60] md:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <button className="absolute inset-0 bg-black/60" aria-label="Close menu" onClick={() => setMenuOpen(false)} />
          <div className="absolute left-3 top-3 w-[min(300px,calc(100%-24px))]" style={{ ["--gn-sidebar-inset" as string]: "24px" }}>
            <LiquidGlassExpandableSidebar
              groups={groups}
              activeId={active}
              brand={BRAND}
              account={ACCOUNT}
              expanded
              onExpandedChange={() => setMenuOpen(false)}
              onNavigate={() => setMenuOpen(false)}
              label="Sections"
              style={{ inlineSize: "100%" }}
            />
          </div>
        </div>
      )}

      <div className={`min-w-0 md:ml-[92px] ${expanded ? "lg:ml-[284px]" : ""}`}>
        <div className="sticky top-0 z-40 bg-[#05070d]/90 backdrop-blur-md">
          <div className="flex h-14 items-center justify-between border-b border-hair px-4 md:hidden">
            <span className="flex items-center gap-2 text-sm font-semibold">
              <span className="num grid h-7 w-7 place-items-center rounded-lg bg-net/15 text-net">N</span>
              Nettle
            </span>
            <button
              type="button"
              aria-label="Open menu"
              onClick={() => setMenuOpen(true)}
              className="grid h-11 w-11 place-items-center rounded-xl border border-hair bg-white/[0.04]"
            >
              {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
          <PreviewBanner />
        </div>
        <main className="mx-auto w-full max-w-5xl px-4 sm:px-8">
          <HeroSlot />
          <HowNetting />
          <Rounds />
          <DeskSwitcher />
          <Verify />
          <Privacy />
          <Audit />
          <footer className="num border-t border-hair py-10 text-xs text-muted">
            Nettle · BNB Chain testnet (97) · live demo with public throwaway desk keys
          </footer>
        </main>
      </div>
    </div>
  );
}
