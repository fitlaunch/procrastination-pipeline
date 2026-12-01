"use client";

import { useState, useSyncExternalStore, type FormEvent } from "react";
import {
  CircleAlert,
  Info,
  LoaderCircle,
  Lock,
  LogIn,
  SquareKanban,
  User,
} from "lucide-react";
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
      <main
        className="flex min-h-screen items-center justify-center gap-2 text-sm text-[var(--text-secondary)]"
        role="status"
      >
        <LoaderCircle aria-hidden="true" className="h-4 w-4 animate-spin" />
        Checking sign-in...
      </main>
    );
  }

  if (isAuthenticated) {
    return <KanbanBoard onLogout={handleLogout} />;
  }

  return (
    <main className="flex min-h-screen items-center justify-center px-6 py-12">
      <section className="w-full max-w-md rounded-3xl border border-[var(--stroke)] bg-white p-8 shadow-[var(--shadow)]">
        <div className="flex items-center gap-3">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-[var(--navy-dark)] text-[var(--accent-yellow)]">
            <SquareKanban aria-hidden="true" className="h-5 w-5" />
          </span>
          <p className="font-display text-base font-semibold text-[var(--navy-dark)]">
            Kanban Studio
          </p>
        </div>
        <h1 className="mt-6 font-display text-3xl font-semibold text-[var(--navy-dark)]">
          Sign in
        </h1>
        <p className="mt-2 text-base leading-7 text-[var(--text-secondary)]">
          Sign in to open your project board.
        </p>

        <form onSubmit={handleSubmit} className="mt-8 space-y-5">
          <label className="block text-sm font-semibold text-[var(--navy-dark)]">
            Username
            <span className="relative mt-2 block">
              <User
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--gray-text)]"
              />
              <input
                autoComplete="username"
                className="field pl-10 font-medium"
                onChange={(event) => setUsername(event.target.value)}
                required
                value={username}
              />
            </span>
          </label>
          <label className="block text-sm font-semibold text-[var(--navy-dark)]">
            Password
            <span className="relative mt-2 block">
              <Lock
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--gray-text)]"
              />
              <input
                autoComplete="current-password"
                className="field pl-10 font-medium"
                onChange={(event) => setPassword(event.target.value)}
                required
                type="password"
                value={password}
              />
            </span>
          </label>
          {hasLoginError && (
            <p
              className="flex items-center gap-2 rounded-xl bg-red-50 px-3 py-2 text-sm font-medium text-red-800"
              role="alert"
            >
              <CircleAlert aria-hidden="true" className="h-4 w-4 shrink-0" />
              Incorrect username or password.
            </p>
          )}
          <button
            className="flex w-full items-center justify-center gap-2 rounded-full bg-[var(--secondary-purple)] px-5 py-3 text-sm font-semibold text-white transition hover:brightness-110"
            type="submit"
          >
            <LogIn aria-hidden="true" className="h-4 w-4" />
            Sign in
          </button>
        </form>

        <p className="mt-6 flex items-center gap-2 text-sm text-[var(--text-secondary)]">
          <Info aria-hidden="true" className="h-4 w-4 shrink-0 text-[var(--primary-blue)]" />
          Demo credentials: user / password
        </p>
      </section>
    </main>
  );
};
