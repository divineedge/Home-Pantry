# Food Inventory

## Overview
A shared household food-inventory mobile app (Expo) for a family running multiple houses. Tracks stock across storage locations (pantry, fridge, freezer, storage room), estimates run-out from usage, alerts on expiring/low-stock items, and auto-builds a monthly shopping list organized by store. May be sold commercially later; a website is deferred.

## Architecture
- `artifacts/mobile` — Expo (SDK 54, expo-router) app; custom Clerk auth screens (email+password with verification, Google OAuth). Tabs: Dashboard, Inventory, Shopping, Items, Places, Settings.
- `artifacts/api-server` — Express 5 API implementing `lib/api-spec/openapi.yaml`. Clerk proxy middleware + `clerkMiddleware`; JIT provisioning: first authed request creates user + household (or joins via pending email invite) and bootstraps a "Main House" with default locations.
- `lib/db` — Drizzle schema: households, users, members (invites), houses, locations (kind: storage|final, lowStockThreshold), stores, items, stock_entries, usage_events, shopping_list.
- `lib/api-client-react` / `lib/api-zod` — generated from the OpenAPI spec (`pnpm run api:generate` style codegen); mobile imports hooks from `@workspace/api-client-react`.
- Insights logic in `artifacts/api-server/src/lib/insights.ts`: daily usage from usage_events (recorded on stock quantity decreases), expiring/low-stock/rebuy alerts, days-remaining estimates, monthly shopping-list generation.

## Auth
Replit-managed Clerk (whitelabel). Mobile gets `EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY`/`EXPO_PUBLIC_CLERK_PROXY_URL` via `scripts/build.js` and the dev script. Server verifies via `@clerk/express` with `publishableKeyFromHost`.

## User preferences
(none recorded yet)

## Grocery integrations
- **Instacart:** The API route uses Instacart Developer Platform's documented `POST /idp/v1/products/products_link` endpoint to create a shoppable list page; it does not create or claim an order/cart. Before enabling it, obtain an Instacart Developer Platform API key and approval/activation for the Products Link endpoint, then add it as the server-only `INSTACART_API_KEY` secret. `INSTACART_API_BASE_URL` is optional and is restricted in code to `https://connect.instacart.com` or `https://connect.dev.instacart.tools`; it must never be exposed to the Expo client. Official docs: https://docs.instacart.com/developer_platform_api/api/products/create_shopping_list_page
- **Kroger:** Direct cart is intentionally not implemented. A safe implementation still needs a Kroger developer application, OAuth client credentials, a registered redirect URI, customer authorization using the Authorization Code flow, a selected Kroger location, and reliable catalog/product matching (preferably UPC/product IDs) before calling the public Cart API. The app explicitly reports this as unavailable and provides encoded Kroger search links instead. Official docs: https://developer.kroger.com/documentation/public/getting-started/apis and https://developer.kroger.com/documentation/api-products/public/cart/overview

## Recipes (social)
- Recipes belong to a user (not a household) and are private by default. Owners can share with people by email (matched against account emails, so invites work before signup), post to the public Community feed, and/or turn on a share link.
- Photos: client requests a presigned URL (`POST /storage/uploads/request-url`, images ≤10 MB), PUTs the file straight to App Storage, then sends the `objectPath` with the recipe. Uploads are recorded per user so a recipe can only attach its owner's uploads (or photos already on it / copied from a saved recipe). Photos are returned as 1-hour signed URLs.
- Off-app links: `/api/r/<token>` is a server-rendered HTML page (OG tags, photo via `/api/r/<token>/photo`) with an "Open in Food Inventory" button pointing to `pantrymanager://shared/<token>`. These routes and `GET /shared-recipes/<token>` are mounted before `requireAuth`. Turning the link off clears the token, so old links 404.
- Saving someone else's recipe creates a private copy for the viewer.
- Authors show as their `@username` (Settings), else "A home cook"; emails are never shown publicly. Sharing accepts `@username` or an email. Users can turn off "Findable by username"; private, banned, and blocked accounts all return the same "not found" so lookups leak nothing. The legacy `users.display_name` column is unused but kept to avoid a destructive migration.

## Privacy & moderation
- Report: any non-owner viewer can report a recipe (one report per person; re-reporting updates it). At 3 open reports the recipe is auto-hidden (`recipes.hidden_at`).
- Hidden recipes are visible only to the owner (with a "Removed" banner) and admins; they drop out of feed, shares, and share links.
- Block: blocking is two-way invisible — neither side sees the other's recipes or can share with them. Managed under Settings → Blocked people.
- "Remove from my list" deletes the viewer's share row for a recipe shared with them.
- Roles: the app **owner** is set by email in the `ADMIN_EMAILS` env var (comma separated, change it when ownership changes). The owner appoints **moderators** in-app (Settings → Moderators, by @username or email of an existing account; stored as `users.moderator_since`).
- Moderators get Settings → Moderation (remove/restore, dismiss reports). Banning/unbanning authors and managing moderators are owner-only. A banned moderator loses moderator access. Banned users' recipes vanish from feed/shares/links and they can't post publicly, share, or create links.
