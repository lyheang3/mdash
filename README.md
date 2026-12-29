# LifeOS

A private Phnom Penh workspace for daily tasks, study, projects and Markdown notes. Built with React, Vite, Bun and SQLite.

Run `bun install`, `bun run build`, then `bun start`. Open http://127.0.0.1:4777. By default the server listens only on this machine.

For access from another device on a trusted LAN, run `LIFEOS_HOST=0.0.0.0 bun start`. This opens all IPv4 interfaces. Anyone who can reach the server can read and change workspace data, including private notes. There is no login or HTTPS. Restart with `bun start` and the variable unset to return to local access.

Quick capture accepts a title, a project handle and an optional @today, @tomorrow or @YYYY-MM-DD. Unscheduled tasks go to Inbox. Use / to add details and ⌘K or Ctrl+K to open Ask LifeOS.

Run `bun test` and `bunx tsc --noEmit` to verify. Back up the database and Markdown vault separately. Clearing app data leaves vault files intact.
