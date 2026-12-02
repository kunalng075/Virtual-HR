import { useEffect, useState } from "react";
import { apiRequest } from "../api/client";
import {
  BriefcaseIcon,
  CheckCircleIcon,
  CheckSmallIcon,
  ShieldIcon,
  SpinnerIcon,
  UsersIcon,
} from "../components/Icons";
import Navbar from "../components/Navbar";
import { PasswordInput, PasswordStrengthMeter } from "../components/PasswordInput";
import { useToast } from "../components/ToastProvider";
import { formatJoinedDate, getInitials } from "../utils/formatters";
import { evaluatePasswordStrength, validateEmail } from "../utils/validation";

export default function ProfilePage({ user, onUserUpdated, onNavigate, onLogout, theme, onToggleTheme }) {
  const { showToast } = useToast();

  const [name, setName] = useState(user.name || "");
  const [email, setEmail] = useState(user.email || "");
  const [jobTitle, setJobTitle] = useState(user.job_title || "");
  const [phone, setPhone] = useState(user.phone || "");
  const [profileFieldErrors, setProfileFieldErrors] = useState({});
  const [savingProfile, setSavingProfile] = useState(false);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [pwFieldErrors, setPwFieldErrors] = useState({});
  const [savingPassword, setSavingPassword] = useState(false);

  const isEmployer = user.role === "employer";
  const roleLabel = isEmployer ? "Employer Account" : "Virtual HR Coordinator";
  const dashboardPath = isEmployer ? "/employer" : "/virtual-hr";

  useEffect(() => {
    let active = true;
    apiRequest("/auth/me")
      .then((freshUser) => {
        if (active) onUserUpdated(freshUser);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [onUserUpdated]);

  async function handleProfileSave(event) {
    event.preventDefault();

    const emailCheck = validateEmail(email);
    const nextErrors = {};
    if (!name.trim() || name.trim().length < 2) nextErrors.name = "Full name must be at least 2 characters.";
    if (!emailCheck.valid) nextErrors.email = emailCheck.message;

    if (Object.keys(nextErrors).length > 0) {
      setProfileFieldErrors(nextErrors);
      showToast({
        type: "error",
        title: "Check profile details",
        message: "Review the highlighted fields before saving.",
      });
      return;
    }
    setProfileFieldErrors({});

    setSavingProfile(true);
    try {
      const updated = await apiRequest("/auth/profile", {
        method: "PATCH",
        body: JSON.stringify({
          name: name.trim(),
          email: emailCheck.value,
          job_title: jobTitle.trim(),
          phone: phone.trim(),
        }),
      });
      onUserUpdated(updated);
      showToast({
        type: "success",
        title: "Profile updated",
        message: "Your personal details and role card have been saved.",
      });
    } catch (err) {
      showToast({
        type: "error",
        title: "Profile update failed",
        message: err.message,
      });
    } finally {
      setSavingProfile(false);
    }
  }

  async function handlePasswordSave(event) {
    event.preventDefault();

    const pwCheck = evaluatePasswordStrength(newPassword);
    const nextErrors = {};
    if (!currentPassword) nextErrors.current = "Enter your current password.";
    if (!pwCheck.isValid) nextErrors.next = pwCheck.message;
    if (!confirmPassword) {
      nextErrors.confirm = "Confirm your new password.";
    } else if (newPassword !== confirmPassword) {
      nextErrors.confirm = "Passwords do not match.";
    }

    if (Object.keys(nextErrors).length > 0) {
      setPwFieldErrors(nextErrors);
      showToast({
        type: "error",
        title: "Check password fields",
        message: "Complete all password fields with a strong matching password.",
      });
      return;
    }
    setPwFieldErrors({});

    setSavingPassword(true);
    try {
      const updated = await apiRequest("/auth/profile", {
        method: "PATCH",
        body: JSON.stringify({
          name: user.name,
          email: user.email,
          job_title: user.job_title || "",
          phone: user.phone || "",
          current_password: currentPassword,
          new_password: newPassword,
          confirm_password: confirmPassword,
        }),
      });
      onUserUpdated(updated);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      showToast({
        type: "success",
        title: "Password changed",
        message: "Your password was updated. Use the new password next time you sign in.",
      });
    } catch (err) {
      showToast({
        type: "error",
        title: "Password change failed",
        message: err.message,
      });
    } finally {
      setSavingPassword(false);
    }
  }

  const passwordsMatch = Boolean(newPassword) && Boolean(confirmPassword) && newPassword === confirmPassword;

  const roleCapabilities = isEmployer
    ? [
        "Create, edit, and remove delegated HR tasks",
        "Monitor live task completion across Virtual HR team members",
        "Inspect scheduled candidate interviews & room messages",
      ]
    : [
        "Update assigned task statuses and add execution notes",
        "Manage the candidate directory (create, edit, schedule, delete)",
        "Schedule Voice, Video, and Chat interviews and run live rooms",
      ];

  return (
    <>
      <Navbar
        user={user}
        onNavigate={onNavigate}
        onLogout={onLogout}
        theme={theme}
        onToggleTheme={onToggleTheme}
      />

      <main className="container">
        <div className="page-header">
          <div>
            <h1 className="page-title">Account &amp; Workspace Profile</h1>
            <p className="page-subtitle">
              {isEmployer
                ? "Manage your Employer identity, task delegation stats, and account security."
                : "Manage your Virtual HR coordinator profile, pipeline metrics, and security credentials."}
            </p>
          </div>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => onNavigate(dashboardPath)}
          >
            {isEmployer ? "Back to Employer Operations" : "Back to HR Console"}
          </button>
        </div>

        <div className="profile-grid">
          <div className="stack sticky-panel">
            <section className="card">
              <div className="profile-identity">
                <div className={`profile-avatar-lg ${isEmployer ? "" : "user-avatar-hr"}`} aria-hidden="true">
                  {getInitials(user.name)}
                </div>
                <div style={{ minWidth: 0 }}>
                  <h2 className="section-title">{user.name}</h2>
                  <p className="item-desc">{user.job_title || roleLabel}</p>
                  <span
                    className={`badge ${isEmployer ? "badge-role-employer" : "badge-role-hr"}`}
                    style={{ marginTop: 8 }}
                  >
                    {isEmployer ? <BriefcaseIcon size={12} /> : <UsersIcon size={12} />}
                    <span>{roleLabel}</span>
                  </span>
                </div>
              </div>

              <div className="profile-summary-list">
                <div className="profile-summary-row">
                  <span className="user-name">Work Email</span>
                  <strong>{user.email}</strong>
                </div>
                <div className="profile-summary-row">
                  <span className="user-name">Phone</span>
                  <strong>{user.phone || "Not added"}</strong>
                </div>
                <div className="profile-summary-row">
                  <span className="user-name">Member Since</span>
                  <strong>{formatJoinedDate(user.created_at)}</strong>
                </div>
              </div>

              <div className="profile-metrics-grid">
                <div className="profile-metric-tile">
                  <span className="kpi-label">{isEmployer ? "Tasks Assigned" : "Tasks Held"}</span>
                  <strong className="profile-metric-val">{user.tasks_count ?? 0}</strong>
                </div>
                <div className="profile-metric-tile">
                  <span className="kpi-label">In Progress / Completed</span>
                  <strong className="profile-metric-val">
                    {user.in_progress_tasks_count ?? 0} / {user.completed_tasks_count ?? 0}
                  </strong>
                </div>
                <div className="profile-metric-tile">
                  <span className="kpi-label">{isEmployer ? "HR Team" : "Candidates"}</span>
                  <strong className="profile-metric-val">
                    {isEmployer ? user.team_hr_count ?? 0 : user.candidates_count ?? 0}
                  </strong>
                </div>
                <div className="profile-metric-tile">
                  <span className="kpi-label">Interviews</span>
                  <strong className="profile-metric-val">{user.interviews_count ?? 0}</strong>
                </div>
              </div>
            </section>

            <section className="card">
              <div className="card-header" style={{ marginBottom: 10 }}>
                <h2 className="section-title">Role Access Scope</h2>
                <ShieldIcon size={16} />
              </div>
              <ul className="role-capability-list">
                {roleCapabilities.map((item) => (
                  <li key={item}>
                    <CheckSmallIcon size={14} />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </section>
          </div>

          <div className="stack">
            <section className="card">
              <div className="card-header">
                <h2 className="section-title">Personal Information</h2>
              </div>

              <form className="form" onSubmit={handleProfileSave} noValidate>
                <div className="form-row-2">
                  <div className="field">
                    <label htmlFor="profile-name" className="field-label">Full Name</label>
                    <input
                      id="profile-name"
                      type="text"
                      className={`input ${profileFieldErrors.name ? "input-error" : ""}`}
                      value={name}
                      onChange={(e) => {
                        setName(e.target.value);
                        if (profileFieldErrors.name) setProfileFieldErrors((p) => ({ ...p, name: "" }));
                      }}
                    />
                    {profileFieldErrors.name && <span className="field-error">{profileFieldErrors.name}</span>}
                  </div>

                  <div className="field">
                    <label htmlFor="profile-email" className="field-label">Work Email</label>
                    <input
                      id="profile-email"
                      type="email"
                      className={`input ${profileFieldErrors.email ? "input-error" : ""}`}
                      value={email}
                      onChange={(e) => {
                        setEmail(e.target.value);
                        if (profileFieldErrors.email) setProfileFieldErrors((p) => ({ ...p, email: "" }));
                      }}
                    />
                    {profileFieldErrors.email && <span className="field-error">{profileFieldErrors.email}</span>}
                  </div>
                </div>

                <div className="form-row-2">
                  <div className="field">
                    <label htmlFor="profile-title" className="field-label">Job Title</label>
                    <input
                      id="profile-title"
                      type="text"
                      className="input"
                      value={jobTitle}
                      onChange={(e) => setJobTitle(e.target.value)}
                      placeholder={isEmployer ? "e.g., Hiring Manager" : "e.g., Talent Coordinator"}
                    />
                  </div>

                  <div className="field">
                    <label htmlFor="profile-phone" className="field-label">Phone</label>
                    <input
                      id="profile-phone"
                      type="text"
                      className="input"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+1 555-0100"
                    />
                  </div>
                </div>

                <div className="button-row">
                  <button type="submit" className="btn btn-primary" disabled={savingProfile}>
                    {savingProfile ? <SpinnerIcon size={15} /> : null}
                    <span>{savingProfile ? "Saving..." : "Save Profile"}</span>
                  </button>
                </div>
              </form>
            </section>

            <section className="card">
              <div className="card-header">
                <h2 className="section-title">Password &amp; Security</h2>
              </div>

              <form className="form" onSubmit={handlePasswordSave} noValidate>
                <PasswordInput
                  id="pw-current"
                  label="Current Password"
                  value={currentPassword}
                  onChange={(e) => {
                    setCurrentPassword(e.target.value);
                    if (pwFieldErrors.current) setPwFieldErrors((p) => ({ ...p, current: "" }));
                  }}
                  error={pwFieldErrors.current}
                  placeholder="Enter current password"
                  autoComplete="current-password"
                />

                <div className="form-row-2">
                  <PasswordInput
                    id="pw-new"
                    label="New Password"
                    value={newPassword}
                    onChange={(e) => {
                      setNewPassword(e.target.value);
                      if (pwFieldErrors.next) setPwFieldErrors((p) => ({ ...p, next: "" }));
                    }}
                    error={pwFieldErrors.next}
                    placeholder="8+ chars, mixed case, number, symbol"
                    autoComplete="new-password"
                  />

                  <div>
                    <PasswordInput
                      id="pw-confirm"
                      label="Confirm New Password"
                      value={confirmPassword}
                      onChange={(e) => {
                        setConfirmPassword(e.target.value);
                        if (pwFieldErrors.confirm) setPwFieldErrors((p) => ({ ...p, confirm: "" }));
                      }}
                      error={pwFieldErrors.confirm}
                      placeholder="Re-enter new password"
                      autoComplete="new-password"
                    />
                    {!pwFieldErrors.confirm && passwordsMatch && (
                      <span className="field-ok" style={{ marginTop: 6 }}>
                        <CheckCircleIcon size={13} /> Passwords match
                      </span>
                    )}
                  </div>
                </div>

                <PasswordStrengthMeter password={newPassword} />

                <div className="button-row">
                  <button type="submit" className="btn btn-secondary" disabled={savingPassword}>
                    {savingPassword ? <SpinnerIcon size={15} /> : null}
                    <span>{savingPassword ? "Updating password..." : "Update Password"}</span>
                  </button>
                </div>
              </form>
            </section>
          </div>
        </div>
      </main>
    </>
  );
}
