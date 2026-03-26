const STORAGE_KEY = "flowforge.workflow.builder";
const CANVAS_WIDTH = 2400;
const CANVAS_HEIGHT = 1500;

const previewCanvas = document.getElementById("previewCanvas");
const previewTitle = document.getElementById("previewTitle");
const previewDescription = document.getElementById("previewDescription");

document.addEventListener("DOMContentLoaded", () => {
  const workflow = normalizeWorkflow(hydrateWorkflow());
  previewTitle.textContent = workflow.name || "Workflow Preview";
  previewDescription.textContent = workflow.description || "Read-only preview of the current workflow design.";
  previewCanvas.style.setProperty("--canvas-width", `${CANVAS_WIDTH}px`);
  previewCanvas.style.setProperty("--canvas-height", `${CANVAS_HEIGHT}px`);
  previewCanvas.innerHTML = buildSvgMarkup(workflow);
});

function hydrateWorkflow() {
  const raw = window.localStorage.getItem(STORAGE_KEY);
  if (!raw) {
    return {
      name: "Workflow Preview",
      description: "No workflow found in local storage.",
      defaultRoute: "auto",
      statuses: [],
      transitions: [],
    };
  }
  try {
    return JSON.parse(raw);
  } catch (_error) {
    return {
      name: "Workflow Preview",
      description: "Stored workflow data could not be read.",
      defaultRoute: "auto",
      statuses: [],
      transitions: [],
    };
  }
}

function buildSvgMarkup(workflow) {
  const nodeSvg = workflow.statuses
    .map((status) => {
      const width = getNodeWidth(status.name);
      return `
        <g>
          <rect x="${status.x}" y="${status.y}" rx="8" ry="8" width="${width}" height="60" fill="${status.color}" />
          <text x="${status.x + width / 2}" y="${status.y + 34}" font-size="22" font-weight="900" fill="${getNodeTextColor(status.color)}" text-anchor="middle">${escapeHtml(status.name.toUpperCase())}</text>
        </g>
      `;
    })
    .join("");

  const transitionSvg = workflow.transitions
    .map((transition) => {
      const fromStatus = transition.from && transition.from !== "any" ? workflow.statuses.find((status) => status.id === transition.from) : null;
      const target = workflow.statuses.find((status) => status.id === transition.to);
      if (!target) {
        return "";
      }
      const route = buildSmartConnectorPath(workflow, transition, fromStatus ? getStatusBounds(fromStatus) : null, getStatusBounds(target));
      const routeMode = resolveVisualRouteMode(workflow, transition);
      const denseClass = isDenseWorkflow(workflow) ? "dense" : "";
      const labelSvg = shouldRenderTransitionLabel(workflow, transition, false)
        ? `<text class="transition-label ${denseClass}" x="${route.label.x}" y="${route.label.y}">${escapeHtml(transition.name)}</text>`
        : "";
      return `
        <g>
          <path class="transition-path ${denseClass}" d="${renderPathFromPoints(route.points, routeMode)}" />
          ${labelSvg}
        </g>
      `;
    })
    .join("");

  return `
    <svg class="workflow-svg" viewBox="0 0 ${CANVAS_WIDTH} ${CANVAS_HEIGHT}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <marker id="flow-arrow" markerWidth="8" markerHeight="8" refX="6.3" refY="4" orient="auto">
          <path d="M 0 0 L 8 4 L 0 8 z" fill="#bcc5d0"></path>
        </marker>
      </defs>
      <rect x="0" y="0" width="${CANVAS_WIDTH}" height="${CANVAS_HEIGHT}" fill="#ffffff" />
      ${buildStartNodeSvg()}
      ${transitionSvg}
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

function normalizeWorkflow(workflow) {
  const safeWorkflow = workflow && typeof workflow === "object" ? workflow : {};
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

function getNodeWidth(name) {
  return Math.max(170, String(name).length * 12);
}

function getStatusBounds(status) {
  const width = getNodeWidth(status.name);
  return {
    id: status.id,
    left: status.x,
    right: status.x + width,
    top: status.y,
    bottom: status.y + 60,
    centerX: status.x + width / 2,
    centerY: status.y + 30,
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

function buildRouteCandidates(sourceBounds, toBounds, transition, sourceSpread, targetSpread) {
  const primary = chooseConnectorSides(sourceBounds, toBounds);
  const laneDepth = 48 + Math.max(Math.abs(sourceSpread), Math.abs(targetSpread)) * 3;
  const candidates = [buildDirectRouteCandidate(sourceBounds, toBounds, primary, sourceSpread, targetSpread)];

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

function buildOrthogonalPoints(start, end, orientation, spread = 0) {
  const points = [start];
  if (orientation === "horizontal") {
    const escape = start.x <= end.x ? 34 : -34;
    const exit = { x: start.x + escape, y: start.y };
    const entryX = end.x - escape;
    const midX = Math.round((exit.x + entryX) / 2 + spread * 0.5);
    points.push(exit, { x: midX, y: start.y }, { x: midX, y: end.y }, { x: entryX, y: end.y });
  } else {
    const escape = start.y <= end.y ? 34 : -34;
    const exit = { x: start.x, y: start.y + escape };
    const entryY = end.y - escape;
    const midY = Math.round((exit.y + entryY) / 2 + spread * 0.5);
    points.push(exit, { x: start.x, y: midY }, { x: end.x, y: midY }, { x: end.x, y: entryY });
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
    const previous = compacted[index - 1];
    const next = compacted[index + 1];
    const sameX = previous.x === point.x && point.x === next.x;
    const sameY = previous.y === point.y && point.y === next.y;
    return !(sameX || sameY);
  });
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

function pointsToPath(points) {
  return points
    .map((point, index) => `${index === 0 ? "M" : "L"} ${Math.round(point.x)} ${Math.round(point.y)}`)
    .join(" ");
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
  const siblings = workflow.transitions.filter((candidate) => candidate.from === transition.from);
  return getSiblingSpread(siblings, transition.id);
}

function getTransitionTargetSpread(workflow, transition) {
  const siblings = workflow.transitions.filter((candidate) => candidate.to === transition.to);
  return getSiblingSpread(siblings, transition.id);
}

function getSiblingSpread(siblings, transitionId) {
  if (siblings.length <= 1) {
    return 0;
  }
  const index = siblings.findIndex((candidate) => candidate.id === transitionId);
  return (index - (siblings.length - 1) / 2) * 16;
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
  const sameName = workflow.transitions.filter((candidate) => candidate.name === transition.name);
  return sameName[0]?.id === transition.id;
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
