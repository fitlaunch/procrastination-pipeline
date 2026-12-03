"use client";

import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import {
  CircleAlert,
  LayoutGrid,
  LoaderCircle,
  LogOut,
  Plus,
  SquareKanban,
  UserRound,
  X,
} from "lucide-react";
import { AccountSettings } from "@/components/AccountSettings";
import { KanbanBoard } from "@/components/KanbanBoard";
import { ThemeToggle } from "@/components/ThemeToggle";
import {
  createBoard,
  listBoards,
  updateProfile,
  type BoardSummary,
  type User,
} from "@/lib/api";
import { errorMessage } from "@/lib/errors";
import type { Theme } from "@/lib/theme";

export const ACTIVE_BOARD_STORAGE_KEY = "pm-active-board";

type WorkspaceProps = {
  user: User;
  onUserChange: (user: User) => void;
  onLogout: () => void;
  onAccountDeleted: () => void;
};

const pickBoard = (boards: BoardSummary[], preferredId: string | null) =>
  boards.find((board) => board.id === preferredId)?.id ?? boards[0]?.id ?? null;

export const Workspace = ({ user, onUserChange, onLogout, onAccountDeleted }: WorkspaceProps) => {
  const [boards, setBoards] = useState<BoardSummary[] | null>(null);
  const [activeBoardId, setActiveBoardId] = useState<string | null>(null);
  const [view, setView] = useState<"board" | "account">("board");
  const [error, setError] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [newBoardName, setNewBoardName] = useState("");

  const selectBoard = useCallback((boardId: string | null) => {
    setActiveBoardId(boardId);
    if (boardId) {
      localStorage.setItem(ACTIVE_BOARD_STORAGE_KEY, boardId);
    } else {
      localStorage.removeItem(ACTIVE_BOARD_STORAGE_KEY);
    }
  }, []);

  const loadBoards = useCallback(() => {
    listBoards().then(
      (loaded) => {
        setBoards(loaded);
        selectBoard(pickBoard(loaded, localStorage.getItem(ACTIVE_BOARD_STORAGE_KEY)));
      },
      (requestError: unknown) => setError(errorMessage(requestError, "Unable to load boards."))
    );
  }, [selectBoard]);

  useEffect(loadBoards, [loadBoards]);

  const handleCreateBoard = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const name = newBoardName.trim();
    if (!name) {
      return;
    }
    try {
      const board = await createBoard(name);
      setBoards((current) => [...(current ?? []), board]);
      selectBoard(board.id);
      setView("board");
      setIsCreating(false);
      setNewBoardName("");
      setError(null);
    } catch (requestError) {
      setError(errorMessage(requestError, "Unable to create the board."));
    }
  };

  const handleBoardChanged = (changed: Pick<BoardSummary, "id" | "name" | "description">) => {
    setBoards((current) =>
      current?.map((board) => (board.id === changed.id ? { ...board, ...changed } : board)) ?? current
    );
  };

  const handleBoardDeleted = (boardId: string) => {
    const remaining = (boards ?? []).filter((board) => board.id !== boardId);
    setBoards(remaining);
    selectBoard(remaining[0]?.id ?? null);
  };

  const handleThemeChange = (theme: Theme) => {
    // The local theme already changed; saving it to the account is best effort.
    updateProfile({ theme }).then(onUserChange, () => undefined);
  };

  let content: ReactNode = null;
  if (view === "account") {
    content = (
      <AccountSettings
        user={user}
        onUserChange={onUserChange}
        onAccountDeleted={onAccountDeleted}
        onClose={() => setView("board")}
      />
    );
  } else if (boards === null) {
    if (!error) {
      content = (
        <p className="flex items-center justify-center gap-2 py-24 text-sm text-[var(--text-secondary)]" role="status">
          <LoaderCircle aria-hidden="true" className="h-4 w-4 animate-spin" />
          Loading boards...
        </p>
      );
    }
  } else if (activeBoardId) {
    content = (
      <KanbanBoard
        key={activeBoardId}
        boardId={activeBoardId}
        onBoardChanged={handleBoardChanged}
        onBoardDeleted={handleBoardDeleted}
      />
    );
  } else {
    content = (
      <section className="panel flex flex-col items-center gap-3 px-6 py-16 text-center">
        <LayoutGrid aria-hidden="true" className="h-8 w-8 text-[var(--gray-text)]" />
        <h2 className="font-display text-xl font-semibold">No boards yet</h2>
        <p className="text-sm text-[var(--text-secondary)]">
          Create a board to start planning your project.
        </p>
        <button className="btn-primary" onClick={() => setIsCreating(true)} type="button">
          <Plus aria-hidden="true" className="h-4 w-4" />
          Create your first board
        </button>
      </section>
    );
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-[1800px] flex-col gap-6 px-4 pb-12 pt-6 sm:px-6">
      <header className="panel flex flex-wrap items-center justify-between gap-4 px-5 py-4">
        <div className="flex items-center gap-4">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-[var(--navy-dark)] text-[var(--accent-yellow)] ring-1 ring-[var(--stroke)]">
            <SquareKanban aria-hidden="true" className="h-6 w-6" />
          </span>
          <div>
            <h1 className="font-display text-2xl font-semibold text-[var(--text-primary)]">
              Kanban Studio
            </h1>
            <p className="text-sm text-[var(--text-secondary)]">
              Signed in as {user.displayName}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {boards && boards.length > 0 && (
            <div className="flex items-center gap-2 text-[var(--text-secondary)]">
              <LayoutGrid aria-hidden="true" className="h-4 w-4" />
              <select
                aria-label="Board"
                className="field w-auto min-w-44 py-2"
                onChange={(event) => {
                  selectBoard(event.target.value);
                  setView("board");
                }}
                value={activeBoardId ?? ""}
              >
                {boards.map((board) => (
                  <option key={board.id} value={board.id}>
                    {board.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          <button className="btn-secondary" onClick={() => setIsCreating(true)} type="button">
            <Plus aria-hidden="true" className="h-4 w-4" />
            New board
          </button>
          <ThemeToggle onChange={handleThemeChange} />
          <button
            aria-current={view === "account" ? "page" : undefined}
            className="btn-secondary"
            onClick={() => setView(view === "account" ? "board" : "account")}
            type="button"
          >
            <UserRound aria-hidden="true" className="h-4 w-4" />
            Account
          </button>
          <button className="btn-secondary" onClick={onLogout} type="button">
            <LogOut aria-hidden="true" className="h-4 w-4" />
            Log out
          </button>
        </div>
      </header>

      {isCreating && (
        <form
          aria-label="Create a board"
          className="panel flex flex-wrap items-center gap-3 px-5 py-4"
          onSubmit={(event) => void handleCreateBoard(event)}
        >
          <input
            aria-label="New board name"
            autoFocus
            className="field max-w-sm"
            maxLength={80}
            onChange={(event) => setNewBoardName(event.target.value)}
            placeholder="Board name"
            required
            value={newBoardName}
          />
          <button className="btn-primary" type="submit">
            <Plus aria-hidden="true" className="h-4 w-4" />
            Create board
          </button>
          <button
            className="btn-secondary"
            onClick={() => {
              setIsCreating(false);
              setNewBoardName("");
            }}
            type="button"
          >
            <X aria-hidden="true" className="h-4 w-4" />
            Cancel
          </button>
        </form>
      )}

      {error && (
        <p className="alert px-4 py-3" role="alert">
          <CircleAlert aria-hidden="true" className="h-4 w-4 shrink-0" />
          {error}
        </p>
      )}

      {content}
    </main>
  );
};
