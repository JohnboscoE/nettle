// Rebuilt from a partial paste (the original was truncated inside useNavigationRefraction).
// The CSS below is verbatim from the original. The markup, selection animation and
// scroll fades are re-implemented to match its class names; SVG refraction is omitted
// (the CSS glass works without it, as the original notes).
"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode } from "react";
import { ArrowLeftToLine, ArrowRightFromLine, ChevronDown, Search, X } from "lucide-react";
import { gsap } from "gsap";
import { useGSAP } from "@gsap/react";

/**
 * Liquid Glass Expandable Sidebar. MIT. Troy Lorents / Automate Flows.
 * A glass sidebar that expands from an icon rail into searchable, grouped navigation. The link list scrolls between the header and account so both remain reachable in short frames. Supports nested links, light and dark themes, and reduced motion.
 * Set activeId from your current route. Links work without a client router.
 * Omit theme to use your host's semantic colors. Supply glass and accent to tune the material.
 * CSS glass remains available when SVG backdrop displacement is unavailable.
 */
const navigationStyles = `
.gn-scope {
  --gn-card: var(--color-card, Canvas);
  --gn-ink: var(--color-card-foreground, var(--color-foreground, CanvasText));
  --gn-muted: color-mix(in srgb, var(--gn-ink) 78%, var(--gn-card));
  --gn-accent: var(--color-primary, Highlight);
  --gn-ring: color-mix(in srgb, var(--color-ring, Highlight) 30%, var(--gn-ink));
  --gn-line: var(--color-border, color-mix(in srgb, var(--gn-ink) 25%, var(--gn-card)));
  --gn-tint: var(--gn-card);
  --gn-edge-light: var(--color-glass-highlight, light-dark(Canvas, CanvasText));
  --gn-shadow: var(--color-glass-shadow, light-dark(CanvasText, Canvas));
  --gn-selection: color-mix(in srgb, var(--gn-accent) 15%, var(--gn-card));
  color: var(--gn-ink);
  font: inherit;
  min-inline-size: 0;
  max-inline-size: 100%;
}

.gn-scope[data-gn-theme="light"] { color-scheme: light; }
.gn-scope[data-gn-theme="dark"] { color-scheme: dark; }
.gn-scope[data-gn-theme] { --gn-card: Canvas; --gn-ink: CanvasText; --gn-ring: Highlight; }
.gn-scope *, .gn-scope *::before, .gn-scope *::after { box-sizing: border-box; }
.gn-scope [hidden] { display: none !important; }
.gn-scope a { color: inherit; text-decoration: none; }
.gn-scope button, .gn-scope input { font: inherit; color: inherit; }
.gn-scope button { cursor: pointer; }
.gn-scope :focus-visible {
  outline: 2px solid var(--gn-ring);
  outline-offset: 2px;
  box-shadow: 0 0 0 2px var(--gn-card);
}
.gn-scope ::selection { background: var(--gn-accent); color: var(--color-primary-foreground, HighlightText); }

.gn-material {
  --gn-scrim: 54%;
  --gn-face-light: 7%;
  background:
    linear-gradient(150deg, color-mix(in srgb, var(--gn-edge-light) var(--gn-face-light), transparent), transparent 44%),
    linear-gradient(color-mix(in srgb, var(--gn-card) var(--gn-scrim), transparent), color-mix(in srgb, var(--gn-card) var(--gn-scrim), transparent)),
    color-mix(in srgb, var(--gn-tint) calc(var(--gn-opacity) * 100%), transparent);
  -webkit-backdrop-filter: blur(var(--gn-blur)) saturate(var(--gn-saturation));
  backdrop-filter: blur(var(--gn-blur)) saturate(var(--gn-saturation)) var(--gn-displacement, blur(0px));
  mask-image: var(--gn-lens-mask, none);
  box-shadow:
    inset 0 0 0 .75px color-mix(in srgb, var(--gn-edge-light) calc(var(--gn-edge) * 48%), transparent),
    inset 0 1px 1px color-mix(in srgb, var(--gn-edge-light) calc(var(--gn-edge) * 92%), transparent),
    inset 0 -1px 1px color-mix(in srgb, var(--gn-edge-light) calc(var(--gn-edge) * 60%), transparent),
    inset 0 7px 10px -7px color-mix(in srgb, var(--gn-edge-light) calc(var(--gn-bend) * 60%), transparent),
    inset 0 -7px 10px -7px color-mix(in srgb, CanvasText calc(var(--gn-bend) * 24%), transparent),
    0 12px 24px -15px color-mix(in srgb, var(--gn-shadow) 50%, transparent);
}

.gn-filter-defs { position: absolute; pointer-events: none; }
.gn-sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px;
  padding: 0;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}

@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) {
  .gn-material { background: var(--gn-card); }
}
@media (prefers-reduced-transparency: reduce), (prefers-contrast: more), (forced-colors: active) {
  .gn-material {
    background: var(--gn-card);
    backdrop-filter: none;
    -webkit-backdrop-filter: none;
  }
}
@media (forced-colors: active) {
  .gn-material { border: 1px solid CanvasText; box-shadow: none; }
  .gn-scope :focus-visible { outline-color: Highlight; }
}

.gn-sidebar {
  --gn-muted: color-mix(in srgb, var(--gn-ink) 96%, var(--gn-card));
  --gn-sidebar-limit: max(212px, calc(100svh - var(--gn-sidebar-inset, 56px)));
  position: relative;
  inline-size: 260px;
  max-inline-size: 100%;
  min-block-size: min(480px, var(--gn-sidebar-limit));
  max-block-size: var(--gn-sidebar-limit);
  padding: 12px;
  border-radius: 26px;
  display: flex;
  flex-direction: column;
}
.gn-sidebar-surface {
  --gn-scrim: 66%;
  --gn-face-light: 4%;
  position: absolute;
  inset: 0;
  border-radius: inherit;
  pointer-events: none;
}
.gn-sidebar > :not(.gn-sidebar-surface) { position: relative; }
.gn-sidebar[data-expanded="false"] { inline-size: 68px; padding-inline: 8px; border-radius: 32px; }
.gn-sidebar :is(button, input, a) { min-block-size: 44px; }
.gn-sidebar :is(button, a) { min-inline-size: 44px; touch-action: manipulation; }
.gn-sidebar button {
  display: grid;
  place-items: center;
  background: transparent;
  border: 0;
  border-radius: 12px;
  inline-size: 44px;
  padding: 0;
  flex: 0 0 44px;
}
.gn-sidebar :is(button, a):hover { background: color-mix(in srgb, var(--gn-card) 20%, transparent); }
.gn-sidebar :is(a, button, input):focus-visible { position: relative; z-index: 1; outline-offset: -2px; box-shadow: none; }
.gn-sidebar svg { inline-size: 17px; block-size: 17px; stroke-width: 1.8; flex: none; }

.gn-sidebar-brand {
  display: flex;
  align-items: center;
  gap: 9px;
  padding-block-end: 12px;
}
.gn-sidebar-brand button { margin-inline-start: auto; }
.gn-sidebar[data-expanded="false"] .gn-sidebar-brand { flex-direction: column; gap: 3px; }
.gn-sidebar[data-expanded="false"] .gn-sidebar-brand button { margin: 0; }
.gn-sidebar-mark, .gn-sidebar-avatar {
  display: grid;
  place-items: center;
  flex: none;
  inline-size: 34px;
  block-size: 34px;
  border-radius: 11px;
  background: var(--gn-selection);
  color: var(--gn-ink);
  box-shadow: inset 0 1px 1px color-mix(in srgb, var(--gn-edge-light) 60%, transparent);
}
.gn-sidebar-mark img { inline-size: 26px; block-size: 26px; object-fit: contain; }
.gn-sidebar-brand-copy, .gn-sidebar-label { min-inline-size: 0; }
.gn-sidebar-brand-copy strong, .gn-sidebar-label strong {
  display: block;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  font-size: .875rem;
  font-weight: 700;
}
.gn-sidebar-brand-copy small, .gn-sidebar-account small {
  display: block;
  margin-block-start: 2px;
  color: var(--gn-muted);
  font-size: .6875rem;
  white-space: nowrap;
  text-overflow: ellipsis;
  overflow: hidden;
}
.gn-sidebar-search {
  min-inline-size: 0;
  display: flex;
  align-items: center;
  gap: 7px;
  margin-block-end: 13px;
  padding-inline-start: 10px;
  border: 1px solid var(--gn-line);
  border-radius: 13px;
  background: color-mix(in srgb, var(--gn-card) 24%, transparent);
}
.gn-sidebar-search input {
  inline-size: 100%;
  min-inline-size: 0;
  padding: 0 5px;
  background: transparent;
  border: 0;
  border-radius: 10px;
  font-size: 1rem;
}
.gn-sidebar-search input::placeholder { color: var(--gn-muted); opacity: 1; }
.gn-sidebar-search input::-webkit-search-cancel-button { display: none; }
.gn-sidebar-search button { margin-inline-start: -7px; }

.gn-sidebar-body {
  --gn-list-start-fade: 0px;
  --gn-list-end-fade: 0px;
  position: relative;
  flex: 1 1 auto;
  min-block-size: 0;
  overflow-y: auto;
  overflow-x: hidden;
  scrollbar-width: thin;
  scrollbar-color: color-mix(in srgb, var(--gn-ink) 28%, transparent) transparent;
}
.gn-sidebar-body[data-scrollable="true"] {
  mask-image: linear-gradient(transparent, black var(--gn-list-start-fade),
    black calc(100% - var(--gn-list-end-fade)), transparent);
}
.gn-sidebar-body[data-scroll-start="true"] { --gn-list-start-fade: 12px; }
.gn-sidebar-body[data-scroll-end="true"] { --gn-list-end-fade: 16px; }
.gn-sidebar-body:focus-within { mask-image: none; }
.gn-sidebar[data-expanded="false"] .gn-sidebar-body[data-scrollable="false"] { overflow: visible; }
.gn-sidebar-brand, .gn-sidebar-search, .gn-sidebar-account { flex-shrink: 0; }
.gn-sidebar-selection {
  position: absolute;
  inset: 0 0 auto;
  height: 44px;
  opacity: 0;
  border-radius: 17px;
  pointer-events: none;
  background: color-mix(in srgb, var(--gn-selection) calc(var(--gn-strength) * 68%), transparent);
  box-shadow:
    inset 0 1px 1px color-mix(in srgb, var(--gn-edge-light) calc(var(--gn-strength) * 60%), transparent),
    inset 0 -1px 1px color-mix(in srgb, var(--gn-line) calc(var(--gn-strength) * 60%), transparent);
}
.gn-sidebar-group + .gn-sidebar-group {
  margin-block-start: 9px;
  padding-block-start: 9px;
  border-block-start: 1px solid var(--gn-line);
}
.gn-sidebar-group p { margin: 0 9px 3px; color: var(--gn-muted); font-size: .6875rem; font-weight: 650; }
.gn-sidebar-group ul { list-style: none; margin: 0; padding: 0; }
.gn-sidebar-row { display: flex; align-items: center; }
.gn-sidebar-row a, .gn-sidebar-children a, .gn-sidebar-account {
  display: flex;
  align-items: center;
  position: relative;
  gap: 9px;
  padding-inline: 10px;
  border-radius: 15px;
  min-inline-size: 0;
}
.gn-sidebar-row a { flex: 1; }
.gn-sidebar-icon { display: grid; place-items: center; flex: 0 0 18px; }
.gn-sidebar-label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: .8125rem;
}
.gn-sidebar a[data-selected="true"] { font-weight: 750; }
.gn-sidebar a[data-selected="true"]::after {
  content: "";
  margin-inline-start: auto;
  flex: 0 0 4px;
  block-size: 4px;
  border-radius: 50%;
  background: var(--gn-ink);
}
.gn-sidebar-disclosure[aria-expanded="false"] svg { transform: rotate(-90deg); }
.gn-sidebar-group .gn-sidebar-children {
  margin-inline-start: 18px;
  border-inline-start: 1px solid var(--gn-line);
  padding-inline-start: 5px;
}
.gn-sidebar-children a { padding-inline-start: 8px; }
.gn-sidebar-children svg { inline-size: 14px; block-size: 14px; }
.gn-sidebar-badge { inline-size: 6px; block-size: 6px; flex: none; border-radius: 50%; background: var(--gn-accent); }
.gn-sidebar-empty { margin: 0; padding: 10px 4px; color: var(--gn-muted); font-size: .8125rem; }
.gn-sidebar-account {
  min-block-size: 54px;
  margin-block-start: 12px;
  padding: 8px 2px 0;
  border-block-start: 1px solid var(--gn-line);
  border-radius: 0 0 14px 14px;
}
.gn-sidebar-account[aria-current] { background: var(--gn-selection); }
.gn-sidebar-avatar { border-radius: 50%; font-size: .6875rem; font-weight: 750; }
.gn-sidebar-account > svg { margin-inline-start: auto; }
.gn-sidebar[data-expanded="false"] :is(.gn-sidebar-row a, .gn-sidebar-account) { justify-content: center; padding-inline: 0; }
.gn-sidebar[data-expanded="false"] .gn-sidebar-row a[data-selected="true"]::after { position: absolute; inset-inline-end: 5px; }
.gn-sidebar[data-expanded="false"] .gn-sidebar-label {
  display: none;
  position: absolute;
  inset-inline-start: calc(100% + 8px);
  z-index: 2;
  inline-size: max-content;
  max-inline-size: 144px;
  padding: 6px 9px;
  background: var(--gn-card);
  border-radius: 7px;
  box-shadow: 0 4px 12px color-mix(in srgb, var(--gn-shadow) 18%, transparent);
}
.gn-sidebar[data-expanded="false"] a:is(:hover, :focus-visible) .gn-sidebar-label { display: block; }

@media (forced-colors: active) {
  .gn-sidebar a { color: LinkText; }
  .gn-sidebar a[data-selected="true"], .gn-sidebar-account[aria-current] { border: 1px solid Highlight; }
  .gn-sidebar-search { border-color: CanvasText; }
}
`;

const clearNavigationGlass = {
  blur: 2,
  opacity: 0.08,
  saturation: 1.3,
  edge: 0.85,
  distortion: 28,
};

type GlassSettings = {
  blur: number;
  opacity: number;
  saturation: number;
  tint: string;
  edge: number;
  distortion: number;
};

export type GlassNavItem = {
  id: string;
  label: string;
  href: string;
  icon: ReactNode;
  /** Spoken as well as shown. For example, "2 unread messages". */
  badge?: string;
  children?: GlassNavItem[];
};

export type GlassNavGroup = { title?: string; items: GlassNavItem[] };

type NavigationGlassProps = {
  glass?: Partial<GlassSettings>;
  theme?: "light" | "dark";
  accent?: string;
  motion?: boolean;
  effects?: { speed?: number };
  className?: string;
  style?: CSSProperties;
};

export type GlassNavProps = NavigationGlassProps & {
  groups: GlassNavGroup[];
  activeId?: string;
  label?: string;
  brand: { name: string; tagline?: string; mark: ReactNode };
  account?: { name: string; detail?: string; initials?: string };
  /** Controlled expansion. When omitted the component manages its own state. */
  expanded?: boolean;
  defaultExpanded?: boolean;
  onExpandedChange?: (expanded: boolean) => void;
  onNavigate?: (item: GlassNavItem, event: MouseEvent<HTMLAnchorElement>) => void;
};

const range = (value: number | undefined, fallback: number, min: number, max: number) =>
  typeof value === "number" && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;

const navigationSpeed = (speed?: number) => range(speed, 1, 0.5, 2);

function useNavigationReducedMotion(motion: boolean) {
  const [reduced, setReduced] = useState(
    () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(media.matches);
    media.addEventListener("change", update);
    update();
    return () => media.removeEventListener("change", update);
  }, []);
  return reduced || !motion;
}

export function LiquidGlassExpandableSidebar({
  groups,
  activeId,
  label = "Primary",
  brand,
  account,
  expanded: expandedProp,
  defaultExpanded = true,
  onExpandedChange,
  onNavigate,
  glass,
  theme,
  accent,
  motion = true,
  effects,
  className,
  style,
}: GlassNavProps) {
  const [expandedState, setExpandedState] = useState(defaultExpanded);
  const expanded = expandedProp ?? expandedState;
  const setExpanded = (next: boolean) => {
    if (expandedProp === undefined) setExpandedState(next);
    onExpandedChange?.(next);
  };
  const [query, setQuery] = useState("");
  const [closed, setClosed] = useState<Record<string, boolean>>({});
  const reduced = useNavigationReducedMotion(motion);
  const speed = navigationSpeed(effects?.speed);
  const material = { ...clearNavigationGlass, ...glass };
  const scope = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const pill = useRef<HTMLSpanElement>(null);
  const placed = useRef(false);

  const q = query.trim().toLowerCase();
  const visible = useMemo(() => {
    const keep = (item: GlassNavItem): GlassNavItem | null => {
      const kids = item.children?.map(keep).filter((x): x is GlassNavItem => !!x);
      if (!q || item.label.toLowerCase().includes(q)) return { ...item, children: item.children ? kids : undefined };
      return kids && kids.length ? { ...item, children: kids } : null;
    };
    return groups
      .map((g) => ({ ...g, items: g.items.map(keep).filter((x): x is GlassNavItem => !!x) }))
      .filter((g) => g.items.length);
  }, [groups, q]);
  const hasMatches = visible.length > 0;

  // Scroll fades.
  useEffect(() => {
    const el = body.current;
    if (!el) return;
    const update = () => {
      const scrollable = el.scrollHeight > el.clientHeight + 1;
      el.dataset.scrollable = String(scrollable);
      el.dataset.scrollStart = String(scrollable && el.scrollTop > 1);
      el.dataset.scrollEnd = String(scrollable && el.scrollTop + el.clientHeight < el.scrollHeight - 1);
    };
    update();
    el.addEventListener("scroll", update, { passive: true });
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => {
      el.removeEventListener("scroll", update);
      ro.disconnect();
    };
  }, [visible, expanded, closed]);

  // Selection pill slides to the active link.
  useGSAP(
    () => {
      const bodyEl = body.current;
      const pillEl = pill.current;
      if (!bodyEl || !pillEl) return;
      const link = bodyEl.querySelector<HTMLElement>('a[data-selected="true"]');
      if (!link) {
        gsap.to(pillEl, { opacity: 0, duration: reduced ? 0 : 0.2 });
        return;
      }
      const top = link.getBoundingClientRect().top - bodyEl.getBoundingClientRect().top + bodyEl.scrollTop;
      const props = { y: top, height: link.offsetHeight, opacity: 1 };
      if (!placed.current || reduced) {
        gsap.set(pillEl, props);
        placed.current = true;
      } else {
        gsap.to(pillEl, { ...props, duration: 0.5 / speed, ease: "power3.out" });
      }
    },
    { scope, dependencies: [activeId, expanded, visible, closed, reduced, speed] },
  );

  const rowFor = (item: GlassNavItem, nested = false) => {
    const selected = item.id === activeId;
    const hasKids = !!item.children?.length;
    const open = !closed[item.id] || !!q;
    return (
      <li key={item.id}>
        <div className="gn-sidebar-row">
          <a
            href={item.href}
            data-selected={selected}
            aria-current={selected ? "page" : undefined}
            aria-label={item.badge ? `${item.label}, ${item.badge}` : undefined}
            onClick={(e) => onNavigate?.(item, e)}
          >
            <span className="gn-sidebar-icon" aria-hidden="true">{item.icon}</span>
            <span className="gn-sidebar-label">{nested ? item.label : <strong>{item.label}</strong>}</span>
            {item.badge && <span className="gn-sidebar-badge" role="img" aria-label={item.badge} />}
          </a>
          {hasKids && expanded && (
            <button
              type="button"
              className="gn-sidebar-disclosure"
              aria-expanded={open}
              aria-label={`${open ? "Collapse" : "Expand"} ${item.label}`}
              onClick={() => setClosed((c) => ({ ...c, [item.id]: open }))}
            >
              <ChevronDown aria-hidden="true" />
            </button>
          )}
        </div>
        {hasKids && expanded && open && <ul className="gn-sidebar-children">{item.children!.map((c) => rowFor(c, true))}</ul>}
      </li>
    );
  };

  const scopeStyle = {
    "--gn-opacity": material.opacity,
    "--gn-blur": `${material.blur}px`,
    "--gn-saturation": material.saturation,
    "--gn-edge": material.edge,
    "--gn-bend": material.distortion / 40,
    "--gn-strength": 1,
    ...(accent ? { "--gn-accent": accent } : null),
    ...(material.tint ? { "--gn-tint": material.tint } : null),
    ...style,
  } as CSSProperties;

  return (
    <div ref={scope} className={`gn-scope${className ? ` ${className}` : ""}`} data-gn-theme={theme} style={scopeStyle}>
      <style>{navigationStyles}</style>
      <nav className="gn-sidebar gn-material" aria-label={label} data-expanded={expanded}>
        <div className="gn-sidebar-surface gn-material" aria-hidden="true" data-gn-lens="sidebar" />
        <div className="gn-sidebar-brand">
          <span className="gn-sidebar-mark" aria-hidden="true">{brand.mark}</span>
          {expanded && (
            <div className="gn-sidebar-brand-copy">
              <strong>{brand.name}</strong>
              {brand.tagline && <small>{brand.tagline}</small>}
            </div>
          )}
          <button
            type="button"
            aria-label={expanded ? "Collapse sidebar" : "Expand sidebar"}
            aria-expanded={expanded}
            onClick={() => setExpanded(!expanded)}
          >
            {expanded ? <ArrowLeftToLine aria-hidden="true" /> : <ArrowRightFromLine aria-hidden="true" />}
          </button>
        </div>

        {expanded && (
          <div className="gn-sidebar-search" role="search">
            <Search aria-hidden="true" />
            <input
              type="search"
              value={query}
              placeholder="Search sections"
              aria-label="Search sections"
              onChange={(e) => setQuery(e.target.value)}
            />
            {query && (
              <button type="button" aria-label="Clear search" onClick={() => setQuery("")}>
                <X aria-hidden="true" />
              </button>
            )}
          </div>
        )}

        <div className="gn-sidebar-body" ref={body} data-scrollable="false">
          <span className="gn-sidebar-selection" ref={pill} aria-hidden="true" />
          {visible.map((g, i) => (
            <div className="gn-sidebar-group" key={g.title ?? i}>
              {g.title && expanded && <p>{g.title}</p>}
              <ul>{g.items.map((it) => rowFor(it))}</ul>
            </div>
          ))}
          {!hasMatches && expanded && <p className="gn-sidebar-empty" role="status">No sections match.</p>}
        </div>

        {account && (
          <div className="gn-sidebar-account">
            <span className="gn-sidebar-avatar" aria-hidden="true">{account.initials ?? account.name.slice(0, 2)}</span>
            {expanded && (
              <div className="gn-sidebar-label">
                <strong>{account.name}</strong>
                {account.detail && <small>{account.detail}</small>}
              </div>
            )}
            {!expanded && <span className="gn-sr-only">{account.name}{account.detail ? `, ${account.detail}` : ""}</span>}
          </div>
        )}
      </nav>
    </div>
  );
}

export default LiquidGlassExpandableSidebar;
