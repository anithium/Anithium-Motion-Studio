"use client";

import { useEffect, useState, type FormEvent, type ReactNode } from "react";

const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:4000/api/v1";
type SessionPayload = {
  data?: { authenticated?: boolean; enabled?: boolean; expiresAt?: string | null };
  error?: { message?: string };
};
type GateMode = "checking" | "ready" | "locked" | "unavailable";

export function WorkspaceAuthGate({ children }: { children: ReactNode }) {
  const [mode, setMode] = useState<GateMode>("checking");
  const [authEnabled, setAuthEnabled] = useState(false);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [retryKey, setRetryKey] = useState(0);
  const [theme, setTheme] = useState<"dark" | "light">("dark");

  useEffect(() => {
    let savedTheme: "dark" | "light" = "dark";
    try {
      savedTheme = window.localStorage.getItem("ams-theme") === "light" ? "light" : "dark";
    } catch {
      savedTheme = "dark";
    }
    document.documentElement.dataset.theme = savedTheme;
    setTheme(savedTheme);
  }, []);

  function toggleTheme() {
    const nextTheme = theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = nextTheme;
    setTheme(nextTheme);
    try {
      window.localStorage.setItem("ams-theme", nextTheme);
    } catch {
      // Theme still applies for the current session when storage is unavailable.
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    fetch(API_BASE_URL + "/auth/session", {
      credentials: "include",
      cache: "no-store",
      signal: controller.signal,
    }).then(async (response) => {
      const payload = await response.json().catch(() => ({})) as SessionPayload;
      if (controller.signal.aborted) return;
      if (response.status === 401) {
        setAuthEnabled(true);
        setMode("locked");
        setError("");
        return;
      }
      if (!response.ok || !payload.data?.authenticated) {
        throw new Error(payload.error?.message ?? "Unable to verify the workspace session.");
      }
      setAuthEnabled(payload.data.enabled === true);
      setMode("ready");
      setError("");
    }).catch((cause: unknown) => {
      if (controller.signal.aborted) return;
      setMode("unavailable");
      setError(cause instanceof Error ? cause.message : "Unable to connect to the workspace API.");
    });
    return () => controller.abort();
  }, [retryKey]);

  useEffect(() => {
    const handleExpired = () => {
      setAuthEnabled(true);
      setMode("locked");
      setError("Your session expired. Sign in again to continue.");
    };
    window.addEventListener("ams:workspace-auth-expired", handleExpired);
    return () => window.removeEventListener("ams:workspace-auth-expired", handleExpired);
  }, []);

  async function handleLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const response = await fetch(API_BASE_URL + "/auth/login", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
        cache: "no-store",
      });
      const payload = await response.json().catch(() => ({})) as SessionPayload;
      if (!response.ok || !payload.data?.authenticated) {
        throw new Error(payload.error?.message ?? "Unable to sign in to the workspace.");
      }
      setAuthEnabled(payload.data.enabled === true);
      setPassword("");
      setMode("ready");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to sign in.");
    } finally {
      setBusy(false);
    }
  }

  async function handleLogout() {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(API_BASE_URL + "/auth/logout", {
        method: "POST",
        credentials: "include",
        cache: "no-store",
      });
      if (!response.ok) throw new Error("Unable to lock the workspace. Please retry.");
      setPassword("");
      setMode("locked");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to lock the workspace.");
    } finally {
      setBusy(false);
    }
  }

  if (mode === "checking") {
    return <main className="auth-screen"><div className="auth-loading">CONNECTING TO ANITHIUM MOTION STUDIO</div></main>;
  }

  if (mode === "unavailable") {
    return (
      <main className="auth-screen">
        <section className="auth-panel">
          <p className="overline">ANITHIUM / MOTION STUDIO</p>
          <h1>Workspace unavailable</h1>
          <p className="auth-copy">{error || "The API server could not be reached."}</p>
          <button className="primary-button" type="button" onClick={() => { setMode("checking"); setRetryKey((value) => value + 1); }}>
            Retry connection
          </button>
        </section>
      </main>
    );
  }

  if (mode === "locked") {
    return (
      <main className="auth-screen">
        <form className="auth-panel" onSubmit={handleLogin}>
          <div className="auth-brand"><span className="brand-symbol">A<span>.</span></span><span>ANITHIUM<small>MOTION STUDIO</small></span></div>
          <p className="overline">PRIVATE WORKSPACE</p>
          <h1>Sign in to continue.</h1>
          <p className="auth-copy">Enter the workspace password to access your projects, media and video renders.</p>
          <label className="field-label">
            Workspace password
            <input autoFocus type="password" required autoComplete="current-password" value={password}
              onChange={(event) => setPassword(event.target.value)} placeholder="Enter workspace password" disabled={busy} />
          </label>
          {error && <p className="auth-error" role="alert">{error}</p>}
          <button className="primary-button auth-submit" type="submit" disabled={busy || password.length === 0}>
            {busy ? "Signing in…" : "Unlock workspace"}
          </button>
          <p className="auth-footnote">Sessions are private, HttpOnly and expire automatically.</p>
        </form>
      </main>
    );
  }

  return (
    <>
      <div className="workspace-toolbar">
        <button className="theme-toggle-button" type="button" onClick={toggleTheme}
          aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
          aria-pressed={theme === "light"}>
          <span aria-hidden="true">{theme === "dark" ? "☼" : "◐"}</span>
          {theme === "dark" ? "LIGHT MODE" : "DARK MODE"}
        </button>
        {authEnabled && <button className="auth-lock-button" type="button" onClick={handleLogout} disabled={busy}>
          {busy ? "LOCKING…" : "LOCK WORKSPACE"}
        </button>}
      </div>
      {children}
    </>
  );
}
