(function () {
  const defaultOptions = {
    storageKey: "review-annotation-layer:notes",
    screenLabel: document.title || "当前页面",
    selectableSelectors: [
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
      "section"
    ],
    componentContainerSelectors: [
      ".stat-card",
      ".overview-card",
      ".task-card",
      ".student-panel",
      ".summary-panel",
      ".business-card"
    ],
    containerFirstSelectors: [
      ".stat-card",
      ".overview-card",
      ".task-card",
      ".student-panel",
      ".summary-panel"
    ],
    preciseSelectors: [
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
      ".course-filter-grid > div"
    ],
    gridChildSelectors: [
      ".records-filter-grid > div",
      ".course-filter-grid > div",
      ".filters > *"
    ]
  };

  function escapeHtml(value) {
    return String(value || "").replace(/[&<>"']/g, (ch) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      "\"": "&quot;",
      "'": "&#039;"
    }[ch]));
  }

  function setupReviewAnnotationLayer(userOptions) {
    const options = { ...defaultOptions, ...(userOptions || {}) };
    const body = document.body;
    const selectors = [...options.selectableSelectors, ...options.componentContainerSelectors].join(",");
    const containerFirstSelectors = options.containerFirstSelectors.join(",");
    const preciseSelectors = options.preciseSelectors.join(",");
    const gridSelectors = options.gridChildSelectors.join(",");

    const existingChildren = Array.from(body.children);
    const workspace = document.createElement("div");
    workspace.className = "review-workspace";
    const pageWrap = document.createElement("div");
    pageWrap.className = "review-page";
    existingChildren.forEach((child) => pageWrap.appendChild(child));
    body.appendChild(workspace);

    const root = document.createElement("div");
    root.innerHTML = `
      <button class="review-toggle" id="reviewToggle" type="button">备注层</button>
      <aside class="review-shell" id="reviewShell">
        <div class="review-head">
          <div class="review-screen-switcher">
            <label for="reviewScreenSelect">页面切换</label>
            <select id="reviewScreenSelect"><option>${escapeHtml(options.screenLabel)}</option></select>
          </div>
          <div class="review-title">
            <span>PRD 注解 (<span id="noteCount">0</span>)</span>
            <div class="review-title-actions">
              <button class="review-btn primary" id="addNoteButton" type="button">新增标注</button>
              <button class="review-btn danger" id="clearNotesButton" type="button">清空</button>
            </div>
          </div>
        </div>
        <div class="review-hint" id="reviewHint">点击“新增标注”后，可单击页面组件或拖拽框选区域创建备注。</div>
        <div class="note-list" id="noteList"></div>
        <div class="review-foot">支持定位、高亮、编辑、复制、删除；刷新页面后仍保留。</div>
      </aside>
      <div class="annotation-layer" id="annotationLayer">
        <div class="annotation-hover" id="annotationHover" hidden></div>
        <div class="annotation-selection" id="annotationSelection" hidden></div>
        <div class="annotation-drag" id="annotationDrag" hidden></div>
        <div id="annotationMarkers"></div>
      </div>
      <div class="annotation-dialog-mask" id="annotationDialog">
        <div class="annotation-dialog" role="dialog" aria-modal="true">
          <div class="annotation-dialog-head">
            <span id="annotationDialogTitle">新增备注</span>
            <button class="close" id="annotationDialogClose" type="button">x</button>
          </div>
          <div class="annotation-dialog-body">
            <input id="annotationTitleInput" placeholder="备注标题">
            <textarea id="annotationText" placeholder="备注内容"></textarea>
          </div>
          <div class="annotation-dialog-foot">
            <button id="annotationCancel" type="button">取消</button>
            <button class="primary" id="annotationSave" type="button">保存备注</button>
          </div>
        </div>
      </div>
    `;
    workspace.appendChild(root);
    workspace.appendChild(pageWrap);

    const reviewToggle = document.getElementById("reviewToggle");
    const addNoteButton = document.getElementById("addNoteButton");
    const clearNotesButton = document.getElementById("clearNotesButton");
    const noteList = document.getElementById("noteList");
    const noteCount = document.getElementById("noteCount");
    const reviewHint = document.getElementById("reviewHint");
    const layer = document.getElementById("annotationLayer");
    const hoverBox = document.getElementById("annotationHover");
    const selectionBox = document.getElementById("annotationSelection");
    const dragBox = document.getElementById("annotationDrag");
    const markerRoot = document.getElementById("annotationMarkers");
    const dialog = document.getElementById("annotationDialog");
    const dialogTitle = document.getElementById("annotationDialogTitle");
    const titleInput = document.getElementById("annotationTitleInput");
    const textInput = document.getElementById("annotationText");
    const dialogClose = document.getElementById("annotationDialogClose");
    const annotationCancel = document.getElementById("annotationCancel");
    const annotationSave = document.getElementById("annotationSave");

    let notes = loadNotes();
    let activeId = null;
    let mode = false;
    let dragStart = null;
    let pendingRect = null;
    let pendingSelector = "";
    let pendingSelectorText = "";
    let editingId = null;

    function loadNotes() {
      try {
        return JSON.parse(localStorage.getItem(options.storageKey) || "[]");
      } catch (error) {
        return [];
      }
    }

    function saveNotes() {
      localStorage.setItem(options.storageKey, JSON.stringify(notes));
    }

    function setRect(el, rect) {
      el.style.left = `${rect.x}px`;
      el.style.top = `${rect.y}px`;
      el.style.width = `${rect.width}px`;
      el.style.height = `${rect.height}px`;
    }

    function normalizeRect(a, b) {
      return {
        x: Math.min(a.x, b.x),
        y: Math.min(a.y, b.y),
        width: Math.abs(a.x - b.x),
        height: Math.abs(a.y - b.y)
      };
    }

    function rectFromElement(el) {
      const rect = el.getBoundingClientRect();
      return { x: rect.left, y: rect.top, width: rect.width, height: rect.height };
    }

    function textSignature(el) {
      return (el && el.textContent ? el.textContent : "").replace(/\s+/g, " ").trim().slice(0, 48);
    }

    function textSelector(el) {
      if (!el || !el.matches("th, td, .ant-table-cell")) return "";
      const text = textSignature(el);
      if (!text) return "";
      if (el.matches("th, th.ant-table-cell")) return `th::text(${text})`;
      return `th, td, .ant-table-cell::text(${text})`;
    }

    function findByTextSelector(selector) {
      const match = String(selector || "").match(/^(.*)::text\((.*)\)$/);
      if (!match) return null;
      const baseSelector = match[1];
      const expectedText = match[2].trim();
      return Array.from(document.querySelectorAll(baseSelector))
        .find((el) => textSignature(el) === expectedText && el.getBoundingClientRect().width > 0 && el.getBoundingClientRect().height > 0) || null;
    }

    function inferHeaderText(note) {
      if (note.selectorText) return note.selectorText;
      const noteText = `${note.title || ""} ${note.text || ""}`;
      return Array.from(document.querySelectorAll("th, th.ant-table-cell"))
        .map(textSignature)
        .filter((text, index, list) => text.length >= 2 && list.indexOf(text) === index)
        .filter((text) => noteText.includes(text))
        .sort((a, b) => b.length - a.length)[0] || "";
    }

    function resolveNoteElement(note) {
      if (!note.selector) return null;
      const inferredHeaderText = inferHeaderText(note);
      if (inferredHeaderText && /table|thead|tbody|tr|th|td|ant-table-cell/.test(note.selector)) {
        const header = findByTextSelector(`th, th.ant-table-cell::text(${inferredHeaderText})`);
        if (header) return header;
      }
      const textTarget = findByTextSelector(note.selector);
      if (textTarget) return textTarget;
      const target = document.querySelector(note.selector);
      if (target && target.getBoundingClientRect().width > 0 && target.getBoundingClientRect().height > 0) return target;
      if (inferredHeaderText) return findByTextSelector(`th, td, .ant-table-cell::text(${inferredHeaderText})`);
      return null;
    }

    function visibleAtPoint(el, x, y, tolerance) {
      if (!(el instanceof HTMLElement)) return false;
      if (el.closest(".review-shell, .annotation-dialog-mask, .annotation-layer")) return false;
      const rect = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      return (
        rect.width >= 8 &&
        rect.height >= 8 &&
        style.display !== "none" &&
        style.visibility !== "hidden" &&
        x >= rect.left - tolerance &&
        x <= rect.right + tolerance &&
        y >= rect.top - tolerance &&
        y <= rect.bottom + tolerance
      );
    }

    function candidateAt(x, y) {
      const gridChild = Array.from(document.querySelectorAll(gridSelectors))
        .filter((el) => visibleAtPoint(el, x, y, 8))
        .sort((a, b) => {
          const rectA = a.getBoundingClientRect();
          const rectB = b.getBoundingClientRect();
          const distA = Math.abs(x - (rectA.left + rectA.width / 2)) + Math.abs(y - (rectA.top + rectA.height / 2));
          const distB = Math.abs(x - (rectB.left + rectB.width / 2)) + Math.abs(y - (rectB.top + rectB.height / 2));
          return distA - distB;
        })[0];
      if (gridChild) return gridChild;

      const candidates = Array.from(document.querySelectorAll(selectors))
        .filter((el) => visibleAtPoint(el, x, y, 3))
        .map((el) => {
          const rect = el.getBoundingClientRect();
          return { el, area: rect.width * rect.height, precise: el.matches(preciseSelectors) };
        });

      let current = document.elementFromPoint(x, y);
      while (current && current !== document.body && current !== document.documentElement) {
        if (current instanceof HTMLElement && current.matches(selectors) && visibleAtPoint(current, x, y, 0)) {
          const rect = current.getBoundingClientRect();
          candidates.push({ el: current, area: rect.width * rect.height, precise: current.matches(preciseSelectors) });
        }
        current = current.parentElement;
      }

      const unique = Array.from(new Map(candidates.map((item) => [item.el, item])).values());
      const viewportArea = window.innerWidth * window.innerHeight;
      const container = unique
        .filter((item) => item.el.matches(containerFirstSelectors))
        .filter((item) => {
          const rect = item.el.getBoundingClientRect();
          return rect.width >= 32 && rect.height >= 32 && item.area < viewportArea * 0.55;
        })
        .sort((a, b) => a.area - b.area)[0];
      if (container) return container.el;

      const precise = unique.filter((item) => item.precise).sort((a, b) => a.area - b.area)[0];
      return precise?.el || unique.sort((a, b) => a.area - b.area)[0]?.el || null;
    }

    function cssPath(el) {
      const semanticSelector = textSelector(el);
      if (semanticSelector) return semanticSelector;
      if (el.id) return `#${CSS.escape(el.id)}`;
      const parts = [];
      let node = el;
      while (node && node.nodeType === 1 && node !== document.body) {
        let part = node.tagName.toLowerCase();
        if (node.classList.length) {
          part += `.${Array.from(node.classList).slice(0, 2).map((name) => CSS.escape(name)).join(".")}`;
        }
        const parent = node.parentElement;
        if (parent) {
          const same = Array.from(parent.children).filter((child) => child.tagName === node.tagName);
          if (same.length > 1) part += `:nth-of-type(${same.indexOf(node) + 1})`;
        }
        parts.unshift(part);
        node = parent;
        if (parts.length >= 5) break;
      }
      return parts.join(" > ");
    }

    function noteRect(note) {
      if (note.type === "element" && note.selector) {
        const el = resolveNoteElement(note);
        if (el) return rectFromElement(el);
      }
      return note.rect;
    }

    function showDialog(rect, selector, id, selectorText) {
      pendingRect = rect;
      pendingSelector = selector || "";
      pendingSelectorText = selectorText || "";
      editingId = id || null;
      dialogTitle.textContent = editingId ? "编辑备注" : "新增备注";
      const current = notes.find((note) => note.id === editingId);
      titleInput.value = current?.title || "";
      textInput.value = current?.text || "";
      dialog.classList.add("show");
      setTimeout(() => titleInput.focus(), 0);
    }

    function hideDialog() {
      dialog.classList.remove("show");
      pendingRect = null;
      pendingSelector = "";
      pendingSelectorText = "";
      editingId = null;
      titleInput.value = "";
      textInput.value = "";
    }

    function setMode(next) {
      mode = next;
      body.classList.toggle("annotation-mode", mode);
      addNoteButton.classList.toggle("active", mode);
      addNoteButton.textContent = mode ? "取消标注" : "新增标注";
      reviewHint.textContent = mode
        ? "移动到组件会出现蓝框，单击组件即可备注；也可以拖拽框选任意区域。"
        : "点击“新增标注”后，可单击页面组件或拖拽框选区域创建备注。";
      hoverBox.hidden = true;
      dragBox.hidden = true;
    }

    function renderNotes() {
      noteCount.textContent = notes.length;
      markerRoot.innerHTML = "";
      if (!notes.length) {
        noteList.innerHTML = "<div class=\"note-empty\">暂无备注<br>点击“新增标注”开始标注页面</div>";
      } else {
        noteList.innerHTML = notes.map((note, index) => `
          <div class="note-item ${note.id === activeId ? "active" : ""}" data-note-id="${note.id}">
            <span class="note-index">${index + 1}</span>
            <div class="note-copy">
              <div class="note-heading">${escapeHtml(note.title || `备注 ${index + 1}`)}</div>
              <div class="note-text">${escapeHtml(note.text)}</div>
              <div class="note-tools">
                <button class="note-tool" title="编辑备注" data-action="edit" type="button">E</button>
                <button class="note-tool" title="复制备注" data-action="copy" type="button">C</button>
                <button class="note-tool delete" title="删除备注" data-action="delete" type="button">D</button>
              </div>
            </div>
            <span class="note-float-marker">${index + 1}</span>
          </div>
        `).join("");
      }

      notes.forEach((note, index) => {
        const rect = noteRect(note);
        if (!rect) return;
        const marker = document.createElement("button");
        marker.className = "annotation-marker";
        marker.textContent = index + 1;
        marker.style.left = `${rect.x + rect.width - 10}px`;
        marker.style.top = `${rect.y - 10}px`;
        marker.dataset.noteId = note.id;
        marker.type = "button";
        markerRoot.appendChild(marker);
      });
    }

    function selectNote(id) {
      activeId = id;
      const note = notes.find((item) => item.id === id);
      const rect = note ? noteRect(note) : null;
      if (rect) {
        setRect(selectionBox, rect);
        selectionBox.hidden = false;
        window.scrollTo({ top: Math.max(0, rect.y + window.scrollY - 120), behavior: "smooth" });
      }
      renderNotes();
    }

    function addOrUpdateNote() {
      const title = titleInput.value.trim();
      const text = textInput.value.trim();
      if (!text || !pendingRect) return;
      if (editingId) {
        notes = notes.map((note) => note.id === editingId ? { ...note, title: title || note.title, text } : note);
      } else {
        const nextIndex = notes.length + 1;
        notes.push({
          id: `note-${Date.now()}`,
          type: pendingSelector ? "element" : "region",
          selector: pendingSelector,
          selectorText: pendingSelectorText,
          rect: pendingRect,
          title: title || `自定义标注 ${nextIndex}`,
          text,
          time: new Date().toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" })
        });
      }
      saveNotes();
      hideDialog();
      setMode(false);
      renderNotes();
    }

    reviewToggle.addEventListener("click", () => body.classList.add("review-open"));
    addNoteButton.addEventListener("click", () => setMode(!mode));
    clearNotesButton.addEventListener("click", () => {
      if (!notes.length || !confirm("确定清空所有备注吗？")) return;
      notes = [];
      activeId = null;
      selectionBox.hidden = true;
      saveNotes();
      renderNotes();
    });

    layer.addEventListener("mousemove", (event) => {
      if (!mode || dragStart) return;
      const el = candidateAt(event.clientX, event.clientY);
      if (!el) {
        hoverBox.hidden = true;
        return;
      }
      setRect(hoverBox, rectFromElement(el));
      hoverBox.hidden = false;
    });

    layer.addEventListener("mousedown", (event) => {
      if (!mode) return;
      dragStart = { x: event.clientX, y: event.clientY };
      setRect(dragBox, { x: event.clientX, y: event.clientY, width: 0, height: 0 });
      dragBox.hidden = false;
    });

    layer.addEventListener("mousemove", (event) => {
      if (!mode || !dragStart) return;
      setRect(dragBox, normalizeRect(dragStart, { x: event.clientX, y: event.clientY }));
    });

    layer.addEventListener("mouseup", (event) => {
      if (!mode || !dragStart) return;
      const rect = normalizeRect(dragStart, { x: event.clientX, y: event.clientY });
      dragBox.hidden = true;
      dragStart = null;
      if (rect.width > 12 && rect.height > 12) {
        showDialog(rect, "");
        return;
      }
      const el = candidateAt(event.clientX, event.clientY);
      if (el) {
        showDialog(rectFromElement(el), cssPath(el), null, textSignature(el));
      }
    });

    noteList.addEventListener("click", async (event) => {
      const item = event.target.closest(".note-item");
      if (!item) return;
      const id = item.dataset.noteId;
      const action = event.target.dataset.action;
      const note = notes.find((entry) => entry.id === id);
      if (!note) return;
      if (action === "edit") {
        showDialog(noteRect(note), note.selector, id, note.selectorText);
        return;
      }
      if (action === "copy") {
        await navigator.clipboard?.writeText(note.text);
        return;
      }
      if (action === "delete") {
        notes = notes.filter((entry) => entry.id !== id);
        if (activeId === id) {
          activeId = null;
          selectionBox.hidden = true;
        }
        saveNotes();
        renderNotes();
        return;
      }
      selectNote(id);
    });

    markerRoot.addEventListener("click", (event) => {
      const marker = event.target.closest(".annotation-marker");
      if (marker) selectNote(marker.dataset.noteId);
    });

    annotationSave.addEventListener("click", addOrUpdateNote);
    annotationCancel.addEventListener("click", hideDialog);
    dialogClose.addEventListener("click", hideDialog);
    dialog.addEventListener("click", (event) => {
      if (event.target === dialog) hideDialog();
    });

    window.addEventListener("resize", renderNotes);
    body.classList.add("review-open");
    renderNotes();

    return {
      open: () => body.classList.add("review-open"),
      close: () => body.classList.remove("review-open"),
      clear: () => {
        notes = [];
        saveNotes();
        renderNotes();
      }
    };
  }

  window.setupReviewAnnotationLayer = setupReviewAnnotationLayer;
})();
