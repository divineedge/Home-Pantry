---
name: Expo Router Link asChild crash on web
description: Style-array crash in <a> elements when using Link asChild with Pressable on Expo web
---
Rule: In the Expo app, avoid `<Link asChild>` wrapping a Pressable whose `style` is an array. On web it forwards the array to the underlying `<a>` DOM element and crashes with "Failed to set an indexed property [0] on 'CSSStyleDeclaration'", taking down the whole screen via the error boundary.

**Why:** Crashed the dashboard immediately after sign-in during the initial Food Inventory build (Aug 2026).

**How to apply:** Use `useRouter()` + `Pressable onPress={() => router.push(...)}` instead, or flatten the style to a single object before passing it.
