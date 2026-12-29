# Nexus OS UI design pipeline
Every agent follows these steps before editing LifeOS × Nexus OS UI.

1. Read the root `DESIGN.md` contract and inspect the nearest working component. Compare against read-only `/Users/lyheang/Documents/mdash/DESIGN.md` and `design.html`.
2. Name the user's next action. Check [[03-Decision-Bracket]] before implementation.
3. Apply the locked Linear Dark tokens and spatial OS architecture below, verify all gates, and record evidence in [[02-Agent-Memory-And-Tasks]].

## Locked Linear Dark tokens
Linear Dark is the sole active appearance (`data-palette="linear" data-mode="dark"`, `color-scheme: dark`). No Light, System, Classic, or Neon switchers.

| Token | Value | Role |
|---|---|---|
| `--bg` | `#08090a` | Primary obsidian canvas |
| `--side` | `#0c0d0f` | Top OS chrome & Dock surface |
| `--card` | `#111215` | Primary working panel |
| `--card2` | `#16181c` | Secondary inset surface |
| `--chip` | `#1e2026` | Badges, keys, unlit LED tracks |
| `--hover` | `#191b20` | Subtle hover fill |
| `--border` / `--control-border` | `rgba(255,255,255,0.08)` / `0.38` | Hairlines and >=3:1 control boundaries |
| `--text-bright` / `--text` / `--muted` | `#f5f5f7` / `#c8cbd0` / `#8a8f98` | Typography hierarchy |
| `--primary` / `--accent-fg` | `#f4f4f6` / `#090a0c` | Primary commitment action |
| `--green` / `--amber` / `--rose` / `--private` | `#46e396` / `#f5b955` / `#ff7b88` / `#9dbdfb` | Status LEDs and pills |

## Spatial OS frame, navigation, and motion
- **Root MotionConfig:** Wrap the app in `<MotionConfig reducedMotion="user">` from `motion/react`.
- **50px Sticky Top OS Bar:** Brand mark + `NEXUS OS`, horizontal `role="tablist"` across 6 workspaces (`01 · Today`, `02 · Projects`, `03 · Home Lab`, `04 · Calendar`, `05 · Research`, `06 · Vault`) with spring `layoutId="os-workspace-pill"`, roving `tabIndex`, arrow/Home/End keys, and `Alt+1..6`. Right controls: Compact Morphing Focus Pill (`layoutId="os-focus-module"`), `SYS:OK` LED, Phnom Penh clock, Blueprint Scan, `+ Add` (`/`), `Ask OS` (`⌘K`), Settings sheet.
- **Embla Spatial Viewport (`embla-carousel-react`):** Horizontal 6-slide track synced with URL hashes, tabs, and OS Dock, with `watchDrag` guards and `inert` + `aria-hidden` on inactive slides. Render all `AnimatePresence` overlays (`FocusTimerPopover`, `TaskInspectorOverlay`, `TaskEditor`, `EventEditor`, `AgentDrawer`, `Settings` modal, `UndoToast`, `OsDock`) outside `.embla__container`.
- **Expandable Spring OS Dock:** Desktop (`>768px`) bottom-center magnifying dock (`useMotionValue` + `useTransform` + `useSpring`) with floating tooltips and `layoutId="os-dock-pip"`. Mobile (`<=768px`) full-width `64px + safe-area` dock with `>=48×48px` targets (`Today`, `Projects`, `Home Lab`, `Calendar`, `More` sheet).
- **Focus Timer Snapshot Rule:** Server `focusTimer.elapsedSeconds` already includes elapsed time for running timers; count forward from each fetch snapshot's `Date.now()` (`elapsedSeconds + Math.floor((Date.now() - snapshotAt) / 1000)`) so refreshes never double-count.

## Reference-driven interactive modules & MIT attributions
- `motion` (MIT): Spring workspace indicator, Focus pill morph, Task Inspector shared-element morph, LED springs, Dock physics.
- `embla-carousel-react` (MIT): Horizontal spatial track with `watchDrag` filtering.
- `motion-primitives` & `reactbits` (MIT): Cursor-proximity magnifying desktop OS Dock and floating tooltip ergonomics.
- `smoothui` & `fancycomponents` (MIT): Shared-element expanding card-to-inspector overlay, 3D glare tilt cards, quiet hardware reticles.
- `8bitcn` (MIT): 16-segment `<SegmentedLedMeter />` (`role="meter"`, `6px` segment radius, monospace `[XX%]` / `[N/M]` readouts).
- `codrops` (MIT): Lightweight native WebGL2 Bayer 4×4 dither shader (`IndustrialShaderBackdrop`) with pointer-settled 0% idle RAF and static CSS dot fallback.
- `transitions.dev` (bundled skill): Local UI Generation Lab (`Wireframe UI`, `Fine Dot`, `Layout Scan`).

## Controls, privacy, and verification checks
- Radii strictly `6 / 8 / 12 / 16 px` (`50%` circular LED dots). No `transition: all`, no raw `#hex` in `.tsx`, no `Sparkles`, no emoji in chrome, consistent button wording (`Save`, `Cancel`, `Start`, `Add`).
- Mobile coarse-pointer activity cells stay compact (`13–14px`) with `44×44px` `<` / `>` day-steppers; `<InteractiveVelocityChart />` and Home Lab RTT sparkline support both pointer and keyboard (`ArrowLeft`/`ArrowRight`/`Home`/`End`/`Escape`) scrubbing.
- Vault confirms before discarding unsaved private edits when leaving slide 06, clears private notes from state and DOM off-slide (`!active && note?.visibility === 'private'`), and redacts private filenames from save notifications.
- Gates: `bunx tsc --noEmit`, `bun run build`, `bun test` (46/46), `count-finish.mjs --fail-on warning --radius 6,8,12,16`, and zero legacy brand hits.
