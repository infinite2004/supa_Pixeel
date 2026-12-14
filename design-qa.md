# Supa Pixel Field Manual — release QA

Selected target: Field Manual (option 2). Compared the staged 1348 px browser capture with the selected mockup side by side. The launch, concept caption, handwork/archives, and three-step workflow are present. The initial staged comparison exposed an undersized hero object and an overly tall hero; increased the object scale and tightened the desktop hero ahead of release. The production build must be visually checked again after this adjustment.

Staging functional checks:
- Keyboard activated “Design your Trace.”
- The Pocket Bot starter and optional engraving survived the move from artwork to preview to request.
- The private queue received one synthetic request for the intended design with no payment or reservation, then only that row was removed.
- All storefront images loaded, with zero horizontal overflow at the observed desktop width.
- TypeScript, production compilation, and five existing database/cloud regression cases passed.

Mobile browser verification was not performed in this pass.
