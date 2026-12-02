export const TASK_STATUSES = ["Pending", "In Progress", "Completed"];
export const INTERVIEW_MODES = ["Voice", "Video", "Chat"];
export const INTERVIEW_STATUSES = ["Scheduled", "In Progress", "Completed", "Cancelled"];

export function getInitials(name) {
  if (!name) return "U";
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function formatShortTime(isoString) {
  if (!isoString) return "";
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export function formatJoinedDate(isoString) {
  if (!isoString) return "N/A";
  const parsed = new Date(isoString);
  if (Number.isNaN(parsed.getTime())) return isoString;
  return parsed.toLocaleDateString();
}

export function taskStatusBadgeClass(status) {
  if (status === "Completed") return "badge badge-completed";
  if (status === "In Progress") return "badge badge-in-progress";
  return "badge badge-pending";
}

export function interviewModeBadgeClass(mode) {
  if (mode === "Video") return "badge badge-video";
  if (mode === "Chat") return "badge badge-chat";
  return "badge badge-voice";
}

export function interviewStatusBadgeClass(status) {
  if (status === "Completed") return "badge badge-completed";
  if (status === "In Progress") return "badge badge-in-progress";
  if (status === "Cancelled") return "badge badge-cancelled";
  return "badge badge-pending";
}
