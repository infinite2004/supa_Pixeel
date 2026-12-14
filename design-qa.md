# Service Panel design QA

Selected visual target: option 3, Service Panel. The staged desktop view was captured and opened beside the reference with the same live-charm view and default sample. The implementation reproduces the split labels, orthographic live object, one screen switch, hardware-style rail, engraving disclosure, and request action. The outer instrumental surround is intentionally matte and does not include decorative screws; there is no duplicate Edit pixels button. The front hardware image is a concept illustration, while the OLED content is the real current bitmap.

Desktop interactions: keyboard opened the workbench; one visible canvas in both device and pixel views; editing undo survived swapping views; contrast changed; engraving reached the review; free request form loaded.

Phone: checked 390 and 320 px frames (375 and 305 px content after scrollbar), no horizontal overflow in device, edit, and request views. The first capture showed moiré on the narrower OLED. The fix renders solid one-bit pixels in the device mode and keeps the grid in the actual editor. A unit test covers exact boundary pixels and their position. The smallest toolbar was tightened to avoid unwanted wrapping.

The final published desktop and both phone-width captures were compared with the selected concept. The narrow interference pattern is gone, the toolbar fits without unnecessary wrapping, and neither phone canvas introduced horizontal overflow. A synthetic saved design still downloaded a populated ESP32 sketch through Maker export. No synthetic request or customer data was written for this release. No outstanding blocking differences.

final result: passed
