# QIZZ Design System — Atelier Tonal: Quiet Cognitive Sculpture

## 1. Design Read & Core Configuration
**Reading this as:** Desktop & Web Knowledge Studio ("Atelier Tonal") for serious learners, with an architectural Neo-Modernist sculptural language leaning toward surface-plane color relativity, generous *Ma* negative space, matte obsidian hardware tactility, and optical diffusion.

- **DESIGN_VARIANCE:** `8` — Asymmetric bento composition, varied surface weights, intentional tension between luminous chartreuse, matte obsidian, and porcelain planes.
- **MOTION_INTENSITY:** `6` — GPU-composited (`transform`, `opacity`), custom spring physics and calibrated cubic-bezier curves (`cubic-bezier(0.22, 1, 0.36, 1)`), strictly honoring `prefers-reduced-motion`.
- **VISUAL_DENSITY:** `4` — Airy gallery cadence (`24px-32px` interior padding, `20px` structural gutters) so cognitive load stays focused on reading and recall rather than chrome.

---

## 2. Five-Master Fine-Art & Design Philosophy

1. **Josef Albers — *Interaction of Color* (Tonal Plane Relativity Over Borders):**
   Borders are a crutch for weak spatial hierarchy. Instead of wrapping every card, row, badge, and tag in `1px solid` wireframe cages, depth and separation emerge purely from calibrated tonal shifts between adjacent planes: Desaturated Mineral Canvas (`#DCE1DA`) -> Crisp Porcelain Surface (`#FAFBF9`) -> Soft Inset Tray (`#EEF1EC`) -> Matte Obsidian (`#141514`) -> Mineral Olive-Sage (`#879086`) -> Luminous Chartreuse (`#DFF866`).

2. **Kenya Hara — *Designing Design* & *White* (*Ma* — Negative Space as Vessel):**
   Empty space is not "unused area"; it is the active vessel that calms the mind during study and spaced repetition. Generous interior padding (`24px-32px`), restrained single-line labels, and absolute **zero emoji/emote clutter** allow question stems, options, and progress metrics to command attention effortlessly.

3. **Dieter Rams — *Ten Principles for Good Design* (Honest Tactile Hardware):**
   Interactive controls resemble precision-machined Braun instruments: a detached floating porcelain navigation dock, circular `40px-44px` icon medallions using consistent `Phosphor` strokes (`regular` weight), coupled action pills pairing a label capsule flush with a circular arrow medallion `[ Action ] ( -> )`, and honest, uncluttered hierarchy.

4. **Josef Müller-Brockmann & Massimo Vignelli — *International Typographic Style*:**
   A disciplined single-family Neo-Grotesque hierarchy (`Plus Jakarta Sans` for display/numerals + `Be Vietnam Pro` for Vietnamese diacritics and reading body) establishes structure through **weight contrast (`300` / `400` / `500`)** and tonal opacity rather than oversized screaming bold caps.
   - **Tabular Geometric Numerals:** All UI counts, timers, scores, dates, and percentages render in `Plus Jakarta Sans` (`font-variant-numeric: tabular-nums`).
   - **Total Ban on Monospace UI Numbers:** `JetBrains Mono` / monospace is banned from UI numbers, badges, stats, timers, and inputs (reserved exclusively for raw diagnostic stack traces).
   - **Total Ban on Em-Dashes (`—`):** Zero em-dashes in visible copy.

5. **James Turrell — *Skyspaces* (Optical Light & Architectural Diffusion):**
   Where light appears (the Login editorial showcase and obsidian efficiency curve), it behaves as diffused atmospheric light veiling frosted glass (`backdrop-filter: blur(28px-36px)`) rather than harsh neon drop glows or synthetic dark meshes.

---

## 3. Color Palette & Tonal Planes (Dual-Mode Locked)

### Light Mode — Mineral Gallery Studio (`:root`)
| Token | Hex / Value | Functional Role |
|---|---|---|
| `--color-bg-primary` | `#DCE1DA` | Architectural desaturated sage-mineral studio canvas |
| `--color-bg-secondary` | `#CED5CC` | Deepened canvas recess |
| `--color-bg-elevated` | `#FFFFFF` | Pure crisp highlight medallions & active floating pills |
| `--color-surface-card` | `#FAFBF9` | Primary porcelain surface tiles (zero border) |
| `--color-surface-inset` | `#EEF1EC` | Recessed tonal trays, inputs, option capsules (zero border) |
| `--color-surface-hover` | `#E5EAE3` | Interactive hover plane shift |
| `--color-surface-active` | `#D9E0D7` | Pressed tonal feedback |
| `--color-surface-obsidian` | `#141514` | Primary action fill, efficiency showcase, date medallion |
| `--color-surface-mineral` | `#879086` | Olive-sage secondary metric tile (`#FAFBF9` ink) |
| `--color-surface-luminous` | `#DFF866` | High-energy chartreuse focus tile & active day/chunk highlight (ALWAYS `#141514` ink, >15:1 contrast) |
| `--color-turrell-orb` | `#FF681F` | Diffused warm vermilion architectural light accent |
| `--color-text-primary` | `#141514` | Primary carbon ink |
| `--color-text-secondary` | `#565E56` | Muted olive-slate secondary ink |
| `--color-text-tertiary` | `#7E877E` | Quiet metadata & caption ink |
| `--color-accent-success` | `#1D7A4F` | Verified mastery & completion state |
| `--color-accent-error` | `#C43C35` | Incorrect answer & destructive state |
| `--color-accent-warning` | `#AD6B14` | Timer urgency & due review warning |

### Dark Mode — Obsidian Atelier Studio (`[data-theme="dark"]`)
| Token | Hex / Value | Functional Role |
|---|---|---|
| `--color-bg-primary` | `#0F1110` | Matte obsidian studio backdrop |
| `--color-bg-secondary` | `#151816` | Secondary recessed plane |
| `--color-bg-elevated` | `#212522` | Elevated interactive medallion |
| `--color-surface-card` | `#181B19` | Primary charcoal-porcelain tile (zero border) |
| `--color-surface-inset` | `#222724` | Recessed tonal tray, inputs, options |
| `--color-surface-obsidian` | `#0A0C0B` | Deepened sculptural showcase plane |
| `--color-surface-mineral` | `#2A312C` | Mineral sage slate secondary surface |
| `--color-surface-luminous` | `#D8F35B` | Calibrated chartreuse highlight (ALWAYS `#111311` ink) |
| `--color-text-primary` | `#F2F4F1` | Off-white chalk ink |
| `--color-text-secondary` | `#9CA49C` | Muted mineral grey ink |
| `--color-accent-primary` | `#F2F4F1` | High-contrast light porcelain CTA paired with `#111311` text |

---

## 4. Typography Discipline
- **Display & Tabular Numerals:** `Plus Jakarta Sans` (`weights: 300, 400, 500, 600`), tight tracking (`-0.03em` to `-0.04em` on hero figures), `font-variant-numeric: tabular-nums`.
- **Reading Body & Vietnamese UI:** `Be Vietnam Pro` (`weights: 300, 400, 500, 600`), relaxed line height (`1.55-1.65`), `max-width: 65ch` on stems & prose.
- **Weight Discipline:** Headlines prefer `400` (regular) and `500` (medium); large numerical readouts use `300` (light) or `400` so numbers feel sculptural and unstrained. Never `700/800` heavy slab bolding on headings.

---

## 5. Shape Consistency Lock & Structural Rules
1. **Unified Squircle & Pill Scale:**
   - Showcase panels: `32px` (`--radius-2xl`)
   - Macro cards & modals: `28px` (`--radius-xl`)
   - Inset sub-trays, option rows, secondary panels: `18px-24px` (`--radius-md` / `--radius-lg`)
   - Buttons, inputs, segmented switches, week day capsules, tags: `9999px` (`--radius-full`)
   - Action medallions & icon sockets: `50%` circles (`40px-46px`)
2. **Borderless Surfaces by Default:** Cards, bento tiles, modal sections, sidebar dock, and list rows have `border: 0`. Hairlines (`1px solid var(--color-border-subtle)`) are permitted ONLY on explicit outline pills, table row separators where tonal alternation is insufficient, focus rings (`:focus-visible`), and dashed timeline guides.
3. **Shadows Tinted to Ground:** Ambient diffused shadows (`rgb(20 28 20 / 0.05..0.12)` in light mode), never harsh black drops or neon glows.
4. **Pure Phosphor Iconography:** Zero Unicode emojis/emotes (`⚔️`, `🏆`, `🔥`, `✓`, `📁`, `⚡`, `🤝`, `📉`, `👑`, `🌐`, `🔒`, `✕`, `✎`). Only `@phosphor-icons/react` (`regular` / `bold`).

---

## 6. Anti-Patterns (Strict Zero-Tolerance Bans)
- **NO** `border` cages wrapping every card, sub-card, tag, and metric badge.
- **NO** `JetBrains Mono` / monospace for KPI stats, timers, dates, counts, percentages, or inputs.
- **NO** generic royal blue/AI purple `#1D54D8` / `#6366F1` default SaaS buttons or dot-grid monogram cover boxes.
- **NO** Unicode emojis/emotes anywhere in markup or copy.
- **NO** raw English enum strings leaking into Vietnamese UI (`PRIVATE`, `INTERLEAVED`, `single choice`).
- **NO** horizontal overflow on `< 768px`, no overlapping badges, no multi-line wrapping on desktop primary CTAs, and zero hardcoded `#ffffff` text inside `--color-accent-primary` buttons (must use `var(--color-text-on-accent)` for dark mode).

---

## 7. 5-Master Visual Critique Rubric (100 Points — Pass Floor >= 92/100)
Every primary view is inspected via live browser screenshots (light & dark) and scored across five equal pillars:
1. **Josef Albers — Tonal Separation & Contrast (20 pts):** Zero wireframe border clutter; clear depth via surface lightness & contrast; legible WCAG AA/AAA ink across both modes.
2. **Kenya Hara — *Ma* Negative Space & Restraint (20 pts):** Generous breathability (`24px+` card padding), zero emoji/ornament clutter, crisp focus on learning content.
3. **Dieter Rams — Functional Honesty & Hardware Tactility (20 pts):** Detached dock, consistent circular medallions, clear action affordance without redundant decorations.
4. **Müller-Brockmann & Vignelli — Typographic Grid & Numerals (20 pts):** Clean `300/400/500` sans hierarchy, geometric tabular numbers (zero monospace AI digits), aligned asymmetric grid rhythm.
5. **James Turrell & Motion Craft — Atmosphere & Visual Poise (20 pts):** Optical serenity, cohesive rounded geometry, zero visual glitches/overlaps/clipping, calibrated motion tokens intact.
