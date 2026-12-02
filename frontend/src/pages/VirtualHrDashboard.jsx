import { useCallback, useRef, useState } from "react";
import { apiRequest } from "../api/client";
import ConfirmModal from "../components/ConfirmModal";
import {
  CalendarIcon,
  CheckSquareIcon,
  CloseIcon,
  EditIcon,
  PlusIcon,
  SearchIcon,
  SpinnerIcon,
  TrashIcon,
  UsersIcon,
} from "../components/Icons";
import InterviewList from "../components/InterviewList";
import InterviewSessionModal from "../components/InterviewSessionModal";
import Navbar from "../components/Navbar";
import { SkeletonCards } from "../components/SkeletonList";
import TaskList from "../components/TaskList";
import { useToast } from "../components/ToastProvider";
import { useWorkspaceSync } from "../hooks/useLiveSync";
import { INTERVIEW_MODES, INTERVIEW_STATUSES } from "../utils/formatters";

const CANDIDATE_FILTERS = ["All", "With Interviews", "Available"];

export default function VirtualHrDashboard({
  user,
  onNavigate,
  onLogout,
  theme,
  onToggleTheme,
}) {
  const { showToast } = useToast();

  const [tasks, setTasks] = useState([]);
  const [candidates, setCandidates] = useState([]);
  const [interviews, setInterviews] = useState([]);
  const [updatingTaskId, setUpdatingTaskId] = useState(null);

  const [activeView, setActiveView] = useState("all"); // "all" | "tasks" | "interviews" | "candidates"
  const [actionTab, setActionTab] = useState("candidate"); // "candidate" | "interview"

  const [editingCandidateId, setEditingCandidateId] = useState(null);
  const [candidateName, setCandidateName] = useState("");
  const [candidateContact, setCandidateContact] = useState("");
  const [candidateNotes, setCandidateNotes] = useState("");
  const [candidateSearch, setCandidateSearch] = useState("");
  const [candidateFilter, setCandidateFilter] = useState("All");
  const [candidateSort, setCandidateSort] = useState("newest");
  const [candidateFieldErrors, setCandidateFieldErrors] = useState({});
  const [savingCandidate, setSavingCandidate] = useState(false);

  const [pendingDeleteCandidate, setPendingDeleteCandidate] = useState(null);
  const [deletingCandidate, setDeletingCandidate] = useState(false);

  const [editingInterviewId, setEditingInterviewId] = useState(null);
  const [selectedCandidateId, setSelectedCandidateId] = useState("");
  const [selectedTaskId, setSelectedTaskId] = useState("");
  const [interviewDate, setInterviewDate] = useState("");
  const [interviewTime, setInterviewTime] = useState("");
  const [interviewMode, setInterviewMode] = useState("Video");
  const [interviewStatus, setInterviewStatus] = useState("Scheduled");
  const [interviewNotes, setInterviewNotes] = useState("");
  const [interviewFieldErrors, setInterviewFieldErrors] = useState({});
  const [schedulingInterview, setSchedulingInterview] = useState(false);

  const [pendingDeleteInterview, setPendingDeleteInterview] = useState(null);
  const [deletingInterview, setDeletingInterview] = useState(false);

  const [activeSession, setActiveSession] = useState(null);
  const activeSessionRef = useRef(null);
  activeSessionRef.current = activeSession;
  const actionPanelRef = useRef(null);

  const fetchWorkspaceData = useCallback(async () => {
    const [taskList, candidateList, interviewList] = await Promise.all([
      apiRequest("/tasks"),
      apiRequest("/candidates"),
      apiRequest("/interviews"),
    ]);
    setTasks(taskList);
    setCandidates(candidateList);
    setInterviews(interviewList);
    setSelectedCandidateId((prev) => {
      if (prev && candidateList.some((c) => String(c.id) === String(prev))) {
        return prev;
      }
      return candidateList[0] ? String(candidateList[0].id) : "";
    });
    if (activeSessionRef.current) {
      const syncedSession = interviewList.find((item) => item.id === activeSessionRef.current.id);
      setActiveSession(syncedSession || null);
    }
  }, []);

  const { loading, refresh: loadWorkspace, liveSyncInfo } = useWorkspaceSync(fetchWorkspaceData, showToast);

  async function handleStatusChange(taskId, newStatus, progressNote = "") {
    setUpdatingTaskId(taskId);
    try {
      const updated = await apiRequest(`/tasks/${taskId}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status: newStatus, progress_note: progressNote }),
      });
      setTasks((prev) => prev.map((t) => (t.id === taskId ? updated : t)));
      showToast({
        type: "success",
        title: "Task updated",
        message: `"${updated.title}" is now ${updated.status} and visible to the Employer.`,
      });
    } catch (err) {
      showToast({
        type: "error",
        title: "Could not update task",
        message: err.message,
      });
    } finally {
      setUpdatingTaskId(null);
    }
  }

  function resetCandidateForm() {
    setEditingCandidateId(null);
    setCandidateName("");
    setCandidateContact("");
    setCandidateNotes("");
    setCandidateFieldErrors({});
  }

  function startEditCandidate(cand) {
    setActionTab("candidate");
    setEditingCandidateId(cand.id);
    setCandidateName(cand.name);
    setCandidateContact(cand.contact_details);
    setCandidateNotes(cand.notes || "");
    setCandidateFieldErrors({});
    actionPanelRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  function startScheduleForCandidate(cand) {
    resetInterviewForm();
    setActionTab("interview");
    setSelectedCandidateId(String(cand.id));
    actionPanelRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  async function confirmDeleteCandidate() {
    if (!pendingDeleteCandidate) return;
    const target = pendingDeleteCandidate;
    setDeletingCandidate(true);

    try {
      await apiRequest(`/candidates/${target.id}`, { method: "DELETE" });
      if (editingCandidateId === target.id) resetCandidateForm();
      if (activeSession?.candidate_id === target.id) setActiveSession(null);
      if (
        editingInterviewId &&
        interviews.some((i) => i.id === editingInterviewId && i.candidate_id === target.id)
      ) {
        resetInterviewForm();
      }
      setCandidates((prev) => prev.filter((c) => c.id !== target.id));
      setInterviews((prev) => prev.filter((i) => i.candidate_id !== target.id));
      if (selectedCandidateId === String(target.id)) {
        setSelectedCandidateId("");
      }
      setPendingDeleteCandidate(null);
      showToast({
        type: "success",
        title: "Candidate removed",
        message:
          target.interviews_count > 0
            ? `${target.name} and their ${target.interviews_count} linked interview(s) were removed from all views.`
            : `${target.name} was deleted from your candidate directory.`,
      });
      await loadWorkspace();
    } catch (err) {
      setPendingDeleteCandidate(null);
      showToast({
        type: "error",
        title: "Cannot delete candidate",
        message: err.message,
      });
    } finally {
      setDeletingCandidate(false);
    }
  }

  async function handleSaveCandidate(event) {
    event.preventDefault();

    const nextErrors = {};
    if (!candidateName.trim()) nextErrors.name = "Candidate name is required.";
    if (!candidateContact.trim()) nextErrors.contact = "Contact details are required.";

    if (Object.keys(nextErrors).length > 0) {
      setCandidateFieldErrors(nextErrors);
      showToast({
        type: "error",
        title: "Check candidate details",
        message: "Enter both candidate name and contact details.",
      });
      return;
    }
    setCandidateFieldErrors({});

    const isEdit = Boolean(editingCandidateId);
    setSavingCandidate(true);

    try {
      const payload = {
        name: candidateName.trim(),
        contact_details: candidateContact.trim(),
        notes: candidateNotes.trim(),
      };
      if (isEdit) {
        const updated = await apiRequest(`/candidates/${editingCandidateId}`, {
          method: "PATCH",
          body: JSON.stringify(payload),
        });
        setCandidates((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
        showToast({
          type: "success",
          title: "Candidate updated",
          message: `Updated details for ${updated.name} across all schedules.`,
        });
      } else {
        const created = await apiRequest("/candidates", {
          method: "POST",
          body: JSON.stringify(payload),
        });
        setCandidates((prev) => [created, ...prev]);
        setSelectedCandidateId(String(created.id));
        showToast({
          type: "success",
          title: "Candidate added",
          message: `${created.name} added to your directory and ready for interview scheduling.`,
        });
      }
      resetCandidateForm();
      await loadWorkspace();
    } catch (err) {
      showToast({
        type: "error",
        title: isEdit ? "Could not update candidate" : "Could not add candidate",
        message: err.message,
      });
    } finally {
      setSavingCandidate(false);
    }
  }

  function resetInterviewForm() {
    setEditingInterviewId(null);
    setInterviewDate("");
    setInterviewTime("");
    setInterviewMode("Video");
    setInterviewStatus("Scheduled");
    setSelectedTaskId("");
    setInterviewNotes("");
    setInterviewFieldErrors({});
  }

  function startEditInterview(interview) {
    setActionTab("interview");
    setEditingInterviewId(interview.id);
    setSelectedCandidateId(String(interview.candidate_id));
    setSelectedTaskId(interview.task_id ? String(interview.task_id) : "");
    setInterviewDate(interview.interview_date);
    setInterviewTime(interview.interview_time);
    setInterviewMode(interview.interview_mode);
    setInterviewStatus(interview.status);
    setInterviewNotes(interview.notes || "");
    setInterviewFieldErrors({});
    actionPanelRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  async function confirmDeleteInterview() {
    if (!pendingDeleteInterview) return;
    const target = pendingDeleteInterview;
    setDeletingInterview(true);

    try {
      await apiRequest(`/interviews/${target.id}`, { method: "DELETE" });
      if (editingInterviewId === target.id) resetInterviewForm();
      if (activeSession?.id === target.id) setActiveSession(null);
      setInterviews((prev) => prev.filter((item) => item.id !== target.id));
      setPendingDeleteInterview(null);
      showToast({
        type: "success",
        title: "Interview deleted",
        message: `Removed ${target.candidate_name}'s ${target.interview_mode} interview from all schedules.`,
      });
      await loadWorkspace();
    } catch (err) {
      setPendingDeleteInterview(null);
      showToast({
        type: "error",
        title: "Could not delete interview",
        message: err.message,
      });
    } finally {
      setDeletingInterview(false);
    }
  }

  async function handleSaveInterview(event) {
    event.preventDefault();

    const nextErrors = {};
    if (!selectedCandidateId) nextErrors.candidate = "Add or select a candidate first.";
    if (!interviewDate) nextErrors.date = "Date is required.";
    if (!interviewTime) nextErrors.time = "Time is required.";
    if (!interviewMode) nextErrors.mode = "Select Voice, Video, or Chat.";

    if (Object.keys(nextErrors).length > 0) {
      setInterviewFieldErrors(nextErrors);
      showToast({
        type: "error",
        title: "Check interview details",
        message: "Complete candidate, date, time, and interview mode.",
      });
      return;
    }
    setInterviewFieldErrors({});

    const isEdit = Boolean(editingInterviewId);
    setSchedulingInterview(true);

    try {
      const payload = {
        candidate_id: Number(selectedCandidateId),
        task_id: selectedTaskId ? Number(selectedTaskId) : null,
        interview_date: interviewDate,
        interview_time: interviewTime,
        interview_mode: interviewMode,
        notes: interviewNotes.trim(),
      };
      if (isEdit) {
        payload.status = interviewStatus;
        const updated = await apiRequest(`/interviews/${editingInterviewId}`, {
          method: "PATCH",
          body: JSON.stringify(payload),
        });
        setInterviews((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
        if (activeSession?.id === updated.id) setActiveSession(updated);
        showToast({
          type: "success",
          title: "Interview updated",
          message: `Updated ${updated.interview_mode} session with ${updated.candidate_name} (${updated.interview_date} at ${updated.interview_time}).`,
        });
      } else {
        const created = await apiRequest("/interviews", {
          method: "POST",
          body: JSON.stringify(payload),
        });
        setInterviews((prev) => [created, ...prev]);
        showToast({
          type: "success",
          title: "Interview scheduled",
          message: `${created.interview_mode} session with ${created.candidate_name} on ${created.interview_date} at ${created.interview_time}.`,
        });
      }
      resetInterviewForm();
      await loadWorkspace();
    } catch (err) {
      showToast({
        type: "error",
        title: isEdit ? "Could not update interview" : "Could not schedule interview",
        message: err.message,
      });
    } finally {
      setSchedulingInterview(false);
    }
  }

  function resetCandidateFilters() {
    setCandidateSearch("");
    setCandidateFilter("All");
    setCandidateSort("newest");
  }

  const candQuery = candidateSearch.trim().toLowerCase();
  const visibleCandidates = candidates
    .filter((c) => {
      if (candidateFilter === "With Interviews" && c.interviews_count === 0) return false;
      if (candidateFilter === "Available" && c.interviews_count > 0) return false;
      if (!candQuery) return true;
      return (
        c.name.toLowerCase().includes(candQuery) ||
        c.contact_details.toLowerCase().includes(candQuery) ||
        (c.notes || "").toLowerCase().includes(candQuery)
      );
    })
    .sort((a, b) => {
      if (candidateSort === "name") return a.name.localeCompare(b.name);
      if (candidateSort === "interviews") return b.interviews_count - a.interviews_count || b.id - a.id;
      return b.id - a.id;
    });

  const candidateFilterCounts = {
    All: candidates.length,
    "With Interviews": candidates.filter((c) => c.interviews_count > 0).length,
    Available: candidates.filter((c) => c.interviews_count === 0).length,
  };

  const openTaskCount = tasks.filter((t) => t.status !== "Completed").length;
  const completedTaskCount = tasks.filter((t) => t.status === "Completed").length;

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
            <h1 className="page-title">Virtual HR Console</h1>
            <p className="page-subtitle">
              Execute delegated employer tasks, maintain candidate records, and host scheduled interview rooms.
            </p>
          </div>
          <div className="workspace-tabs" role="tablist" aria-label="Virtual HR workspace sections">
            <button
              type="button"
              role="tab"
              aria-selected={activeView === "all"}
              className={`workspace-tab ${activeView === "all" ? "workspace-tab-active" : ""}`}
              onClick={() => setActiveView("all")}
            >
              All Sections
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
            <button
              type="button"
              role="tab"
              aria-selected={activeView === "candidates"}
              className={`workspace-tab ${activeView === "candidates" ? "workspace-tab-active" : ""}`}
              onClick={() => setActiveView("candidates")}
            >
              <span>Candidates</span>
              <span className="workspace-tab-count">{candidates.length}</span>
            </button>
          </div>
        </div>

        <section className="kpi-grid" aria-label="Virtual HR operational summary">
          <button
            type="button"
            className={`kpi-card ${activeView === "tasks" ? "kpi-card-active" : ""}`}
            onClick={() => setActiveView("tasks")}
          >
            <div className="kpi-head">
              <span className="kpi-label">Assigned Tasks</span>
              <CheckSquareIcon size={16} />
            </div>
            <div className="kpi-value">{tasks.length}</div>
            <span className="kpi-meta">{openTaskCount} open • {completedTaskCount} done</span>
          </button>

          <button
            type="button"
            className={`kpi-card ${activeView === "interviews" ? "kpi-card-active" : ""}`}
            onClick={() => {
              setActiveView("interviews");
              setActionTab("interview");
            }}
          >
            <div className="kpi-head">
              <span className="kpi-label">Scheduled Interviews</span>
              <CalendarIcon size={16} />
            </div>
            <div className="kpi-value">{interviews.length}</div>
            <span className="kpi-meta">Voice, Video &amp; Chat rooms</span>
          </button>

          <button
            type="button"
            className={`kpi-card ${activeView === "candidates" ? "kpi-card-active" : ""}`}
            onClick={() => {
              setActiveView("candidates");
              setActionTab("candidate");
            }}
          >
            <div className="kpi-head">
              <span className="kpi-label">Candidate Directory</span>
              <UsersIcon size={16} />
            </div>
            <div className="kpi-value">{candidates.length}</div>
            <span className="kpi-meta">{candidateFilterCounts.Available} awaiting interview</span>
          </button>

          <button
            type="button"
            className={`kpi-card ${activeView === "all" ? "kpi-card-active" : ""}`}
            onClick={() => setActiveView("all")}
          >
            <div className="kpi-head">
              <span className="kpi-label">Open Queue</span>
              <SpinnerIcon size={16} />
            </div>
            <div className="kpi-value">{openTaskCount}</div>
            <span className="kpi-meta">Tasks needing action</span>
          </button>
        </section>

        <div className="dashboard-grid">
          <section ref={actionPanelRef} className="card sticky-panel">
            <div className="tab-group tab-group-2" style={{ marginBottom: 16 }} role="tablist" aria-label="Quick creation and editing forms">
              <button
                type="button"
                role="tab"
                aria-selected={actionTab === "candidate"}
                className={`tab-btn ${actionTab === "candidate" ? "tab-btn-active" : ""}`}
                onClick={() => setActionTab("candidate")}
              >
                {editingCandidateId ? "Edit Candidate" : "Add Candidate"}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={actionTab === "interview"}
                className={`tab-btn ${actionTab === "interview" ? "tab-btn-active" : ""}`}
                onClick={() => setActionTab("interview")}
              >
                {editingInterviewId ? "Edit Interview" : "Schedule Interview"}
              </button>
            </div>

            {actionTab === "candidate" && (
              <>
                <div className="card-header">
                  <h2 className="section-title">{editingCandidateId ? "Edit Candidate" : "Add Candidate"}</h2>
                </div>

                <form className="form" onSubmit={handleSaveCandidate} noValidate>
                  <div className="field">
                    <label htmlFor="cand-name" className="field-label">Candidate Name</label>
                    <input
                      id="cand-name"
                      type="text"
                      className={`input ${candidateFieldErrors.name ? "input-error" : ""}`}
                      value={candidateName}
                      onChange={(e) => {
                        setCandidateName(e.target.value);
                        if (candidateFieldErrors.name) setCandidateFieldErrors((prev) => ({ ...prev, name: "" }));
                      }}
                      placeholder="Full name"
                    />
                    {candidateFieldErrors.name && <span className="field-error">{candidateFieldErrors.name}</span>}
                  </div>

                  <div className="field">
                    <label htmlFor="cand-contact" className="field-label">Contact Details</label>
                    <input
                      id="cand-contact"
                      type="text"
                      className={`input ${candidateFieldErrors.contact ? "input-error" : ""}`}
                      value={candidateContact}
                      onChange={(e) => {
                        setCandidateContact(e.target.value);
                        if (candidateFieldErrors.contact) setCandidateFieldErrors((prev) => ({ ...prev, contact: "" }));
                      }}
                      placeholder="Email or phone number"
                    />
                    {candidateFieldErrors.contact && <span className="field-error">{candidateFieldErrors.contact}</span>}
                  </div>

                  <div className="field">
                    <label htmlFor="cand-notes" className="field-label">Notes (Optional)</label>
                    <input
                      id="cand-notes"
                      type="text"
                      className="input"
                      value={candidateNotes}
                      onChange={(e) => setCandidateNotes(e.target.value)}
                      placeholder="Role, skills, or availability note"
                    />
                  </div>

                  <div className="button-row">
                    <button type="submit" className="btn btn-primary" disabled={savingCandidate}>
                      {savingCandidate ? <SpinnerIcon size={14} /> : <PlusIcon size={14} />}
                      <span>
                        {savingCandidate ? "Saving..." : editingCandidateId ? "Update Candidate" : "Add Candidate"}
                      </span>
                    </button>
                    {editingCandidateId && (
                      <button type="button" className="btn btn-secondary" onClick={resetCandidateForm}>
                        Cancel
                      </button>
                    )}
                  </div>
                </form>
              </>
            )}

            {actionTab === "interview" && (
              <>
                <div className="card-header">
                  <h2 className="section-title">
                    {editingInterviewId ? "Edit Scheduled Interview" : "Schedule Interview"}
                  </h2>
                </div>

                <form className="form" onSubmit={handleSaveInterview} noValidate>
                  <div className="field">
                    <label htmlFor="int-candidate" className="field-label">Candidate</label>
                    <select
                      id="int-candidate"
                      className={`select ${interviewFieldErrors.candidate ? "input-error" : ""}`}
                      value={selectedCandidateId}
                      onChange={(e) => {
                        setSelectedCandidateId(e.target.value);
                        if (interviewFieldErrors.candidate) setInterviewFieldErrors((prev) => ({ ...prev, candidate: "" }));
                      }}
                    >
                      {candidates.length === 0 && <option value="">Add a candidate first</option>}
                      {candidates.map((cand) => (
                        <option key={cand.id} value={cand.id}>
                          {cand.name} ({cand.contact_details})
                        </option>
                      ))}
                    </select>
                    {interviewFieldErrors.candidate && (
                      <span className="field-error">{interviewFieldErrors.candidate}</span>
                    )}
                  </div>

                  <div className="form-row-2">
                    <div className="field">
                      <label htmlFor="int-date" className="field-label">Date</label>
                      <input
                        id="int-date"
                        type="date"
                        className={`input ${interviewFieldErrors.date ? "input-error" : ""}`}
                        value={interviewDate}
                        onChange={(e) => {
                          setInterviewDate(e.target.value);
                          if (interviewFieldErrors.date) setInterviewFieldErrors((prev) => ({ ...prev, date: "" }));
                        }}
                      />
                      {interviewFieldErrors.date && <span className="field-error">{interviewFieldErrors.date}</span>}
                    </div>

                    <div className="field">
                      <label htmlFor="int-time" className="field-label">Time</label>
                      <input
                        id="int-time"
                        type="time"
                        className={`input ${interviewFieldErrors.time ? "input-error" : ""}`}
                        value={interviewTime}
                        onChange={(e) => {
                          setInterviewTime(e.target.value);
                          if (interviewFieldErrors.time) setInterviewFieldErrors((prev) => ({ ...prev, time: "" }));
                        }}
                      />
                      {interviewFieldErrors.time && <span className="field-error">{interviewFieldErrors.time}</span>}
                    </div>
                  </div>

                  <div className="field">
                    <label htmlFor="int-mode" className="field-label">Interview Mode</label>
                    <select
                      id="int-mode"
                      className="select"
                      value={interviewMode}
                      onChange={(e) => setInterviewMode(e.target.value)}
                    >
                      {INTERVIEW_MODES.map((mode) => (
                        <option key={mode} value={mode}>
                          {mode}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="field">
                    <label htmlFor="int-task" className="field-label">Linked HR Task (Optional)</label>
                    <select
                      id="int-task"
                      className="select"
                      value={selectedTaskId}
                      onChange={(e) => setSelectedTaskId(e.target.value)}
                    >
                      <option value="">None (Standalone interview)</option>
                      {tasks.map((task) => (
                        <option key={task.id} value={task.id}>
                          #{task.id}: {task.title}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="field">
                    <label htmlFor="int-notes" className="field-label">Notes (Optional)</label>
                    <input
                      id="int-notes"
                      type="text"
                      className="input"
                      value={interviewNotes}
                      onChange={(e) => setInterviewNotes(e.target.value)}
                      placeholder="Agenda or round instructions"
                    />
                  </div>

                  {editingInterviewId && (
                    <div className="field">
                      <label htmlFor="int-status" className="field-label">Interview Status</label>
                      <select
                        id="int-status"
                        className="select"
                        value={interviewStatus}
                        onChange={(e) => setInterviewStatus(e.target.value)}
                      >
                        {INTERVIEW_STATUSES.map((statusOption) => (
                          <option key={statusOption} value={statusOption}>
                            {statusOption}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div className="button-row">
                    <button type="submit" className="btn btn-primary" disabled={schedulingInterview}>
                      {schedulingInterview ? <SpinnerIcon size={15} /> : <PlusIcon size={15} />}
                      <span>
                        {schedulingInterview
                          ? "Saving..."
                          : editingInterviewId
                            ? "Update Interview"
                            : "Schedule Interview"}
                      </span>
                    </button>
                    {editingInterviewId && (
                      <button type="button" className="btn btn-secondary" onClick={resetInterviewForm}>
                        Cancel
                      </button>
                    )}
                  </div>
                </form>
              </>
            )}
          </section>

          <div className="stack">
            {(activeView === "all" || activeView === "tasks") && (
              <section className="card">
                <div className="card-header">
                  <h2 className="section-title">Assigned Tasks</h2>
                  <span className="user-name">{tasks.length} assigned</span>
                </div>

                {loading ? (
                  <SkeletonCards count={3} />
                ) : (
                  <TaskList
                    tasks={tasks}
                    canUpdateStatus
                    updatingTaskId={updatingTaskId}
                    onStatusChange={handleStatusChange}
                    emptyTitle="No tasks assigned to you yet"
                    emptyDescription="When an Employer delegates HR tasks to your account, they will sync here automatically."
                  />
                )}
              </section>
            )}

            {(activeView === "all" || activeView === "interviews") && (
              <section className="card">
                <div className="card-header">
                  <h2 className="section-title">Scheduled Interviews</h2>
                  <span className="user-name">{interviews.length} scheduled</span>
                </div>

                {loading ? (
                  <SkeletonCards count={2} />
                ) : (
                  <InterviewList
                    interviews={interviews}
                    onOpenSession={(interview) => setActiveSession(interview)}
                    onEditInterview={startEditInterview}
                    onDeleteInterview={(interview) => setPendingDeleteInterview(interview)}
                    emptyTitle="No interviews scheduled yet"
                    emptyDescription="Add a candidate and pick Voice, Video, or Chat in the form to schedule a session."
                  />
                )}
              </section>
            )}

            {(activeView === "all" || activeView === "candidates") && (
              <section className="card">
                <div className="card-header">
                  <h2 className="section-title">Candidates Directory</h2>
                  <span className="user-name">{candidates.length} total</span>
                </div>

                <div className="toolbar">
                  <div className="toolbar-row">
                    <div className="search-wrap">
                      <span className="search-icon"><SearchIcon size={15} /></span>
                      <input
                        type="text"
                        className={`input ${candidateSearch ? "input-has-clear" : ""}`}
                        value={candidateSearch}
                        onChange={(e) => setCandidateSearch(e.target.value)}
                        placeholder="Search candidates by name, contact, or notes..."
                        aria-label="Search candidates"
                      />
                      {candidateSearch && (
                        <button
                          type="button"
                          className="search-clear-btn"
                          onClick={() => setCandidateSearch("")}
                          aria-label="Clear candidate search"
                        >
                          <CloseIcon size={13} />
                        </button>
                      )}
                    </div>
                    <select
                      className="select"
                      value={candidateSort}
                      onChange={(e) => setCandidateSort(e.target.value)}
                      aria-label="Sort candidates"
                    >
                      <option value="newest">Sort: Recently Added</option>
                      <option value="name">Sort: Name (A–Z)</option>
                      <option value="interviews">Sort: Most Interviews</option>
                    </select>
                  </div>

                  <div className="filter-bar" role="group" aria-label="Filter candidates">
                    {CANDIDATE_FILTERS.map((filterOption) => (
                      <button
                        key={filterOption}
                        type="button"
                        className={`filter-pill ${candidateFilter === filterOption ? "filter-pill-active" : ""}`}
                        onClick={() => setCandidateFilter(filterOption)}
                      >
                        <span>{filterOption}</span>
                        <span className="filter-pill-count">{candidateFilterCounts[filterOption]}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {loading ? (
                  <SkeletonCards count={2} />
                ) : candidates.length === 0 ? (
                  <div className="empty-state">
                    <div className="empty-state-title">No candidates added yet</div>
                    <span>Use the Add Candidate form on the left to build your candidate directory.</span>
                  </div>
                ) : visibleCandidates.length === 0 ? (
                  <div className="empty-state">
                    <div className="empty-state-title">No matching candidates</div>
                    <span>Try clearing your search term or switching candidate filter tabs.</span>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={resetCandidateFilters}>
                      Reset Filters
                    </button>
                  </div>
                ) : (
                  <div className="list">
                    {visibleCandidates.map((cand) => (
                      <article key={cand.id} className="item-card">
                        <div className="item-top">
                          <div style={{ minWidth: 0 }}>
                            <h3 className="item-title">{cand.name}</h3>
                            <p className="item-desc">{cand.contact_details}</p>
                          </div>
                          <span className={`badge ${cand.interviews_count > 0 ? "badge-in-progress" : "badge-pending"}`}>
                            {cand.interviews_count} {cand.interviews_count === 1 ? "interview" : "interviews"}
                          </span>
                        </div>

                        {cand.notes && <div className="item-note">{cand.notes}</div>}

                        <div className="item-meta">
                          <div className="button-row">
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => startScheduleForCandidate(cand)}
                            >
                              <CalendarIcon size={13} />
                              <span>Schedule</span>
                            </button>
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => startEditCandidate(cand)}
                            >
                              <EditIcon size={13} />
                              <span>Edit</span>
                            </button>
                            <button
                              type="button"
                              className="btn btn-danger btn-sm"
                              onClick={() => setPendingDeleteCandidate(cand)}
                            >
                              <TrashIcon size={13} />
                              <span>Delete</span>
                            </button>
                          </div>
                        </div>
                      </article>
                    ))}
                  </div>
                )}
              </section>
            )}
          </div>
        </div>
      </main>

      <InterviewSessionModal
        interview={activeSession}
        canEdit
        candidates={candidates}
        tasks={tasks}
        onClose={() => setActiveSession(null)}
        onInterviewUpdated={(updated) => {
          setInterviews((prev) => prev.map((i) => (i.id === updated.id ? updated : i)));
          setActiveSession(updated);
          loadWorkspace();
        }}
        onInterviewDeleted={(deletedId) => {
          setInterviews((prev) => prev.filter((i) => i.id !== deletedId));
          if (editingInterviewId === deletedId) resetInterviewForm();
          loadWorkspace();
        }}
      />

      <ConfirmModal
        open={Boolean(pendingDeleteInterview)}
        title="Delete scheduled interview?"
        message={
          pendingDeleteInterview
            ? `Are you sure you want to delete the ${pendingDeleteInterview.interview_mode} interview with ${pendingDeleteInterview.candidate_name} on ${pendingDeleteInterview.interview_date} at ${pendingDeleteInterview.interview_time}?`
            : ""
        }
        confirmLabel="Delete Interview"
        loading={deletingInterview}
        onConfirm={confirmDeleteInterview}
        onCancel={() => setPendingDeleteInterview(null)}
      />

      <ConfirmModal
        open={Boolean(pendingDeleteCandidate)}
        title="Delete candidate?"
        message={
          pendingDeleteCandidate
            ? pendingDeleteCandidate.interviews_count > 0
              ? `Are you sure you want to remove ${pendingDeleteCandidate.name}? This will also delete their ${pendingDeleteCandidate.interviews_count} scheduled interview(s) from both HR and Employer views.`
              : `Are you sure you want to remove ${pendingDeleteCandidate.name} from your candidate directory?`
            : ""
        }
        confirmLabel="Delete Candidate"
        loading={deletingCandidate}
        onConfirm={confirmDeleteCandidate}
        onCancel={() => setPendingDeleteCandidate(null)}
      />
    </>
  );
}
