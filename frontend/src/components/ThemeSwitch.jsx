import { MoonIcon, SunIcon } from "./Icons";

export default function ThemeSwitch({ theme, onToggleTheme }) {
  const isDark = theme === "dark";

  return (
    <button
      type="button"
      className={`theme-switch ${isDark ? "theme-switch-dark" : ""}`}
      role="switch"
      aria-checked={isDark}
      aria-label={`Switch to ${isDark ? "light" : "dark"} mode`}
      title={`Switch to ${isDark ? "light" : "dark"} mode`}
      onClick={onToggleTheme}
    >
      <span className={`theme-switch-option ${!isDark ? "theme-switch-option-active" : ""}`} aria-hidden="true">
        <SunIcon size={14} />
        <span className="theme-switch-label">Light</span>
      </span>
      <span className={`theme-switch-option ${isDark ? "theme-switch-option-active" : ""}`} aria-hidden="true">
        <MoonIcon size={14} />
        <span className="theme-switch-label">Dark</span>
      </span>
    </button>
  );
}
