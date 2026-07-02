---
name: review-annotation-layer
description: Add a reusable PRD/review annotation layer to existing web pages or prototypes. Use when the user wants reviewers to add remarks by selecting page components or dragging regions, maintain a left-side note list, highlight/locate annotated UI, edit/delete/copy notes, persist notes locally or through an API, or turn an existing product page into an annotated review view.
---

# Review Annotation Layer

## Purpose

Implement a reusable review/PRD annotation layer on top of an existing web page. Prefer the same interaction and visual behavior as the classroom-attendance annotation layer: a rounded left sidebar, `PRD 注解 (n)` header, pill-shaped `新增标注` / `取消标注` buttons, card-style notes, floating numbered markers, blue hover boxes, and a centered "新增备注" modal. The layer should let reviewers:

- Click a page component to create a note tied to that component.
- Drag a rectangle to annotate arbitrary regions.
- See a left-side note list with numbered markers.
- Click a note to locate and highlight the corresponding page region.
- Edit, copy, delete, reorder, and persist notes.

## Workflow

1. Inspect the target app structure.
   - Identify whether the app is React/Vue/plain HTML and whether the target page can be embedded in an iframe.
   - Find existing routing and query-param conventions.
   - Check whether the page uses portals/modals; annotation messages must not accidentally trigger business modals.

2. Choose integration shape.
   - Prefer an outer annotation shell plus inner page overlay when the target app is routable.
   - Use iframe embedding when the annotation shell should not pollute the target page layout.
   - Use same-origin `postMessage` between shell and iframe for selection, route sync, and annotation creation.
   - For static HTML, add the shell and overlay in the same document.
   - If the user asks for classroom-attendance parity, keep labels and microcopy close to: `页面切换`, `PRD 注解`, `新增标注`, `取消标注`, `单击选中组件`, `保存备注`.

3. Implement the core modules.
   - Shell: screen/page switcher, note list, create/edit/delete UI, persistence.
   - Overlay: hover candidate box, drag rectangle, selected highlight, resize/move custom boxes.
   - Component anchoring: when a note is created by clicking a component, save both a selector and a text signature when available. On render, recalculate the current component rectangle from the DOM instead of replaying the original viewport coordinates.
   - Protocol: message types for `annotation-mode`, `note-select`, `custom-annotation-drawn`, `annotation-moved`, and `route-change`.
   - Storage: localStorage first; add API persistence only when the app has a backend or file-writing endpoint.

4. Use robust picking behavior.
   - Prefer the smallest precise component under the pointer: buttons, inputs, selects, date pickers, table cells, filter fields.
   - Separately model meaningful component containers such as stat cards, overview cards, task cards, student panels, summary panels, and business cards. These containers should be selectable as a whole even when they contain multiple buttons or small repeated items.
   - Use a `containerFirstSelectors` list only for bounded cards/panels that reviewers naturally discuss as one unit. Do not put broad form sections, whole pages, filter panels, or generic layout wrappers into this priority list, or they will steal clicks from inputs and filters.
   - Scan all candidate elements containing the pointer, not only `elementFromPoint().closest(...)`; CSS grids often make the container receive the hit while child fields visually occupy the area.
   - Add tolerance for grid children so clicking near a filter edge still selects the single filter field.
   - For tables, prefer stable text-based anchors for headers and cells, such as "考勤结果", over fragile `nth-of-type` selectors; if table columns are rearranged or fixed columns are cloned, locate by visible text first.
   - Fall back to larger containers only when no smaller candidate exists.

5. Validate in the browser.
   - Click "add note", hover over individual filters/buttons/table cells, and confirm the blue box selects the small component.
   - Click a component and confirm a note modal opens.
   - Drag a region and confirm the rectangle size is preserved.
   - Click normal notes and confirm no unrelated business modal opens.
   - Reload and confirm notes persist.

## Reference Implementation

For detailed implementation notes and TypeScript/React snippets, read `references/react-iframe-implementation.md`.

For a copyable starter template, use files under `assets/react-template/`:

- `AnnotationShell.tsx`
- `ReviewOverlay.tsx`
- `annotationLayer.css`

Adapt class names, routing, storage keys, and design tokens to the target app instead of copying project-specific names blindly.

For a static one-file HTML page, use files under `assets/static-template/`:

- `review-annotation-layer.css`
- `review-annotation-layer.js`

Add the CSS to the page head, add the JS before `</body>`, then call `setupReviewAnnotationLayer({ storageKey, screenLabel, selectableSelectors?, preciseSelectors?, gridChildSelectors? })`. Keep the classroom-attendance visual contract intact even if implementation is plain JavaScript.

## Design Rules

- Use a left-right review workspace by default. The annotation sidebar should occupy its own left column and the reviewed page should live in the right column; do not let the sidebar float over and cover the page unless the user explicitly asks for an overlay.
- Keep the annotation UI visually separate from the reviewed page. Use a fixed left panel or review shell instead of inserting note cards into business content.
- Use numbered markers consistently in the note list and highlighted page region.
- In create mode, show an explicit hover preview box with text such as "单击选中组件"; do not rely on invisible click behavior.
- The sidebar should look and behave like the classroom-attendance review panel: rounded 18-20px container, page switcher at the top, card notes with a blue circular index, edit/copy/delete icon buttons, and a small floating marker attached to each note card.
- Always support both precise component picking and manual rectangle drawing.
- For component-picked notes, display and markers must follow the live DOM element after browser zoom, viewport resize, responsive layout changes, table horizontal scroll, and column changes. Use saved coordinates only when no component anchor can be resolved.
- Avoid adding permanent DOM attributes to business components unless the project already uses stable test ids or data attributes.
- Do not let note selection mutate business state. If some annotations intentionally open a business modal, require an explicit annotation flag and semantic guard, such as a title/body matching the intended modal.

## Persistence

Start with localStorage:

- `customAnnotations`: notes created by users.
- `annotationEdits`: edits to built-in notes.
- `deletedAnnotations`: hidden built-in notes.
- `annotationOrders`: custom order by page/scope.

If shared review is required, add a small JSON endpoint or static embedded JSON block, then merge in this order:

1. Shared storage if it has data.
2. Embedded storage plus local edits.
3. Local storage fallback.

## Verification Checklist

- Build passes.
- Annotation shell opens the intended page.
- Add-note mode displays a visible hover box.
- Single filter fields, buttons, and table cells can be selected independently from their parent container.
- Whole stat/overview/task cards that contain many small clickable children can still be selected as one card.
- Component-picked notes remain aligned after changing browser zoom or resizing the viewport.
- Table column/header annotations still point to the same column after horizontal scrolling, fixed-column cloning, or column order changes.
- Drag selection still works.
- Clicking existing non-modal notes only highlights/scrolls; it does not open unrelated business modals.
- Saved notes survive reload.
- Screenshots verify normal, add-note hover, created-note modal, and selected-note highlight states.
