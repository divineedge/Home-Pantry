# Home Pantry Manager

Shared household food-inventory app (Expo + Express API).

Imported from the Replit project `Home-Pantry-Manager`.

See [`replit.md`](./replit.md) for architecture, auth, and feature notes.

## Workspace layout

- `artifacts/mobile` — Expo app
- `artifacts/api-server` — Express API
- `lib/` — shared packages (db, api client, zod, etc.)
- `scripts/` — workspace scripts

## Develop

```bash
pnpm install
```

Requires Node.js and pnpm. See package scripts in the root and package `package.json` files for build/test/typecheck.
