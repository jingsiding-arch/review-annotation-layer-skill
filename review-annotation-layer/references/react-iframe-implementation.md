# React Iframe Annotation Layer Reference

Use this reference when implementing the skill in a React/Vite app or a similar SPA. Keep project-specific names out of reusable code where possible, but preserve the classroom-attendance annotation-layer interaction contract when the user asks for parity.

## Classroom-Attendance Parity Checklist

- Left panel: rounded white card, page switcher, `PRD 注解 (n)` title, `新增标注` pill button, optional `清空` danger pill.
- Note cards: large blue circular index, bold title, readable body, edit/copy/delete icon buttons, tiny floating marker at the card corner.
- Add mode: helper text says that moving to a component shows a blue box, clicking creates a note, dragging selects an arbitrary area.
- Hover: blue rounded rectangle with `单击选中组件`.
- Modal: centered card, title `新增备注` / `编辑备注`, separate title input and body textarea, buttons `取消` and `保存备注`.
- Normal note click: only highlights/locates; it must not open business modals.

## Data Model

```ts
export interface AnnotationHighlight {
  x: number;
  y: number;
  width: number;
  height: number;
  radius?: number;
}

export interface AnnotationItem {
  id: string;
  index: number;
  title: string;
  body: string;
  highlight: AnnotationHighlight;
  targetSelector?: string;
  targetSelectorText?: string;
  coordinateMode?: "document";
  routeHash?: string;
  scopeId?: string;
  source?: "custom";
  createdAt?: string;
}
```

For component-picked notes, treat `highlight` as a fallback only. Store a selector and, when possible, `targetSelectorText` from the clicked element. When rendering a note, resolve the live element and recompute the box from `getBoundingClientRect()` so the note follows browser zoom, responsive reflow, table scrolling, and fixed-column clones.

## Message Protocol

Use same-origin checks for every message.

```ts
type ReviewMessage =
  | { type: "review-annotation-mode"; enabled: boolean }
  | { type: "review-note-select"; noteId: string; scopeId: string; annotation: AnnotationItem | null }
  | { type: "review-custom-annotation-drawn"; scopeId: string; routeHash?: string; highlight: AnnotationHighlight; targetSelector?: string }
  | { type: "review-custom-annotation-moved"; scopeId: string; noteId: string; highlight: AnnotationHighlight }
  | { type: "review-route-change"; screenId: string; scopeId: string };
```

## Coordinate Conversion

Use viewport coordinates for rendering the live box and document/scroll-container percentages for persistence.

```ts
const getScrollElement = () =>
  document.querySelector<HTMLElement>(".content-area") ??
  document.scrollingElement ??
  document.documentElement;

const getHighlightFromViewportBox = (left: number, top: number, width: number, height: number) => {
  const scrollElement = getScrollElement();
  const scrollRect = scrollElement instanceof HTMLElement
    ? scrollElement.getBoundingClientRect()
    : { left: 0, top: 0 };
  const scrollLeft = scrollElement.scrollLeft ?? window.scrollX;
  const scrollTop = scrollElement.scrollTop ?? window.scrollY;
  const baseWidth = scrollElement.scrollWidth || window.innerWidth;
  const baseHeight = scrollElement.scrollHeight || window.innerHeight;

  return {
    x: ((left - scrollRect.left + scrollLeft) / baseWidth) * 100,
    y: ((top - scrollRect.top + scrollTop) / baseHeight) * 100,
    width: (width / baseWidth) * 100,
    height: (height / baseHeight) * 100,
    radius: 12,
  };
};
```

## Precise Component Picking

Do not rely only on `elementFromPoint(...).closest(...)`. In many UI grids, the pointer may hit a grid container even though the user visually points at a child field.

Use a three-stage strategy:

1. First search grid children near the pointer with tolerance.
2. Then scan all selectable candidates containing the pointer and, when the pointer is inside a bounded reviewable card/panel, choose the smallest configured container-first element.
3. Otherwise choose the smallest precise element.

Keep container-first selectors narrow. Good examples are stat cards, overview cards, task cards, student panels, summary panels, and business cards. Avoid broad page regions, whole forms, filter panels, or generic wrappers because they will steal clicks from controls inside them.

Recommended selectors:

```ts
const COMPONENT_CONTAINER_SELECTOR = [
  ".stat-card",
  ".overview-card",
  ".task-card",
  ".student-panel",
  ".summary-panel",
  ".business-card",
].join(", ");

const CONTAINER_FIRST_SELECTOR = [
  ".stat-card",
  ".overview-card",
  ".task-card",
  ".student-panel",
  ".summary-panel",
].join(", ");

const SELECTABLE_SELECTOR = [
  "button",
  "input",
  "textarea",
  "select",
  "label",
  "[role='button']",
  "[role='combobox']",
  ".ant-select-selector",
  ".ant-picker",
  ".ant-input",
  ".ant-input-affix-wrapper",
  ".ant-select",
  ".records-filter-grid > div",
  ".filters > *",
  ".course-filter-grid > div",
  ".ant-table-cell",
  ".ant-table-row",
  ".ant-card",
  ".records-filter-panel",
  ".table-toolbar",
  "article",
  "section",
  COMPONENT_CONTAINER_SELECTOR,
].join(", ");

const PRECISE_SELECTOR = [
  "button",
  "input",
  "textarea",
  "select",
  "label",
  "[role='button']",
  "[role='combobox']",
  ".ant-select-selector",
  ".ant-picker",
  ".ant-input",
  ".ant-input-affix-wrapper",
].join(", ");
```

When a picked element is a table header/cell, prefer a text selector such as `th.ant-table-cell::text(考勤结果)` or store `{ targetSelectorText: "考勤结果" }` in addition to a CSS path. `nth-of-type` selectors are fragile after column changes.

Core picker:

```ts
export const getPickElementAtPoint = (clientX: number, clientY: number) => {
  const rawElement = document.elementFromPoint(clientX, clientY);
  if (!(rawElement instanceof HTMLElement)) return null;

  const gridChild = Array.from(document.querySelectorAll<HTMLElement>(".records-filter-grid > div, .course-filter-grid > div"))
    .filter((candidate) => {
      const rect = candidate.getBoundingClientRect();
      const tolerance = 8;
      return (
        rect.width >= 12 &&
        rect.height >= 12 &&
        clientX >= rect.left - tolerance &&
        clientX <= rect.right + tolerance &&
        clientY >= rect.top - tolerance &&
        clientY <= rect.bottom + tolerance &&
        getComputedStyle(candidate).display !== "none" &&
        getComputedStyle(candidate).visibility !== "hidden"
      );
    })
    .sort((a, b) => {
      const rectA = a.getBoundingClientRect();
      const rectB = b.getBoundingClientRect();
      const distA = Math.abs(clientX - (rectA.left + rectA.width / 2)) + Math.abs(clientY - (rectA.top + rectA.height / 2));
      const distB = Math.abs(clientX - (rectB.left + rectB.width / 2)) + Math.abs(clientY - (rectB.top + rectB.height / 2));
      return distA - distB;
    })[0];
  if (gridChild) return gridChild;

  const containsPoint = (candidate: HTMLElement) => {
    const rect = candidate.getBoundingClientRect();
    const style = getComputedStyle(candidate);
    return (
      rect.width >= 8 &&
      rect.height >= 8 &&
      clientX >= rect.left &&
      clientX <= rect.right &&
      clientY >= rect.top &&
      clientY <= rect.bottom &&
      style.display !== "none" &&
      style.visibility !== "hidden"
    );
  };

  const candidates = Array.from(document.querySelectorAll<HTMLElement>(SELECTABLE_SELECTOR)).filter(containsPoint);
  let current: HTMLElement | null = rawElement;
  while (current && current !== document.body && current !== document.documentElement) {
    if (current.matches(SELECTABLE_SELECTOR)) candidates.push(current);
    current = current.parentElement;
  }

  const unique = Array.from(new Set(candidates));
  const viewportArea = window.innerWidth * window.innerHeight;
  const container = unique
    .filter((candidate) => candidate.matches(CONTAINER_FIRST_SELECTOR))
    .filter((candidate) => {
      const rect = candidate.getBoundingClientRect();
      const area = rect.width * rect.height;
      return rect.width >= 32 && rect.height >= 32 && area < viewportArea * 0.55;
    })
    .sort((a, b) => {
      const rectA = a.getBoundingClientRect();
      const rectB = b.getBoundingClientRect();
      return rectA.width * rectA.height - rectB.width * rectB.height;
    })[0];
  if (container) return container;

  const precise = unique
    .filter((candidate) => candidate.matches(PRECISE_SELECTOR))
    .sort((a, b) => {
      const rectA = a.getBoundingClientRect();
      const rectB = b.getBoundingClientRect();
      return rectA.width * rectA.height - rectB.width * rectB.height;
    })[0];
  if (precise) return precise;

  return unique
    .sort((a, b) => {
      const rectA = a.getBoundingClientRect();
      const rectB = b.getBoundingClientRect();
      return rectA.width * rectA.height - rectB.width * rectB.height;
    })[0] ?? null;
};
```

## Avoid Business Modal Leakage

Do not infer special preview behavior from position or historical data. If a note should open a business modal, require both:

- explicit flag, e.g. `previewModal: "create-course"`
- semantic confirmation, e.g. title/body contains "新增课程" or a project-specific allow list

When creating a new note, do not automatically inherit a currently visible business modal unless the user explicitly requests that note to be tied to the modal.

## Browser Verification

Use Playwright or the available browser automation runtime to check:

- hover box appears in add mode
- a single filter field is selected instead of the whole filter panel
- clicking creates the note modal
- normal note selection does not open hidden or visible business modals
- persistence survives reload
