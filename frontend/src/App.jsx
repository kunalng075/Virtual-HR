import { useCallback, useEffect, useState } from "react";
import { apiRequest, clearToken, getToken, setToken, setUnauthorizedHandler } from "./api/client";
import { useToast } from "./components/ToastProvider";
import EmployerDashboard from "./pages/EmployerDashboard";
import LoginPage from "./pages/LoginPage";
import ProfilePage from "./pages/ProfilePage";
import VirtualHrDashboard from "./pages/VirtualHrDashboard";

const THEME_KEY = "virtualhr_theme";

function getInitialTheme() {
  const saved = localStorage.getItem(THEME_KEY);
  if (saved === "dark" || saved === "light") return saved;
  return window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function roleHomePath(role) {
  return role === "employer" ? "/employer" : "/virtual-hr";
}

function pushPath(path) {
  if (window.location.pathname !== path) {
    window.history.pushState({}, "", path);
  }
}

export default function App() {
  const { showToast } = useToast();
  const [user, setUser] = useState(null);
  const [checkingAuth, setCheckingAuth] = useState(() => Boolean(getToken()));
  const [pathname, setPathname] = useState(() => window.location.pathname);
  const [theme, setTheme] = useState(getInitialTheme);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem(THEME_KEY, theme);
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next = prev === "dark" ? "light" : "dark";
      showToast({
        type: "info",
        title: `${next === "dark" ? "Dark" : "Light"} mode enabled`,
        message: "Theme preference saved across pages.",
        duration: 2400,
      });
      return next;
    });
  }, [showToast]);

  const navigate = useCallback((path) => {
    pushPath(path);
    setPathname(path);
  }, []);

  const handleLogout = useCallback(
    (manual = true) => {
      clearToken();
      setUser(null);
      pushPath("/login");
      setPathname("/login");
      if (manual) {
        showToast({
          type: "info",
          title: "Signed out",
          message: "Your session has ended safely. Sign in anytime to continue.",
        });
      }
    },
    [showToast]
  );

  useEffect(() => {
    setUnauthorizedHandler(() => {
      handleLogout(false);
      showToast({
        type: "error",
        title: "Session expired",
        message: "Please sign in again to continue working.",
      });
    });
    return () => setUnauthorizedHandler(null);
  }, [handleLogout, showToast]);

  useEffect(() => {
    function onPopState() {
      setPathname(window.location.pathname);
    }
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  useEffect(() => {
    let active = true;
    const token = getToken();
    if (!token) {
      setCheckingAuth(false);
      return undefined;
    }

    apiRequest("/auth/me")
      .then((me) => {
        if (!active) return;
        setUser(me);
      })
      .catch(() => {
        if (!active) return;
        clearToken();
        setUser(null);
      })
      .finally(() => {
        if (active) setCheckingAuth(false);
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (checkingAuth) return;

    if (!user) {
      if (pathname !== "/login") {
        if (pathname === "/employer" || pathname === "/virtual-hr" || pathname === "/profile") {
          showToast({
            type: "info",
            title: "Sign in required",
            message: "Please sign in to access your workspace.",
          });
        }
        pushPath("/login");
        setPathname("/login");
      }
      return;
    }

    if (pathname === "/profile") return;

    const expectedPath = roleHomePath(user.role);
    if (pathname !== expectedPath) {
      if (
        (user.role === "employer" && pathname === "/virtual-hr") ||
        (user.role === "virtual_hr" && pathname === "/employer")
      ) {
        showToast({
          type: "info",
          title: "Workspace switched",
          message: "Redirected to your assigned workspace role.",
        });
      }
      pushPath(expectedPath);
      setPathname(expectedPath);
    }
  }, [checkingAuth, pathname, showToast, user]);

  function handleLoginSuccess(loginData) {
    setToken(loginData.access_token);
    setUser(loginData.user);
    const target = roleHomePath(loginData.user.role);
    pushPath(target);
    setPathname(target);
  }

  if (checkingAuth) {
    return (
      <main className="login-shell">
        <section className="login-card" aria-busy="true" aria-label="Restoring workspace">
          <div className="skeleton-line skeleton-w-55" />
          <div className="skeleton-line skeleton-w-85" />
          <div className="skeleton-line skeleton-w-40" />
        </section>
      </main>
    );
  }

  if (!user) {
    return <LoginPage onLoginSuccess={handleLoginSuccess} theme={theme} onToggleTheme={toggleTheme} />;
  }

  if (pathname === "/profile") {
    return (
      <ProfilePage
        user={user}
        onUserUpdated={setUser}
        onNavigate={navigate}
        onLogout={() => handleLogout(true)}
        theme={theme}
        onToggleTheme={toggleTheme}
      />
    );
  }

  if (user.role === "employer") {
    return (
      <EmployerDashboard
        user={user}
        onNavigate={navigate}
        onLogout={() => handleLogout(true)}
        theme={theme}
        onToggleTheme={toggleTheme}
      />
    );
  }

  return (
    <VirtualHrDashboard
      user={user}
      onNavigate={navigate}
      onLogout={() => handleLogout(true)}
      theme={theme}
      onToggleTheme={toggleTheme}
    />
  );
}
