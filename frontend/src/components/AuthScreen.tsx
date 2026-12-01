"use client";

import { useState, type FormEvent } from "react";
import {
  CircleAlert,
  Info,
  LoaderCircle,
  Lock,
  LogIn,
  SquareKanban,
  User as UserIcon,
  UserPlus,
} from "lucide-react";
import { ThemeToggle } from "@/components/ThemeToggle";
import { login, register, type User } from "@/lib/api";

type AuthScreenProps = {
  onAuthenticated: (user: User) => void;
};

export const AuthScreen = ({ onAuthenticated }: AuthScreenProps) => {
  const [mode, setMode] = useState<"signin" | "register">("signin");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const isRegister = mode === "register";

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setIsSubmitting(true);
    setError(null);
    try {
      onAuthenticated(
        isRegister
          ? await register(username, password, displayName.trim())
          : await login(username, password)
      );
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Unable to sign in.");
      setIsSubmitting(false);
    }
  };

  const switchMode = () => {
    setMode(isRegister ? "signin" : "register");
    setError(null);
  };

  return (
    <main className="relative flex min-h-screen items-center justify-center px-6 py-12">
      <div className="absolute right-6 top-6">
        <ThemeToggle />
      </div>
      <section className="panel w-full max-w-md rounded-3xl p-8">
        <div className="flex items-center gap-3">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-[var(--navy-dark)] text-[var(--accent-yellow)]">
            <SquareKanban aria-hidden="true" className="h-5 w-5" />
          </span>
          <p className="font-display text-base font-semibold text-[var(--text-primary)]">
            Kanban Studio
          </p>
        </div>
        <h1 className="mt-6 font-display text-3xl font-semibold text-[var(--text-primary)]">
          {isRegister ? "Create your account" : "Sign in"}
        </h1>
        <p className="mt-2 text-base leading-7 text-[var(--text-secondary)]">
          {isRegister
            ? "Get your own boards and AI assistant."
            : "Sign in to open your project boards."}
        </p>

        <form onSubmit={(event) => void handleSubmit(event)} className="mt-8 space-y-5">
          <label className="block text-sm font-semibold text-[var(--text-primary)]">
            Username
            <span className="relative mt-2 block">
              <UserIcon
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
          {isRegister && (
            <label className="block text-sm font-semibold text-[var(--text-primary)]">
              Display name
              <input
                autoComplete="name"
                className="field mt-2 font-medium"
                onChange={(event) => setDisplayName(event.target.value)}
                placeholder="Optional"
                value={displayName}
              />
            </label>
          )}
          <label className="block text-sm font-semibold text-[var(--text-primary)]">
            Password
            <span className="relative mt-2 block">
              <Lock
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--gray-text)]"
              />
              <input
                autoComplete={isRegister ? "new-password" : "current-password"}
                className="field pl-10 font-medium"
                minLength={isRegister ? 8 : undefined}
                onChange={(event) => setPassword(event.target.value)}
                required
                type="password"
                value={password}
              />
            </span>
          </label>
          {isRegister && (
            <p className="text-sm text-[var(--text-secondary)]">
              Usernames use 3 to 32 letters, numbers, dots, dashes, or
              underscores. Passwords need at least 8 characters.
            </p>
          )}
          {error && (
            <p className="alert" role="alert">
              <CircleAlert aria-hidden="true" className="h-4 w-4 shrink-0" />
              {error}
            </p>
          )}
          <button className="btn-primary w-full py-3" disabled={isSubmitting} type="submit">
            {isSubmitting ? (
              <LoaderCircle aria-hidden="true" className="h-4 w-4 animate-spin" />
            ) : isRegister ? (
              <UserPlus aria-hidden="true" className="h-4 w-4" />
            ) : (
              <LogIn aria-hidden="true" className="h-4 w-4" />
            )}
            {isRegister ? "Create account" : "Sign in"}
          </button>
        </form>

        <button
          className="mt-6 text-sm font-semibold text-[var(--link)] hover:underline"
          onClick={switchMode}
          type="button"
        >
          {isRegister ? "I already have an account" : "Register a new account"}
        </button>

        {!isRegister && (
          <p className="mt-4 flex items-center gap-2 text-sm text-[var(--text-secondary)]">
            <Info aria-hidden="true" className="h-4 w-4 shrink-0 text-[var(--primary-blue)]" />
            Demo credentials: user / password
          </p>
        )}
      </section>
    </main>
  );
};
