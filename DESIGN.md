# Nexus OS (LifeOS × Home Lab)

Before any UI edit, follow the [shared Nexus pipeline](myvault/01-Agent-Pipeline/01-Nexus-UI-Design-Pipeline.md). Use the upstream dashboard as a read-only reference.

## Visual & Theme Contract
- **Locked Linear Dark Mode Only** (`data-palette="linear" data-mode="dark"`, `color-scheme: dark`):
  - Canvas `#08090a`, chrome `#0c0d0f`, card `#111215`, secondary `#16181c`, chip `#1e2026`, hover `#191b20`.
  - Borders `rgba(255,255,255,0.08)` and controls `rgba(255,255,255,0.38)` (>=3:1 contrast).
  - Text bright `#f5f5f7`, body `#c8cbd0`, muted `#8a8f98`, primary `#f4f4f6` on `#090a0c`.
  - Status dots: emerald `#46e396`, amber `#f5b955`, rose `#ff7b88`, private `#9dbdfb`.
  - Radii strictly on scale: `6 / 8 / 12 / 16 px` (`50%` for circular LED dots). Zero Light, Classic, or Neon switchers.

## Spatial OS Architecture
- **50px Sticky Top OS Bar:** Nexus isometric mark, `NEXUS OS`, horizontal workspace tablist (`01 · Today`, `02 · Projects`, `03 · Home Lab`, `04 · Calendar`, `05 · Research`, `06 · Vault`) with `motion` `layoutId="os-workspace-pill"` spring indicator, roving `tabIndex`, `ArrowLeft`/`ArrowRight`/`Home`/`End`, and global `Alt+1..6`. Right controls: Compact Morphing Focus Pill (`layoutId="os-focus-module"`), `SYS:OK` LED pill, Phnom Penh tabular clock, Blueprint Scan, `+ Add` (`/`), `Ask OS` (`⌘K`), and Settings sheet.
- **Embla Horizontal Track (`embla-carousel-react`):** 6 spatial slides synced bidirectionally with URL hashes, top tabs, and OS Dock, with `watchDrag` guards over inputs/charts/scrollables and `inert` + `aria-hidden` on off-screen slides. All `AnimatePresence` overlays and modals render outside the translated track.
- **Spring OS Dock:** Desktop bottom-center cursor-proximity magnifying dock (`useMotionValue` + `useTransform` + `useSpring`) with floating tooltips and active phosphor LED pip (`layoutId="os-dock-pip"`). Mobile (`<=768px`) switches to a full-width 64px safe-area dock (`Today`, `Projects`, `Home Lab`, `Calendar`, `More` sheet with `Vault`, `Research`, `Ask OS`, `Settings`).

## Reference-Driven Modules & Privacy
- **Today (`01 // TODAY`).** Lead with the chosen focus task or resume action, the current or next commitment, and quick capture. Place the queue and agenda before activity and project summaries.
- **Focus timer.** The top-bar pill and Today share the server snapshot. Advance running time using monotonic `performance.now()` from the request midpoint. Paused values stay fixed.
- **Home Lab (`03 // HOME LAB`).** Show browser-to-Nexus API round-trip time for `/api/health` with a keyboard-scrubbable sparkline. Show CamTech ICS as Disabled, Empty, Loaded, or Error, with entry counts for Empty and Loaded. Use meters for real totals or limits. LAN access requires explicit opt-in on a trusted network because reachable clients can read and change workspace data.
- **Vault (`06 // VAULT`).** Confirm before discarding unsaved private edits, clear private note content from state and DOM off-slide, and redact private filenames in save notifications. Commit only allowlisted public vault docs.
- **Accessibility and motion.** Use root `<MotionConfig reducedMotion="user">` and respect reduced motion in CSS, custom effects, and navigation. Keep a static dither fallback and pair compact activity cells with 44×44px day-steppers.
- **Research (`05 // RESEARCH`).** Credit Motion and Embla as MIT dependencies, design inspiration as Reference, and transitions.dev as the bundled skill. Keep nine sources in the matrix.
