import { useCallback, useEffect, useRef, useState } from "react";
import { apiRequest } from "../api/client";
import {
  INTERVIEW_MODES,
  INTERVIEW_STATUSES,
  formatShortTime,
  interviewModeBadgeClass,
} from "../utils/formatters";
import ConfirmModal from "./ConfirmModal";
import { ChatIcon, CloseIcon, MicIcon, SpinnerIcon, TrashIcon, VideoIcon } from "./Icons";
import { useToast } from "./ToastProvider";

export default function InterviewSessionModal({
  interview,
  canEdit,
  candidates = [],
  tasks = [],
  onClose,
  onInterviewUpdated,
  onInterviewDeleted,
}) {
  const { showToast } = useToast();

  const [candidateValue, setCandidateValue] = useState(
    interview?.candidate_id ? String(interview.candidate_id) : ""
  );
  const [taskValue, setTaskValue] = useState(interview?.task_id ? String(interview.task_id) : "");
  const [dateValue, setDateValue] = useState(interview?.interview_date || "");
  const [timeValue, setTimeValue] = useState(interview?.interview_time || "");
  const [modeValue, setModeValue] = useState(interview?.interview_mode || "Video");
  const [statusValue, setStatusValue] = useState(interview?.status || "Scheduled");
  const [notesValue, setNotesValue] = useState(interview?.notes || "");
  const [savingMeta, setSavingMeta] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  const [messages, setMessages] = useState([]);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [messageDraft, setMessageDraft] = useState("");
  const [sendingMsg, setSendingMsg] = useState(false);

  const chatBoxRef = useRef(null);
  const chatInputRef = useRef(null);
  const prevMsgCountRef = useRef(0);

  const interviewId = interview?.id;

  const loadMessages = useCallback(async ({ initial = false } = {}) => {
    if (!interviewId) return;
    if (initial) setLoadingMsgs(true);
    try {
      const list = await apiRequest(`/interviews/${interviewId}/messages`);
      setMessages(list);
    } catch (err) {
      if (initial) {
        showToast({
          type: "error",
          title: "Could not load chat",
          message: err.message,
        });
      }
    } finally {
      if (initial) setLoadingMsgs(false);
    }
  }, [interviewId, showToast]);

  useEffect(() => {
    if (!interview) return;
    setCandidateValue(interview.candidate_id ? String(interview.candidate_id) : "");
    setTaskValue(interview.task_id ? String(interview.task_id) : "");
    setDateValue(interview.interview_date || "");
    setTimeValue(interview.interview_time || "");
    setModeValue(interview.interview_mode || "Video");
    setStatusValue(interview.status || "Scheduled");
    setNotesValue(interview.notes || "");
  }, [
    interview?.id,
    interview?.candidate_id,
    interview?.task_id,
    interview?.interview_date,
    interview?.interview_time,
    interview?.interview_mode,
    interview?.status,
    interview?.notes,
  ]);

  useEffect(() => {
    if (!interviewId) return undefined;
    setConfirmDeleteOpen(false);
    prevMsgCountRef.current = 0;
    loadMessages({ initial: true });

    const msgTimer = setInterval(() => loadMessages({ initial: false }), 2500);
    return () => clearInterval(msgTimer);
  }, [interviewId, loadMessages]);

  useEffect(() => {
    if (!interviewId || !interview?.updated_at) return;
    loadMessages({ initial: false });
  }, [interviewId, interview?.updated_at, loadMessages]);

  useEffect(() => {
    if (!chatBoxRef.current) return;
    if (messages.length !== prevMsgCountRef.current) {
      chatBoxRef.current.scrollTop = chatBoxRef.current.scrollHeight;
      prevMsgCountRef.current = messages.length;
    }
  }, [messages.length]);

  useEffect(() => {
    if (!interviewId) return undefined;
    function onKeyDown(event) {
      if (event.key === "Escape" && !confirmDeleteOpen) onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [interviewId, confirmDeleteOpen, onClose]);

  if (!interview) return null;

  async function handleSaveMeta(event) {
    event.preventDefault();
    if (!dateValue || !timeValue) {
      showToast({
        type: "error",
        title: "Missing schedule",
        message: "Interview date and time are required.",
      });
      return;
    }

    setSavingMeta(true);
    try {
      const bodyPayload = {
        interview_date: dateValue,
        interview_time: timeValue,
        interview_mode: modeValue,
        status: statusValue,
        notes: notesValue.trim(),
      };
      if (candidates.length > 0 && candidateValue) {
        bodyPayload.candidate_id = Number(candidateValue);
      }
      if (tasks.length > 0 || interview.task_id !== null) {
        bodyPayload.task_id = taskValue ? Number(taskValue) : null;
      }

      const updated = await apiRequest(`/interviews/${interview.id}`, {
        method: "PATCH",
        body: JSON.stringify(bodyPayload),
      });
      onInterviewUpdated?.(updated);
      showToast({
        type: "success",
        title: "Interview updated",
        message: `${updated.interview_mode} session with ${updated.candidate_name} on ${updated.interview_date} at ${updated.interview_time} (${updated.status}).`,
      });
    } catch (err) {
      showToast({
        type: "error",
        title: "Could not save interview",
        message: err.message,
      });
    } finally {
      setSavingMeta(false);
    }
  }

  async function handleConfirmDelete() {
    setSavingMeta(true);
    try {
      await apiRequest(`/interviews/${interview.id}`, { method: "DELETE" });
      setConfirmDeleteOpen(false);
      onInterviewDeleted?.(interview.id);
      showToast({
        type: "success",
        title: "Interview deleted",
        message: `Removed ${interview.candidate_name}'s interview from the schedule.`,
      });
      onClose();
    } catch (err) {
      setConfirmDeleteOpen(false);
      showToast({
        type: "error",
        title: "Could not delete interview",
        message: err.message,
      });
    } finally {
      setSavingMeta(false);
    }
  }

  async function handleSendMessage(event) {
    event.preventDefault();
    const draft = messageDraft.trim();
    if (!draft || sendingMsg) return;
    setSendingMsg(true);
    try {
      const created = await apiRequest(`/interviews/${interview.id}/messages`, {
        method: "POST",
        body: JSON.stringify({ body: draft }),
      });
      setMessages((prev) => [...prev, created]);
      setMessageDraft("");
      chatInputRef.current?.focus();
    } catch (err) {
      showToast({
        type: "error",
        title: "Message not sent",
        message: err.message,
      });
    } finally {
      setSendingMsg(false);
    }
  }

  const isVoiceOrVideo = interview.interview_mode === "Voice" || interview.interview_mode === "Video";

  return (
    <>
      <div className="modal-backdrop" onClick={onClose}>
        <div
          className="modal-card"
          role="dialog"
          aria-modal="true"
          aria-labelledby="interview-room-title"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="item-top">
            <div style={{ minWidth: 0 }}>
              <h2 id="interview-room-title" className="section-title">
                Interview Room — {interview.candidate_name}
              </h2>
              <p className="item-desc">
                {interview.candidate_contact} • {interview.interview_date} at {interview.interview_time}
              </p>
            </div>
            <div className="button-row">
              <span className={interviewModeBadgeClass(interview.interview_mode)}>
                {interview.interview_mode === "Video" ? (
                  <VideoIcon size={13} />
                ) : interview.interview_mode === "Chat" ? (
                  <ChatIcon size={13} />
                ) : (
                  <MicIcon size={13} />
                )}
                <span>{interview.interview_mode}</span>
              </span>
              <button type="button" className="toast-close" onClick={onClose} aria-label="Close interview room">
                <CloseIcon size={16} />
              </button>
            </div>
          </div>

          {isVoiceOrVideo && (
            <section className="media-coming-soon" aria-label={`${interview.interview_mode} call status`}>
              <div className="media-coming-soon-head">
                <div className="media-coming-soon-icon">
                  {interview.interview_mode === "Video" ? <VideoIcon size={18} /> : <MicIcon size={18} />}
                </div>
                <div style={{ minWidth: 0 }}>
                  <div className="media-coming-soon-title-row">
                    <strong>
                      {interview.interview_mode === "Video" ? "Video Calling" : "Voice Calling"}
                    </strong>
                    <span className="badge badge-in-progress">Coming soon</span>
                  </div>
                  <p className="item-desc">
                    Live {interview.interview_mode.toLowerCase()} calling is temporarily unavailable and marked as coming soon. Use Session Chat below to communicate smoothly in real time.
                  </p>
                </div>
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled
                aria-disabled="true"
              >
                {interview.interview_mode === "Video" ? <VideoIcon size={14} /> : <MicIcon size={14} />}
                <span>
                  {interview.interview_mode === "Video" ? "Video Call — Coming Soon" : "Voice Call — Coming Soon"}
                </span>
              </button>
            </section>
          )}

          <div>
            <div className="card-header" style={{ marginBottom: 8 }}>
              <h3 className="item-title">Session Chat</h3>
              <span className="user-name">{messages.length} {messages.length === 1 ? "message" : "messages"}</span>
            </div>

            <div ref={chatBoxRef} className="chat-box">
              {loadingMsgs ? (
                <span className="item-desc">Loading session messages...</span>
              ) : messages.length === 0 ? (
                <span className="item-desc">No messages yet. Send a message below to coordinate or record session notes.</span>
              ) : (
                messages.map((msg) => (
                  <div key={msg.id} className="chat-message">
                    <div className="chat-message-head">
                      <strong>{msg.sender_name}</strong>
                      <span>{formatShortTime(msg.created_at)}</span>
                    </div>
                    <span className="chat-message-body">{msg.body}</span>
                  </div>
                ))
              )}
            </div>

            <form className="chat-form" style={{ marginTop: 10 }} onSubmit={handleSendMessage}>
              <input
                ref={chatInputRef}
                type="text"
                className="input"
                value={messageDraft}
                onChange={(e) => setMessageDraft(e.target.value)}
                placeholder="Write a message in the interview room..."
                aria-label="Interview chat message"
              />
              <button
                type="submit"
                className="btn btn-primary btn-sm"
                disabled={sendingMsg || !messageDraft.trim()}
              >
                {sendingMsg ? <SpinnerIcon size={14} /> : null}
                <span>{sendingMsg ? "Sending..." : "Send"}</span>
              </button>
            </form>
          </div>

          <form className="form" onSubmit={handleSaveMeta}>
            {canEdit && candidates.length > 0 && (
              <div className="form-row-2">
                <div className="field">
                  <label htmlFor="session-candidate" className="field-label">Candidate</label>
                  <select
                    id="session-candidate"
                    className="select"
                    value={candidateValue}
                    onChange={(e) => setCandidateValue(e.target.value)}
                  >
                    {candidates.map((cand) => (
                      <option key={cand.id} value={cand.id}>
                        {cand.name} ({cand.contact_details})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="field">
                  <label htmlFor="session-task" className="field-label">Linked HR Task</label>
                  <select
                    id="session-task"
                    className="select"
                    value={taskValue}
                    onChange={(e) => setTaskValue(e.target.value)}
                  >
                    <option value="">None (Standalone interview)</option>
                    {tasks.map((task) => (
                      <option key={task.id} value={task.id}>
                        #{task.id}: {task.title}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            <div className="form-row-2">
              <div className="field">
                <label htmlFor="session-date" className="field-label">Interview Date</label>
                <input
                  id="session-date"
                  type="date"
                  className="input"
                  value={dateValue}
                  disabled={!canEdit}
                  onChange={(e) => setDateValue(e.target.value)}
                />
              </div>

              <div className="field">
                <label htmlFor="session-time" className="field-label">Interview Time</label>
                <input
                  id="session-time"
                  type="time"
                  className="input"
                  value={timeValue}
                  disabled={!canEdit}
                  onChange={(e) => setTimeValue(e.target.value)}
                />
              </div>
            </div>

            <div className="form-row-2">
              <div className="field">
                <label htmlFor="session-mode" className="field-label">Interview Mode</label>
                <select
                  id="session-mode"
                  className="select"
                  value={modeValue}
                  disabled={!canEdit}
                  onChange={(e) => setModeValue(e.target.value)}
                >
                  {INTERVIEW_MODES.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>

              <div className="field">
                <label htmlFor="session-status" className="field-label">Interview Status</label>
                <select
                  id="session-status"
                  className="select"
                  value={statusValue}
                  disabled={!canEdit}
                  onChange={(e) => setStatusValue(e.target.value)}
                >
                  {INTERVIEW_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="field">
              <label htmlFor="session-notes" className="field-label">Interview Notes</label>
              <input
                id="session-notes"
                type="text"
                className="input"
                value={notesValue}
                disabled={!canEdit}
                onChange={(e) => setNotesValue(e.target.value)}
                placeholder="Add outcome or candidate feedback..."
              />
            </div>

            <div className="modal-footer">
              {canEdit && (
                <>
                  <button
                    type="button"
                    className="btn btn-danger"
                    disabled={savingMeta}
                    onClick={() => setConfirmDeleteOpen(true)}
                  >
                    <TrashIcon size={14} />
                    <span>Delete Interview</span>
                  </button>
                  <button type="submit" className="btn btn-primary" disabled={savingMeta}>
                    {savingMeta ? <SpinnerIcon size={14} /> : null}
                    <span>{savingMeta ? "Saving..." : "Save Changes"}</span>
                  </button>
                </>
              )}
              <button type="button" className="btn btn-secondary" onClick={onClose}>
                Close
              </button>
            </div>
          </form>
        </div>
      </div>

      <ConfirmModal
        open={confirmDeleteOpen}
        title="Delete scheduled interview?"
        message={`This permanently removes the ${interview.interview_mode} interview with ${interview.candidate_name} and all chat messages in this room.`}
        confirmLabel="Delete Interview"
        loading={savingMeta}
        onConfirm={handleConfirmDelete}
        onCancel={() => setConfirmDeleteOpen(false)}
      />
    </>
  );
}
