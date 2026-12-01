"use client";

import { useState, useSyncExternalStore, type FormEvent } from "react";
import { CHAT_STORAGE_KEY } from "@/components/ChatSidebar";
import { KanbanBoard } from "@/components/KanbanBoard";

const authStorageKey = "pm-authenticated";
const authChangeEvent = "pm-auth-changed";

const subscribeToAuth = (callback: () => void) => {
  window.addEventListener(authChangeEvent, callback);
  return () => {
    window.removeEventListener(authChangeEvent, callback);
  };
};

const getAuthSnapshot = () => sessionStorage.getItem(authStorageKey) === "true";
const getServerAuthSnapshot = () => null;

export const AuthGate = () => {
  const isAuthenticated = useSyncExternalStore(
    subscribeToAuth,
    getAuthSnapshot,
    getServerAuthSnapshot
  );
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [hasLoginError, setHasLoginError] = useState(false);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (username !== "user" || password !== "password") {
      setHasLoginError(true);
      return;
    }

    sessionStorage.setItem(authStorageKey, "true");
    window.dispatchEvent(new Event(authChangeEvent));
    setHasLoginError(false);
  };

  const handleLogout = () => {
    sessionStorage.removeItem(authStorageKey);
    localStorage.removeItem(CHAT_STORAGE_KEY);
    window.dispatchEvent(new Event(authChangeEvent));
  };

  if (isAuthenticated === null) {
    return (
      <main className="flex min-h-screen items-center justify-center text-sm text-[var(--gray-text)]" role="status">
        Checking sign-in...
      </main>
    );
  }

  if (isAuthenticated) {
    return <KanbanBoard onLogout={handleLogout} />;
  }

  return (
    <main className="flex min-h-screen items-center justify-center px-6 py-12">
      <section className="w-full max-w-md rounded-[32px] border border-[var(--stroke)] bg-white/90 p-8 shadow-[var(--shadow)] backdrop-blur">
        <p className="text-xs font-semibold uppercase tracking-[0.3em] text-[var(--gray-text)]">
          Kanban Studio
        </p>
        <h1 className="mt-3 font-display text-3xl font-semibold text-[var(--navy-dark)]">
          Sign in
        </h1>
        <p className="mt-3 text-sm leading-6 text-[var(--gray-text)]">
          Sign in to open your project board.
        </p>

        <form onSubmit={handleSubmit} className="mt-8 space-y-5">
          <label className="block text-sm font-semibold text-[var(--navy-dark)]">
            Username
            <input
              autoComplete="username"
              className="mt-2 w-full rounded-xl border border-[var(--stroke)] bg-white px-4 py-3 text-sm font-medium outline-none transition focus:border-[var(--primary-blue)]"
              onChange={(event) => setUsername(event.target.value)}
              required
              value={username}
            />
          </label>
          <label className="block text-sm font-semibold text-[var(--navy-dark)]">
            Password
            <input
              autoComplete="current-password"
              className="mt-2 w-full rounded-xl border border-[var(--stroke)] bg-white px-4 py-3 text-sm font-medium outline-none transition focus:border-[var(--primary-blue)]"
              onChange={(event) => setPassword(event.target.value)}
              required
              type="password"
              value={password}
            />
          </label>
          {hasLoginError && (
            <p className="text-sm font-medium text-red-700" role="alert">
              Incorrect username or password.
            </p>
          )}
          <button
            className="w-full rounded-full bg-[var(--secondary-purple)] px-5 py-3 text-sm font-semibold text-white transition hover:brightness-110"
            type="submit"
          >
            Sign in
          </button>
        </form>

        <p className="mt-6 text-xs text-[var(--gray-text)]">
          Demo credentials: user / password
        </p>
      </section>
    </main>
  );
};
