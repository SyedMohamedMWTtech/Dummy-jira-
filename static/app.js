const state = {
  boot: null,
  detail: null,
  selectedIssueId: null,
  filters: {
    project_id: "",
    assignee_id: "",
    priority: "",
    status: "",
    query: "",
  },
};

const elements = {
  board: document.getElementById("board"),
  boardSummary: document.getElementById("boardSummary"),
  metricsGrid: document.getElementById("metricsGrid"),
  activityFeed: document.getElementById("activityFeed"),
  projectList: document.getElementById("projectList"),
  projectCount: document.getElementById("projectCount"),
  memberLoad: document.getElementById("memberLoad"),
  drawer: document.getElementById("drawer"),
  searchInput: document.getElementById("searchInput"),
  projectFilter: document.getElementById("projectFilter"),
  assigneeFilter: document.getElementById("assigneeFilter"),
  priorityFilter: document.getElementById("priorityFilter"),
  clearFiltersButton: document.getElementById("clearFiltersButton"),
  refreshButton: document.getElementById("refreshButton"),
  workflowSummary: document.getElementById("workflowSummary"),
  workflowHighlights: document.getElementById("workflowHighlights"),
  transitionList: document.getElementById("transitionList"),
  openIssueModal: document.getElementById("openIssueModal"),
  modalBackdrop: document.getElementById("modalBackdrop"),
  closeModalButton: document.getElementById("closeModalButton"),
  cancelModalButton: document.getElementById("cancelModalButton"),
  createIssueForm: document.getElementById("createIssueForm"),
  createProject: document.getElementById("createProject"),
  createAssignee: document.getElementById("createAssignee"),
  createPriority: document.getElementById("createPriority"),
  createType: document.getElementById("createType"),
  toastStack: document.getElementById("toastStack"),
};

document.addEventListener("DOMContentLoaded", () => {
  bindGlobalEvents();
  loadBootData();
});

function bindGlobalEvents() {
  const debouncedSearch = debounce(async (event) => {
    state.filters.query = event.target.value.trim();
    await loadBootData();
  }, 250);

  elements.searchInput.addEventListener("input", debouncedSearch);
  elements.projectFilter.addEventListener("change", async (event) => {
    state.filters.project_id = event.target.value;
    await loadBootData();
  });
  elements.assigneeFilter.addEventListener("change", async (event) => {
    state.filters.assignee_id = event.target.value;
    await loadBootData();
  });
  elements.priorityFilter.addEventListener("change", async (event) => {
    state.filters.priority = event.target.value;
    await loadBootData();
  });
  elements.clearFiltersButton.addEventListener("click", async () => {
    state.filters = { project_id: "", assignee_id: "", priority: "", status: "", query: "" };
    elements.searchInput.value = "";
    await loadBootData();
  });
  elements.refreshButton.addEventListener("click", () => loadBootData());
  elements.openIssueModal.addEventListener("click", openModal);
  elements.closeModalButton.addEventListener("click", closeModal);
  elements.cancelModalButton.addEventListener("click", closeModal);
  elements.modalBackdrop.addEventListener("click", (event) => {
    if (event.target === elements.modalBackdrop) {
      closeModal();
    }
  });
  elements.createIssueForm.addEventListener("submit", handleCreateIssue);
}

async function loadBootData() {
  try {
    const params = new URLSearchParams();
    Object.entries(state.filters).forEach(([key, value]) => {
      if (value) {
        params.set(key, value);
      }
    });

    const url = params.toString() ? `/api/bootstrap?${params}` : "/api/bootstrap";
    state.boot = await fetchJson(url);
    hydrateControls();
    renderMetrics();
    renderProjects();
    renderMemberLoad();
    renderWorkflowAccess();
    renderTransitionRules();
    renderBoard();
    renderActivity();

    if (state.selectedIssueId) {
      const issueStillVisible = state.boot.issues.some((issue) => issue.id === state.selectedIssueId);
      if (issueStillVisible) {
        await loadIssueDetail(state.selectedIssueId, { quiet: true });
      } else {
        state.selectedIssueId = null;
        state.detail = null;
        if (state.boot.issues[0]) {
          await loadIssueDetail(state.boot.issues[0].id, { quiet: true });
        } else {
          renderDrawer();
        }
      }
    } else if (state.boot.issues[0]) {
      await loadIssueDetail(state.boot.issues[0].id, { quiet: true });
    } else {
      renderDrawer();
    }
  } catch (error) {
    showToast(error.message, "error");
  }
}

function hydrateControls() {
  const { projects, members, meta } = state.boot;
  elements.projectCount.textContent = String(projects.length);
  elements.searchInput.value = state.filters.query;
  fillSelect(
    elements.projectFilter,
    [{ value: "", label: "All projects" }, ...projects.map((project) => ({ value: String(project.id), label: `${project.project_key} · ${project.name}` }))],
    state.filters.project_id,
  );
  fillSelect(
    elements.assigneeFilter,
    [{ value: "", label: "All assignees" }, ...members.map((member) => ({ value: String(member.id), label: member.full_name }))],
    state.filters.assignee_id,
  );
  fillSelect(
    elements.priorityFilter,
    [{ value: "", label: "All priorities" }, ...meta.priorities.map((priority) => ({ value: priority, label: priority }))],
    state.filters.priority,
  );
  fillSelect(
    elements.createProject,
    projects.map((project) => ({ value: String(project.id), label: `${project.project_key} · ${project.name}` })),
    elements.createProject.value || String(projects[0]?.id || ""),
  );
  fillSelect(
    elements.createAssignee,
    [{ value: "", label: "Unassigned" }, ...members.map((member) => ({ value: String(member.id), label: member.full_name }))],
    elements.createAssignee.value,
  );
  fillSelect(
    elements.createPriority,
    meta.priorities.map((priority) => ({ value: priority, label: priority })),
    elements.createPriority.value || "Medium",
  );
  fillSelect(
    elements.createType,
    meta.issue_types.map((type) => ({ value: type, label: type })),
    elements.createType.value || "Task",
  );
}

function renderMetrics() {
  const dashboard = state.boot.dashboard;
  const cards = [
    { label: "Active Work", value: dashboard.active_issues, subtitle: "Open, in-flight, or reopened" },
    { label: "Completion", value: `${dashboard.completion_rate}%`, subtitle: `${dashboard.completed_issues} resolved or closed` },
    { label: "Blocked", value: dashboard.blocked_issues, subtitle: "Items needing intervention" },
    { label: "Due Soon", value: dashboard.due_soon, subtitle: "Target dates within 7 days" },
    { label: "Flow Load", value: dashboard.flow_load, subtitle: "Story points in execution" },
  ];

  elements.metricsGrid.innerHTML = cards
    .map(
      (card) => `
        <article class="metric-card">
          <div class="metric-head">
            <p class="shell-eyebrow">${escapeHtml(card.label)}</p>
            <span class="meta-pill">Live</span>
          </div>
          <p class="metric-value">${escapeHtml(String(card.value))}</p>
          <p class="metric-subtitle">${escapeHtml(card.subtitle)}</p>
        </article>
      `,
    )
    .join("");
}

function renderProjects() {
  const currentProject = state.filters.project_id;
  const projectCards = [
    `<button class="project-tile ${currentProject ? "" : "active"}" data-project-filter="">
      <div class="project-head">
        <strong>All projects</strong>
        <span class="section-chip">${state.boot.dashboard.total_issues}</span>
      </div>
      <p class="project-description">See the combined Jira-style workflow across the full workspace.</p>
    </button>`,
    ...state.boot.projects.map(
      (project) => `
        <button class="project-tile ${currentProject === String(project.id) ? "active" : ""}" data-project-filter="${project.id}">
          <div class="project-head">
            <strong>${escapeHtml(project.project_key)} · ${escapeHtml(project.name)}</strong>
            <span class="section-chip">${project.open_count || 0}</span>
          </div>
          <p class="project-description">${escapeHtml(project.description)}</p>
          <div class="project-foot">
            <span class="meta-pill">${escapeHtml(project.lead_name)}</span>
            <span class="meta-pill">${project.issue_count || 0} total</span>
          </div>
        </button>
      `,
    ),
  ];

  elements.projectList.innerHTML = projectCards.join("");
  elements.projectList.querySelectorAll("[data-project-filter]").forEach((button) => {
    button.addEventListener("click", async () => {
      state.filters.project_id = button.dataset.projectFilter || "";
      await loadBootData();
    });
  });
}

function renderMemberLoad() {
  const openIssues = state.boot.issues.filter((issue) => !issue.is_done);
  const workloadByMember = new Map();
  openIssues.forEach((issue) => {
    if (!issue.assignee_id) {
      return;
    }
    workloadByMember.set(issue.assignee_id, (workloadByMember.get(issue.assignee_id) || 0) + 1);
  });

  const maxLoad = Math.max(1, ...workloadByMember.values(), 1);
  elements.memberLoad.innerHTML = state.boot.members
    .map((member) => {
      const load = workloadByMember.get(member.id) || 0;
      const width = load === 0 ? 0 : Math.max(14, Math.round((load / maxLoad) * 100));
      return `
        <article class="member-card">
          <div class="member-head">
            <div class="avatar" style="background:${escapeAttribute(member.avatar_color)};">${initials(member.full_name)}</div>
            <div>
              <p class="member-name">${escapeHtml(member.full_name)}</p>
              <p class="member-caption">${escapeHtml(member.role)}</p>
            </div>
            <span class="section-chip">${load}</span>
          </div>
          <div class="load-bar"><span style="width:${width}%"></span></div>
        </article>
      `;
    })
    .join("");
}

function renderWorkflowAccess() {
  const workflow = state.boot.meta.workflow;
  elements.workflowSummary.textContent = `${workflow.statuses.length} statuses and ${workflow.transitions.length} named transitions`;
  const entryMoves = workflow.transitions.filter((transition) => !transition.from).length;
  const doneStates = workflow.statuses.filter((status) => status.category === "Done").length;
  const inProgressStates = workflow.statuses.filter((status) => status.category === "In Progress").length;
  const closingMoves = workflow.transitions.filter((transition) => transition.style === "closing").length;

  elements.workflowHighlights.innerHTML = [
    { label: "In Progress", value: inProgressStates, tone: "cool" },
    { label: "Done States", value: doneStates, tone: "success" },
    { label: "Entry Moves", value: entryMoves, tone: "warm" },
    { label: "Closing Moves", value: closingMoves, tone: "neutral" },
  ]
    .map((item) => {
      return `
        <article class="workflow-highlight ${item.tone}">
          <p class="workflow-highlight-value">${escapeHtml(String(item.value))}</p>
          <p class="workflow-highlight-label">${escapeHtml(item.label)}</p>
        </article>
      `;
    })
    .join("");
}

function renderTransitionRules() {
  const workflow = state.boot.meta.workflow;
  elements.transitionList.innerHTML = workflow.transitions
    .map((transition) => {
      const fromLabel = transition.from || "Create";
      const toLabel = transition.to;
      return `
        <article class="transition-card">
          <p class="transition-name">${escapeHtml(transition.name)}</p>
          <p class="transition-route">${escapeHtml(fromLabel)} -> ${escapeHtml(toLabel)}</p>
        </article>
      `;
    })
    .join("");
}

function renderBoard() {
  const grouped = new Map(state.boot.meta.statuses.map((status) => [status, []]));
  state.boot.issues.forEach((issue) => {
    grouped.get(issue.status)?.push(issue);
  });

  const statusFilterSummary = state.filters.status ? ` filtered to ${state.filters.status}` : "";
  elements.boardSummary.textContent = `${state.boot.issues.length} issues visible across ${state.boot.meta.statuses.length} workflow lanes${statusFilterSummary}`;
  elements.board.innerHTML = state.boot.meta.statuses
    .map((status) => {
      const issues = grouped.get(status) || [];
      return `
        <section class="lane" data-status="${escapeAttribute(status)}">
          <div class="lane-head">
            <div>
              <p class="shell-eyebrow">Status</p>
              <h4 class="lane-title">${escapeHtml(status)}</h4>
            </div>
            <span class="section-chip lane-count">${issues.length}</span>
          </div>
          <div class="lane-cards">
            ${
              issues.length
                ? issues.map((issue) => renderIssueCard(issue)).join("")
                : `<p class="lane-empty">No issues in ${escapeHtml(status)} right now.</p>`
            }
          </div>
        </section>
      `;
    })
    .join("");

  bindBoardInteractions();
}

function renderIssueCard(issue) {
  const dueText = issue.due_date ? formatDate(issue.due_date) : "No due date";
  return `
    <article class="issue-card" draggable="true" data-issue-id="${issue.id}">
      <div class="issue-meta-row">
        <span class="issue-key">${escapeHtml(issue.issue_key)}</span>
        <span class="priority-pill priority-${escapeAttribute(issue.priority)}">${escapeHtml(issue.priority)}</span>
      </div>
      <h5 class="issue-title">${escapeHtml(issue.title)}</h5>
      <p class="issue-description">${escapeHtml(issue.project_name)}</p>
      <div class="issue-meta-row">
        <span class="type-pill">${escapeHtml(issue.issue_type)}</span>
        <span class="status-category-pill">${escapeHtml(issue.status_category)}</span>
        ${issue.blocked ? `<span class="blocked-pill">Blocked</span>` : ""}
      </div>
      <div class="issue-footer">
        <div class="avatar-stack">
          ${
            issue.assignee_name
              ? `<span class="avatar" style="background:${escapeAttribute(issue.assignee_color || "#1f7a8c")};">${initials(issue.assignee_name)}</span>`
              : `<span class="avatar" style="background:#94a3b8;">NA</span>`
          }
          <span class="issue-stat">${escapeHtml(dueText)}</span>
        </div>
        <span class="issue-stat">${issue.story_points} pts · ${issue.comment_count} comments</span>
      </div>
    </article>
  `;
}

function bindBoardInteractions() {
  elements.board.querySelectorAll(".issue-card").forEach((card) => {
    card.addEventListener("click", () => {
      const issueId = Number(card.dataset.issueId);
      loadIssueDetail(issueId);
    });
    card.addEventListener("dragstart", (event) => {
      card.classList.add("dragging");
      event.dataTransfer?.setData("text/plain", card.dataset.issueId);
    });
    card.addEventListener("dragend", () => card.classList.remove("dragging"));
  });

  elements.board.querySelectorAll(".lane").forEach((lane) => {
    lane.addEventListener("dragover", (event) => {
      event.preventDefault();
      lane.classList.add("drag-over");
    });
    lane.addEventListener("dragleave", () => lane.classList.remove("drag-over"));
    lane.addEventListener("drop", async (event) => {
      event.preventDefault();
      lane.classList.remove("drag-over");
      const issueId = Number(event.dataTransfer?.getData("text/plain"));
      const nextStatus = lane.dataset.status;
      if (!issueId || !nextStatus) {
        return;
      }
      const issue = state.boot.issues.find((candidate) => candidate.id === issueId);
      if (!issue) {
        return;
      }
      const transition = issue.allowed_transitions.find((candidate) => candidate.to === nextStatus);
      if (!transition) {
        showToast(`No allowed Jira transition from ${issue.status} to ${nextStatus}.`, "error");
        return;
      }
      await runTransition(issueId, transition.id, transition.name);
    });
  });
}

function renderActivity() {
  const items = [...state.boot.issues]
    .sort((left, right) => right.updated_at.localeCompare(left.updated_at))
    .slice(0, 6);

  elements.activityFeed.innerHTML = items
    .map(
      (issue) => `
        <article class="activity-item">
          <div class="activity-head">
            <strong>${escapeHtml(issue.issue_key)}</strong>
            <span class="meta-pill">${escapeHtml(issue.status)}</span>
          </div>
          <p class="activity-body">${escapeHtml(issue.title)}</p>
          <p class="activity-subtitle">${escapeHtml(issue.assignee_name || "Unassigned")} · updated ${escapeHtml(formatDateTime(issue.updated_at))}</p>
        </article>
      `,
    )
    .join("");
}

async function loadIssueDetail(issueId, options = {}) {
  try {
    state.detail = await fetchJson(`/api/issues/${issueId}`);
    state.selectedIssueId = issueId;
    renderDrawer();
    if (!options.quiet) {
      elements.drawer.scrollTo({ top: 0, behavior: "smooth" });
    }
  } catch (error) {
    showToast(error.message, "error");
  }
}

function renderDrawer() {
  if (!state.detail) {
    elements.drawer.innerHTML = `
      <div class="drawer-empty">
        <p class="eyebrow">Issue Detail</p>
        <h3>Pick a card to inspect it</h3>
        <p>Use the workflow designer or issue board to inspect transitions, update ownership, and capture comments.</p>
      </div>
    `;
    return;
  }

  const issue = state.detail;
  const assigneeOptions = [{ value: "", label: "Unassigned" }, ...state.boot.members.map((member) => ({ value: String(member.id), label: member.full_name }))];
  const priorityOptions = state.boot.meta.priorities.map((priority) => optionHtml(priority, priority, issue.priority));
  const typeOptions = state.boot.meta.issue_types.map((type) => optionHtml(type, type, issue.issue_type));
  const assigneeSelectHtml = assigneeOptions.map((option) => optionHtml(option.value, option.label, issue.assignee_id ? String(issue.assignee_id) : "")).join("");

  elements.drawer.innerHTML = `
    <div class="drawer-shell">
      <header class="drawer-header">
        <p class="issue-key">${escapeHtml(issue.issue_key)} · ${escapeHtml(issue.project_name)}</p>
        <h3 class="drawer-title">${escapeHtml(issue.title)}</h3>
        <div class="drawer-chip-row">
          <span class="status-pill">${escapeHtml(issue.status)}</span>
          <span class="type-pill">${escapeHtml(issue.status_category)}</span>
          <span class="priority-pill priority-${escapeAttribute(issue.priority)}">${escapeHtml(issue.priority)}</span>
          ${issue.blocked ? `<span class="blocked-pill">Blocked</span>` : ""}
        </div>
        <p class="issue-description">${escapeHtml(issue.description || "No description provided yet.")}</p>
      </header>

      <section>
        <p class="shell-eyebrow">Allowed Jira Transitions</p>
        <div class="quick-status-row">
          ${
            issue.allowed_transitions.length
              ? issue.allowed_transitions
                  .map(
                    (transition) => `
                      <button class="quick-status" data-transition-id="${escapeAttribute(transition.id)}" data-transition-name="${escapeAttribute(transition.name)}">
                        ${escapeHtml(transition.name)}
                      </button>
                    `,
                  )
                  .join("")
              : `<p class="lane-empty">No transitions available from ${escapeHtml(issue.status)}.</p>`
          }
        </div>
      </section>

      <section>
        <p class="shell-eyebrow">Issue Fields</p>
        <form id="drawerIssueForm" class="drawer-form">
          <div class="drawer-meta-grid">
            <label class="field">
              <span>Priority</span>
              <select name="priority">${priorityOptions.join("")}</select>
            </label>
            <label class="field">
              <span>Issue Type</span>
              <select name="issue_type">${typeOptions.join("")}</select>
            </label>
            <label class="field">
              <span>Assignee</span>
              <select name="assignee_id">${assigneeSelectHtml}</select>
            </label>
            <label class="field">
              <span>Due Date</span>
              <input name="due_date" type="date" value="${escapeAttribute(issue.due_date || "")}" />
            </label>
            <label class="field">
              <span>Story Points</span>
              <input name="story_points" type="number" min="0" max="40" value="${issue.story_points}" />
            </label>
            <label class="field checkbox-field">
              <input name="blocked" type="checkbox" ${issue.blocked ? "checked" : ""} />
              <span>Blocked</span>
            </label>
          </div>

          <label class="field">
            <span>Description</span>
            <textarea name="description" rows="5">${escapeHtml(issue.description || "")}</textarea>
          </label>

          <div class="form-actions">
            <button type="submit" class="primary-button">Save Changes</button>
          </div>
        </form>
      </section>

      <section>
        <p class="shell-eyebrow">Comments</p>
        <div class="comment-list">
          ${
            issue.comments.length
              ? issue.comments
                  .map(
                    (comment) => `
                      <article class="comment-item">
                        <div class="avatar" style="background:${escapeAttribute(comment.author_color)};">${initials(comment.author_name)}</div>
                        <div>
                          <strong>${escapeHtml(comment.author_name)}</strong>
                          <p class="activity-subtitle">${escapeHtml(formatDateTime(comment.created_at))}</p>
                          <p class="comment-body">${escapeHtml(comment.body)}</p>
                        </div>
                      </article>
                    `,
                  )
                  .join("")
              : `<p class="lane-empty">No comments yet. Capture context here.</p>`
          }
        </div>
        <form id="commentForm" class="comment-form">
          <label class="field">
            <span>Add Comment</span>
            <textarea name="body" rows="3" placeholder="Share the next critical detail."></textarea>
          </label>
          <div class="form-actions">
            <button type="submit" class="secondary-button">Post Comment</button>
          </div>
        </form>
      </section>
    </div>
  `;

  bindDrawerEvents(issue.id);
}

function bindDrawerEvents(issueId) {
  elements.drawer.querySelectorAll("[data-transition-id]").forEach((button) => {
    button.addEventListener("click", async () => {
      await runTransition(issueId, button.dataset.transitionId, button.dataset.transitionName);
    });
  });

  const issueForm = elements.drawer.querySelector("#drawerIssueForm");
  issueForm?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const formData = new FormData(issueForm);
    const payload = {
      priority: formData.get("priority"),
      issue_type: formData.get("issue_type"),
      assignee_id: formData.get("assignee_id") || null,
      due_date: formData.get("due_date") || null,
      story_points: Number(formData.get("story_points") || 0),
      description: formData.get("description"),
      blocked: issueForm.querySelector('input[name="blocked"]').checked,
    };
    await saveIssue(issueId, payload);
  });

  const commentForm = elements.drawer.querySelector("#commentForm");
  commentForm?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const body = new FormData(commentForm).get("body")?.toString().trim();
    if (!body) {
      showToast("Please write a short comment first.", "error");
      return;
    }
    await addComment(issueId, body);
    commentForm.reset();
  });
}

async function handleCreateIssue(event) {
  event.preventDefault();
  const formData = new FormData(elements.createIssueForm);
  const reporterId = state.boot.members[0]?.id;
  const payload = {
    title: formData.get("title"),
    project_id: Number(formData.get("project_id")),
    assignee_id: formData.get("assignee_id") ? Number(formData.get("assignee_id")) : null,
    reporter_id: reporterId,
    priority: formData.get("priority"),
    issue_type: formData.get("issue_type"),
    story_points: Number(formData.get("story_points") || 0),
    due_date: formData.get("due_date") || null,
    blocked: elements.createIssueForm.querySelector("#createBlocked").checked,
    description: formData.get("description") || "",
    status: "Open",
  };

  try {
    const issue = await fetchJson("/api/issues", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    closeModal();
    elements.createIssueForm.reset();
    showToast(`${issue.issue_key} created successfully.`);
    await loadBootData();
    await loadIssueDetail(issue.id);
  } catch (error) {
    showToast(error.message, "error");
  }
}

async function saveIssue(issueId, payload) {
  try {
    await fetchJson(`/api/issues/${issueId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
    showToast("Issue updated.");
    await loadBootData();
    await loadIssueDetail(issueId, { quiet: true });
  } catch (error) {
    showToast(error.message, "error");
  }
}

async function runTransition(issueId, transitionId, transitionName) {
  try {
    const issue = await fetchJson(`/api/issues/${issueId}/transition`, {
      method: "POST",
      body: JSON.stringify({ transition_id: transitionId }),
    });
    showToast(`${issue.issue_key} moved with ${transitionName}.`);
    await loadBootData();
    if (state.selectedIssueId === issueId) {
      await loadIssueDetail(issueId, { quiet: true });
    }
  } catch (error) {
    showToast(error.message, "error");
  }
}

async function addComment(issueId, body) {
  try {
    const authorId = state.boot.members[0]?.id;
    await fetchJson(`/api/issues/${issueId}/comments`, {
      method: "POST",
      body: JSON.stringify({ author_id: authorId, body }),
    });
    showToast("Comment added.");
    await loadBootData();
    await loadIssueDetail(issueId, { quiet: true });
  } catch (error) {
    showToast(error.message, "error");
  }
}

function openModal() {
  elements.modalBackdrop.classList.remove("hidden");
}

function closeModal() {
  elements.modalBackdrop.classList.add("hidden");
}

async function fetchJson(url, options = {}) {
  const response = await fetch(url, {
    headers: {
      "Content-Type": "application/json",
    },
    ...options,
  });
  const payload = await response.json();
  if (!response.ok) {
    throw new Error(payload.error || "Request failed.");
  }
  return payload;
}

function fillSelect(select, options, selectedValue = "") {
  select.innerHTML = options.map((option) => optionHtml(option.value, option.label, selectedValue)).join("");
}

function optionHtml(value, label, selectedValue) {
  const selected = String(value) === String(selectedValue) ? "selected" : "";
  return `<option value="${escapeAttribute(String(value))}" ${selected}>${escapeHtml(label)}</option>`;
}

function showToast(message, tone = "success") {
  const toast = document.createElement("div");
  toast.className = `toast ${tone}`;
  toast.textContent = message;
  elements.toastStack.appendChild(toast);
  window.setTimeout(() => toast.remove(), 2600);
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

function initials(name) {
  return String(name)
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || "")
    .join("");
}

function formatDate(value) {
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
  }).format(new Date(value));
}

function formatDateTime(value) {
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(value));
}

function debounce(callback, delay) {
  let timeoutId;
  return (...args) => {
    window.clearTimeout(timeoutId);
    timeoutId = window.setTimeout(() => callback(...args), delay);
  };
}
