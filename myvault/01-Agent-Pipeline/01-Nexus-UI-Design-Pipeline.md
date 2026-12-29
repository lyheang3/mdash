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
- **Focus timer snapshot.** Use the midpoint of each dashboard request measured with `performance.now()`. Add the nonnegative monotonic delta to the server’s running milliseconds, or to elapsed seconds for older snapshots. Use the server elapsed value while paused.

## Today and Home Lab
- **Today.** Put the chosen task or resume action, the current or next commitment, and quick capture first. Keep the queue and agenda ahead of activity and project summaries.
- **Home Lab.** Label `/api/health` as browser-to-Nexus API round-trip time. Show CamTech ICS as Disabled, Empty, Loaded, or Error, with actual entry counts for Empty and Loaded. Use meters only with a real denominator. Default to local access. `LIFEOS_HOST=0.0.0.0` opts into trusted LAN access, where reachable clients can read and change workspace data.

## Research attributions
- **MIT dependencies.** `motion` powers tabs, morphs, and springs. `embla-carousel-react` powers the horizontal spatial track.
- **References.** Motion Primitives and React Bits inspired dock behavior and feedback. SmoothUI and Fancy Components informed inspector motion and surface effects. 8bitcn inspired the LED meter and Codrops inspired the dither backdrop.
- **Bundled skill.** `transitions.dev` powers the local UI Generation Lab. Keep all nine sources in Research.

## Controls, privacy, and verification checks
- Radii strictly `6 / 8 / 12 / 16 px` (`50%` circular LED dots). No `transition: all`, no raw `#hex` in `.tsx`, no `Sparkles`, no emoji in chrome, consistent button wording (`Save`, `Cancel`, `Start`, `Add`).
- Mobile coarse-pointer activity cells stay compact (`13–14px`) with `44×44px` `<` / `>` day-steppers; `<InteractiveVelocityChart />` and Home Lab RTT sparkline support both pointer and keyboard (`ArrowLeft`/`ArrowRight`/`Home`/`End`/`Escape`) scrubbing.
- Honor reduced motion in CSS and custom effects. Use static dither, skip dock magnification and Lab drawing, and switch workspaces without animated scrolling.
- Vault confirms before discarding unsaved private edits, clears private note content from state and DOM off-slide, and redacts private filenames in save notifications. Commit only allowlisted public vault docs.
- Run `bun run typecheck`, `bun run build`, `bun test`, and `bun run lint:ui`. Check for legacy branding and record current results.
