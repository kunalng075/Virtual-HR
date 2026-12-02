import { useCallback, useRef, useState } from "react";
import { apiRequest } from "../api/client";
import ConfirmModal from "../components/ConfirmModal";
import { BriefcaseIcon, CalendarIcon, CheckSquareIcon, PlusIcon, SpinnerIcon } from "../components/Icons";
import InterviewList from "../components/InterviewList";
import InterviewSessionModal from "../components/InterviewSessionModal";
import Navbar from "../components/Navbar";
import { SkeletonCards } from "../components/SkeletonList";
import TaskList from "../components/TaskList";
import { useToast } from "../components/ToastProvider";
import { useWorkspaceSync } from "../hooks/useLiveSync";

export default function EmployerDashboard({
  user,
  onNavigate,
  onLogout,
  theme,
  onToggleTheme,
}) {
  const { showToast } = useToast();

  const [tasks, setTasks] = useState([]);
  const [interviews, setInterviews] = useState([]);
  const [virtualHrUsers, setVirtualHrUsers] = useState([]);
  const [statusFilter, setStatusFilter] = useState("All");
  const [activeView, setActiveView] = useState("overview"); // "overview" | "tasks" | "interviews"

  const [editingTaskId, setEditingTaskId] = useState(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [assignedToId, setAssignedToId] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [fieldErrors, setFieldErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);

  const [pendingDeleteTask, setPendingDeleteTask] = useState(null);
  const [deletingTask, setDeletingTask] = useState(false);
  const [activeInterview, setActiveInterview] = useState(null);
  const activeInterviewRef = useRef(null);
  activeInterviewRef.current = activeInterview;
  const formCardRef = useRef(null);

  const fetchBoardData = useCallback(async () => {
    const [taskList, interviewList, hrList] = await Promise.all([
      apiRequest("/tasks"),
      apiRequest("/interviews"),
      apiRequest("/users/virtual-hr"),
    ]);
    setTasks(taskList);
    setInterviews(interviewList);
    setVirtualHrUsers(hrList);
    setAssignedToId((prev) => {
      if (prev && hrList.some((hr) => String(hr.id) === String(prev))) {
        return prev;
      }
      return hrList[0] ? String(hrList[0].id) : "";
    });

    const openInterview = activeInterviewRef.current;
    if (openInterview) {
      const synced = interviewList.find((item) => item.id === openInterview.id);
      if (!synced) {
        setActiveInterview(null);
        showToast({
          type: "info",
          title: "Interview removed",
          message: "This scheduled interview or candidate was removed by Virtual HR.",
        });
      } else {
        setActiveInterview(synced);
      }
    }
  }, [showToast]);

  const { loading, refresh: fetchLiveBoard, liveSyncInfo } = useWorkspaceSync(fetchBoardData, showToast);

  function resetTaskForm() {
    setEditingTaskId(null);
    setTitle("");
    setDescription("");
    setDueDate("");
    setFieldErrors({});
  }

  function startEditTask(task) {
    setEditingTaskId(task.id);
    setTitle(task.title);
    setDescription(task.description);
    setAssignedToId(String(task.assigned_to_id));
    setDueDate(task.due_date);
    setFieldErrors({});
    formCardRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  async function confirmDeleteTask() {
    if (!pendingDeleteTask) return;
    setDeletingTask(true);
    const target = pendingDeleteTask;

    try {
      await apiRequest(`/tasks/${target.id}`, { method: "DELETE" });
      if (editingTaskId === target.id) resetTaskForm();
      setPendingDeleteTask(null);
      showToast({
        type: "success",
        title: "Task deleted",
        message: `"${target.title}" was removed from the board.`,
      });
      await fetchLiveBoard();
    } catch (err) {
      setPendingDeleteTask(null);
      showToast({
        type: "error",
        title: "Could not delete task",
        message: err.message,
      });
    } finally {
      setDeletingTask(false);
    }
  }

  async function handleSubmitTask(event) {
    event.preventDefault();

    const nextErrors = {};
    if (!title.trim()) nextErrors.title = "Task title is required.";
    if (!description.trim()) nextErrors.description = "Description is required.";
    if (!assignedToId) nextErrors.assignedToId = "Select a Virtual HR assignee.";
    if (!dueDate) nextErrors.dueDate = "Due date is required.";

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      showToast({
        type: "error",
        title: "Check task details",
        message: "Complete all required task fields before submitting.",
      });
      return;
    }
    setFieldErrors({});

    const isEdit = Boolean(editingTaskId);
    setSubmitting(true);

    try {
      const payload = {
        title: title.trim(),
        description: description.trim(),
        assigned_to_id: Number(assignedToId),
        due_date: dueDate,
      };
      if (isEdit) {
        await apiRequest(`/tasks/${editingTaskId}`, {
          method: "PATCH",
          body: JSON.stringify(payload),
        });
        showToast({
          type: "success",
          title: "Task updated",
          message: `"${payload.title}" has been updated and synced.`,
        });
      } else {
        await apiRequest("/tasks", {
          method: "POST",
          body: JSON.stringify(payload),
        });
        showToast({
          type: "success",
          title: "Task assigned",
          message: `"${payload.title}" is now Pending in Virtual HR's queue.`,
        });
      }
      resetTaskForm();
      await fetchLiveBoard();
    } catch (err) {
      showToast({
        type: "error",
        title: isEdit ? "Could not update task" : "Could not assign task",
        message: err.message,
      });
    } finally {
      setSubmitting(false);
    }
  }

  function selectStatusKpi(nextStatus) {
    setStatusFilter(nextStatus);
    if (activeView === "interviews") {
      setActiveView("overview");
    }
  }

  const pendingCount = tasks.filter((t) => t.status === "Pending").length;
  const inProgressCount = tasks.filter((t) => t.status === "In Progress").length;
  const completedCount = tasks.filter((t) => t.status === "Completed").length;

  return (
    <>
      <Navbar
        user={user}
        onNavigate={onNavigate}
        onLogout={onLogout}
        theme={theme}
        onToggleTheme={onToggleTheme}
        liveSyncInfo={liveSyncInfo}
      />

      <main className="container">
        <div className="page-header">
          <div>
            <h1 className="page-title">Employer Operations</h1>
            <p className="page-subtitle">
              Delegate HR initiatives to Virtual HR, monitor task execution live, and oversee scheduled candidate interview rooms.
            </p>
          </div>
          <div className="workspace-tabs" role="tablist" aria-label="Employer workspace view">
            <button
              type="button"
              role="tab"
              aria-selected={activeView === "overview"}
              className={`workspace-tab ${activeView === "overview" ? "workspace-tab-active" : ""}`}
              onClick={() => setActiveView("overview")}
            >
              Overview
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeView === "tasks"}
              className={`workspace-tab ${activeView === "tasks" ? "workspace-tab-active" : ""}`}
              onClick={() => setActiveView("tasks")}
            >
              <span>Tasks</span>
              <span className="workspace-tab-count">{tasks.length}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeView === "interviews"}
              className={`workspace-tab ${activeView === "interviews" ? "workspace-tab-active" : ""}`}
              onClick={() => setActiveView("interviews")}
            >
              <span>Interviews</span>
              <span className="workspace-tab-count">{interviews.length}</span>
            </button>
          </div>
        </div>

        <section className="kpi-grid" aria-label="Task and interview metrics">
          <button
            type="button"
            className={`kpi-card ${statusFilter === "All" && activeView !== "interviews" ? "kpi-card-active" : ""}`}
            onClick={() => selectStatusKpi("All")}
          >
            <div className="kpi-head">
              <span className="kpi-label">All Tasks</span>
              <CheckSquareIcon size={16} />
            </div>
            <div className="kpi-value">{tasks.length}</div>
            <span className="kpi-meta">{virtualHrUsers.length} HR coordinator(s)</span>
          </button>

          <button
            type="button"
            className={`kpi-card ${statusFilter === "Pending" && activeView !== "interviews" ? "kpi-card-active" : ""}`}
            onClick={() => selectStatusKpi(statusFilter === "Pending" ? "All" : "Pending")}
          >
            <div className="kpi-head">
              <span className="kpi-label">Pending</span>
              <BriefcaseIcon size={16} />
            </div>
            <div className="kpi-value">{pendingCount}</div>
            <span className="kpi-meta">Awaiting pickup</span>
          </button>

          <button
            type="button"
            className={`kpi-card ${statusFilter === "In Progress" && activeView !== "interviews" ? "kpi-card-active" : ""}`}
            onClick={() => selectStatusKpi(statusFilter === "In Progress" ? "All" : "In Progress")}
          >
            <div className="kpi-head">
              <span className="kpi-label">In Progress</span>
              <SpinnerIcon size={16} />
            </div>
            <div className="kpi-value">{inProgressCount}</div>
            <span className="kpi-meta">Active execution</span>
          </button>

          <button
            type="button"
            className={`kpi-card ${activeView === "interviews" ? "kpi-card-active" : statusFilter === "Completed" ? "kpi-card-active" : ""}`}
            onClick={() => selectStatusKpi(statusFilter === "Completed" ? "All" : "Completed")}
          >
            <div className="kpi-head">
              <span className="kpi-label">Completed</span>
              <CalendarIcon size={16} />
            </div>
            <div className="kpi-value">{completedCount}</div>
            <span className="kpi-meta">{interviews.length} scheduled interview(s)</span>
          </button>
        </section>

        <div className="dashboard-grid">
          <section ref={formCardRef} className="card sticky-panel">
            <div className="card-header">
              <h2 className="section-title">{editingTaskId ? "Edit HR Task" : "Assign HR Task"}</h2>
            </div>

            <form className="form" onSubmit={handleSubmitTask} noValidate>
              <div className="field">
                <label htmlFor="task-title" className="field-label">Title</label>
                <input
                  id="task-title"
                  type="text"
                  className={`input ${fieldErrors.title ? "input-error" : ""}`}
                  value={title}
                  onChange={(e) => {
                    setTitle(e.target.value);
                    if (fieldErrors.title) setFieldErrors((prev) => ({ ...prev, title: "" }));
                  }}
                  placeholder="Enter task title"
                />
                {fieldErrors.title && <span className="field-error">{fieldErrors.title}</span>}
              </div>

              <div className="field">
                <label htmlFor="task-desc" className="field-label">Description</label>
                <textarea
                  id="task-desc"
                  className={`textarea ${fieldErrors.description ? "input-error" : ""}`}
                  value={description}
                  onChange={(e) => {
                    setDescription(e.target.value);
                    if (fieldErrors.description) setFieldErrors((prev) => ({ ...prev, description: "" }));
                  }}
                  placeholder="Describe expectations and deliverables for Virtual HR"
                />
                {fieldErrors.description && <span className="field-error">{fieldErrors.description}</span>}
              </div>

              <div className="field">
                <label htmlFor="task-assignee" className="field-label">Assigned Person (Virtual HR)</label>
                <select
                  id="task-assignee"
                  className={`select ${fieldErrors.assignedToId ? "input-error" : ""}`}
                  value={assignedToId}
                  onChange={(e) => {
                    setAssignedToId(e.target.value);
                    if (fieldErrors.assignedToId) setFieldErrors((prev) => ({ ...prev, assignedToId: "" }));
                  }}
                >
                  {virtualHrUsers.length === 0 && <option value="">No Virtual HR users registered</option>}
                  {virtualHrUsers.map((hr) => (
                    <option key={hr.id} value={hr.id}>
                      {hr.name}{hr.job_title ? ` — ${hr.job_title}` : ""} ({hr.email})
                    </option>
                  ))}
                </select>
                {fieldErrors.assignedToId && <span className="field-error">{fieldErrors.assignedToId}</span>}
              </div>

              <div className="field">
                <label htmlFor="task-due-date" className="field-label">Due Date</label>
                <input
                  id="task-due-date"
                  type="date"
                  className={`input ${fieldErrors.dueDate ? "input-error" : ""}`}
                  value={dueDate}
                  onChange={(e) => {
                    setDueDate(e.target.value);
                    if (fieldErrors.dueDate) setFieldErrors((prev) => ({ ...prev, dueDate: "" }));
                  }}
                />
                {fieldErrors.dueDate && <span className="field-error">{fieldErrors.dueDate}</span>}
              </div>

              <div className="button-row">
                <button type="submit" className="btn btn-primary" disabled={submitting}>
                  {submitting ? <SpinnerIcon size={15} /> : <PlusIcon size={15} />}
                  <span>
                    {submitting ? "Saving..." : editingTaskId ? "Update Task" : "Assign Task"}
                  </span>
                </button>
                {editingTaskId && (
                  <button type="button" className="btn btn-secondary" onClick={resetTaskForm}>
                    Cancel Edit
                  </button>
                )}
              </div>
            </form>
          </section>

          <div className="stack">
            {(activeView === "overview" || activeView === "tasks") && (
              <section className="card">
                <div className="card-header">
                  <h2 className="section-title">Live Task Monitor</h2>
                  <span className="user-name">{tasks.length} total</span>
                </div>

                {loading ? (
                  <SkeletonCards count={3} />
                ) : (
                  <TaskList
                    tasks={tasks}
                    statusFilter={statusFilter}
                    onStatusFilterChange={setStatusFilter}
                    onEditTask={startEditTask}
                    onDeleteTask={(task) => setPendingDeleteTask(task)}
                    emptyTitle="No HR tasks assigned yet"
                    emptyDescription="Use the Assign HR Task panel on the left to delegate work to Virtual HR."
                  />
                )}
              </section>
            )}

            {(activeView === "overview" || activeView === "interviews") && (
              <section className="card">
                <div className="card-header">
                  <h2 className="section-title">Scheduled Interviews Overview</h2>
                  <span className="user-name">{interviews.length} scheduled</span>
                </div>

                {loading ? (
                  <SkeletonCards count={2} />
                ) : (
                  <InterviewList
                    interviews={interviews}
                    showCoordinator
                    openButtonLabel="Open Interview Room"
                    onOpenSession={(item) => setActiveInterview(item)}
                    emptyTitle="No candidate interviews scheduled yet"
                    emptyDescription="Interviews scheduled by Virtual HR will appear here automatically."
                  />
                )}
              </section>
            )}
          </div>
        </div>
      </main>

      <InterviewSessionModal
        interview={activeInterview}
        canEdit={false}
        onClose={() => setActiveInterview(null)}
      />

      <ConfirmModal
        open={Boolean(pendingDeleteTask)}
        title="Delete HR task?"
        message={
          pendingDeleteTask
            ? `Are you sure you want to delete "${pendingDeleteTask.title}"? Any linked interviews will remain scheduled without a task link.`
            : ""
        }
        confirmLabel="Delete Task"
        loading={deletingTask}
        onConfirm={confirmDeleteTask}
        onCancel={() => setPendingDeleteTask(null)}
      />
    </>
  );
}
