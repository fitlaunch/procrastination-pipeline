"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  pointerWithin,
  useSensor,
  useSensors,
  closestCorners,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { KanbanColumn } from "@/components/KanbanColumn";
import { KanbanCardPreview } from "@/components/KanbanCardPreview";
import { ChatSidebar } from "@/components/ChatSidebar";
import {
  createCard as createCardRequest,
  deleteCard as deleteCardRequest,
  getBoard,
  moveCard as moveCardRequest,
  renameColumn as renameColumnRequest,
  updateCard as updateCardRequest,
} from "@/lib/api";
import { moveCard, type BoardData } from "@/lib/kanban";

const collisionDetection = (args: Parameters<typeof pointerWithin>[0]) => {
  const pointerCollisions = pointerWithin(args);
  return pointerCollisions.length > 0 ? pointerCollisions : closestCorners(args);
};

type KanbanBoardProps = {
  onLogout?: () => void;
};

export const KanbanBoard = ({ onLogout }: KanbanBoardProps) => {
  const [board, setBoard] = useState<BoardData | null>(null);
  const [activeCardId, setActiveCardId] = useState<string | null>(null);
  const [activeCardWidth, setActiveCardWidth] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 6 },
    })
  );

  const refreshBoard = useCallback(async () => {
    try {
      setBoard(await getBoard());
      setError(null);
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to load the board."
      );
    }
  }, []);

  useEffect(() => {
    let isMounted = true;
    getBoard()
      .then((loadedBoard) => {
        if (isMounted) {
          setBoard(loadedBoard);
          setError(null);
        }
      })
      .catch((requestError: unknown) => {
        if (isMounted) {
          setError(
            requestError instanceof Error
              ? requestError.message
              : "Unable to load the board."
          );
        }
      });

    return () => {
      isMounted = false;
    };
  }, []);

  const runMutation = async (mutation: () => Promise<void>) => {
    setError(null);
    try {
      await mutation();
      return true;
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to save the board change."
      );
      return false;
    }
  };

  const cardsById = useMemo(() => board?.cards ?? {}, [board?.cards]);

  const handleDragStart = (event: DragStartEvent) => {
    setActiveCardId(event.active.id as string);
    setActiveCardWidth(event.active.rect.current.initial?.width ?? null);
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    setActiveCardId(null);
    setActiveCardWidth(null);

    if (!over || active.id === over.id || !board) {
      return;
    }

    const activeId = String(active.id);
    const overId = String(over.id);
    const targetColumn = moveCard(board.columns, activeId, overId).find((column) =>
      column.cardIds.includes(activeId)
    );
    if (!targetColumn) {
      return;
    }
    const position = targetColumn.cardIds.indexOf(activeId);

    setBoard((previous) =>
      previous
        ? { ...previous, columns: moveCard(previous.columns, activeId, overId) }
        : previous
    );
    void runMutation(() =>
      moveCardRequest(activeId, targetColumn.id, position)
    ).then((saved) => {
      if (!saved) {
        // Resync with the saved board; the move error stays on screen.
        getBoard().then(setBoard, () => undefined);
      }
    });
  };

  const handleRenameColumn = (columnId: string, title: string) => {
    return runMutation(async () => {
      await renameColumnRequest(columnId, title);
      setBoard((previous) =>
        previous
          ? {
              ...previous,
              columns: previous.columns.map((column) =>
                column.id === columnId ? { ...column, title } : column
              ),
            }
          : previous
      );
    });
  };

  const handleAddCard = (columnId: string, title: string, details: string) => {
    return runMutation(async () => {
      const card = await createCardRequest(
        columnId,
        title,
        details || "No details yet."
      );
      setBoard((previous) =>
        previous
          ? {
              ...previous,
              cards: { ...previous.cards, [card.id]: card },
              columns: previous.columns.map((column) =>
                column.id === columnId
                  ? { ...column, cardIds: [...column.cardIds, card.id] }
                  : column
              ),
            }
          : previous
      );
    });
  };

  const handleUpdateCard = (
    cardId: string,
    title: string,
    details: string
  ) => {
    return runMutation(async () => {
      const card = await updateCardRequest(cardId, title, details);
      setBoard((previous) =>
        previous
          ? { ...previous, cards: { ...previous.cards, [card.id]: card } }
          : previous
      );
    });
  };

  const handleDeleteCard = (columnId: string, cardId: string) => {
    return runMutation(async () => {
      await deleteCardRequest(cardId);
      setBoard((previous) =>
        previous
          ? {
              ...previous,
              cards: Object.fromEntries(
                Object.entries(previous.cards).filter(([id]) => id !== cardId)
              ),
              columns: previous.columns.map((column) =>
                column.id === columnId
                  ? {
                      ...column,
                      cardIds: column.cardIds.filter((id) => id !== cardId),
                    }
                  : column
              ),
            }
          : previous
      );
    });
  };

  if (!board) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center gap-4 px-6 text-sm text-[var(--gray-text)]">
        {error ? (
          <>
            <p role="alert">{error}</p>
            <button
              className="rounded-full bg-[var(--secondary-purple)] px-5 py-3 text-sm font-semibold text-white"
              onClick={() => void refreshBoard()}
              type="button"
            >
              Retry
            </button>
          </>
        ) : (
          <p role="status">Loading board...</p>
        )}
      </main>
    );
  }

  const activeCard = activeCardId ? cardsById[activeCardId] : null;

  return (
    <div className="relative overflow-hidden">
      <div className="pointer-events-none absolute left-0 top-0 h-[420px] w-[420px] -translate-x-1/3 -translate-y-1/3 rounded-full bg-[radial-gradient(circle,_rgba(32,157,215,0.25)_0%,_rgba(32,157,215,0.05)_55%,_transparent_70%)]" />
      <div className="pointer-events-none absolute bottom-0 right-0 h-[520px] w-[520px] translate-x-1/4 translate-y-1/4 rounded-full bg-[radial-gradient(circle,_rgba(117,57,145,0.18)_0%,_rgba(117,57,145,0.05)_55%,_transparent_75%)]" />

      <main className="relative mx-auto flex min-h-screen max-w-[1800px] flex-col gap-10 px-6 pb-16 pt-12">
        <header className="flex flex-col gap-6 rounded-[32px] border border-[var(--stroke)] bg-white/80 p-8 shadow-[var(--shadow)] backdrop-blur">
          <div className="flex flex-wrap items-start justify-between gap-6">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.35em] text-[var(--gray-text)]">
                Single Board Kanban
              </p>
              <h1 className="mt-3 font-display text-4xl font-semibold text-[var(--navy-dark)]">
                Kanban Studio
              </h1>
              <p className="mt-3 max-w-xl text-sm leading-6 text-[var(--gray-text)]">
                Keep momentum visible. Rename columns, drag cards between stages,
                and capture quick notes without getting buried in settings.
              </p>
            </div>
            <div className="flex flex-wrap items-start gap-3">
              <div className="rounded-2xl border border-[var(--stroke)] bg-[var(--surface)] px-5 py-4">
                <p className="text-xs font-semibold uppercase tracking-[0.25em] text-[var(--gray-text)]">
                  Focus
                </p>
                <p className="mt-2 text-lg font-semibold text-[var(--primary-blue)]">
                  One board. Five columns. Zero clutter.
                </p>
              </div>
              {onLogout && (
                <button
                  type="button"
                  onClick={onLogout}
                  className="rounded-full border border-[var(--stroke)] px-4 py-2 text-xs font-semibold uppercase tracking-wide text-[var(--gray-text)] transition hover:text-[var(--navy-dark)]"
                >
                  Log out
                </button>
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            {board.columns.map((column) => (
              <div
                key={column.id}
                className="flex items-center gap-2 rounded-full border border-[var(--stroke)] px-4 py-2 text-xs font-semibold uppercase tracking-[0.2em] text-[var(--navy-dark)]"
              >
                <span className="h-2 w-2 rounded-full bg-[var(--accent-yellow)]" />
                {column.title}
              </div>
            ))}
          </div>
        </header>

        {error && (
          <p
            className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
            role="alert"
          >
            {error}
          </p>
        )}

        <div className="grid items-start gap-8 xl:grid-cols-[minmax(0,5fr)_minmax(0,2fr)]">
          <section aria-label="Kanban board">
            <DndContext
              sensors={sensors}
              collisionDetection={collisionDetection}
              onDragStart={handleDragStart}
              onDragEnd={handleDragEnd}
            >
              <div className="grid gap-6 lg:grid-cols-5">
                {board.columns.map((column) => (
                  <KanbanColumn
                    key={column.id}
                    column={column}
                    cards={column.cardIds.map((cardId) => board.cards[cardId])}
                    onRename={handleRenameColumn}
                    onAddCard={handleAddCard}
                    onUpdateCard={handleUpdateCard}
                    onDeleteCard={handleDeleteCard}
                  />
                ))}
              </div>
              <DragOverlay adjustScale={false}>
                {activeCard ? (
                  <div
                    className="h-full"
                    style={activeCardWidth ? { width: activeCardWidth } : undefined}
                  >
                    <KanbanCardPreview card={activeCard} />
                  </div>
                ) : null}
              </DragOverlay>
            </DndContext>
          </section>
          <ChatSidebar onBoardUpdated={refreshBoard} />
        </div>
      </main>
    </div>
  );
};
