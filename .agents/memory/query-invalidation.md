---
name: React Query invalidation with generated client
description: Cache invalidation rules for the generated @workspace/api-client-react hooks
---
Rule: In the mobile/web apps, invalidate queries only via the generated query-key getters (`getListStockQueryKey()`, `getGetSummaryQueryKey()`, ...), never hand-written arrays like `['stock']`.

**Why:** The generated keys include the API path; string keys never match, so invalidations silently no-op (found during the initial Food Inventory build review).

**How to apply:** After any mutation, invalidate every affected resource — including derived ones (summary/alerts depend on stock, shopping list, and cascade deletes of houses/locations).
