const STORAGE_KEY = "flowforge.workflow.builder";
const PREVIEW_VERSION_KEY = "flowforge.workflow.preview.version";
const CANVAS_WIDTH = 2400;
const CANVAS_HEIGHT = 1500;
const HISTORY_LIMIT = 80;
const MIN_CANVAS_ZOOM = 0.32;
const MAX_CANVAS_ZOOM = 2.4;

const state = {
  workflow: buildSampleWorkflow(),
  selected: null,
  drag: null,
  viewportDrag: null,
  connectionDrag: null,
  targetStatusId: null,
  trashActive: false,
  suppressCanvasClick: false,
  canvasFitScale: 1,
  canvasZoom: 1,
  canvasScale: 1,
  gestureZoomStart: null,
  canvasFrame: 0,
  persistTimer: 0,
  historyPast: [],
  historyFuture: [],
};

const elements = {
  workflowName: document.getElementById("workflowName"),
  workflowDescription: document.getElementById("workflowDescription"),
  statusForm: document.getElementById("statusForm"),
  transitionForm: document.getElementById("transitionForm"),
  statusName: document.getElementById("statusName"),
  statusCategory: document.getElementById("statusCategory"),
  statusColor: document.getElementById("statusColor"),
  transitionName: document.getElementById("transitionName"),
  transitionFrom: document.getElementById("transitionFrom"),
  transitionTo: document.getElementById("transitionTo"),
  transitionStyle: document.getElementById("transitionStyle"),
  transitionRoute: document.getElementById("transitionRoute"),
  canvasSurface: document.getElementById("canvasSurface"),
  canvasTitle: document.getElementById("canvasTitle"),
  canvasContainer: document.getElementById("canvasContainer"),
  canvasScalePill: document.getElementById("canvasScalePill"),
  statusCountPill: document.getElementById("statusCountPill"),
  transitionCountPill: document.getElementById("transitionCountPill"),
  trashDock: document.getElementById("trashDock"),
  inspector: document.getElementById("inspector"),
  outlineStatuses: document.getElementById("outlineStatuses"),
  outlineTransitions: document.getElementById("outlineTransitions"),
  routePresetRow: document.getElementById("routePresetRow"),
  autoLayoutButton: document.getElementById("autoLayoutButton"),
  autoFormatButton: document.getElementById("autoFormatButton"),
  arrangeLinesButton: document.getElementById("arrangeLinesButton"),
  loadDummyButton: document.getElementById("loadDummyButton"),
  previewButton: document.getElementById("previewButton"),
  exportButton: document.getElementById("exportButton"),
  resetSampleButton: document.getElementById("resetSampleButton"),
  toastStack: document.getElementById("toastStack"),
};

document.addEventListener("DOMContentLoaded", () => {
  hydrateFromStorage();
  state.workflow = normalizeWorkflow(state.workflow);
  bindEvents();
  initializeHistory();
  syncCanvasScale();
  render();
});

function bindEvents() {
  elements.workflowName.addEventListener("input", (event) => {
    state.workflow.name = event.target.value;
    elements.canvasTitle.textContent = state.workflow.name || "Workflow Map";
    schedulePersist();
  });
  elements.workflowDescription.addEventListener("input", (event) => {
    state.workflow.description = event.target.value;
    schedulePersist();
  });
  elements.statusForm.addEventListener("submit", (event) => {
    event.preventDefault();
    addStatus();
  });
  elements.transitionForm.addEventListener("submit", (event) => {
    event.preventDefault();
    addTransition();
  });
  elements.autoLayoutButton.addEventListener("click", () => {
    const snapshot = snapshotWorkflow();
    autoLayoutStatuses();
    arrangeLines();
    commitHistorySnapshot(snapshot);
    persistAndRender();
    showToast("Workflow arranged automatically.");
  });
  elements.autoFormatButton.addEventListener("click", () => {
    const snapshot = snapshotWorkflow();
    autoFormatStatuses();
    arrangeLines();
    commitHistorySnapshot(snapshot);
    persistAndRender();
    fitWorkflowInView();
    showToast("Workflow auto-formatted for a cleaner redesign.");
  });
  elements.arrangeLinesButton.addEventListener("click", () => {
    const snapshot = snapshotWorkflow();
    arrangeLines();
    commitHistorySnapshot(snapshot);
    persistAndRender();
    showToast("Lines rearranged for a cleaner view.");
  });
  elements.loadDummyButton.addEventListener("click", () => {
    loadDummyWorkflow("Dummy project workflow loaded.");
  });
  elements.previewButton.addEventListener("click", openPreview);
  elements.exportButton.addEventListener("click", exportImage);
  elements.resetSampleButton.addEventListener("click", () => {
    loadDummyWorkflow("Reset to sample project workflow.");
  });
  elements.canvasSurface.addEventListener("click", handleCanvasClick);
  elements.canvasSurface.addEventListener("dblclick", handleCanvasDoubleClick);
  elements.canvasSurface.addEventListener("pointerdown", handleCanvasPointerDown);
  elements.canvasContainer.addEventListener("wheel", handleCanvasWheel, { passive: false });
  elements.canvasContainer.addEventListener("gesturestart", handleCanvasGestureStart);
  elements.canvasContainer.addEventListener("gesturechange", handleCanvasGestureChange);
  elements.canvasContainer.addEventListener("gestureend", handleCanvasGestureEnd);
  window.addEventListener("pointermove", handleCanvasPointerMove);
  window.addEventListener("pointerup", handleCanvasPointerUp);
  window.addEventListener("keydown", handleHistoryShortcuts);
  document.querySelectorAll("[data-preset-status]").forEach((preset) => {
    preset.addEventListener("dragstart", handlePresetDragStart);
    preset.addEventListener("dragend", () => elements.canvasContainer.classList.remove("drag-active"));
  });
  document.querySelectorAll("[data-quick-status]").forEach((button) => {
    button.addEventListener("click", () => {
      const snapshot = snapshotWorkflow();
      const status = createStatus({
        name: button.dataset.quickStatus,
        category: button.dataset.quickCategory,
        color: button.dataset.quickColor,
      });
      state.selected = { type: "status", id: status.id };
      commitHistorySnapshot(snapshot);
      persistAndRender();
      showToast(`${status.name} added.`);
    });
  });
  elements.routePresetRow.querySelectorAll("[data-route-preset]").forEach((button) => {
    button.addEventListener("click", () => applyRoutePreset(button.dataset.routePreset));
  });
  elements.canvasContainer.addEventListener("dragover", (event) => {
    event.preventDefault();
    elements.canvasContainer.classList.add("drag-active");
  });
  elements.canvasContainer.addEventListener("dragleave", (event) => {
    if (!elements.canvasContainer.contains(event.relatedTarget)) {
      elements.canvasContainer.classList.remove("drag-active");
    }
  });
  elements.canvasContainer.addEventListener("drop", handleCanvasDrop);
  window.addEventListener("resize", debounce(() => {
    syncCanvasScale();
    render();
  }, 80));
}

function hydrateFromStorage() {
  const raw = window.localStorage.getItem(STORAGE_KEY);
  if (!raw) {
    return;
  }
  try {
    const storedWorkflow = normalizeWorkflow(JSON.parse(raw));
    state.workflow = looksLikeLegacySampleWorkflow(storedWorkflow) ? buildSampleWorkflow() : storedWorkflow;
  } catch (_error) {
    state.workflow = buildSampleWorkflow();
  }
}

function loadDummyWorkflow(message = "Dummy workflow loaded.") {
  const snapshot = snapshotWorkflow();
  state.workflow = normalizeWorkflow(buildSampleWorkflow());
  state.selected = null;
  commitHistorySnapshot(snapshot);
  persistAndRender();
  showToast(message);
}

function initializeHistory() {
  state.historyPast = [];
  state.historyFuture = [];
}

function render() {
  state.workflow = normalizeWorkflow(state.workflow);
  syncCanvasScale();
  elements.workflowName.value = state.workflow.name;
  elements.workflowDescription.value = state.workflow.description;
  elements.transitionRoute.value = state.workflow.defaultRoute;
  elements.canvasTitle.textContent = state.workflow.name || "Workflow Map";
  updateCanvasScalePill();
  elements.statusCountPill.textContent = `${state.workflow.statuses.length} statuses`;
  elements.transitionCountPill.textContent = `${state.workflow.transitions.length} transitions`;
  elements.routePresetRow.querySelectorAll("[data-route-preset]").forEach((button) => {
    button.classList.toggle("active", button.dataset.routePreset === state.workflow.defaultRoute);
  });
  hydrateTransitionOptions();
  renderCanvas();
  renderInspector();
  renderOutline();
}

function renderCanvas() {
  const svg = buildSvgMarkup(state.workflow, state.selected);
  const startNode = renderStartNode();
  const statusNodes = state.workflow.statuses
    .map(
      (status) => `
        <button
          class="workflow-node ${isSelected("status", status.id) ? "selected" : ""} ${state.targetStatusId === status.id ? "targeted" : ""}"
          data-status-id="${status.id}"
          style="left:${status.x}px; top:${status.y}px; width:${getNodeWidth(status.name)}px; background:${status.color}; color:${getNodeTextColor(status.color)};"
        >
          ${renderNodeToolbar(status)}
          ${escapeHtml(status.name)}
          <span class="workflow-node-meta">${escapeHtml(status.category)}</span>
          <span class="node-handle" data-connection-handle="${status.id}" title="Drag to another node to create a transition"></span>
        </button>
      `,
    )
    .join("");

  elements.canvasSurface.innerHTML = `${svg}${startNode}${statusNodes}`;
  elements.trashDock.classList.toggle("active", state.trashActive);
}

function renderInspector() {
  if (!state.selected) {
    elements.inspector.innerHTML = "Select a status node or transition line to edit its Jira-style properties.";
    return;
  }

  if (state.selected.type === "status") {
    const status = findStatus(state.selected.id);
    if (!status) {
      return;
    }
    elements.inspector.innerHTML = `
      <form id="statusInspector" class="inspector-card">
        <label class="field">
          <span>Status Name</span>
          <input name="name" value="${escapeAttribute(status.name)}" />
        </label>
        <label class="field">
          <span>Category</span>
          <select name="category">
            ${option("To Do", status.category)}
            ${option("In Progress", status.category)}
            ${option("Done", status.category)}
          </select>
        </label>
        <label class="field">
          <span>Color</span>
          <input name="color" type="color" value="${escapeAttribute(status.color)}" />
        </label>
        <div class="inline-actions">
          <button type="submit" class="primary-button">Save Status</button>
          <button type="button" id="duplicateStatusButton" class="secondary-button">Duplicate</button>
          <button type="button" id="deleteStatusButton" class="danger-button">Delete</button>
        </div>
      </form>
    `;
    const form = document.getElementById("statusInspector");
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const snapshot = snapshotWorkflow();
      const data = new FormData(form);
      status.name = String(data.get("name")).trim() || status.name;
      status.category = String(data.get("category"));
      status.color = String(data.get("color"));
      commitHistorySnapshot(snapshot);
      persistAndRender();
    });
    document.getElementById("duplicateStatusButton").addEventListener("click", () => duplicateStatus(status.id));
    document.getElementById("deleteStatusButton").addEventListener("click", () => deleteStatus(status.id));
    return;
  }

  const transition = findTransition(state.selected.id);
  if (!transition) {
    return;
  }
  elements.inspector.innerHTML = `
    <form id="transitionInspector" class="inspector-card">
      <label class="field">
        <span>Label</span>
        <input name="name" value="${escapeAttribute(transition.name)}" />
      </label>
      <div class="suggestion-row">
        ${buildTransitionSuggestions(transition)
          .map(
            (label) => `
              <button type="button" class="suggestion-chip" data-transition-suggestion="${escapeAttribute(label)}">
                ${escapeHtml(label)}
              </button>
            `,
          )
          .join("")}
      </div>
      <label class="field">
        <span>From</span>
        <select name="from">${buildTransitionSelectOptions(transition.from)}</select>
      </label>
      <label class="field">
        <span>To</span>
        <select name="to">${buildStatusOptions(transition.to)}</select>
      </label>
      <label class="field">
        <span>Style</span>
        <select name="style">
          ${option("primary", transition.style)}
          ${option("return", transition.style)}
          ${option("closing", transition.style)}
          ${option("global", transition.style)}
        </select>
      </label>
      <label class="field">
        <span>Line Shape</span>
        <select name="route">
          ${option("auto", transition.route, "Lazy Auto")}
          ${option("zigzag", transition.route, "Zig-Zag")}
          ${option("smooth", transition.route, "Smooth")}
          ${option("curved", transition.route, "Curved")}
          ${option("metro", transition.route, "Metro")}
        </select>
      </label>
      <div class="inline-actions">
        <button type="submit" class="primary-button">Save Transition</button>
        <button type="button" id="deleteTransitionButton" class="danger-button">Delete</button>
      </div>
    </form>
  `;
  const form = document.getElementById("transitionInspector");
  const applyTransitionChanges = (shouldToast = false) => {
    const snapshot = snapshotWorkflow();
    const data = new FormData(form);
    transition.name = String(data.get("name")).trim() || transition.name;
    transition.from = String(data.get("from")) || "any";
    transition.to = String(data.get("to"));
    transition.style = String(data.get("style"));
    transition.route = normalizeRouteMode(data.get("route"));
    commitHistorySnapshot(snapshot);
    persistAndRender();
    if (shouldToast) {
      showToast("Transition updated.");
    }
  };
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    applyTransitionChanges(true);
  });
  form.querySelectorAll('select[name="from"], select[name="to"], select[name="style"], select[name="route"]').forEach((field) => {
    field.addEventListener("change", () => applyTransitionChanges());
  });
  form.querySelectorAll("[data-transition-suggestion]").forEach((button) => {
    button.addEventListener("click", () => {
      form.elements.name.value = button.dataset.transitionSuggestion;
      applyTransitionChanges();
    });
  });
  document.getElementById("deleteTransitionButton").addEventListener("click", () => deleteTransition(transition.id));
}

function renderOutline() {
  elements.outlineStatuses.innerHTML = state.workflow.statuses
    .map(
      (status) => `
        <article class="outline-item" data-select-status="${status.id}">
          <strong>${escapeHtml(status.name)}</strong>
          <p>${escapeHtml(status.category)} status</p>
        </article>
      `,
    )
    .join("");
  elements.outlineTransitions.innerHTML = state.workflow.transitions
    .map(
      (transition) => `
        <article class="outline-item" data-select-transition="${transition.id}">
          <strong>${escapeHtml(transition.name)}</strong>
          <p>${escapeHtml(readableFrom(transition.from))} -> ${escapeHtml(statusName(transition.to))}</p>
        </article>
      `,
    )
    .join("");

  elements.outlineStatuses.querySelectorAll("[data-select-status]").forEach((item) => {
    item.addEventListener("click", () => {
      state.selected = { type: "status", id: item.dataset.selectStatus };
      render();
    });
  });
  elements.outlineTransitions.querySelectorAll("[data-select-transition]").forEach((item) => {
    item.addEventListener("click", () => {
      state.selected = { type: "transition", id: item.dataset.selectTransition };
      render();
    });
  });
}

function hydrateTransitionOptions() {
  elements.transitionFrom.innerHTML = buildTransitionSelectOptions("any");
  elements.transitionTo.innerHTML = buildStatusOptions(state.workflow.statuses[0]?.id || "");
  elements.transitionRoute.value = state.workflow.defaultRoute;
}

function addStatus() {
  const name = elements.statusName.value.trim();
  if (!name) {
    showToast("Status name is required.", "error");
    return;
  }
  const snapshot = snapshotWorkflow();
  const status = createStatus({
    name,
    category: elements.statusCategory.value,
    color: elements.statusColor.value,
  });
  elements.statusForm.reset();
  elements.statusColor.value = "#4C6E91";
  state.selected = { type: "status", id: status.id };
  commitHistorySnapshot(snapshot);
  persistAndRender();
  showToast(`Added status ${name}.`);
}

function addTransition() {
  const name = elements.transitionName.value.trim();
  const to = elements.transitionTo.value;
  if (!name || !to) {
    showToast("Transition label and target status are required.", "error");
    return;
  }
  const snapshot = snapshotWorkflow();
  const transition = createTransition({
    name,
    from: elements.transitionFrom.value || "any",
    to,
    style: elements.transitionStyle.value,
    route: normalizeRouteMode(elements.transitionRoute.value || state.workflow.defaultRoute),
  });
  elements.transitionForm.reset();
  state.selected = { type: "transition", id: transition.id };
  commitHistorySnapshot(snapshot);
  persistAndRender();
  showToast(`Added transition ${name}.`);
}

function deleteStatus(statusId) {
  const snapshot = snapshotWorkflow();
  state.workflow.statuses = state.workflow.statuses.filter((status) => status.id !== statusId);
  state.workflow.transitions = state.workflow.transitions.filter((transition) => transition.from !== statusId && transition.to !== statusId);
  state.selected = null;
  commitHistorySnapshot(snapshot);
  persistAndRender();
  showToast("Status deleted.");
}

function deleteTransition(transitionId) {
  const snapshot = snapshotWorkflow();
  state.workflow.transitions = state.workflow.transitions.filter((transition) => transition.id !== transitionId);
  state.selected = null;
  commitHistorySnapshot(snapshot);
  persistAndRender();
  showToast("Transition deleted.");
}

function duplicateStatus(statusId) {
  const source = findStatus(statusId);
  if (!source) {
    return;
  }
  const snapshot = snapshotWorkflow();
  const clone = createStatus({
    name: `${source.name} Copy`,
    category: source.category,
    color: source.color,
    x: clamp(source.x + 48, 24, CANVAS_WIDTH - getNodeWidth(source.name) - 24),
    y: clamp(source.y + 48, 24, CANVAS_HEIGHT - 90),
  });
  state.selected = { type: "status", id: clone.id };
  commitHistorySnapshot(snapshot);
  persistAndRender();
  showToast(`${clone.name} duplicated.`);
}

function openPreview() {
  persist();
  window.localStorage.setItem(PREVIEW_VERSION_KEY, String(Date.now()));
  window.open("/workflow-preview", "_blank", "noopener");
}

async function exportImage() {
  const svgMarkup = buildSvgMarkup(state.workflow, null, true);
  const blob = new Blob([svgMarkup], { type: "image/svg+xml;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const image = new Image();
  image.src = url;
  await image.decode();

  const canvas = document.createElement("canvas");
  canvas.width = CANVAS_WIDTH;
  canvas.height = CANVAS_HEIGHT;
  const context = canvas.getContext("2d");
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0);
  URL.revokeObjectURL(url);

  const anchor = document.createElement("a");
  anchor.href = canvas.toDataURL("image/png");
  anchor.download = `${slug(state.workflow.name || "workflow")}.png`;
  anchor.click();
  showToast("Workflow image exported.");
}

function persistAndRender(renderInspectorToo = true) {
  persist();
  render();
  if (!renderInspectorToo) {
    renderInspector();
  }
}

function persist() {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state.workflow));
}

function snapshotWorkflow() {
  return JSON.stringify(state.workflow);
}

function commitHistorySnapshot(snapshot) {
  if (!snapshot) {
    return;
  }
  const current = snapshotWorkflow();
  if (snapshot === current) {
    return;
  }
  const lastSnapshot = state.historyPast[state.historyPast.length - 1];
  if (lastSnapshot !== snapshot) {
    state.historyPast.push(snapshot);
    if (state.historyPast.length > HISTORY_LIMIT) {
      state.historyPast.shift();
    }
  }
  state.historyFuture = [];
}

function undoWorkflow() {
  if (!state.historyPast.length) {
    return;
  }
  const current = snapshotWorkflow();
  const previous = state.historyPast.pop();
  state.historyFuture.push(current);
  restoreWorkflowSnapshot(previous);
  showToast("Undid last change.");
}

function redoWorkflow() {
  if (!state.historyFuture.length) {
    return;
  }
  const current = snapshotWorkflow();
  const next = state.historyFuture.pop();
  state.historyPast.push(current);
  restoreWorkflowSnapshot(next);
  showToast("Redid change.");
}

function restoreWorkflowSnapshot(snapshot) {
  try {
    state.workflow = normalizeWorkflow(JSON.parse(snapshot));
    state.selected = null;
    state.drag = null;
    state.viewportDrag = null;
    state.connectionDrag = null;
    state.targetStatusId = null;
    state.trashActive = false;
    state.suppressCanvasClick = false;
    persistAndRender();
  } catch (_error) {
    showToast("Unable to restore that change.", "error");
  }
}

function handleHistoryShortcuts(event) {
  if (!event.metaKey && !event.ctrlKey) {
    return;
  }
  if (isEditableTarget(event.target)) {
    return;
  }
  const key = String(event.key).toLowerCase();
  if (key === "z" && event.shiftKey) {
    event.preventDefault();
    redoWorkflow();
    return;
  }
  if (key === "z") {
    event.preventDefault();
    undoWorkflow();
    return;
  }
  if (key === "y") {
    event.preventDefault();
    redoWorkflow();
  }
}

function isEditableTarget(target) {
  return Boolean(target?.closest?.("input, textarea, select, [contenteditable='true']"));
}

function applyRoutePreset(routeMode) {
  const snapshot = snapshotWorkflow();
  const normalizedRoute = normalizeRouteMode(routeMode);
  state.workflow.defaultRoute = normalizedRoute;
  state.workflow.transitions.forEach((transition) => {
    transition.route = normalizedRoute;
  });
  commitHistorySnapshot(snapshot);
  persistAndRender();
  showToast(`${routeLabel(normalizedRoute)} applied to every line.`);
}

function schedulePersist() {
  window.clearTimeout(state.persistTimer);
  state.persistTimer = window.setTimeout(() => persist(), 180);
}

function handleCanvasClick(event) {
  if (state.suppressCanvasClick) {
    state.suppressCanvasClick = false;
    return;
  }
  const nodeAction = event.target.closest("[data-node-action]");
  if (nodeAction) {
    const statusId = nodeAction.dataset.nodeStatusId;
    if (nodeAction.dataset.nodeAction === "duplicate") {
      duplicateStatus(statusId);
      return;
    }
    if (nodeAction.dataset.nodeAction === "delete") {
      deleteStatus(statusId);
      return;
    }
  }
  if (event.target.closest("[data-connection-handle]")) {
    return;
  }
  const statusNode = event.target.closest("[data-status-id]");
  if (statusNode) {
    state.selected = { type: "status", id: statusNode.dataset.statusId };
    render();
    return;
  }

  const transition = event.target.closest("[data-transition-id]");
  if (transition) {
    state.selected = { type: "transition", id: transition.dataset.transitionId };
    render();
    return;
  }

  state.selected = null;
  render();
}

function handleCanvasDoubleClick(event) {
  if (event.target.closest("[data-status-id], [data-transition-id], [data-node-action], [data-connection-handle]")) {
    return;
  }
  const snapshot = snapshotWorkflow();
  const point = getCanvasPoint(event);
  const status = createStatus({
    name: generateUntitledStatusName(),
    category: "To Do",
    color: "#4C6E91",
    x: clamp(point.x - 90, 24, CANVAS_WIDTH - 194),
    y: clamp(point.y - 30, 24, CANVAS_HEIGHT - 90),
  });
  state.selected = { type: "status", id: status.id };
  commitHistorySnapshot(snapshot);
  persistAndRender();
  showToast(`${status.name} created on canvas.`);
}

function handleCanvasPointerDown(event) {
  if (event.button !== 0) {
    return;
  }
  if (event.target.closest("[data-node-action]")) {
    return;
  }
  const handle = event.target.closest("[data-connection-handle]");
  if (handle) {
    state.connectionDrag = {
      fromId: handle.dataset.connectionHandle,
      currentPoint: resolveAnchor(handle.dataset.connectionHandle),
    };
    scheduleCanvasFrame();
    event.preventDefault();
    event.stopPropagation();
    return;
  }

  const statusNode = event.target.closest("[data-status-id]");
  if (!statusNode) {
    if (event.target.closest("[data-transition-id]")) {
      return;
    }
    state.viewportDrag = {
      startClientX: event.clientX,
      startClientY: event.clientY,
      startScrollLeft: elements.canvasContainer.scrollLeft,
      startScrollTop: elements.canvasContainer.scrollTop,
      moved: false,
    };
    elements.canvasContainer.classList.add("panning");
    event.preventDefault();
    return;
  }
  const status = findStatus(statusNode.dataset.statusId);
  if (!status) {
    return;
  }
  const point = getCanvasPoint(event);
  state.drag = {
    id: status.id,
    offsetX: point.x - status.x,
    offsetY: point.y - status.y,
    snapshot: snapshotWorkflow(),
  };
  statusNode.setPointerCapture?.(event.pointerId);
  event.preventDefault();
}

function handleCanvasPointerMove(event) {
  if (state.connectionDrag) {
    state.connectionDrag.currentPoint = getCanvasPoint(event);
    state.targetStatusId = findStatusElementAtPoint(event.clientX, event.clientY, state.connectionDrag.fromId);
    scheduleCanvasFrame();
    return;
  }
  if (state.viewportDrag) {
    const deltaX = event.clientX - state.viewportDrag.startClientX;
    const deltaY = event.clientY - state.viewportDrag.startClientY;
    if (!state.viewportDrag.moved && Math.hypot(deltaX, deltaY) > 4) {
      state.viewportDrag.moved = true;
    }
    elements.canvasContainer.scrollLeft = state.viewportDrag.startScrollLeft - deltaX;
    elements.canvasContainer.scrollTop = state.viewportDrag.startScrollTop - deltaY;
    return;
  }
  if (!state.drag) {
    return;
  }
  const status = findStatus(state.drag.id);
  if (!status) {
    return;
  }
  const point = getCanvasPoint(event);
  const nodeWidth = Math.max(170, status.name.length * 12);
  status.x = clamp(point.x - state.drag.offsetX, 24, CANVAS_WIDTH - nodeWidth - 24);
  status.y = clamp(point.y - state.drag.offsetY, 24, CANVAS_HEIGHT - 90);
  state.trashActive = isPointOverTrash(event.clientX, event.clientY);

  const node = elements.canvasSurface.querySelector(`[data-status-id="${status.id}"]`);
  if (node) {
    node.style.left = `${status.x}px`;
    node.style.top = `${status.y}px`;
  }
  scheduleCanvasFrame();
}

function handleCanvasWheel(event) {
  if (!event.ctrlKey && !event.metaKey) {
    return;
  }
  event.preventDefault();
  const zoomFactor = Math.exp(-event.deltaY * 0.0026);
  applyCanvasZoom(state.canvasZoom * zoomFactor, event.clientX, event.clientY);
}

function handleCanvasGestureStart(event) {
  event.preventDefault();
  state.gestureZoomStart = state.canvasZoom;
}

function handleCanvasGestureChange(event) {
  event.preventDefault();
  const startZoom = state.gestureZoomStart || state.canvasZoom;
  applyCanvasZoom(startZoom * (event.scale || 1), event.clientX, event.clientY);
}

function handleCanvasGestureEnd(event) {
  event.preventDefault();
  state.gestureZoomStart = null;
}

function handleCanvasPointerUp(event) {
  if (state.connectionDrag) {
    const element = document.elementFromPoint(event.clientX, event.clientY);
    const targetNode = element?.closest("[data-status-id]");
    const fromId = state.connectionDrag.fromId;
    state.connectionDrag = null;
    state.targetStatusId = null;
    if (targetNode && targetNode.dataset.statusId !== fromId) {
      createSmartTransition(fromId, targetNode.dataset.statusId);
    }
    scheduleCanvasFrame();
    return;
  }
  if (state.viewportDrag) {
    const moved = state.viewportDrag.moved;
    state.viewportDrag = null;
    elements.canvasContainer.classList.remove("panning");
    if (moved) {
      state.suppressCanvasClick = true;
    }
    return;
  }
  if (!state.drag) {
    return;
  }
  if (isPointOverTrash(event.clientX, event.clientY)) {
    const draggedId = state.drag.id;
    state.drag = null;
    state.trashActive = false;
    deleteStatus(draggedId);
    return;
  }
  const snapshot = state.drag.snapshot;
  state.drag = null;
  state.trashActive = false;
  commitHistorySnapshot(snapshot);
  persist();
  renderCanvas();
}

function scheduleCanvasFrame() {
  if (state.canvasFrame) {
    return;
  }
  state.canvasFrame = window.requestAnimationFrame(() => {
    state.canvasFrame = 0;
    refreshCanvasSvg();
  });
}

function refreshCanvasSvg() {
  const currentSvg = elements.canvasSurface.querySelector("svg");
  if (!currentSvg) {
    renderCanvas();
    return;
  }
  currentSvg.outerHTML = buildSvgMarkup(state.workflow, state.selected);
  elements.canvasSurface.querySelectorAll("[data-status-id]").forEach((node) => {
    node.classList.toggle("targeted", node.dataset.statusId === state.targetStatusId);
  });
  elements.trashDock.classList.toggle("active", state.trashActive);
}

function syncCanvasScale() {
  const availableWidth = elements.canvasContainer.clientWidth;
  if (!availableWidth) {
    return;
  }
  const shouldScaleToFit = window.innerWidth <= 960;
  const fitScale = shouldScaleToFit ? Math.min(1, Math.max(0.54, (availableWidth - 16) / CANVAS_WIDTH)) : 1;
  state.canvasFitScale = fitScale;
  state.canvasScale = fitScale * state.canvasZoom;
  elements.canvasSurface.style.setProperty("--canvas-scale", String(state.canvasScale));
  elements.canvasSurface.style.setProperty("--canvas-width", `${CANVAS_WIDTH}px`);
  elements.canvasSurface.style.setProperty("--canvas-height", `${CANVAS_HEIGHT}px`);
}

function updateCanvasScalePill() {
  elements.canvasScalePill.textContent = `${Math.round(state.canvasZoom * 100)}% zoom`;
}

function applyCanvasZoom(nextZoom, clientX, clientY) {
  const zoom = clamp(nextZoom, MIN_CANVAS_ZOOM, MAX_CANVAS_ZOOM);
  if (Math.abs(zoom - state.canvasZoom) < 0.001) {
    return;
  }
  const containerRect = elements.canvasContainer.getBoundingClientRect();
  const focusX = clientX !== undefined ? clientX - containerRect.left : containerRect.width / 2;
  const focusY = clientY !== undefined ? clientY - containerRect.top : containerRect.height / 2;
  const worldX = (elements.canvasContainer.scrollLeft + focusX) / state.canvasScale;
  const worldY = (elements.canvasContainer.scrollTop + focusY) / state.canvasScale;

  state.canvasZoom = zoom;
  syncCanvasScale();
  updateCanvasScalePill();

  elements.canvasContainer.scrollLeft = worldX * state.canvasScale - focusX;
  elements.canvasContainer.scrollTop = worldY * state.canvasScale - focusY;
}

function fitWorkflowInView() {
  const bounds = getWorkflowBounds();
  if (!bounds) {
    return;
  }
  const availableWidth = Math.max(280, elements.canvasContainer.clientWidth - 36);
  const availableHeight = Math.max(240, elements.canvasContainer.clientHeight - 36);
  const padding = 180;
  const desiredScale = Math.min(
    1.12,
    (availableWidth - 24) / (bounds.width + padding * 2),
    (availableHeight - 24) / (bounds.height + padding * 2),
  );
  const desiredZoom = clamp(desiredScale / Math.max(state.canvasFitScale || 1, 0.001), MIN_CANVAS_ZOOM, MAX_CANVAS_ZOOM);
  state.canvasZoom = desiredZoom;
  syncCanvasScale();
  updateCanvasScalePill();

  const centerX = bounds.left + bounds.width / 2;
  const centerY = bounds.top + bounds.height / 2;
  elements.canvasContainer.scrollLeft = Math.max(0, centerX * state.canvasScale - elements.canvasContainer.clientWidth / 2);
  elements.canvasContainer.scrollTop = Math.max(0, centerY * state.canvasScale - elements.canvasContainer.clientHeight / 2);
}

function getWorkflowBounds() {
  if (!state.workflow.statuses.length) {
    return null;
  }
  const startBounds = getGlobalStartBounds();
  const allBounds = [startBounds, ...state.workflow.statuses.map((status) => getStatusBounds(status))];
  const left = Math.min(...allBounds.map((bounds) => bounds.left));
  const top = Math.min(...allBounds.map((bounds) => bounds.top));
  const right = Math.max(...allBounds.map((bounds) => bounds.right));
  const bottom = Math.max(...allBounds.map((bounds) => bounds.bottom));
  return {
    left,
    top,
    right,
    bottom,
    width: right - left,
    height: bottom - top,
  };
}

function buildSvgMarkup(workflow, selected, forExport = false) {
  const transitionSvg = workflow.transitions
    .map((transition) => buildTransitionSvg(workflow, transition, selected))
    .join("");
  const draftTransitionSvg = !forExport && state.connectionDrag ? buildDraftTransitionSvg(workflow, state.connectionDrag) : "";
  const nodeSvg = forExport
    ? workflow.statuses
        .map((status) => {
          const width = getNodeWidth(status.name);
          const height = 60;
          return `
            <g>
              <rect x="${status.x}" y="${status.y}" rx="8" ry="8" width="${width}" height="${height}" fill="${status.color}" />
              <text x="${status.x + width / 2}" y="${status.y + 34}" font-size="22" font-weight="900" fill="${getNodeTextColor(status.color)}" text-anchor="middle">${escapeHtml(status.name.toUpperCase())}</text>
            </g>
          `;
        })
        .join("")
    : "";
  const background = forExport ? `fill="#ffffff"` : `fill="transparent"`;
  return `
    <svg class="workflow-svg" viewBox="0 0 ${CANVAS_WIDTH} ${CANVAS_HEIGHT}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <marker id="flow-arrow" markerWidth="8" markerHeight="8" refX="6.3" refY="4" orient="auto">
          <path d="M 0 0 L 8 4 L 0 8 z" fill="#bcc5d0"></path>
        </marker>
      </defs>
      <rect x="0" y="0" width="${CANVAS_WIDTH}" height="${CANVAS_HEIGHT}" ${background} />
      ${forExport ? buildStartNodeSvg() : ""}
      ${transitionSvg}
      ${draftTransitionSvg}
      ${nodeSvg}
    </svg>
  `;
}

function buildStartNodeSvg() {
  return `
    <g>
      <circle cx="180" cy="56" r="26" fill="#1f2937" stroke="#ffffff" stroke-width="3"></circle>
      <text x="180" y="60" font-size="10" font-weight="900" fill="#ffffff" text-anchor="middle" letter-spacing="1.2">START</text>
    </g>
  `;
}

function renderStartNode() {
  return `
    <button class="workflow-start-node" type="button" title="Drag from START to create an entry transition">
      <span class="workflow-start-label">START</span>
      <span class="node-handle start-handle" data-connection-handle="any" title="Drag to a status to create a start transition"></span>
    </button>
  `;
}

function buildTransitionSvg(workflow, transition, selected) {
  const fromStatus = transition.from && transition.from !== "any" ? findStatus(transition.from) : null;
  const target = findStatus(transition.to);
  if (!target) {
    return "";
  }
  const route = buildSmartConnectorPath(workflow, transition, fromStatus ? getStatusBounds(fromStatus) : null, getStatusBounds(target));
  const routeMode = resolveVisualRouteMode(workflow, transition);
  const selectedTransition = isSelected("transition", transition.id);
  const selectedClass = selectedTransition ? "selected" : "";
  const denseClass = isDenseWorkflow(workflow) ? "dense" : "";
  const labelClass = `${selectedClass} ${denseClass}`.trim();
  const labelSvg = shouldRenderTransitionLabel(workflow, transition, selectedTransition)
    ? `<text class="transition-label ${labelClass}" x="${route.label.x}" y="${route.label.y}">${escapeHtml(transition.name)}</text>`
    : "";
  return `
    <g data-transition-id="${transition.id}">
      <path class="transition-path ${selectedClass} ${denseClass}" d="${renderPathFromPoints(route.points, routeMode)}" />
      ${labelSvg}
    </g>
  `;
}

function buildDraftTransitionSvg(workflow, connectionDrag) {
  const fromStatus = findStatus(connectionDrag.fromId);
  if (!fromStatus) {
    return "";
  }
  const route = buildDraftConnectorPath(getStatusBounds(fromStatus), connectionDrag.currentPoint);
  const routeMode = resolveVisualRouteMode(workflow, { route: workflow.defaultRoute, style: "primary" });
  return `
    <g>
      <path class="transition-path draft" d="${renderPathFromPoints(route.points, routeMode)}" />
    </g>
  `;
}

function resolveAnchor(fromId) {
  if (!fromId || fromId === "any") {
    return { x: 180, y: 84 };
  }
  const status = findStatus(fromId);
  if (!status) {
    return { x: 180, y: 84 };
  }
  const width = getNodeWidth(status.name);
  return { x: status.x + width / 2, y: status.y + 30 };
}

function getCanvasPoint(event) {
  return getCanvasPointFromClient(event.clientX, event.clientY);
}

function getCanvasPointFromClient(clientX, clientY) {
  const rect = elements.canvasSurface.getBoundingClientRect();
  return {
    x: (clientX - rect.left) / state.canvasScale,
    y: (clientY - rect.top) / state.canvasScale,
  };
}

function buildTransitionSelectOptions(selectedValue) {
  return [`<option value="any" ${selectedValue === "any" ? "selected" : ""}>Any status</option>`, ...state.workflow.statuses.map((status) => option(status.id, selectedValue, status.name))].join("");
}

function buildStatusOptions(selectedValue) {
  return state.workflow.statuses.map((status) => option(status.id, selectedValue, status.name)).join("");
}

function option(value, selectedValue, label = value) {
  return `<option value="${escapeAttribute(value)}" ${value === selectedValue ? "selected" : ""}>${escapeHtml(label)}</option>`;
}

function findStatus(statusId) {
  return state.workflow.statuses.find((status) => status.id === statusId);
}

function findTransition(transitionId) {
  return state.workflow.transitions.find((transition) => transition.id === transitionId);
}

function createStatus({ name, category, color, x, y }) {
  const position = x !== undefined && y !== undefined ? { x, y } : nextStatusPosition();
  const status = {
    id: slug(name) + "-" + Date.now(),
    name,
    category,
    color,
    x: position.x,
    y: position.y,
  };
  state.workflow.statuses.push(status);
  return status;
}

function createTransition({ name, from, to, style, route }) {
  const transition = {
    id: slug(`${name}-${from}-${to}`) + "-" + Date.now(),
    name,
    from,
    to,
    style,
    route: normalizeRouteMode(route || state.workflow.defaultRoute),
  };
  state.workflow.transitions.push(transition);
  return transition;
}

function createSmartTransition(fromId, toId) {
  const existing = state.workflow.transitions.find((transition) => transition.from === fromId && transition.to === toId);
  if (existing) {
    state.selected = { type: "transition", id: existing.id };
    render();
    showToast("That transition already exists.");
    return;
  }
  const snapshot = snapshotWorkflow();
  const label = suggestTransitionLabel(fromId, toId);
  const transition = createTransition({
    name: label,
    from: fromId,
    to: toId,
    style: suggestTransitionStyle(label, toId),
    route: state.workflow.defaultRoute,
  });
  state.selected = { type: "transition", id: transition.id };
  commitHistorySnapshot(snapshot);
  persistAndRender();
  showToast(`${label} created.`);
}

function handlePresetDragStart(event) {
  const preset = event.target.closest("[data-preset-status]");
  if (!preset) {
    return;
  }
  const payload = JSON.stringify({
    name: preset.dataset.presetStatus,
    category: preset.dataset.presetCategory,
    color: preset.dataset.presetColor,
  });
  event.dataTransfer.effectAllowed = "copy";
  event.dataTransfer.setData("application/x-flowforge-status", payload);
}

function handleCanvasDrop(event) {
  event.preventDefault();
  elements.canvasContainer.classList.remove("drag-active");
  const raw = event.dataTransfer.getData("application/x-flowforge-status");
  if (!raw) {
    return;
  }
  const snapshot = snapshotWorkflow();
  const preset = JSON.parse(raw);
  const point = getCanvasPointFromClient(event.clientX, event.clientY);
  const status = createStatus({
    ...preset,
    x: clamp(point.x - 90, 24, CANVAS_WIDTH - getNodeWidth(preset.name) - 24),
    y: clamp(point.y - 30, 24, CANVAS_HEIGHT - 90),
  });
  state.selected = { type: "status", id: status.id };
  commitHistorySnapshot(snapshot);
  persistAndRender();
  showToast(`${status.name} dropped onto the canvas.`);
}

function nextStatusPosition() {
  const index = state.workflow.statuses.length;
  return {
    x: 70 + (index % 3) * 280,
    y: 120 + Math.floor(index / 3) * 150,
  };
}

function renderNodeToolbar(status) {
  if (!isSelected("status", status.id)) {
    return "";
  }
  return `
    <span class="node-toolbar">
      <span class="node-tool" data-node-action="duplicate" data-node-status-id="${status.id}">Duplicate</span>
      <span class="node-tool" data-node-action="delete" data-node-status-id="${status.id}">Delete</span>
    </span>
  `;
}

function statusName(statusId) {
  return findStatus(statusId)?.name || "Unknown";
}

function readableFrom(fromId) {
  return fromId === "any" ? "Any status" : statusName(fromId);
}

function isPointOverTrash(clientX, clientY) {
  const rect = elements.trashDock.getBoundingClientRect();
  return clientX >= rect.left && clientX <= rect.right && clientY >= rect.top && clientY <= rect.bottom;
}

function findStatusElementAtPoint(clientX, clientY, excludeStatusId) {
  const element = document.elementFromPoint(clientX, clientY);
  const targetNode = element?.closest("[data-status-id]");
  if (!targetNode || targetNode.dataset.statusId === excludeStatusId) {
    return null;
  }
  return targetNode.dataset.statusId;
}

function autoLayoutStatuses() {
  const canonicalPositions = {
    New: { x: 36, y: 120 },
    "To Do": { x: 118, y: 120 },
    "Pending Approval": { x: 38, y: 272 },
    Rejected: { x: 94, y: 614 },
    "In Progress": { x: 314, y: 146 },
    "Awaiting Implementation": { x: 376, y: 248 },
    "Production Deployed": { x: 388, y: 334 },
    "For Acceptance Testing": { x: 380, y: 420 },
    "In Acceptance Testing": { x: 382, y: 520 },
    "Acceptance Testing Passed": { x: 392, y: 622 },
    "Issue Resolved": { x: 836, y: 138 },
    "Failed Acceptance Testing": { x: 744, y: 236 },
    "Production Issue Completed": { x: 846, y: 620 },
    Closed: { x: 1148, y: 622 },
    "On Hold": { x: 1142, y: 92 },
  };

  const allCanonical = state.workflow.statuses.every((status) => canonicalPositions[status.name]);
  if (allCanonical) {
    state.workflow.statuses.forEach((status) => {
      status.x = canonicalPositions[status.name].x;
      status.y = canonicalPositions[status.name].y;
    });
    return;
  }

  const columns = {
    "To Do": 110,
    "In Progress": 560,
    Done: 1010,
  };
  const grouped = {
    "To Do": [],
    "In Progress": [],
    Done: [],
  };
  state.workflow.statuses.forEach((status) => {
    grouped[status.category] = grouped[status.category] || [];
    grouped[status.category].push(status);
  });
  Object.entries(grouped).forEach(([category, statuses]) => {
    statuses.forEach((status, index) => {
      status.x = columns[category] ?? 110;
      status.y = 120 + index * 180;
    });
  });
}

// Spread nodes by flow depth so one click produces a calmer redesign.
function autoFormatStatuses() {
  if (state.workflow.statuses.length <= 1) {
    autoLayoutStatuses();
    return;
  }

  const layout = buildAutoFormatModel();
  const orderById = new Map();
  layout.orderedLevels.forEach((level) => {
    const group = layout.groupedStatuses.get(level) || [];
    group
      .sort((left, right) => compareAutoFormatStatus(left, right, layout))
      .forEach((status, index) => {
        orderById.set(status.id, index);
      });
  });

  for (let pass = 0; pass < 5; pass += 1) {
    runAutoFormatSweep(layout.orderedLevels, layout, orderById, "parents");
    runAutoFormatSweep([...layout.orderedLevels].reverse(), layout, orderById, "children");
  }

  const verticalTop = 154;
  const verticalBottom = CANVAS_HEIGHT - 154;
  const targetYById = new Map();
  layout.orderedLevels.forEach((level) => {
    const group = layout.groupedStatuses.get(level) || [];
    const seeds = getExpandedVerticalCenters(group.length, verticalTop, verticalBottom);
    group.forEach((status, index) => {
      targetYById.set(status.id, seeds[index]);
    });
  });

  for (let pass = 0; pass < 7; pass += 1) {
    const levelSequence = pass % 2 === 0 ? layout.orderedLevels : [...layout.orderedLevels].reverse();
    levelSequence.forEach((level) => {
      const group = layout.groupedStatuses.get(level) || [];
      if (!group.length) {
        return;
      }
      const arranged = [...group].sort((left, right) => {
        const leftTarget = getAutoFormatTargetY(left.id, targetYById, layout);
        const rightTarget = getAutoFormatTargetY(right.id, targetYById, layout);
        if (leftTarget !== rightTarget) {
          return leftTarget - rightTarget;
        }
        return compareAutoFormatStatus(left, right, layout);
      });
      const targetYs = arranged.map((status) => getAutoFormatTargetY(status.id, targetYById, layout));
      const placedYs = distributeTargetsWithinRange(targetYs, verticalTop, verticalBottom, 124);
      layout.groupedStatuses.set(level, arranged);
      arranged.forEach((status, index) => {
        orderById.set(status.id, index);
        targetYById.set(status.id, placedYs[index]);
      });
    });
  }

  const columnCenters = getDistributedCenters(layout.orderedLevels.length, 258, CANVAS_WIDTH - 258);
  layout.orderedLevels.forEach((level, columnIndex) => {
    const group = layout.groupedStatuses.get(level) || [];
    const columnCenter = columnCenters[columnIndex];
    group.forEach((status) => {
      const nodeWidth = getNodeWidth(status.name);
      status.x = clamp(columnCenter - nodeWidth / 2, 48, CANVAS_WIDTH - nodeWidth - 48);
      status.y = clamp((targetYById.get(status.id) ?? (CANVAS_HEIGHT / 2)) - 30, 112, CANVAS_HEIGHT - 102);
    });
  });
}

function buildAutoFormatModel() {
  const statusesById = new Map(state.workflow.statuses.map((status) => [status.id, status]));
  const incomingForward = new Map(state.workflow.statuses.map((status) => [status.id, []]));
  const outgoingForward = new Map(state.workflow.statuses.map((status) => [status.id, []]));
  const softNeighbors = new Map(state.workflow.statuses.map((status) => [status.id, []]));
  const globalTargets = new Set();

  const layoutTransitions = state.workflow.transitions.filter((transition) => {
    if (!statusesById.has(transition.to)) {
      return false;
    }
    return transition.from === "any" || statusesById.has(transition.from);
  });

  layoutTransitions.forEach((transition) => {
    if (transition.from === "any") {
      globalTargets.add(transition.to);
      return;
    }
    if (transition.style === "return") {
      softNeighbors.get(transition.from)?.push({ id: transition.to, weight: 0.42 });
      softNeighbors.get(transition.to)?.push({ id: transition.from, weight: 0.42 });
      return;
    }
    incomingForward.get(transition.to)?.push(transition);
    outgoingForward.get(transition.from)?.push(transition);
    softNeighbors.get(transition.from)?.push({ id: transition.to, weight: 0.18 });
    softNeighbors.get(transition.to)?.push({ id: transition.from, weight: 0.18 });
  });

  const rootIds = [
    ...layoutTransitions
      .filter((transition) => transition.from === "any")
      .sort((left, right) => compareAutoFormatStatus(statusesById.get(left.to), statusesById.get(right.to), { globalTargets }))
      .map((transition) => transition.to),
    ...state.workflow.statuses
      .filter((status) => (incomingForward.get(status.id)?.length ?? 0) === 0)
      .sort((left, right) => compareAutoFormatStatus(left, right, { globalTargets }))
      .map((status) => status.id),
  ];

  const uniqueRoots = [...new Set(rootIds)];
  if (!uniqueRoots.length && state.workflow.statuses[0]) {
    uniqueRoots.push(state.workflow.statuses[0].id);
  }

  const rawLevelById = new Map();
  const queue = uniqueRoots.map((id) => ({ id, level: 0 }));
  while (queue.length) {
    const current = queue.shift();
    if (!current || rawLevelById.has(current.id)) {
      continue;
    }
    rawLevelById.set(current.id, current.level);
    const nextTransitions = [...(outgoingForward.get(current.id) || [])].sort((left, right) => {
      const leftStatus = statusesById.get(left.to);
      const rightStatus = statusesById.get(right.to);
      return compareAutoFormatStatus(leftStatus, rightStatus, { globalTargets });
    });
    nextTransitions.forEach((transition) => {
      if (!rawLevelById.has(transition.to)) {
        queue.push({ id: transition.to, level: current.level + 1 });
      }
    });
  }

  const pendingIds = state.workflow.statuses.map((status) => status.id).filter((id) => !rawLevelById.has(id));
  let safety = 0;
  while (pendingIds.length && safety < state.workflow.statuses.length * 2) {
    let progressed = false;
    for (let index = pendingIds.length - 1; index >= 0; index -= 1) {
      const statusId = pendingIds[index];
      const parentLevels = (incomingForward.get(statusId) || [])
        .map((transition) => rawLevelById.get(transition.from))
        .filter((value) => Number.isFinite(value));
      const childLevels = (outgoingForward.get(statusId) || [])
        .map((transition) => rawLevelById.get(transition.to))
        .filter((value) => Number.isFinite(value));
      if (parentLevels.length) {
        rawLevelById.set(statusId, Math.max(...parentLevels) + 1);
        pendingIds.splice(index, 1);
        progressed = true;
        continue;
      }
      if (childLevels.length) {
        rawLevelById.set(statusId, Math.max(0, Math.min(...childLevels) - 1));
        pendingIds.splice(index, 1);
        progressed = true;
      }
    }
    if (!progressed) {
      break;
    }
    safety += 1;
  }

  let fallbackLevel = Math.max(0, ...rawLevelById.values(), 0);
  pendingIds
    .map((statusId) => statusesById.get(statusId))
    .filter(Boolean)
    .sort((left, right) => compareAutoFormatStatus(left, right, { globalTargets }))
    .forEach((status) => {
      fallbackLevel += 1;
      rawLevelById.set(status.id, fallbackLevel);
    });

  const minLevel = Math.min(...rawLevelById.values(), 0);
  const levelById = new Map([...rawLevelById.entries()].map(([statusId, level]) => [statusId, level - minLevel]));
  const orderedLevels = [...new Set(levelById.values())].sort((left, right) => left - right);
  const groupedStatuses = new Map(orderedLevels.map((level) => [level, []]));
  state.workflow.statuses.forEach((status) => {
    groupedStatuses.get(levelById.get(status.id))?.push(status);
  });

  return {
    statusesById,
    incomingForward,
    outgoingForward,
    softNeighbors,
    globalTargets,
    levelById,
    orderedLevels,
    groupedStatuses,
  };
}

function runAutoFormatSweep(levelSequence, layout, orderById, direction) {
  levelSequence.forEach((level) => {
    const group = layout.groupedStatuses.get(level) || [];
    if (group.length <= 1) {
      return;
    }
    const sorted = [...group].sort((left, right) => {
      const leftScore = getAutoFormatBarycenter(left.id, layout, orderById, direction);
      const rightScore = getAutoFormatBarycenter(right.id, layout, orderById, direction);
      if (leftScore !== rightScore) {
        return leftScore - rightScore;
      }
      return compareAutoFormatStatus(left, right, layout);
    });
    layout.groupedStatuses.set(level, sorted);
    sorted.forEach((status, index) => {
      orderById.set(status.id, index);
    });
  });
}

function getAutoFormatBarycenter(statusId, layout, orderById, direction) {
  const primary = direction === "parents" ? layout.incomingForward.get(statusId) || [] : layout.outgoingForward.get(statusId) || [];
  const secondary = direction === "parents" ? layout.outgoingForward.get(statusId) || [] : layout.incomingForward.get(statusId) || [];
  const weightedOrders = [];

  primary.forEach((transition) => {
    const neighborId = direction === "parents" ? transition.from : transition.to;
    if (orderById.has(neighborId)) {
      weightedOrders.push({ value: orderById.get(neighborId), weight: 1.4 });
    }
  });
  secondary.forEach((transition) => {
    const neighborId = direction === "parents" ? transition.to : transition.from;
    if (orderById.has(neighborId)) {
      weightedOrders.push({ value: orderById.get(neighborId), weight: 0.62 });
    }
  });
  (layout.softNeighbors.get(statusId) || []).forEach((neighbor) => {
    if (orderById.has(neighbor.id)) {
      weightedOrders.push({ value: orderById.get(neighbor.id), weight: neighbor.weight || 0.3 });
    }
  });

  if (!weightedOrders.length) {
    return orderById.get(statusId) ?? 0;
  }

  return weightedOrders.reduce((total, entry) => total + entry.value * entry.weight, 0) /
    weightedOrders.reduce((total, entry) => total + entry.weight, 0);
}

function compareAutoFormatStatus(left, right, layout) {
  if (!left || !right) {
    return 0;
  }
  const leftPriority = getAutoFormatStatusPriority(left, layout);
  const rightPriority = getAutoFormatStatusPriority(right, layout);
  if (leftPriority !== rightPriority) {
    return leftPriority - rightPriority;
  }
  if (left.y !== right.y) {
    return left.y - right.y;
  }
  if (left.x !== right.x) {
    return left.x - right.x;
  }
  return left.name.localeCompare(right.name);
}

function getAutoFormatStatusPriority(status, layout) {
  const categoryPriority = {
    "To Do": 0,
    "In Progress": 1,
    Done: 2,
  };
  const globalPriority = layout?.globalTargets?.has(status.id) ? -4 : 0;
  const parentPriority = (layout?.incomingForward?.get(status.id)?.length ?? 0) === 0 ? -1 : 0;
  const childPriority = (layout?.outgoingForward?.get(status.id)?.length ?? 0) === 0 ? 1 : 0;
  return globalPriority + parentPriority + childPriority + (categoryPriority[status.category] ?? 1);
}

function getExpandedVerticalCenters(count, top, bottom) {
  if (count <= 0) {
    return [];
  }
  if (count === 1) {
    return [(top + bottom) / 2];
  }
  const available = bottom - top;
  const desiredSpread = Math.min(available, Math.max(available * 0.72, (count - 1) * 164));
  const start = top + (available - desiredSpread) / 2;
  const step = desiredSpread / (count - 1);
  return Array.from({ length: count }, (_value, index) => start + step * index);
}

function getAutoFormatTargetY(statusId, targetYById, layout) {
  const fallback = targetYById.get(statusId) ?? CANVAS_HEIGHT / 2;
  const weightedTargets = [];
  const topLane = 134;
  const bottomLane = CANVAS_HEIGHT - 150;

  if (layout.globalTargets.has(statusId)) {
    weightedTargets.push({ value: topLane, weight: 1.45 });
  }

  (layout.incomingForward.get(statusId) || []).forEach((transition) => {
    const value = targetYById.get(transition.from);
    if (Number.isFinite(value)) {
      weightedTargets.push({ value, weight: 1.45 });
    }
  });
  (layout.outgoingForward.get(statusId) || []).forEach((transition) => {
    const value = targetYById.get(transition.to);
    if (Number.isFinite(value)) {
      weightedTargets.push({ value, weight: 1.2 });
    }
  });
  (layout.softNeighbors.get(statusId) || []).forEach((neighbor) => {
    const value = targetYById.get(neighbor.id);
    if (Number.isFinite(value)) {
      weightedTargets.push({ value, weight: neighbor.weight || 0.3 });
    }
  });

  const categoryAnchors = {
    "To Do": topLane + (bottomLane - topLane) * 0.24,
    "In Progress": topLane + (bottomLane - topLane) * 0.5,
    Done: topLane + (bottomLane - topLane) * 0.74,
  };
  const status = layout.statusesById.get(statusId);
  if (status) {
    weightedTargets.push({ value: categoryAnchors[status.category] ?? fallback, weight: 0.22 });
  }

  if (!weightedTargets.length) {
    return fallback;
  }

  const weightedAverage = weightedTargets.reduce((total, entry) => total + entry.value * entry.weight, 0) /
    weightedTargets.reduce((total, entry) => total + entry.weight, 0);
  return clamp(weightedAverage * 0.78 + fallback * 0.22, topLane, bottomLane);
}

function distributeTargetsWithinRange(targets, top, bottom, minimumGap) {
  if (!targets.length) {
    return [];
  }
  if (targets.length === 1) {
    return [clamp(targets[0], top, bottom)];
  }
  const available = bottom - top;
  const gap = Math.min(minimumGap, available / (targets.length - 1));
  const placed = new Array(targets.length);
  placed[0] = Math.max(top, targets[0]);
  for (let index = 1; index < targets.length; index += 1) {
    placed[index] = Math.max(targets[index], placed[index - 1] + gap);
  }

  const overflow = placed[placed.length - 1] - bottom;
  if (overflow > 0) {
    for (let index = 0; index < placed.length; index += 1) {
      placed[index] -= overflow;
    }
  }

  for (let index = placed.length - 2; index >= 0; index -= 1) {
    placed[index] = Math.min(placed[index], placed[index + 1] - gap);
  }

  const underflow = top - placed[0];
  if (underflow > 0) {
    for (let index = 0; index < placed.length; index += 1) {
      placed[index] += underflow;
    }
  }

  return placed.map((value) => clamp(value, top, bottom));
}

function arrangeLines() {
  state.workflow.transitions = [...state.workflow.transitions].sort(compareTransitionsForReadability);
}

function getStatusFormatPriority(status, level, levelById, statusesById, relatedTransitions, categoryBias) {
  const neighborScores = (relatedTransitions.get(status.id) || [])
    .map((transition) => {
      if (transition.from === "any" && transition.to === status.id) {
        return { value: 28, weight: 1.35 };
      }
      const neighborId = transition.from === status.id ? transition.to : transition.from;
      const neighbor = statusesById.get(neighborId);
      if (!neighbor) {
        return null;
      }
      const neighborLevel = levelById.get(neighborId);
      if (neighborLevel === undefined) {
        return { value: neighbor.y, weight: 0.7 };
      }
      const levelDistance = Math.abs(neighborLevel - level);
      const weight = levelDistance <= 1 ? 1 : 0.45;
      return { value: neighbor.y, weight };
    })
    .filter((value) => value !== null);

  const averageNeighborY = neighborScores.length
    ? neighborScores.reduce((total, entry) => total + entry.value * entry.weight, 0) /
      neighborScores.reduce((total, entry) => total + entry.weight, 0)
    : status.y;

  return averageNeighborY + (categoryBias[status.category] ?? 0);
}

function getColumnCenters(columnWidths, leftPad, rightPad) {
  if (columnWidths.length <= 1) {
    return [CANVAS_WIDTH / 2];
  }
  const widthBudget = CANVAS_WIDTH - leftPad - rightPad;
  const totalWidth = columnWidths.reduce((total, width) => total + width, 0);
  let gap = (widthBudget - totalWidth) / (columnWidths.length - 1);
  if (gap < 52) {
    return getDistributedCenters(columnWidths.length, leftPad + 72, CANVAS_WIDTH - rightPad - 72);
  }
  gap = Math.min(180, gap);
  const usedWidth = totalWidth + gap * (columnWidths.length - 1);
  let cursor = leftPad + Math.max(0, (widthBudget - usedWidth) / 2);
  return columnWidths.map((width) => {
    const center = cursor + width / 2;
    cursor += width + gap;
    return center;
  });
}

function getVerticalCenters(count, top, bottom) {
  if (count <= 0) {
    return [];
  }
  if (count === 1) {
    return [(top + bottom) / 2];
  }
  const available = bottom - top;
  const desiredSpread = Math.min(available, Math.max(220, (count - 1) * 138));
  const start = top + (available - desiredSpread) / 2;
  const step = desiredSpread / (count - 1);
  return Array.from({ length: count }, (_value, index) => start + step * index);
}

function getDistributedCenters(count, start, end) {
  if (count <= 0) {
    return [];
  }
  if (count === 1) {
    return [(start + end) / 2];
  }
  const step = (end - start) / (count - 1);
  return Array.from({ length: count }, (_value, index) => start + step * index);
}

function compareTransitionsForReadability(left, right) {
  if (left.from !== right.from) {
    return String(left.from).localeCompare(String(right.from));
  }
  const source = getTransitionSourceCenter(left.from);
  const leftTarget = findStatus(left.to);
  const rightTarget = findStatus(right.to);
  if (!leftTarget || !rightTarget) {
    return String(left.to).localeCompare(String(right.to));
  }
  const leftTargetBounds = getStatusBounds(leftTarget);
  const rightTargetBounds = getStatusBounds(rightTarget);
  const leftAngle = Math.atan2(leftTargetBounds.centerY - source.y, leftTargetBounds.centerX - source.x);
  const rightAngle = Math.atan2(rightTargetBounds.centerY - source.y, rightTargetBounds.centerX - source.x);
  if (leftAngle !== rightAngle) {
    return leftAngle - rightAngle;
  }
  const leftDistance = Math.hypot(leftTargetBounds.centerX - source.x, leftTargetBounds.centerY - source.y);
  const rightDistance = Math.hypot(rightTargetBounds.centerX - source.x, rightTargetBounds.centerY - source.y);
  if (leftDistance !== rightDistance) {
    return leftDistance - rightDistance;
  }
  return left.name.localeCompare(right.name);
}

function getTransitionSourceCenter(fromId) {
  if (!fromId || fromId === "any") {
    return { x: 180, y: 56 };
  }
  const status = findStatus(fromId);
  if (!status) {
    return { x: 180, y: 56 };
  }
  const bounds = getStatusBounds(status);
  return { x: bounds.centerX, y: bounds.centerY };
}

function buildTransitionSuggestions(transition) {
  const labels = [
    suggestTransitionLabel(transition.from, transition.to),
    "Start Progress",
    "Resolve Issue",
    "Close Issue",
    "Reopen Issue",
    "Stop Progress",
    `Transition to ${statusName(transition.to)}`,
  ];
  return [...new Set(labels.filter(Boolean))].slice(0, 6);
}

function suggestTransitionLabel(fromId, toId) {
  const fromName = readableFrom(fromId);
  const toName = statusName(toId);
  if (toName === "In Progress") {
    return "Start Progress";
  }
  if (toName === "Resolved") {
    return "Resolve Issue";
  }
  if (toName === "Closed") {
    return "Close Issue";
  }
  if (toName === "Reopened") {
    return "Reopen Issue";
  }
  if (fromName === "In Progress" && toName === "Open") {
    return "Stop Progress";
  }
  return `Transition to ${toName}`;
}

function suggestTransitionStyle(label, toId) {
  const toName = statusName(toId);
  if (label === "Stop Progress" || label === "Reopen Issue") {
    return "return";
  }
  if (toName === "Closed") {
    return "closing";
  }
  if (toName === "Resolved") {
    return "primary";
  }
  return "primary";
}

function buildCurvePath(fromAnchor, targetPoint, dx) {
  return `M ${fromAnchor.x} ${fromAnchor.y} C ${fromAnchor.x + dx / 2} ${fromAnchor.y}, ${targetPoint.x - dx / 2} ${targetPoint.y}, ${targetPoint.x} ${targetPoint.y}`;
}

function getNodeWidth(name) {
  return Math.max(170, String(name).length * 12);
}

function getStatusBounds(status) {
  const width = getNodeWidth(status.name);
  const height = 60;
  return {
    id: status.id,
    left: status.x,
    right: status.x + width,
    top: status.y,
    bottom: status.y + height,
    centerX: status.x + width / 2,
    centerY: status.y + height / 2,
    width,
    height,
  };
}

function getGlobalStartBounds() {
  return {
    id: "__global__",
    left: 152,
    right: 208,
    top: 28,
    bottom: 84,
    centerX: 180,
    centerY: 56,
    width: 56,
    height: 56,
  };
}

function buildSmartConnectorPath(workflow, transition, fromBounds, toBounds) {
  const sourceBounds = fromBounds || getGlobalStartBounds();
  const sourceSpread = getTransitionSourceSpread(workflow, transition);
  const targetSpread = getTransitionTargetSpread(workflow, transition);
  const candidates = buildRouteCandidates(sourceBounds, toBounds, transition, sourceSpread, targetSpread);
  const bestCandidate = candidates
    .map((candidate) => ({
      ...candidate,
      score: scoreRouteCandidate(candidate, workflow, transition, sourceBounds.id, toBounds.id),
    }))
    .sort((left, right) => left.score - right.score)[0];
  const points = bestCandidate?.points || [getAnchorPoint(sourceBounds, "right", sourceSpread), getAnchorPoint(toBounds, "left", targetSpread)];
  return {
    points,
    label: getLabelPoint(points),
  };
}

function buildDraftConnectorPath(fromBounds, targetPoint) {
  const pseudoBounds = {
    left: targetPoint.x,
    right: targetPoint.x,
    top: targetPoint.y,
    bottom: targetPoint.y,
    centerX: targetPoint.x,
    centerY: targetPoint.y,
    width: 0,
    height: 0,
  };
  const sides = chooseConnectorSides(fromBounds, pseudoBounds);
  const start = getAnchorPoint(fromBounds, sides.from, 0);
  const points = buildOrthogonalPoints(start, targetPoint, sides.orientation, 0, true);
  return {
    points,
  };
}

function buildRouteCandidates(sourceBounds, toBounds, transition, sourceSpread, targetSpread) {
  const primary = chooseConnectorSides(sourceBounds, toBounds);
  const laneDepth = 48 + Math.max(Math.abs(sourceSpread), Math.abs(targetSpread)) * 3;
  const candidates = [
    buildDirectRouteCandidate(sourceBounds, toBounds, primary, sourceSpread, targetSpread),
  ];

  if (primary.orientation === "horizontal") {
    const topLane = clamp(Math.min(sourceBounds.top, toBounds.top) - laneDepth, 20, CANVAS_HEIGHT - 20);
    const bottomLane = clamp(Math.max(sourceBounds.bottom, toBounds.bottom) + laneDepth, 20, CANVAS_HEIGHT - 20);
    candidates.push(buildLaneRouteCandidate(sourceBounds, toBounds, primary.from, primary.to, "horizontal", topLane, sourceSpread, targetSpread, "outer-top"));
    candidates.push(buildLaneRouteCandidate(sourceBounds, toBounds, primary.from, primary.to, "horizontal", bottomLane, sourceSpread, targetSpread, "outer-bottom"));
    candidates.push(buildLaneRouteCandidate(sourceBounds, toBounds, "top", "top", "horizontal", topLane, sourceSpread, targetSpread, "top-fan"));
    candidates.push(buildLaneRouteCandidate(sourceBounds, toBounds, "bottom", "bottom", "horizontal", bottomLane, sourceSpread, targetSpread, "bottom-fan"));
  } else {
    const leftLane = clamp(Math.min(sourceBounds.left, toBounds.left) - laneDepth, 20, CANVAS_WIDTH - 20);
    const rightLane = clamp(Math.max(sourceBounds.right, toBounds.right) + laneDepth, 20, CANVAS_WIDTH - 20);
    candidates.push(buildLaneRouteCandidate(sourceBounds, toBounds, primary.from, primary.to, "vertical", leftLane, sourceSpread, targetSpread, "outer-left"));
    candidates.push(buildLaneRouteCandidate(sourceBounds, toBounds, primary.from, primary.to, "vertical", rightLane, sourceSpread, targetSpread, "outer-right"));
    candidates.push(buildLaneRouteCandidate(sourceBounds, toBounds, "left", "left", "vertical", leftLane, sourceSpread, targetSpread, "left-fan"));
    candidates.push(buildLaneRouteCandidate(sourceBounds, toBounds, "right", "right", "vertical", rightLane, sourceSpread, targetSpread, "right-fan"));
  }

  if (transition.style === "return") {
    const topLane = clamp(Math.min(sourceBounds.top, toBounds.top) - laneDepth - 28, 20, CANVAS_HEIGHT - 20);
    const bottomLane = clamp(Math.max(sourceBounds.bottom, toBounds.bottom) + laneDepth + 28, 20, CANVAS_HEIGHT - 20);
    candidates.push(buildLaneRouteCandidate(sourceBounds, toBounds, "top", "top", "horizontal", topLane, sourceSpread, targetSpread, "return-top"));
    candidates.push(buildLaneRouteCandidate(sourceBounds, toBounds, "bottom", "bottom", "horizontal", bottomLane, sourceSpread, targetSpread, "return-bottom"));
  }

  if (transition.style === "closing") {
    const bottomLane = clamp(Math.max(sourceBounds.bottom, toBounds.bottom) + laneDepth + 16, 20, CANVAS_HEIGHT - 20);
    candidates.push(buildLaneRouteCandidate(sourceBounds, toBounds, "bottom", "top", "horizontal", bottomLane, sourceSpread, targetSpread, "closing-lane"));
  }

  if (transition.style === "global") {
    const topLane = clamp(Math.min(sourceBounds.top, toBounds.top) - 38, 20, CANVAS_HEIGHT - 20);
    const dropLane = clamp(toBounds.centerX + targetSpread, 20, CANVAS_WIDTH - 20);
    candidates.push(buildLaneRouteCandidate(sourceBounds, toBounds, "bottom", "top", "vertical", dropLane, sourceSpread, targetSpread, "global-drop"));
    candidates.push(buildLaneRouteCandidate(sourceBounds, toBounds, "bottom", "top", "horizontal", topLane, sourceSpread, targetSpread, "global-top"));
  }

  return candidates.filter((candidate) => candidate.points.length >= 2);
}

function buildDirectRouteCandidate(sourceBounds, toBounds, sides, sourceSpread, targetSpread) {
  const start = getAnchorPoint(sourceBounds, sides.from, sourceSpread);
  const end = getAnchorPoint(toBounds, sides.to, targetSpread);
  return {
    kind: "direct",
    points: buildOrthogonalPoints(start, end, sides.orientation, sourceSpread - targetSpread),
  };
}

function buildLaneRouteCandidate(sourceBounds, toBounds, fromSide, toSide, axis, laneCoord, sourceSpread, targetSpread, kind) {
  const start = getAnchorPoint(sourceBounds, fromSide, sourceSpread);
  const end = getAnchorPoint(toBounds, toSide, targetSpread);
  return {
    kind,
    points: buildOrthogonalLanePoints(start, end, fromSide, toSide, axis, laneCoord),
  };
}

function buildOrthogonalLanePoints(start, end, fromSide, toSide, axis, laneCoord) {
  const exit = movePoint(start, fromSide, 34);
  const entry = movePoint(end, toSide, 34);
  const points = [start, exit];
  if (axis === "horizontal") {
    points.push({ x: exit.x, y: laneCoord }, { x: entry.x, y: laneCoord });
  } else {
    points.push({ x: laneCoord, y: exit.y }, { x: laneCoord, y: entry.y });
  }
  points.push(entry, end);
  return compactPoints(points);
}

function movePoint(point, side, distance) {
  if (side === "left") {
    return { x: point.x - distance, y: point.y };
  }
  if (side === "right") {
    return { x: point.x + distance, y: point.y };
  }
  if (side === "top") {
    return { x: point.x, y: point.y - distance };
  }
  return { x: point.x, y: point.y + distance };
}

function scoreRouteCandidate(candidate, workflow, transition, sourceId, targetId) {
  const collisionPenalty = getRouteCollisionPenalty(candidate.points, workflow, sourceId, targetId);
  const routeLength = getRouteLength(candidate.points);
  const bendPenalty = Math.max(0, candidate.points.length - 2) * 18;
  const overflowPenalty = getBoundaryOverflowPenalty(candidate.points) * 22;
  const stylePenalty = getRouteStylePenalty(candidate.kind, transition.style);
  return collisionPenalty + routeLength + bendPenalty + overflowPenalty + stylePenalty;
}

function getRouteCollisionPenalty(points, workflow, sourceId, targetId) {
  const obstacleBounds = workflow.statuses
    .map((status) => getStatusBounds(status))
    .filter((bounds) => bounds.id !== sourceId && bounds.id !== targetId)
    .map((bounds) => inflateBounds(bounds, 18));

  let collisions = 0;
  for (let index = 0; index < points.length - 1; index += 1) {
    const current = points[index];
    const next = points[index + 1];
    collisions += obstacleBounds.filter((bounds) => segmentIntersectsRect(current, next, bounds)).length;
  }
  return collisions * 2800;
}

function inflateBounds(bounds, padding) {
  return {
    left: bounds.left - padding,
    right: bounds.right + padding,
    top: bounds.top - padding,
    bottom: bounds.bottom + padding,
  };
}

function segmentIntersectsRect(start, end, rect) {
  const minX = Math.min(start.x, end.x);
  const maxX = Math.max(start.x, end.x);
  const minY = Math.min(start.y, end.y);
  const maxY = Math.max(start.y, end.y);

  if (start.x === end.x) {
    return start.x >= rect.left && start.x <= rect.right && maxY >= rect.top && minY <= rect.bottom;
  }
  if (start.y === end.y) {
    return start.y >= rect.top && start.y <= rect.bottom && maxX >= rect.left && minX <= rect.right;
  }
  return false;
}

function getRouteLength(points) {
  return points.slice(1).reduce((total, point, index) => {
    const previous = points[index];
    return total + Math.abs(point.x - previous.x) + Math.abs(point.y - previous.y);
  }, 0);
}

function getBoundaryOverflowPenalty(points) {
  return points.reduce((total, point) => {
    const overflowX = Math.max(0, 18 - point.x) + Math.max(0, point.x - (CANVAS_WIDTH - 18));
    const overflowY = Math.max(0, 18 - point.y) + Math.max(0, point.y - (CANVAS_HEIGHT - 18));
    return total + overflowX + overflowY;
  }, 0);
}

function getRouteStylePenalty(kind, style) {
  if (style === "return") {
    return kind.includes("return") || kind.includes("outer") ? 0 : 90;
  }
  if (style === "closing") {
    return kind === "closing-lane" || kind === "outer-bottom" ? 0 : 48;
  }
  if (style === "global") {
    return kind.startsWith("global") || kind === "direct" ? 0 : 54;
  }
  return kind === "direct" ? 0 : 24;
}

function chooseConnectorSides(fromBounds, toBounds) {
  const dx = toBounds.centerX - fromBounds.centerX;
  const dy = toBounds.centerY - fromBounds.centerY;
  if (Math.abs(dx) >= Math.abs(dy) * 0.9) {
    return dx >= 0
      ? { from: "right", to: "left", orientation: "horizontal" }
      : { from: "left", to: "right", orientation: "horizontal" };
  }
  return dy >= 0
    ? { from: "bottom", to: "top", orientation: "vertical" }
    : { from: "top", to: "bottom", orientation: "vertical" };
}

function getAnchorPoint(bounds, side, spread = 0) {
  if (side === "left") {
    return { x: bounds.left - 14, y: bounds.centerY + spread };
  }
  if (side === "right") {
    return { x: bounds.right + 14, y: bounds.centerY + spread };
  }
  if (side === "top") {
    return { x: bounds.centerX + spread, y: bounds.top - 14 };
  }
  return { x: bounds.centerX + spread, y: bounds.bottom + 14 };
}

function buildOrthogonalPoints(start, end, orientation, spread = 0, isDraft = false) {
  const points = [start];
  if (orientation === "horizontal") {
    const escape = start.x <= end.x ? 34 : -34;
    const exit = { x: start.x + escape, y: start.y };
    const entryX = isDraft ? end.x : end.x - escape;
    const midX = Math.round((exit.x + entryX) / 2 + spread * 0.5);
    points.push(exit, { x: midX, y: start.y }, { x: midX, y: end.y });
    if (!isDraft) {
      points.push({ x: entryX, y: end.y });
    }
  } else {
    const escape = start.y <= end.y ? 34 : -34;
    const exit = { x: start.x, y: start.y + escape };
    const entryY = isDraft ? end.y : end.y - escape;
    const midY = Math.round((exit.y + entryY) / 2 + spread * 0.5);
    points.push(exit, { x: start.x, y: midY }, { x: end.x, y: midY });
    if (!isDraft) {
      points.push({ x: end.x, y: entryY });
    }
  }
  points.push(end);
  return compactPoints(points);
}

function compactPoints(points) {
  const compacted = [];
  points.forEach((point) => {
    const last = compacted[compacted.length - 1];
    if (!last || last.x !== point.x || last.y !== point.y) {
      compacted.push(point);
    }
  });
  return compacted.filter((point, index) => {
    if (index === 0 || index === compacted.length - 1) {
      return true;
    }
    const prev = compacted[index - 1];
    const next = compacted[index + 1];
    const sameX = prev.x === point.x && point.x === next.x;
    const sameY = prev.y === point.y && point.y === next.y;
    return !(sameX || sameY);
  });
}

function pointsToPath(points) {
  return points
    .map((point, index) => `${index === 0 ? "M" : "L"} ${Math.round(point.x)} ${Math.round(point.y)}`)
    .join(" ");
}

function renderPathFromPoints(points, routeMode) {
  if (routeMode === "zigzag") {
    return pointsToZigZagPath(points);
  }
  if (routeMode === "smooth") {
    return pointsToRoundedPath(points);
  }
  if (routeMode === "curved") {
    return pointsToCurvedPath(points);
  }
  if (routeMode === "metro") {
    return pointsToPath(points);
  }
  return pointsToRoundedPath(points);
}

function pointsToRoundedPath(points, radius = 20) {
  if (points.length <= 2) {
    return pointsToPath(points);
  }
  let path = `M ${Math.round(points[0].x)} ${Math.round(points[0].y)}`;
  for (let index = 1; index < points.length - 1; index += 1) {
    const previous = points[index - 1];
    const current = points[index];
    const next = points[index + 1];
    const previousLength = distanceBetween(previous, current);
    const nextLength = distanceBetween(current, next);
    const cornerRadius = Math.min(radius, previousLength / 2, nextLength / 2);
    if (!cornerRadius) {
      path += ` L ${Math.round(current.x)} ${Math.round(current.y)}`;
      continue;
    }
    const before = moveToward(current, previous, cornerRadius);
    const after = moveToward(current, next, cornerRadius);
    path += ` L ${Math.round(before.x)} ${Math.round(before.y)}`;
    path += ` Q ${Math.round(current.x)} ${Math.round(current.y)} ${Math.round(after.x)} ${Math.round(after.y)}`;
  }
  const last = points[points.length - 1];
  path += ` L ${Math.round(last.x)} ${Math.round(last.y)}`;
  return path;
}

function pointsToCurvedPath(points) {
  if (points.length <= 2) {
    return pointsToPath(points);
  }
  let path = `M ${Math.round(points[0].x)} ${Math.round(points[0].y)}`;
  for (let index = 0; index < points.length - 1; index += 1) {
    const p0 = points[index - 1] || points[index];
    const p1 = points[index];
    const p2 = points[index + 1];
    const p3 = points[index + 2] || p2;
    const controlOne = {
      x: p1.x + (p2.x - p0.x) / 6,
      y: p1.y + (p2.y - p0.y) / 6,
    };
    const controlTwo = {
      x: p2.x - (p3.x - p1.x) / 6,
      y: p2.y - (p3.y - p1.y) / 6,
    };
    path += ` C ${Math.round(controlOne.x)} ${Math.round(controlOne.y)} ${Math.round(controlTwo.x)} ${Math.round(controlTwo.y)} ${Math.round(p2.x)} ${Math.round(p2.y)}`;
  }
  return path;
}

function pointsToZigZagPath(points) {
  const expanded = [points[0]];
  for (let index = 1; index < points.length; index += 1) {
    expanded.push(...expandSegmentAsZigZag(points[index - 1], points[index]));
  }
  return pointsToPath(compactPoints(expanded));
}

function expandSegmentAsZigZag(start, end) {
  if (start.x !== end.x && start.y !== end.y) {
    return [end];
  }
  const horizontal = start.y === end.y;
  const length = horizontal ? Math.abs(end.x - start.x) : Math.abs(end.y - start.y);
  if (length < 56) {
    return [end];
  }
  const steps = Math.max(2, Math.floor(length / 46));
  const direction = horizontal ? Math.sign(end.x - start.x) : Math.sign(end.y - start.y);
  const amplitude = Math.min(14, Math.max(8, length / 10));
  const result = [];
  for (let index = 1; index < steps; index += 1) {
    const distance = (length * index) / steps;
    const offset = index % 2 === 0 ? -amplitude : amplitude;
    if (horizontal) {
      result.push({ x: start.x + direction * distance, y: start.y + offset });
    } else {
      result.push({ x: start.x + offset, y: start.y + direction * distance });
    }
  }
  result.push(end);
  return result;
}

function distanceBetween(left, right) {
  return Math.hypot(right.x - left.x, right.y - left.y);
}

function moveToward(from, to, distance) {
  const total = distanceBetween(from, to) || 1;
  const ratio = distance / total;
  return {
    x: from.x + (to.x - from.x) * ratio,
    y: from.y + (to.y - from.y) * ratio,
  };
}

function midpoint(left, right) {
  return {
    x: (left.x + right.x) / 2,
    y: (left.y + right.y) / 2,
  };
}

function resolveVisualRouteMode(workflow, transition) {
  const requested = normalizeRouteMode(transition.route || workflow.defaultRoute);
  if (requested !== "auto") {
    return requested;
  }
  if (isDenseWorkflow(workflow)) {
    return transition.style === "closing" ? "curved" : "smooth";
  }
  if (transition.style === "return" || transition.style === "global") {
    return "zigzag";
  }
  if (transition.style === "closing") {
    return "curved";
  }
  return "smooth";
}

function getLabelPoint(points) {
  let bestSegment = {
    length: 0,
    x: points[0].x,
    y: clamp(points[0].y - 12, 26, CANVAS_HEIGHT - 18),
  };
  for (let index = 0; index < points.length - 1; index += 1) {
    const current = points[index];
    const next = points[index + 1];
    const length = Math.abs(next.x - current.x) + Math.abs(next.y - current.y);
    if (length >= bestSegment.length) {
      const horizontal = current.y === next.y;
      bestSegment = {
        length,
        x: (current.x + next.x) / 2,
        y: clamp(horizontal ? current.y - 12 : (current.y + next.y) / 2 - 12, 26, CANVAS_HEIGHT - 18),
      };
    }
  }
  return bestSegment;
}

function getTransitionSourceSpread(workflow, transition) {
  const siblings = workflow.transitions
    .filter((candidate) => candidate.from === transition.from)
    .sort(compareTransitionsForReadability);
  return getSiblingSpread(siblings, transition.id);
}

function getTransitionTargetSpread(workflow, transition) {
  const siblings = workflow.transitions
    .filter((candidate) => candidate.to === transition.to)
    .sort(compareIncomingTransitionsForReadability);
  return getSiblingSpread(siblings, transition.id);
}

function getSiblingSpread(siblings, transitionId) {
  if (siblings.length <= 1) {
    return 0;
  }
  const index = siblings.findIndex((candidate) => candidate.id === transitionId);
  return (index - (siblings.length - 1) / 2) * 16;
}

function compareIncomingTransitionsForReadability(left, right) {
  if (left.to !== right.to) {
    return String(left.to).localeCompare(String(right.to));
  }
  const target = getTransitionTargetCenter(left.to);
  const leftSource = getTransitionSourceCenter(left.from);
  const rightSource = getTransitionSourceCenter(right.from);
  const leftAngle = Math.atan2(leftSource.y - target.y, leftSource.x - target.x);
  const rightAngle = Math.atan2(rightSource.y - target.y, rightSource.x - target.x);
  if (leftAngle !== rightAngle) {
    return leftAngle - rightAngle;
  }
  return left.name.localeCompare(right.name);
}

function getTransitionTargetCenter(toId) {
  const status = findStatus(toId);
  if (!status) {
    return { x: CANVAS_WIDTH / 2, y: CANVAS_HEIGHT / 2 };
  }
  const bounds = getStatusBounds(status);
  return { x: bounds.centerX, y: bounds.centerY };
}

function isDenseWorkflow(workflow) {
  return workflow.transitions.length >= 8 || workflow.statuses.length >= 7;
}

function shouldRenderTransitionLabel(workflow, transition, selectedTransition) {
  if (selectedTransition) {
    return true;
  }
  if (!isDenseWorkflow(workflow)) {
    return true;
  }
  if (transition.style === "global") {
    return true;
  }
  if (transition.style === "return") {
    return false;
  }
  const sameName = workflow.transitions.filter((candidate) => candidate.name === transition.name);
  if (sameName[0]?.id !== transition.id) {
    return false;
  }
  const targetStatus = findStatus(transition.to);
  if (!targetStatus) {
    return false;
  }
  const sourceStatus = transition.from && transition.from !== "any" ? findStatus(transition.from) : null;
  const route = buildSmartConnectorPath(
    workflow,
    transition,
    sourceStatus ? getStatusBounds(sourceStatus) : null,
    getStatusBounds(targetStatus),
  );
  const longestSegment = route.points.slice(1).reduce((longest, point, index) => {
    const previous = route.points[index];
    return Math.max(longest, Math.abs(point.x - previous.x) + Math.abs(point.y - previous.y));
  }, 0);
  return longestSegment >= 210;
}

function generateUntitledStatusName() {
  let index = state.workflow.statuses.length + 1;
  while (state.workflow.statuses.some((status) => status.name === `Status ${index}`)) {
    index += 1;
  }
  return `Status ${index}`;
}

function normalizeWorkflow(workflow) {
  const safeWorkflow = workflow && typeof workflow === "object" ? workflow : buildSampleWorkflow();
  safeWorkflow.statuses = Array.isArray(safeWorkflow.statuses) ? safeWorkflow.statuses : [];
  safeWorkflow.transitions = Array.isArray(safeWorkflow.transitions) ? safeWorkflow.transitions : [];
  safeWorkflow.defaultRoute = normalizeRouteMode(safeWorkflow.defaultRoute || "auto");
  safeWorkflow.transitions = safeWorkflow.transitions.map((transition) => ({
    ...transition,
    route: normalizeRouteMode(transition.route || safeWorkflow.defaultRoute),
  }));
  return safeWorkflow;
}

function normalizeRouteMode(routeMode) {
  const value = String(routeMode || "auto");
  return ["auto", "zigzag", "smooth", "curved", "metro"].includes(value) ? value : "auto";
}

function routeLabel(routeMode) {
  return {
    auto: "Lazy Auto",
    zigzag: "Zig-Zag",
    smooth: "Smooth",
    curved: "Curved",
    metro: "Metro",
  }[normalizeRouteMode(routeMode)];
}

function looksLikeLegacySampleWorkflow(workflow) {
  const legacyStatuses = ["Open", "Resolved", "Closed", "In Progress", "Reopened"];
  if (workflow.name !== "Software Issue Workflow") {
    return false;
  }
  if (workflow.statuses.length !== legacyStatuses.length) {
    return false;
  }
  return legacyStatuses.every((name) => workflow.statuses.some((status) => status.name === name));
}

function getNodeTextColor(color) {
  return isLightColor(color) ? "#1f2937" : "#ffffff";
}

function isLightColor(color) {
  const hex = String(color || "").replace("#", "");
  if (hex.length !== 6) {
    return false;
  }
  const red = Number.parseInt(hex.slice(0, 2), 16);
  const green = Number.parseInt(hex.slice(2, 4), 16);
  const blue = Number.parseInt(hex.slice(4, 6), 16);
  const luminance = (red * 299 + green * 587 + blue * 114) / 1000;
  return luminance >= 170;
}

function isSelected(type, id) {
  return state.selected && state.selected.type === type && state.selected.id === id;
}

function slug(value) {
  return String(value)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function escapeAttribute(value) {
  return escapeHtml(value);
}

function showToast(message, tone = "success") {
  const toast = document.createElement("div");
  toast.className = `toast ${tone}`;
  toast.textContent = message;
  elements.toastStack.appendChild(toast);
  window.setTimeout(() => toast.remove(), 2400);
}

function debounce(callback, delay) {
  let timeoutId;
  return (...args) => {
    window.clearTimeout(timeoutId);
    timeoutId = window.setTimeout(() => callback(...args), delay);
  };
}

function buildSampleWorkflow() {
  return {
    name: "Release Delivery Workflow",
    description: "A custom delivery workflow based on your reference process, with approvals, implementation, testing, deployment, and closure states.",
    defaultRoute: "auto",
    statuses: [
      { id: "new", name: "New", category: "To Do", color: "#f3f4f6", x: 36, y: 120 },
      { id: "to-do", name: "To Do", category: "To Do", color: "#f3f4f6", x: 118, y: 120 },
      { id: "pending-approval", name: "Pending Approval", category: "To Do", color: "#f3f4f6", x: 38, y: 272 },
      { id: "rejected", name: "Rejected", category: "To Do", color: "#ece9e8", x: 94, y: 614 },
      { id: "in-progress", name: "In Progress", category: "In Progress", color: "#d9ebff", x: 314, y: 146 },
      { id: "awaiting-implementation", name: "Awaiting Implementation", category: "In Progress", color: "#d9ebff", x: 376, y: 248 },
      { id: "production-deployed", name: "Production Deployed", category: "In Progress", color: "#d9fff1", x: 388, y: 334 },
      { id: "for-acceptance-testing", name: "For Acceptance Testing", category: "To Do", color: "#f3f4f6", x: 380, y: 420 },
      { id: "in-acceptance-testing", name: "In Acceptance Testing", category: "In Progress", color: "#d9ebff", x: 382, y: 520 },
      { id: "acceptance-testing-passed", name: "Acceptance Testing Passed", category: "Done", color: "#d9fff1", x: 392, y: 622 },
      { id: "issue-resolved", name: "Issue Resolved", category: "In Progress", color: "#d9ebff", x: 836, y: 138 },
      { id: "failed-acceptance-testing", name: "Failed Acceptance Testing", category: "To Do", color: "#f3f4f6", x: 744, y: 236 },
      { id: "production-issue-completed", name: "Production Issue Completed", category: "Done", color: "#d9fff1", x: 846, y: 620 },
      { id: "closed", name: "Closed", category: "Done", color: "#c9f4ff", x: 1148, y: 622 },
      { id: "on-hold", name: "On Hold", category: "To Do", color: "#f3f4f6", x: 1142, y: 92 },
    ],
    transitions: [
      { id: "create-request", name: "Create Request", from: "any", to: "new", style: "global" },
      { id: "submit-for-approval", name: "Submit For Approval", from: "new", to: "pending-approval", style: "primary" },
      { id: "approve-request", name: "Approve Request", from: "pending-approval", to: "to-do", style: "primary" },
      { id: "reject-request", name: "Reject Request", from: "pending-approval", to: "rejected", style: "return" },
      { id: "start-progress", name: "Start Progress", from: "to-do", to: "in-progress", style: "primary" },
      { id: "resume-rejected", name: "Resume Work", from: "rejected", to: "in-progress", style: "primary" },
      { id: "move-implementation", name: "Awaiting Implementation", from: "in-progress", to: "awaiting-implementation", style: "primary" },
      { id: "deploy-to-production", name: "Production Deployed", from: "awaiting-implementation", to: "production-deployed", style: "primary" },
      { id: "send-for-acceptance", name: "For Acceptance Testing", from: "production-deployed", to: "for-acceptance-testing", style: "primary" },
      { id: "begin-uat", name: "In Acceptance Testing", from: "for-acceptance-testing", to: "in-acceptance-testing", style: "primary" },
      { id: "pass-uat", name: "Acceptance Testing Passed", from: "in-acceptance-testing", to: "acceptance-testing-passed", style: "primary" },
      { id: "complete-production-issue", name: "Production Issue Completed", from: "acceptance-testing-passed", to: "production-issue-completed", style: "primary" },
      { id: "close-workflow", name: "Close Issue", from: "production-issue-completed", to: "closed", style: "closing" },
      { id: "fail-uat", name: "Failed Acceptance Testing", from: "in-acceptance-testing", to: "failed-acceptance-testing", style: "return" },
      { id: "rework-after-failure", name: "Back To In Progress", from: "failed-acceptance-testing", to: "in-progress", style: "return" },
      { id: "resolve-issue", name: "Issue Resolved", from: "in-progress", to: "issue-resolved", style: "primary" },
      { id: "reopen-resolved", name: "Reopen Issue", from: "issue-resolved", to: "in-progress", style: "return" },
      { id: "put-on-hold", name: "Put On Hold", from: "issue-resolved", to: "on-hold", style: "return" },
      { id: "resume-on-hold", name: "Resume Work", from: "on-hold", to: "in-progress", style: "primary" },
      { id: "reject-in-progress", name: "Reject", from: "in-progress", to: "rejected", style: "return" },
      { id: "reject-closed", name: "Rejected", from: "closed", to: "rejected", style: "return" },
    ],
  };
}
