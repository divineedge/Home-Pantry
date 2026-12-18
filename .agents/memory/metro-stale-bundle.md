---
name: Metro stale bundle after codegen
description: Regenerating the api client while Metro runs can serve a broken/stale web bundle; buttons render disabled-looking and clicks no-op.
---
Rule: after running api-spec codegen (which rewrites lib/api-client-react/src/generated), restart the Expo workflow AND have testers do a fresh full reload before trusting UI test results.

**Why:** Metro caught the generated files mid-rewrite ("Unable to resolve ./generated/api"), then served a bundle where the add-stock button looked muted and clicks fired no network request — with zero console errors. Instrumented logging after a clean rebuild showed everything worked; the "bug" was purely a stale bundle.

**How to apply:** When the tester reports a button that "does nothing" with no console error and no network request right after codegen or dependency changes, restart Expo and re-test before debugging app code.
