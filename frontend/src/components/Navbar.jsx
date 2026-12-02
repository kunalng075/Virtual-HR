import { useEffect, useRef, useState } from "react";
import { getInitials } from "../utils/formatters";
import {
  BriefcaseIcon,
  ChevronDownIcon,
  LogOutIcon,
  LogoMark,
  UserIcon,
  UsersIcon,
} from "./Icons";
import ThemeSwitch from "./ThemeSwitch";

export default function Navbar({
  user,
  onNavigate,
  onLogout,
  theme,
  onToggleTheme,
  liveSyncInfo,
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef(null);

  const isEmployer = user.role === "employer";
  const roleLabel = isEmployer ? "Employer" : "Virtual HR";
  const dashboardLabel = isEmployer ? "Employer Workspace" : "HR Console";
  const dashboardPath = isEmployer ? "/employer" : "/virtual-hr";

  useEffect(() => {
    if (!menuOpen) return undefined;

    function handlePointerDown(event) {
      if (menuRef.current && !menuRef.current.contains(event.target)) {
        setMenuOpen(false);
      }
    }
    function handleKeyDown(event) {
      if (event.key === "Escape") setMenuOpen(false);
    }

    window.addEventListener("mousedown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("mousedown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [menuOpen]);

  function navigateFromMenu(path) {
    setMenuOpen(false);
    onNavigate(path);
  }

  return (
    <header className="navbar">
      <div className="navbar-inner">
        <div className="navbar-left">
          <button
            type="button"
            className="navbar-brand-btn"
            onClick={() => onNavigate(dashboardPath)}
            aria-label={`Go to ${dashboardLabel}`}
          >
            <LogoMark size={25} />
            <span className="navbar-title">Virtual HR</span>
          </button>

          <span className={`badge ${isEmployer ? "badge-role-employer" : "badge-role-hr"}`}>
            {isEmployer ? <BriefcaseIcon size={12} /> : <UsersIcon size={12} />}
            <span>{roleLabel}</span>
          </span>
        </div>

        <div className="navbar-right">
          {liveSyncInfo && (
            liveSyncInfo.hasError && liveSyncInfo.onRetry ? (
              <button
                type="button"
                className="sync-pill sync-warn sync-pill-btn"
                onClick={liveSyncInfo.onRetry}
                title={liveSyncInfo.title || "Click to reconnect"}
              >
                <span className="sync-dot" aria-hidden="true" />
                <span>{liveSyncInfo.label} • Retry</span>
              </button>
            ) : (
              <span
                className={`sync-pill ${liveSyncInfo.hasError ? "sync-warn" : ""}`}
                title={liveSyncInfo.title || liveSyncInfo.label}
              >
                <span className="sync-dot" aria-hidden="true" />
                <span>{liveSyncInfo.label}</span>
              </span>
            )
          )}

          <ThemeSwitch theme={theme} onToggleTheme={onToggleTheme} />

          <div className="nav-menu-wrap" ref={menuRef}>
            <button
              type="button"
              className="user-chip"
              onClick={() => setMenuOpen((prev) => !prev)}
              aria-expanded={menuOpen}
              aria-haspopup="menu"
              aria-label="Open account menu"
            >
              <span className={`user-avatar ${isEmployer ? "" : "user-avatar-hr"}`} aria-hidden="true">
                {getInitials(user.name)}
              </span>
              <span className="user-chip-meta">
                <span className="user-chip-name">{user.name}</span>
                <span className="user-chip-sub">{user.job_title || roleLabel}</span>
              </span>
              <ChevronDownIcon size={14} />
            </button>

            {menuOpen && (
              <div className="nav-dropdown" role="menu" aria-label="Account menu">
                <div className="nav-dropdown-header">
                  <div className="nav-dropdown-name">{user.name}</div>
                  <div className="nav-dropdown-email">{user.email}</div>
                </div>
                <div className="nav-dropdown-divider" />
                <button
                  type="button"
                  role="menuitem"
                  className="nav-dropdown-item"
                  onClick={() => navigateFromMenu(dashboardPath)}
                >
                  {isEmployer ? <BriefcaseIcon size={15} /> : <UsersIcon size={15} />}
                  <span>{dashboardLabel}</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="nav-dropdown-item"
                  onClick={() => navigateFromMenu("/profile")}
                >
                  <UserIcon size={15} />
                  <span>Profile &amp; Security</span>
                </button>
                <div className="nav-dropdown-divider" />
                <button
                  type="button"
                  role="menuitem"
                  className="nav-dropdown-item nav-dropdown-danger"
                  onClick={() => {
                    setMenuOpen(false);
                    onLogout();
                  }}
                >
                  <LogOutIcon size={15} />
                  <span>Sign Out</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
