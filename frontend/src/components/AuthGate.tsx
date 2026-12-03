"use client";

import { useCallback, useEffect, useState } from "react";
import { CircleAlert, LoaderCircle, RotateCw } from "lucide-react";
import { AuthScreen } from "@/components/AuthScreen";
import { clearSavedChats } from "@/components/ChatSidebar";
import { ACTIVE_BOARD_STORAGE_KEY, Workspace } from "@/components/Workspace";
import { getCurrentUser, logout, type User } from "@/lib/api";
import { errorMessage } from "@/lib/errors";
import { setTheme } from "@/lib/theme";

export const AuthGate = () => {
  // undefined while the session check runs, null when signed out.
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);

  const signIn = useCallback((signedInUser: User) => {
    setTheme(signedInUser.theme);
    setUser(signedInUser);
  }, []);

  const loadSession = useCallback(() => {
    getCurrentUser().then(
      (currentUser) => (currentUser ? signIn(currentUser) : setUser(null)),
      (requestError: unknown) => setError(errorMessage(requestError, "Unable to reach the server."))
    );
  }, [signIn]);

  useEffect(loadSession, [loadSession]);

  const checkSession = () => {
    setError(null);
    loadSession();
  };

  const signOut = () => {
    clearSavedChats();
    localStorage.removeItem(ACTIVE_BOARD_STORAGE_KEY);
    setUser(null);
  };

  const handleLogout = async () => {
    await logout().catch(() => undefined);
    signOut();
  };

  if (user === undefined) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center gap-4 text-sm text-[var(--text-secondary)]">
        {error ? (
          <>
            <p className="alert" role="alert">
              <CircleAlert aria-hidden="true" className="h-4 w-4 shrink-0" />
              {error}
            </p>
            <button className="btn-primary" onClick={checkSession} type="button">
              <RotateCw aria-hidden="true" className="h-4 w-4" />
              Retry
            </button>
          </>
        ) : (
          <p className="flex items-center gap-2" role="status">
            <LoaderCircle aria-hidden="true" className="h-4 w-4 animate-spin" />
            Checking sign-in...
          </p>
        )}
      </main>
    );
  }

  if (user) {
    return (
      <Workspace
        user={user}
        onUserChange={setUser}
        onLogout={() => void handleLogout()}
        onAccountDeleted={signOut}
      />
    );
  }

  return <AuthScreen onAuthenticated={signIn} />;
};
