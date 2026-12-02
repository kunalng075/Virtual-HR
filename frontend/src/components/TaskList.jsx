import { useState } from "react";
import { TASK_STATUSES, formatShortTime, taskStatusBadgeClass } from "../utils/formatters";
import { CloseIcon, EditIcon, SearchIcon, TrashIcon } from "./Icons";

const FILTER_OPTIONS = ["All", ...TASK_STATUSES];

export default function TaskList({
  tasks,
  statusFilter: controlledFilter,
  onStatusFilterChange,
  canUpdateStatus = false,
  updatingTaskId = null,
  onStatusChange,
  onEditTask = null,
  onDeleteTask = null,
  emptyTitle = "No tasks yet",
  emptyDescription = "Assigned HR tasks will appear here automatically.",
}) {
  const [internalFilter, setInternalFilter] = useState("All");
  const [searchQuery, setSearchQuery] = useState("");
  const [sortBy, setSortBy] = useState("newest");
  const [editingNoteId, setEditingNoteId] = useState(null);
  const [noteDraft, setNoteDraft] = useState("");

  const activeFilter = controlledFilter !== undefined ? controlledFilter : internalFilter;
  const setActiveFilter = onStatusFilterChange || setInternalFilter;

  const query = searchQuery.trim().toLowerCase();
  const visibleTasks = tasks
    .filter((task) => {
      if (activeFilter !== "All" && task.status !== activeFilter) return false;
      if (!query) return true;
      return (
        task.title.toLowerCase().includes(query) ||
        task.description.toLowerCase().includes(query) ||
        task.assigned_person_name.toLowerCase().includes(query) ||
        (task.progress_note || "").toLowerCase().includes(query)
      );
    })
    .sort((a, b) => {
      if (sortBy === "due_date") {
        return a.due_date.localeCompare(b.due_date);
      }
      if (sortBy === "title") {
        return a.title.localeCompare(b.title);
      }
      return b.id - a.id;
    });

  const statusCounts = {
    All: tasks.length,
    Pending: tasks.filter((t) => t.status === "Pending").length,
    "In Progress": tasks.filter((t) => t.status === "In Progress").length,
    Completed: tasks.filter((t) => t.status === "Completed").length,
  };

  function beginNoteEdit(task) {
    setEditingNoteId(task.id);
    setNoteDraft(task.progress_note || "");
  }

  async function saveProgressNote(task) {
    if (!onStatusChange) return;
    await onStatusChange(task.id, task.status, noteDraft.trim());
    setEditingNoteId(null);
  }

  function resetFilters() {
    setSearchQuery("");
    setActiveFilter("All");
    setSortBy("newest");
  }

  return (
    <div>
      <div className="toolbar">
        <div className="toolbar-row">
          <div className="search-wrap">
            <span className="search-icon"><SearchIcon size={15} /></span>
            <input
              type="text"
              className={`input ${searchQuery ? "input-has-clear" : ""}`}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search tasks by title, description, or assignee..."
              aria-label="Search tasks"
            />
            {searchQuery && (
              <button
                type="button"
                className="search-clear-btn"
                onClick={() => setSearchQuery("")}
                aria-label="Clear task search"
              >
                <CloseIcon size={13} />
              </button>
            )}
          </div>
          <select
            className="select"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            aria-label="Sort tasks"
          >
            <option value="newest">Sort: Newest</option>
            <option value="due_date">Sort: Due Date</option>
            <option value="title">Sort: Title (A–Z)</option>
          </select>
        </div>

        <div className="filter-bar" role="group" aria-label="Filter tasks by status">
          {FILTER_OPTIONS.map((option) => (
            <button
              key={option}
              type="button"
              className={`filter-pill ${activeFilter === option ? "filter-pill-active" : ""}`}
              onClick={() => setActiveFilter(option)}
            >
              <span>{option}</span>
              <span className="filter-pill-count">{statusCounts[option]}</span>
            </button>
          ))}
        </div>
      </div>

      {tasks.length === 0 ? (
        <div className="empty-state">
          <div className="empty-state-title">{emptyTitle}</div>
          <span>{emptyDescription}</span>
        </div>
      ) : visibleTasks.length === 0 ? (
        <div className="empty-state">
          <div className="empty-state-title">No matching tasks</div>
          <span>Adjust your search or status filter to view other tasks.</span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={resetFilters}>
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="list">
          {visibleTasks.map((task) => {
            const isUpdating = updatingTaskId === task.id;
            const isEditingNote = editingNoteId === task.id;

            return (
              <article key={task.id} className="item-card">
                <div className="item-top">
                  <h3 className="item-title">{task.title}</h3>
                  <span className={taskStatusBadgeClass(task.status)}>{task.status}</span>
                </div>

                <p className="item-desc">{task.description}</p>

                {task.progress_note && !isEditingNote && (
                  <div className="item-note">
                    <strong>Progress Note:</strong> {task.progress_note}
                  </div>
                )}

                {isEditingNote && (
                  <div className="form" style={{ gap: 8 }}>
                    <input
                      type="text"
                      className="input"
                      value={noteDraft}
                      onChange={(e) => setNoteDraft(e.target.value)}
                      placeholder="Add execution update or blocker note..."
                      aria-label="Task progress note"
                    />
                    <div className="button-row">
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={isUpdating}
                        onClick={() => saveProgressNote(task)}
                      >
                        {isUpdating ? "Saving..." : "Save Note"}
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => setEditingNoteId(null)}
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}

                <div className="item-meta">
                  <div className="meta-group">
                    <span>Assignee: <strong>{task.assigned_person_name}</strong></span>
                    <span>Due: <strong>{task.due_date}</strong></span>
                    <span>Updated: {formatShortTime(task.updated_at)}</span>
                  </div>

                  {canUpdateStatus && onStatusChange && (
                    <div className="inline-status-control">
                      <label htmlFor={`task-status-${task.id}`} className="field-label">
                        Status
                      </label>
                      <select
                        id={`task-status-${task.id}`}
                        className="select"
                        value={task.status}
                        disabled={isUpdating}
                        onChange={(e) => onStatusChange(task.id, e.target.value, task.progress_note || "")}
                      >
                        {TASK_STATUSES.map((statusOption) => (
                          <option key={statusOption} value={statusOption}>
                            {statusOption}
                          </option>
                        ))}
                      </select>
                      {!isEditingNote && (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => beginNoteEdit(task)}
                        >
                          <EditIcon size={13} />
                          <span>{task.progress_note ? "Edit Note" : "Add Note"}</span>
                        </button>
                      )}
                    </div>
                  )}

                  {(onEditTask || onDeleteTask) && (
                    <div className="button-row">
                      {onEditTask && (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => onEditTask(task)}
                        >
                          <EditIcon size={13} />
                          <span>Edit</span>
                        </button>
                      )}
                      {onDeleteTask && (
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          onClick={() => onDeleteTask(task)}
                        >
                          <TrashIcon size={13} />
                          <span>Delete</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
