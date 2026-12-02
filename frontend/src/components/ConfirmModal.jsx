import { useEffect } from "react";
import { AlertIcon, SpinnerIcon } from "./Icons";

export default function ConfirmModal({
  open,
  title,
  message,
  confirmLabel = "Confirm",
  confirmVariant = "danger",
  loading = false,
  onConfirm,
  onCancel,
}) {
  useEffect(() => {
    if (!open) return undefined;
    function onKeyDown(event) {
      if (event.key === "Escape" && !loading) onCancel();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, loading, onCancel]);

  if (!open) return null;

  return (
    <div className="modal-backdrop" onClick={() => !loading && onCancel()}>
      <div
        className="modal-card modal-card-sm"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-modal-title"
        aria-describedby="confirm-modal-desc"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="confirm-head">
          <div className={`confirm-badge ${confirmVariant === "danger" ? "confirm-badge-danger" : ""}`}>
            <AlertIcon size={18} />
          </div>
          <div>
            <h2 id="confirm-modal-title" className="section-title">{title}</h2>
            <p id="confirm-modal-desc" className="item-desc" style={{ marginTop: 4 }}>{message}</p>
          </div>
        </div>

        <div className="modal-footer">
          <button type="button" className="btn btn-secondary" disabled={loading} onClick={onCancel}>
            Cancel
          </button>
          <button
            type="button"
            className={`btn ${confirmVariant === "danger" ? "btn-danger-solid" : "btn-primary"}`}
            disabled={loading}
            onClick={onConfirm}
          >
            {loading && <SpinnerIcon size={14} />}
            {loading ? "Processing..." : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
