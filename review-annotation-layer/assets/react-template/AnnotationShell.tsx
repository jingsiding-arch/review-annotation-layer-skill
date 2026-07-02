import React, { useMemo, useRef, useState } from "react";
import "./annotationLayer.css";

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
  routeHash?: string;
  scopeId?: string;
  source?: "custom";
}

const STORAGE_KEY = "review-annotation-layer-notes-v1";

const loadNotes = (): AnnotationItem[] => {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
};

const saveNotes = (notes: AnnotationItem[]) => {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(notes));
};

export const AnnotationShell: React.FC<{ iframeSrc: string; title?: string }> = ({ iframeSrc, title = "PRD 注解" }) => {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const [notes, setNotes] = useState<AnnotationItem[]>(loadNotes);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [annotationMode, setAnnotationMode] = useState(false);
  const [draft, setDraft] = useState<Pick<AnnotationItem, "highlight" | "targetSelector" | "targetSelectorText"> | null>(null);

  const activeNote = useMemo(() => notes.find((note) => note.id === activeId) ?? null, [activeId, notes]);

  React.useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin || event.data?.type !== "review-custom-annotation-drawn") return;
      setAnnotationMode(false);
      setDraft({
        highlight: event.data.highlight,
        targetSelector: event.data.targetSelector,
        targetSelectorText: event.data.targetSelectorText,
      });
    };
    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, []);

  const syncMode = (enabled: boolean) => {
    setAnnotationMode(enabled);
    iframeRef.current?.contentWindow?.postMessage({ type: "review-annotation-mode", enabled }, window.location.origin);
  };

  const locate = (note: AnnotationItem | null) => {
    setActiveId(note?.id ?? null);
    iframeRef.current?.contentWindow?.postMessage(
      { type: "review-note-select", noteId: note?.id ?? "", scopeId: "default", annotation: note },
      window.location.origin,
    );
  };

  const saveDraft = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!draft) return;
    const form = new FormData(event.currentTarget);
    const next: AnnotationItem = {
      id: `custom-${Date.now()}`,
      index: notes.length + 1,
      title: String(form.get("title") || `备注 ${notes.length + 1}`),
      body: String(form.get("body") || "手动备注"),
      highlight: draft.highlight,
      targetSelector: draft.targetSelector,
      targetSelectorText: draft.targetSelectorText,
      source: "custom",
    };
    const nextNotes = [...notes, next];
    setNotes(nextNotes);
    saveNotes(nextNotes);
    setDraft(null);
    locate(next);
  };

  const deleteNote = (noteId: string) => {
    const nextNotes = notes.filter((note) => note.id !== noteId);
    setNotes(nextNotes);
    saveNotes(nextNotes);
    if (activeId === noteId) locate(null);
  };

  const copyNote = async (note: AnnotationItem) => {
    await navigator.clipboard?.writeText(`${note.title}\n${note.body}`);
  };

  return (
    <div className="ral-shell">
      <aside className="ral-sidebar">
        <div className="ral-screen-switcher">
          <label>页面切换</label>
          <select>
            <option>{title.replace(/^PRD 注解$/, "当前页面")}</option>
          </select>
        </div>
        <header className="ral-header">
          <strong>PRD 注解 ({notes.length})</strong>
          <button type="button" className={annotationMode ? "is-active" : ""} onClick={() => syncMode(!annotationMode)}>
            {annotationMode ? "取消标注" : "新增标注"}
          </button>
        </header>
        <p className="ral-tip">
          {annotationMode
            ? "右侧页面会进入标注模式：移动到组件会出现蓝框，单击组件即可备注；也可以拖拽框选任意区域。"
            : "点击“新增标注”后，可单击页面组件或拖拽框选区域创建备注。"}
        </p>
        <div className="ral-list">
          {notes.map((note, index) => (
            <article key={note.id} className={note.id === activeId ? "is-active" : ""} onClick={() => locate(note)}>
              <span className="ral-index">{index + 1}</span>
              <div>
                <strong>{note.title}</strong>
                <p>{note.body}</p>
                <div className="ral-note-tools">
                  <button type="button" title="编辑备注" onClick={(event) => { event.stopPropagation(); setDraft({ highlight: note.highlight, targetSelector: note.targetSelector, targetSelectorText: note.targetSelectorText }); locate(note); }}>✎</button>
                  <button type="button" title="复制备注" onClick={(event) => { event.stopPropagation(); void copyNote(note); }}>⧉</button>
                  <button type="button" title="删除备注" className="is-danger" onClick={(event) => { event.stopPropagation(); deleteNote(note.id); }}>⌫</button>
                </div>
              </div>
              <span className="ral-float-marker">{index + 1}</span>
            </article>
          ))}
        </div>
      </aside>
      <main className="ral-main">
        <iframe ref={iframeRef} src={iframeSrc} title="annotated page" onLoad={() => locate(activeNote)} />
      </main>
      {draft && (
        <div className="ral-modal-backdrop">
          <form className="ral-modal" onSubmit={saveDraft}>
            <strong>新增备注</strong>
            <input name="title" placeholder="备注标题" autoFocus />
            <textarea name="body" placeholder="备注内容" />
            <footer>
              <button type="button" onClick={() => setDraft(null)}>取消</button>
              <button type="submit">保存备注</button>
            </footer>
          </form>
        </div>
      )}
    </div>
  );
};
