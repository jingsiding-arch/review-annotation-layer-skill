import React, { useEffect, useMemo, useState } from "react";
import type { AnnotationItem } from "./AnnotationShell";
import "./annotationLayer.css";

type Box = { left: number; top: number; width: number; height: number; label?: string };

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
  ".records-filter-grid > div",
  ".filters > *",
  ".course-filter-grid > div",
  ".ant-table-cell",
  ".table-toolbar",
  "article",
  "section",
  COMPONENT_CONTAINER_SELECTOR,
].join(", ");

const PRECISE_SELECTOR = "button,input,textarea,select,label,[role='button'],[role='combobox'],.ant-select-selector,.ant-picker,.ant-input,.ant-input-affix-wrapper";
const TABLE_CELL_SELECTOR = "th.ant-table-cell, td.ant-table-cell";
const TABLE_HEADER_SELECTOR = "th.ant-table-cell";

const getScrollElement = () => document.querySelector<HTMLElement>(".content-area") ?? document.scrollingElement ?? document.documentElement;

const getHighlight = (box: Box) => {
  const scrollElement = getScrollElement();
  const rect = scrollElement instanceof HTMLElement ? scrollElement.getBoundingClientRect() : { left: 0, top: 0 };
  const baseWidth = scrollElement.scrollWidth || window.innerWidth;
  const baseHeight = scrollElement.scrollHeight || window.innerHeight;
  return {
    x: ((box.left - rect.left + (scrollElement.scrollLeft ?? window.scrollX)) / baseWidth) * 100,
    y: ((box.top - rect.top + (scrollElement.scrollTop ?? window.scrollY)) / baseHeight) * 100,
    width: (box.width / baseWidth) * 100,
    height: (box.height / baseHeight) * 100,
    radius: 12,
  };
};

const boxFromElement = (element: HTMLElement): Box => {
  const rect = element.getBoundingClientRect();
  const pad = 4;
  return {
    left: Math.max(0, rect.left - pad),
    top: Math.max(0, rect.top - pad),
    width: Math.min(window.innerWidth, rect.width + pad * 2),
    height: Math.min(window.innerHeight, rect.height + pad * 2),
  };
};

const isVisibleTarget = (element: HTMLElement) => {
  const rect = element.getBoundingClientRect();
  const style = window.getComputedStyle(element);
  return rect.width > 0 && rect.height > 0 && style.display !== "none" && style.visibility !== "hidden";
};

const getTextSignature = (element: HTMLElement) => element.textContent?.replace(/\s+/g, " ").trim().slice(0, 48) || "";

const resolveTextSelector = (selector: string) => {
  const match = selector.match(/^(.*)::text\((.*)\)$/);
  if (!match) return null;
  const [, baseSelector, rawText] = match;
  const expectedText = rawText.trim();
  return Array.from(document.querySelectorAll<HTMLElement>(baseSelector))
    .find((candidate) => getTextSignature(candidate) === expectedText && isVisibleTarget(candidate)) ?? null;
};

const inferHeaderText = (annotation: AnnotationItem) => {
  if (annotation.targetSelectorText) return annotation.targetSelectorText;
  const annotationText = `${annotation.title} ${annotation.body}`;
  return Array.from(document.querySelectorAll<HTMLElement>(TABLE_HEADER_SELECTOR))
    .map(getTextSignature)
    .filter((text, index, list) => text.length >= 2 && list.indexOf(text) === index)
    .filter((text) => annotationText.includes(text))
    .sort((a, b) => b.length - a.length)[0] ?? "";
};

const resolveTarget = (annotation: AnnotationItem) => {
  if (!annotation.targetSelector) return null;
  const inferredHeaderText = inferHeaderText(annotation);
  if (inferredHeaderText && /ant-table-cell|thead|tbody|table/.test(annotation.targetSelector)) {
    const headerTarget = resolveTextSelector(`${TABLE_HEADER_SELECTOR}::text(${inferredHeaderText})`);
    if (headerTarget) return headerTarget;
  }
  const textTarget = resolveTextSelector(annotation.targetSelector);
  if (textTarget) return textTarget;
  const target = document.querySelector<HTMLElement>(annotation.targetSelector);
  if (target && isVisibleTarget(target)) return target;
  if (inferredHeaderText) return resolveTextSelector(`${TABLE_CELL_SELECTOR}::text(${inferredHeaderText})`);
  return null;
};

const getPickElementAtPoint = (clientX: number, clientY: number) => {
  const raw = document.elementFromPoint(clientX, clientY);
  if (!(raw instanceof HTMLElement)) return null;

  const gridChild = Array.from(document.querySelectorAll<HTMLElement>(".records-filter-grid > div, .course-filter-grid > div, .filters > *"))
    .filter((candidate) => {
      const rect = candidate.getBoundingClientRect();
      const tolerance = 8;
      return clientX >= rect.left - tolerance && clientX <= rect.right + tolerance && clientY >= rect.top - tolerance && clientY <= rect.bottom + tolerance;
    })
    .sort((a, b) => {
      const ra = a.getBoundingClientRect();
      const rb = b.getBoundingClientRect();
      return Math.abs(clientX - (ra.left + ra.width / 2)) + Math.abs(clientY - (ra.top + ra.height / 2)) -
        (Math.abs(clientX - (rb.left + rb.width / 2)) + Math.abs(clientY - (rb.top + rb.height / 2)));
    })[0];
  if (gridChild) return gridChild;

  const candidates = Array.from(document.querySelectorAll<HTMLElement>(SELECTABLE_SELECTOR)).filter((candidate) => {
    const rect = candidate.getBoundingClientRect();
    return rect.width >= 8 && rect.height >= 8 && clientX >= rect.left && clientX <= rect.right && clientY >= rect.top && clientY <= rect.bottom;
  });
  let current: HTMLElement | null = raw;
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
      const ra = a.getBoundingClientRect();
      const rb = b.getBoundingClientRect();
      return ra.width * ra.height - rb.width * rb.height;
    })[0];
  if (container) return container;

  const precise = unique.filter((candidate) => candidate.matches(PRECISE_SELECTOR)).sort((a, b) => {
    const ra = a.getBoundingClientRect();
    const rb = b.getBoundingClientRect();
    return ra.width * ra.height - rb.width * rb.height;
  })[0];
  if (precise) return precise;

  return unique.sort((a, b) => {
    const ra = a.getBoundingClientRect();
    const rb = b.getBoundingClientRect();
    return ra.width * ra.height - rb.width * rb.height;
  })[0] ?? null;
};

const getSelector = (element: HTMLElement) => {
  if (element.matches(TABLE_CELL_SELECTOR)) {
    const text = getTextSignature(element);
    if (text) {
      const selector = element.matches(TABLE_HEADER_SELECTOR) ? TABLE_HEADER_SELECTOR : TABLE_CELL_SELECTOR;
      return `${selector}::text(${text})`;
    }
  }
  if (element.id) return `#${CSS.escape(element.id)}`;
  const parts: string[] = [];
  let current: HTMLElement | null = element;
  while (current && current !== document.body && parts.length < 5) {
    const tag = current.tagName.toLowerCase();
    const classes = Array.from(current.classList).slice(0, 3).map((name) => `.${CSS.escape(name)}`).join("");
    parts.unshift(`${tag}${classes}`);
    current = current.parentElement;
  }
  return parts.join(" > ");
};

export const ReviewOverlay: React.FC = () => {
  const [enabled, setEnabled] = useState(false);
  const [selected, setSelected] = useState<AnnotationItem | null>(null);
  const [hover, setHover] = useState<Box | null>(null);
  const [start, setStart] = useState<{ x: number; y: number } | null>(null);
  const [draft, setDraft] = useState<Box | null>(null);

  useEffect(() => {
    const handle = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (event.data?.type === "review-annotation-mode") {
        setEnabled(Boolean(event.data.enabled));
        setHover(null);
        setDraft(null);
        setStart(null);
      }
      if (event.data?.type === "review-note-select") {
        setSelected(event.data.annotation ?? null);
      }
    };
    window.addEventListener("message", handle);
    return () => window.removeEventListener("message", handle);
  }, []);

  const selectedBox = useMemo(() => {
    if (!selected) return null;
    if (selected.targetSelector) {
      const target = resolveTarget(selected);
      if (target) return boxFromElement(target);
    }
    const scrollElement = getScrollElement();
    const rect = scrollElement instanceof HTMLElement ? scrollElement.getBoundingClientRect() : { left: 0, top: 0 };
    const baseWidth = scrollElement.scrollWidth || window.innerWidth;
    const baseHeight = scrollElement.scrollHeight || window.innerHeight;
    return {
      left: (selected.highlight.x / 100) * baseWidth - (scrollElement.scrollLeft ?? window.scrollX) + rect.left,
      top: (selected.highlight.y / 100) * baseHeight - (scrollElement.scrollTop ?? window.scrollY) + rect.top,
      width: (selected.highlight.width / 100) * baseWidth,
      height: (selected.highlight.height / 100) * baseHeight,
    };
  }, [selected]);

  return (
    <>
      {selectedBox && <div className="ral-highlight" style={selectedBox}><span>{selected?.index}. {selected?.title}</span></div>}
      {enabled && (
        <div
          className="ral-capture-layer"
          onPointerMove={(event) => {
            if (start) {
              setDraft({
                left: Math.min(start.x, event.clientX),
                top: Math.min(start.y, event.clientY),
                width: Math.abs(event.clientX - start.x),
                height: Math.abs(event.clientY - start.y),
              });
              return;
            }
            event.currentTarget.style.pointerEvents = "none";
            const picked = getPickElementAtPoint(event.clientX, event.clientY);
            event.currentTarget.style.pointerEvents = "";
            setHover(picked ? { ...boxFromElement(picked), label: "单击选中组件" } : null);
          }}
          onPointerDown={(event) => {
            setStart({ x: event.clientX, y: event.clientY });
            setHover(null);
            setDraft({ left: event.clientX, top: event.clientY, width: 0, height: 0 });
          }}
          onPointerUp={(event) => {
            if (!start) return;
            const box = {
              left: Math.min(start.x, event.clientX),
              top: Math.min(start.y, event.clientY),
              width: Math.abs(event.clientX - start.x),
              height: Math.abs(event.clientY - start.y),
            };
            let targetSelector: string | undefined;
            let targetSelectorText: string | undefined;
            let finalBox = box;
            if (box.width < 12 || box.height < 12) {
              event.currentTarget.style.pointerEvents = "none";
              const picked = getPickElementAtPoint(event.clientX, event.clientY);
              event.currentTarget.style.pointerEvents = "";
              if (picked) {
                targetSelector = getSelector(picked);
                targetSelectorText = getTextSignature(picked);
                finalBox = boxFromElement(picked);
              }
            }
            if (finalBox.width >= 8 && finalBox.height >= 8) {
              window.parent.postMessage({
                type: "review-custom-annotation-drawn",
                scopeId: "default",
                highlight: getHighlight(finalBox),
                targetSelector,
                targetSelectorText,
              }, window.location.origin);
            }
            setEnabled(false);
            setStart(null);
            setDraft(null);
            setHover(null);
          }}
        >
          <div className="ral-capture-tip">移动到组件会出现蓝框，单击组件添加备注；也可以拖拽框选区域</div>
          {hover && !draft && <div className="ral-capture-hover" style={hover}><span>{hover.label}</span></div>}
          {draft && <div className="ral-capture-draft" style={draft} />}
        </div>
      )}
    </>
  );
};
