# LifeOS

A private Phnom Penh workspace for daily tasks, study, projects and Markdown notes. Built with React, Vite, Bun and SQLite.

Run `bun install`, `bun run build`, then `bun start`. Open http://localhost:4777 on a trusted network. The server listens on all interfaces and has no login.

Quick capture accepts a title, a project handle and an optional @today, @tomorrow or @YYYY-MM-DD. Unscheduled tasks go to Inbox. Use / to add details and ⌘K or Ctrl+K to open Ask LifeOS.

Run `bun test` and `bunx tsc --noEmit` to verify. Back up the database and Markdown vault separately. Clearing app data leaves vault files intact.
