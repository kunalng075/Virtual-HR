import { useState } from "react";
import { apiRequest } from "../api/client";
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  BriefcaseIcon,
  CalendarIcon,
  CheckCircleIcon,
  CheckSmallIcon,
  LogoMark,
  ShieldIcon,
  SpinnerIcon,
} from "../components/Icons";
import { PasswordInput, PasswordStrengthMeter } from "../components/PasswordInput";
import ThemeSwitch from "../components/ThemeSwitch";
import { useToast } from "../components/ToastProvider";
import { evaluatePasswordStrength, validateEmail } from "../utils/validation";

export default function LoginPage({ onLoginSuccess, theme, onToggleTheme }) {
  const { showToast } = useToast();

  const [mode, setMode] = useState("login"); // "login" | "register" | "forgot"
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [role, setRole] = useState("employer");
  const [jobTitle, setJobTitle] = useState("");

  // Password reset state
  const [resetRequested, setResetRequested] = useState(false);
  const [resetDeliveryNote, setResetDeliveryNote] = useState("");
  const [previewCode, setPreviewCode] = useState("");
  const [verificationCode, setVerificationCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");

  const [fieldErrors, setFieldErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);

  function switchMode(nextMode) {
    setMode(nextMode);
    setFieldErrors({});
    if (nextMode !== "forgot") {
      setResetRequested(false);
      setPreviewCode("");
      setVerificationCode("");
      setNewPassword("");
      setConfirmNewPassword("");
    }
  }

  async function handleLoginSubmit(event) {
    event.preventDefault();

    const emailCheck = validateEmail(email);
    const nextErrors = {};
    if (!emailCheck.valid) nextErrors.email = emailCheck.message;
    if (!password) nextErrors.password = "Password is required to sign in.";

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      showToast({
        type: "error",
        title: "Check your details",
        message: "Review the highlighted fields before signing in.",
      });
      return;
    }
    setFieldErrors({});

    setSubmitting(true);
    try {
      const data = await apiRequest("/auth/login", {
        method: "POST",
        body: JSON.stringify({ email: emailCheck.value, password }),
      });
      showToast({
        type: "success",
        title: "Signed in",
        message: `Welcome back, ${data.user.name}. Your ${data.user.role === "employer" ? "Employer" : "Virtual HR"} workspace is ready.`,
      });
      onLoginSuccess(data);
    } catch (err) {
      showToast({
        type: "error",
        title: "Sign-in failed",
        message: `${err.message} Verify your credentials or use Forgot password?`,
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRegisterSubmit(event) {
    event.preventDefault();

    const emailCheck = validateEmail(email);
    const pwCheck = evaluatePasswordStrength(password);
    const nextErrors = {};

    if (!name.trim() || name.trim().length < 2) {
      nextErrors.name = "Enter your full name (at least 2 characters).";
    }
    if (!emailCheck.valid) {
      nextErrors.email = emailCheck.message;
    }
    if (!pwCheck.isValid) {
      nextErrors.password = pwCheck.message;
    }
    if (!confirmPassword) {
      nextErrors.confirmPassword = "Confirm your password to continue.";
    } else if (password !== confirmPassword) {
      nextErrors.confirmPassword = "Passwords do not match. Re-enter the same password.";
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      showToast({
        type: "error",
        title: "Check registration details",
        message: "Complete all required fields with a valid email and strong password.",
      });
      return;
    }
    setFieldErrors({});

    setSubmitting(true);
    try {
      const data = await apiRequest("/auth/register", {
        method: "POST",
        body: JSON.stringify({
          name: name.trim(),
          email: emailCheck.value,
          password,
          confirm_password: confirmPassword,
          role,
          job_title: jobTitle.trim(),
        }),
      });
      showToast({
        type: "success",
        title: "Account created",
        message: `Welcome, ${data.user.name}. You are signed in to your ${role === "employer" ? "Employer" : "Virtual HR"} dashboard.`,
      });
      onLoginSuccess(data);
    } catch (err) {
      showToast({
        type: "error",
        title: "Registration failed",
        message: err.message,
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRequestReset(event) {
    event.preventDefault();

    const emailCheck = validateEmail(email);
    if (!emailCheck.valid) {
      setFieldErrors({ email: emailCheck.message });
      showToast({
        type: "error",
        title: "Invalid email",
        message: emailCheck.message,
      });
      return;
    }
    setFieldErrors({});

    setSubmitting(true);
    try {
      const resp = await apiRequest("/auth/forgot-password", {
        method: "POST",
        body: JSON.stringify({ email: emailCheck.value }),
      });
      setResetRequested(true);
      setResetDeliveryNote(resp.message);
      setPreviewCode(resp.verification_code || "");
      showToast({
        type: "info",
        title: "Reset code generated",
        message: resp.verification_code
          ? "Use the single-use verification code shown on screen within 15 minutes."
          : "Check your email inbox for your verification code, then enter it below.",
      });
    } catch (err) {
      showToast({
        type: "error",
        title: "Could not start reset",
        message: err.message,
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCompleteReset(event) {
    event.preventDefault();

    const emailCheck = validateEmail(email);
    const pwCheck = evaluatePasswordStrength(newPassword);
    const nextErrors = {};

    if (!emailCheck.valid) nextErrors.email = emailCheck.message;
    if (!verificationCode.trim() || verificationCode.trim().length < 4) {
      nextErrors.verificationCode = "Enter the verification code issued in step 1.";
    }
    if (!pwCheck.isValid) nextErrors.newPassword = pwCheck.message;
    if (!confirmNewPassword) {
      nextErrors.confirmNewPassword = "Confirm your new password.";
    } else if (newPassword !== confirmNewPassword) {
      nextErrors.confirmNewPassword = "Passwords do not match.";
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      showToast({
        type: "error",
        title: "Check reset details",
        message: "Verify your code and new password requirements.",
      });
      return;
    }
    setFieldErrors({});

    setSubmitting(true);
    try {
      const resp = await apiRequest("/auth/reset-password", {
        method: "POST",
        body: JSON.stringify({
          email: emailCheck.value,
          verification_code: verificationCode.trim(),
          new_password: newPassword,
          confirm_password: confirmNewPassword,
        }),
      });
      showToast({
        type: "success",
        title: "Password updated",
        message: `${resp.message} Sign in below to access your workspace.`,
      });
      setPassword("");
      switchMode("login");
    } catch (err) {
      showToast({
        type: "error",
        title: "Password reset failed",
        message: err.message,
      });
    } finally {
      setSubmitting(false);
    }
  }

  const emailStatus = email.trim() ? validateEmail(email) : null;
  const passwordsMatchRegister =
    Boolean(password) && Boolean(confirmPassword) && password === confirmPassword;
  const passwordsMatchReset =
    Boolean(newPassword) && Boolean(confirmNewPassword) && newPassword === confirmNewPassword;

  return (
    <main className="login-shell">
      <header className="login-topbar">
        <div className="login-topbar-inner">
          <div className="navbar-brand">
            <LogoMark size={26} />
            <span className="navbar-title">Virtual HR</span>
          </div>

          <ThemeSwitch theme={theme} onToggleTheme={onToggleTheme} />
        </div>
      </header>

      <div className="auth-split">
        <aside className="auth-brand-panel" aria-label="Workspace overview">
          <div className="auth-brand-body">
            <h2 className="auth-showcase-title">
              Structured hiring coordination for modern HR teams.
            </h2>
            <p className="auth-showcase-desc">
              A focused operations workspace connecting Employers and Virtual HR coordinators with live task tracking and candidate interview rooms.
            </p>

            <div className="auth-feature-list">
              <div className="auth-feature-item">
                <div className="auth-feature-icon">
                  <BriefcaseIcon size={18} />
                </div>
                <div>
                  <h3>Employer Delegation &amp; Oversight</h3>
                  <p>Assign HR tasks with clear due dates and monitor status updates and scheduled interviews automatically.</p>
                </div>
              </div>

              <div className="auth-feature-item">
                <div className="auth-feature-icon">
                  <CalendarIcon size={18} />
                </div>
                <div>
                  <h3>Virtual HR Directory &amp; Interview Rooms</h3>
                  <p>Maintain candidate records and coordinate Voice, Video, or Chat interviews with live room messaging.</p>
                </div>
              </div>
            </div>
          </div>

          <div className="auth-security-note">
            <ShieldIcon size={15} />
            <span>Role-scoped access with JWT authentication and instant WebSocket sync across sessions.</span>
          </div>
        </aside>

        <section className="login-card" aria-labelledby="auth-heading">
          {mode === "forgot" ? (
            <button
              type="button"
              className="back-link-btn"
              onClick={() => switchMode("login")}
            >
              <ArrowLeftIcon size={15} />
              <span>Back to Sign In</span>
            </button>
          ) : (
            <div className="tab-group tab-group-2" role="tablist" aria-label="Account access">
              <button
                type="button"
                role="tab"
                aria-selected={mode === "login"}
                className={`tab-btn ${mode === "login" ? "tab-btn-active" : ""}`}
                onClick={() => switchMode("login")}
              >
                Sign In
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === "register"}
                className={`tab-btn ${mode === "register" ? "tab-btn-active" : ""}`}
                onClick={() => switchMode("register")}
              >
                Create Account
              </button>
            </div>
          )}

          <div>
            <h1 id="auth-heading" className="page-title">
              {mode === "login"
                ? "Sign in to Virtual HR"
                : mode === "register"
                  ? "Create your workspace account"
                  : "Reset your password"}
            </h1>
            <p className="page-subtitle">
              {mode === "login"
                ? "Access your Employer task monitor or Virtual HR scheduling console."
                : mode === "register"
                  ? "Set up an Employer or Virtual HR account with strong password protection."
                  : "Verify your account email with a single-use code to regain access safely."}
            </p>
          </div>

          {mode === "login" && (
            <form className="form" onSubmit={handleLoginSubmit} noValidate>
              <div className="field">
                <label htmlFor="login-email" className="field-label">Work Email</label>
                <input
                  id="login-email"
                  type="email"
                  className={`input ${fieldErrors.email ? "input-error" : ""}`}
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (fieldErrors.email) setFieldErrors((p) => ({ ...p, email: "" }));
                  }}
                  placeholder="name@company.com"
                  autoComplete="username"
                  aria-invalid={Boolean(fieldErrors.email)}
                />
                {fieldErrors.email && <span className="field-error">{fieldErrors.email}</span>}
              </div>

              <PasswordInput
                id="login-password"
                label="Password"
                labelAction={
                  <button type="button" className="text-link-btn" onClick={() => switchMode("forgot")}>
                    Forgot password?
                  </button>
                }
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (fieldErrors.password) setFieldErrors((p) => ({ ...p, password: "" }));
                }}
                error={fieldErrors.password}
                placeholder="Enter your password"
                autoComplete="current-password"
              />

              <button type="submit" className="btn btn-primary btn-full" disabled={submitting}>
                {submitting ? <SpinnerIcon size={15} /> : null}
                <span>{submitting ? "Signing in..." : "Sign In"}</span>
                {!submitting && <ArrowRightIcon size={15} />}
              </button>
            </form>
          )}

          {mode === "register" && (
            <form className="form" onSubmit={handleRegisterSubmit} noValidate>
              <div className="field">
                <label htmlFor="reg-name" className="field-label">Full Name</label>
                <input
                  id="reg-name"
                  type="text"
                  className={`input ${fieldErrors.name ? "input-error" : ""}`}
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    if (fieldErrors.name) setFieldErrors((p) => ({ ...p, name: "" }));
                  }}
                  placeholder="Enter your full name"
                  autoComplete="name"
                  aria-invalid={Boolean(fieldErrors.name)}
                />
                {fieldErrors.name && <span className="field-error">{fieldErrors.name}</span>}
              </div>

              <div className="field">
                <label htmlFor="reg-email" className="field-label">Work Email</label>
                <input
                  id="reg-email"
                  type="email"
                  className={`input ${fieldErrors.email ? "input-error" : ""}`}
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (fieldErrors.email) setFieldErrors((p) => ({ ...p, email: "" }));
                  }}
                  placeholder="name@company.com"
                  autoComplete="email"
                  aria-invalid={Boolean(fieldErrors.email)}
                />
                {fieldErrors.email ? (
                  <span className="field-error">{fieldErrors.email}</span>
                ) : emailStatus?.valid ? (
                  <span className="field-ok">
                    <CheckSmallIcon size={13} /> Valid email format
                  </span>
                ) : (
                  <span className="field-hint">Use a valid address with a full domain (for example, name@company.com).</span>
                )}
              </div>

              <div className="field">
                <span className="field-label">Workspace Role</span>
                <div className="role-grid" role="radiogroup" aria-label="Workspace role">
                  <button
                    type="button"
                    role="radio"
                    aria-checked={role === "employer"}
                    className={`role-card ${role === "employer" ? "role-card-active" : ""}`}
                    onClick={() => setRole("employer")}
                  >
                    <span className="role-card-title">Employer</span>
                    <span className="role-card-desc">Assign tasks &amp; monitor live progress</span>
                  </button>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={role === "virtual_hr"}
                    className={`role-card ${role === "virtual_hr" ? "role-card-active" : ""}`}
                    onClick={() => setRole("virtual_hr")}
                  >
                    <span className="role-card-title">Virtual HR</span>
                    <span className="role-card-desc">Execute tasks &amp; schedule interviews</span>
                  </button>
                </div>
              </div>

              <div className="field">
                <label htmlFor="reg-title" className="field-label">Job Title (Optional)</label>
                <input
                  id="reg-title"
                  type="text"
                  className="input"
                  value={jobTitle}
                  onChange={(e) => setJobTitle(e.target.value)}
                  placeholder="e.g., Talent Operations Lead"
                  autoComplete="organization-title"
                />
              </div>

              <PasswordInput
                id="reg-password"
                label="Password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (fieldErrors.password) setFieldErrors((p) => ({ ...p, password: "" }));
                }}
                error={fieldErrors.password}
                placeholder="Create a strong password"
                autoComplete="new-password"
              />

              <PasswordStrengthMeter password={password} />

              <div>
                <PasswordInput
                  id="reg-confirm-password"
                  label="Confirm Password"
                  value={confirmPassword}
                  onChange={(e) => {
                    setConfirmPassword(e.target.value);
                    if (fieldErrors.confirmPassword) setFieldErrors((p) => ({ ...p, confirmPassword: "" }));
                  }}
                  error={fieldErrors.confirmPassword}
                  placeholder="Re-enter your password"
                  autoComplete="new-password"
                />
                {!fieldErrors.confirmPassword && passwordsMatchRegister && (
                  <span className="field-ok" style={{ marginTop: 6 }}>
                    <CheckCircleIcon size={13} /> Passwords match
                  </span>
                )}
              </div>

              <button type="submit" className="btn btn-primary btn-full" disabled={submitting}>
                {submitting ? <SpinnerIcon size={15} /> : null}
                <span>{submitting ? "Creating account..." : "Create Account"}</span>
                {!submitting && <ArrowRightIcon size={15} />}
              </button>
            </form>
          )}

          {mode === "forgot" && (
            <div className="form">
              {!resetRequested ? (
                <form className="form" onSubmit={handleRequestReset} noValidate>
                  <p className="field-hint">
                    Enter your account email to receive a single-use verification code valid for 15 minutes.
                  </p>

                  <div className="field">
                    <label htmlFor="forgot-email" className="field-label">Account Email</label>
                    <input
                      id="forgot-email"
                      type="email"
                      className={`input ${fieldErrors.email ? "input-error" : ""}`}
                      value={email}
                      onChange={(e) => {
                        setEmail(e.target.value);
                        if (fieldErrors.email) setFieldErrors((p) => ({ ...p, email: "" }));
                      }}
                      placeholder="name@company.com"
                      autoComplete="email"
                    />
                    {fieldErrors.email && <span className="field-error">{fieldErrors.email}</span>}
                  </div>

                  <button type="submit" className="btn btn-primary btn-full" disabled={submitting}>
                    {submitting ? <SpinnerIcon size={15} /> : null}
                    <span>{submitting ? "Requesting code..." : "Send Reset Code"}</span>
                  </button>
                </form>
              ) : (
                <form className="form" onSubmit={handleCompleteReset} noValidate>
                  <p className="field-hint">{resetDeliveryNote}</p>

                  {previewCode && (
                    <div className="code-preview-box">
                      <span className="field-hint">Single-use verification code (expires in 15 min)</span>
                      <div className="code-preview-row">
                        <span className="reset-code-badge">{previewCode}</span>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => {
                            setVerificationCode(previewCode);
                            if (fieldErrors.verificationCode) setFieldErrors((p) => ({ ...p, verificationCode: "" }));
                          }}
                        >
                          Apply Code
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="field">
                    <label htmlFor="reset-code" className="field-label">Verification Code</label>
                    <input
                      id="reset-code"
                      type="text"
                      className={`input ${fieldErrors.verificationCode ? "input-error" : ""}`}
                      value={verificationCode}
                      onChange={(e) => {
                        setVerificationCode(e.target.value.toUpperCase());
                        if (fieldErrors.verificationCode) setFieldErrors((p) => ({ ...p, verificationCode: "" }));
                      }}
                      placeholder="e.g., ABCD-EFGH"
                    />
                    {fieldErrors.verificationCode && (
                      <span className="field-error">{fieldErrors.verificationCode}</span>
                    )}
                  </div>

                  <PasswordInput
                    id="reset-new-password"
                    label="New Password"
                    value={newPassword}
                    onChange={(e) => {
                      setNewPassword(e.target.value);
                      if (fieldErrors.newPassword) setFieldErrors((p) => ({ ...p, newPassword: "" }));
                    }}
                    error={fieldErrors.newPassword}
                    placeholder="Create a strong new password"
                    autoComplete="new-password"
                  />

                  <PasswordStrengthMeter password={newPassword} />

                  <div>
                    <PasswordInput
                      id="reset-confirm-password"
                      label="Confirm New Password"
                      value={confirmNewPassword}
                      onChange={(e) => {
                        setConfirmNewPassword(e.target.value);
                        if (fieldErrors.confirmNewPassword) {
                          setFieldErrors((p) => ({ ...p, confirmNewPassword: "" }));
                        }
                      }}
                      error={fieldErrors.confirmNewPassword}
                      placeholder="Re-enter your new password"
                      autoComplete="new-password"
                    />
                    {!fieldErrors.confirmNewPassword && passwordsMatchReset && (
                      <span className="field-ok" style={{ marginTop: 6 }}>
                        <CheckCircleIcon size={13} /> Passwords match
                      </span>
                    )}
                  </div>

                  <div className="button-row">
                    <button type="submit" className="btn btn-primary" disabled={submitting}>
                      {submitting ? <SpinnerIcon size={15} /> : null}
                      <span>{submitting ? "Resetting password..." : "Reset Password"}</span>
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      disabled={submitting}
                      onClick={() => {
                        setResetRequested(false);
                        setPreviewCode("");
                        setVerificationCode("");
                      }}
                    >
                      Request New Code
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
