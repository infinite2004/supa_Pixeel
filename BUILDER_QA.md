# Builder launch checks

Run `bun install --frozen-lockfile`, `bun run lint`, `bun run build`, and `node scripts/smoke-builder.cjs`. The smoke checks use a mocked Supabase client and never place an order.

| Flow | Verified in the previous AI Studio preview | Fixed in this source, retest on the deployed build |
| --- | --- | --- |
| Character | A built-in sprite changed the artwork and build label. | Artwork and live preview come before the optional presets. |
| Tune | Invert changed the display and the lit-pixel estimate. | Removed the unsupported 20-hour claim. |
| Shell | Clear Dev Shell persisted into the Save step. | Camera starts only when explicitly enabled in AR. The AI Studio host can still display its own frame-permissions prompt. |
| Save | Card rendered; the embedded preview download was not verified. | Explicit Blob download, manual image-save fallback, separate PNG preview from vault/gallery save. |
| Mobile | The step labels truncated in the phone preview. | Four short labels, entire row on mobile, and current-step semantics. |
| Checkout | Prices updated in the UI. No live order was placed. | Off by default; failed inserts cannot create a success receipt or silently retry with a different enclosure. |

After deployment, test at phone and desktop widths with a synthetic PNG, SVG, and starter. Check keyboard focus in the PNG dialog, confirm the file is 1200 × 900, and reopen a share link in a fresh tab. Validate the vault and gallery with separate test users. Physical AR, USB/BLE, and manufacturing are not covered by the automated test.

Only enable `VITE_ENABLE_LIVE_ORDERS=true` after the current Supabase migrations and permissions are verified in staging and order acknowledgment, server pricing, payment, and fulfillment are proven. The flag suppresses the client checkout UI; it is not a server access control. No migration or production setting is changed by this branch.
