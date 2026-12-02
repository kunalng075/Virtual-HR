import { useState } from "react";
import { evaluatePasswordStrength } from "../utils/validation";
import { CheckSmallIcon, EyeIcon, EyeOffIcon } from "./Icons";

export function PasswordInput({
  id,
  label,
  labelAction = null,
  value,
  onChange,
  error = "",
  placeholder = "Enter password",
  autoComplete = "current-password",
  hint = "",
}) {
  const [visible, setVisible] = useState(false);

  return (
    <div className="field">
      <div className="field-label-row">
        <label htmlFor={id} className="field-label">{label}</label>
        {labelAction}
      </div>
      <div className="input-wrap">
        <input
          id={id}
          type={visible ? "text" : "password"}
          className={`input input-with-action ${error ? "input-error" : ""}`}
          value={value}
          onChange={onChange}
          placeholder={placeholder}
          autoComplete={autoComplete}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined}
        />
        <button
          type="button"
          className="input-action-btn"
          onClick={() => setVisible((prev) => !prev)}
          aria-label={visible ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
        >
          {visible ? <EyeOffIcon size={16} /> : <EyeIcon size={16} />}
        </button>
      </div>
      {error ? (
        <span id={`${id}-error`} className="field-error" role="alert">
          {error}
        </span>
      ) : hint ? (
        <span id={`${id}-hint`} className="field-hint">
          {hint}
        </span>
      ) : null}
    </div>
  );
}

export function PasswordStrengthMeter({ password }) {
  if (!password) return null;

  const strength = evaluatePasswordStrength(password);
  const rules = [
    ["minLength", "8+ characters"],
    ["upper", "Uppercase (A-Z)"],
    ["lower", "Lowercase (a-z)"],
    ["number", "Number (0-9)"],
    ["symbol", "Symbol (!@#$%)"],
  ];

  return (
    <div className="strength-box" aria-live="polite">
      <div className="strength-header">
        <span>Password strength</span>
        <span className={`strength-label strength-${strength.score}`}>{strength.label}</span>
      </div>
      <div className="strength-bars" aria-hidden="true">
        {[1, 2, 3, 4].map((bar) => (
          <span
            key={bar}
            className={`strength-bar ${strength.score >= bar ? `strength-bar-${strength.score}` : ""}`}
          />
        ))}
      </div>
      <ul className="strength-rules">
        {rules.map(([key, text]) => {
          const passed = strength.checks[key];
          return (
            <li key={key} className={passed ? "strength-rule-ok" : "strength-rule-pending"}>
              <CheckSmallIcon size={12} />
              <span>{text}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
