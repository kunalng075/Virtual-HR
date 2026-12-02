import { useState } from "react";
import {
  INTERVIEW_MODES,
  INTERVIEW_STATUSES,
  interviewModeBadgeClass,
  interviewStatusBadgeClass,
} from "../utils/formatters";
import { ChatIcon, CloseIcon, EditIcon, MicIcon, SearchIcon, TrashIcon, VideoIcon } from "./Icons";

const MODE_FILTERS = ["All", ...INTERVIEW_MODES];
const STATUS_FILTERS = ["All", ...INTERVIEW_STATUSES];

function ModeIcon({ mode }) {
  if (mode === "Video") return <VideoIcon size={13} />;
  if (mode === "Chat") return <ChatIcon size={13} />;
  return <MicIcon size={13} />;
}

export default function InterviewList({
  interviews,
  showCoordinator = false,
  openButtonLabel = "Open Interview Room",
  onOpenSession = null,
  onEditInterview = null,
  onDeleteInterview = null,
  emptyTitle = "No interviews scheduled yet",
  emptyDescription = "Add a candidate and schedule a Voice, Video, or Chat session.",
}) {
  const [modeFilter, setModeFilter] = useState("All");
  const [statusFilter, setStatusFilter] = useState("All");
  const [sortBy, setSortBy] = useState("upcoming");
  const [searchQuery, setSearchQuery] = useState("");

  const query = searchQuery.trim().toLowerCase();
  const visibleInterviews = interviews
    .filter((item) => {
      if (modeFilter !== "All" && item.interview_mode !== modeFilter) return false;
      if (statusFilter !== "All" && item.status !== statusFilter) return false;
      if (!query) return true;
      return (
        item.candidate_name.toLowerCase().includes(query) ||
        item.candidate_contact.toLowerCase().includes(query) ||
        item.interview_date.toLowerCase().includes(query) ||
        (item.notes || "").toLowerCase().includes(query) ||
        (item.task_title || "").toLowerCase().includes(query) ||
        (item.scheduled_by_name || "").toLowerCase().includes(query)
      );
    })
    .sort((a, b) => {
      if (sortBy === "upcoming") {
        const slotA = `${a.interview_date} ${a.interview_time}`;
        const slotB = `${b.interview_date} ${b.interview_time}`;
        return slotA.localeCompare(slotB);
      }
      return b.id - a.id;
    });

  const modeCounts = {
    All: interviews.length,
    Voice: interviews.filter((i) => i.interview_mode === "Voice").length,
    Video: interviews.filter((i) => i.interview_mode === "Video").length,
    Chat: interviews.filter((i) => i.interview_mode === "Chat").length,
  };

  function resetFilters() {
    setModeFilter("All");
    setStatusFilter("All");
    setSearchQuery("");
    setSortBy("upcoming");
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
              placeholder="Search interviews by candidate, task, date, or notes..."
              aria-label="Search interviews"
            />
            {searchQuery && (
              <button
                type="button"
                className="search-clear-btn"
                onClick={() => setSearchQuery("")}
                aria-label="Clear interview search"
              >
                <CloseIcon size={13} />
              </button>
            )}
          </div>
          <select
            className="select"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter interviews by status"
          >
            {STATUS_FILTERS.map((s) => (
              <option key={s} value={s}>
                Status: {s}
              </option>
            ))}
          </select>
          <select
            className="select"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            aria-label="Sort interviews"
          >
            <option value="upcoming">Sort: Upcoming Slot</option>
            <option value="newest">Sort: Recently Added</option>
          </select>
        </div>

        <div className="filter-bar" role="group" aria-label="Filter interviews by mode">
          {MODE_FILTERS.map((mode) => (
            <button
              key={mode}
              type="button"
              className={`filter-pill ${modeFilter === mode ? "filter-pill-active" : ""}`}
              onClick={() => setModeFilter(mode)}
            >
              <span>{mode}</span>
              <span className="filter-pill-count">{modeCounts[mode]}</span>
            </button>
          ))}
        </div>
      </div>

      {interviews.length === 0 ? (
        <div className="empty-state">
          <div className="empty-state-title">{emptyTitle}</div>
          <span>{emptyDescription}</span>
        </div>
      ) : visibleInterviews.length === 0 ? (
        <div className="empty-state">
          <div className="empty-state-title">No matching interviews</div>
          <span>Adjust your search text, status dropdown, or mode filter to view other sessions.</span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={resetFilters}>
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="list">
          {visibleInterviews.map((interview) => (
            <article key={interview.id} className="item-card">
              <div className="item-top">
                <div style={{ minWidth: 0 }}>
                  <h3 className="item-title">{interview.candidate_name}</h3>
                  <p className="item-desc">{interview.candidate_contact}</p>
                </div>
                <div className="button-row">
                  <span className={interviewStatusBadgeClass(interview.status)}>{interview.status}</span>
                  <span className={interviewModeBadgeClass(interview.interview_mode)}>
                    <ModeIcon mode={interview.interview_mode} />
                    <span>{interview.interview_mode}</span>
                  </span>
                </div>
              </div>

              {interview.notes && (
                <div className="item-note">
                  <strong>Notes:</strong> {interview.notes}
                </div>
              )}

              <div className="item-meta">
                <div className="meta-group">
                  <span>Date: <strong>{interview.interview_date}</strong></span>
                  <span>Time: <strong>{interview.interview_time}</strong></span>
                  {interview.task_title && <span>Task: <strong>{interview.task_title}</strong></span>}
                  {showCoordinator && interview.scheduled_by_name && (
                    <span>HR: <strong>{interview.scheduled_by_name}</strong></span>
                  )}
                </div>

                {(onOpenSession || onEditInterview || onDeleteInterview) && (
                  <div className="button-row">
                    {onOpenSession && (
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => onOpenSession(interview)}
                      >
                        {openButtonLabel}
                      </button>
                    )}
                    {onEditInterview && (
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => onEditInterview(interview)}
                      >
                        <EditIcon size={13} />
                        <span>Edit</span>
                      </button>
                    )}
                    {onDeleteInterview && (
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        onClick={() => onDeleteInterview(interview)}
                      >
                        <TrashIcon size={13} />
                        <span>Delete</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
