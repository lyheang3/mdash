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
- **Today (`01 // TODAY`):** Native WebGL2 Bayer 4×4 dither backdrop (`IndustrialShaderBackdrop`, 0% idle RAF, static dot fallback under reduced motion), monospace KPI strip, Linear quick capture, Matrix/Chart velocity toggle (`InteractiveVelocityChart`), `<SegmentedLedMeter />` 16-segment LED bars, shared-element morphing task cards (`TaskInspectorOverlay`), Schedule card, and 3D tilt `/project` bento grid. Focus timer stays in the compact top-bar morphing pill.
- **Home Lab (`03 // HOME LAB`):** Live `/api/health` RTT probe + keyboard-scrubbable sparkline, 4 real `<SegmentedLedMeter />` modules (AI Budget Ledger, CamTech ICS, Vault Notes, `/homelab` Subtasks), LAN Web Clip console, and `/homelab` task queue.
- **Vault (`06 // VAULT`):** Two-way Markdown studio; private notes clear from state and DOM whenever leaving the Vault slide.
- **Accessibility & Motion:** Root `<MotionConfig reducedMotion="user">`, 44px touch targets (compact 13–14px activity cells paired with 44×44px day-steppers), zero fabricated metrics, and MIT attribution matrix in Research (`05 // RESEARCH`).
