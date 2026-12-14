# Supa Pixel website release candidate

The site designs and previews 128 × 64 OLED charms. It is not a verified physical-device store. This branch is staged for review and is not the published AI Studio build.

## Frontend

- Artwork-first builder, readable mobile steps, optional presets, honest simulation and battery labels, and an explicitly enabled AR camera stream. The editor host may still show its own capability prompt.
- Browser-local PNG/JPG/WebP input with signature, byte and decoded-dimension limits. Simple self-contained SVGs are supported as bounded vector images; export styled, linked or complex SVGs as PNG. Rejected uploads preserve the last accepted design.
- PNG download is distinct from saving on the device, saving to Cloud Vault, and publishing. Private save does not present a public link. Intentional share links contain the bitmap, label and enclosure settings. They are not revocable access links.
- Dot/punctuation and Unicode names round-trip; valid legacy links remain readable. Unreadable links have a visible error. Hardware tools export a C++ header or transfer bytes to an already-programmed receiver, not install firmware or verify a physical display.
- The design preview works without credentials. Live checkout remains off by default; the order-read and cloud behaviors are deliberately not represented as hardware manufacturing or fulfillment.

## Backend

- Authenticated charm creation uses one Edge Function call. No browser fallback, automatic retry after an ambiguous response, or alternate payload that drops selected features. The UI distinguishes an unavailable vault from an empty vault.
- Migration 007 closes the old browser-direct save/upload route and retains visibility updates. Migration 008 also closes public browser order inserts at the database boundary, preserving existing history and service roles. Neither migration has been applied to hosted production.
- Payment, stock reservations, test email delivery, hosted account isolation, storage and OAuth redirects are outside the local proof. Do not open the store by switching the frontend flag.

## Verification

Run `bun install --frozen-lockfile`, `bun run lint`, `bun run build`, `node scripts/smoke-builder.cjs` and `node --import tsx --test tests/cloud-save.test.ts`. Tests use synthetic data. The source tests do not launch a real payment, sensor, live database, or shipping workflow.

Before production: record the release commit; ensure the build uses only a Supabase publishable/anon browser key; configure the exact allowed application origin; deploy and verify `save-charm` against a staging database; only then apply migration 007. Verify migration 008 in staging before promoting; do not re-grant public checkout until a real server-side ordering workflow exists. From the promoted standalone URL, recheck private save with two staging accounts, publish/unpublish, reload and auth-email callback, real phone downloads, reduced-motion and keyboard behavior, and confirmed closed ordering. A deployed build is not equivalent to a hardware or fulfillment test.
