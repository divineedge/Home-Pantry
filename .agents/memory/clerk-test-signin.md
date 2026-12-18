---
name: Clerk programmatic sign-in for tests
description: How to get authenticated API tokens and browser sessions for test accounts without the Clerk UI (Turnstile blocks it).
---
- API (curl): create a session via Clerk Backend API `POST /v1/sessions {user_id}` then `POST /v1/sessions/<id>/tokens` → JWT for `Authorization: Bearer`.
- Browser tester: create `POST /v1/sign_in_tokens {user_id}` tickets, then in page `window.Clerk.client.signIn.create({strategy:'ticket', ticket})` + `window.Clerk.setActive({session})`. Worked for the Expo web build.
- Use the `@example.com` test users in the dev DB, never the owner's real account.

**Why:** Clerk bot protection (Turnstile) blocks automated sign-up/sign-in through the UI.
**How to apply:** any signed-in verification of the mobile app or API.
