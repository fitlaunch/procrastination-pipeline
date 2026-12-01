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
import {
  CircleAlert,
  LoaderCircle,
  LogOut,
  RotateCw,
  SquareKanban,
} from "lucide-react";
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
      <main className="flex min-h-screen flex-col items-center justify-center gap-4 px-6 text-sm text-[var(--text-secondary)]">
        {error ? (
          <>
            <p className="flex items-center gap-2 text-red-800" role="alert">
              <CircleAlert aria-hidden="true" className="h-4 w-4 shrink-0" />
              {error}
            </p>
            <button
              className="flex items-center gap-2 rounded-full bg-[var(--secondary-purple)] px-5 py-3 text-sm font-semibold text-white"
              onClick={() => void refreshBoard()}
              type="button"
            >
              <RotateCw aria-hidden="true" className="h-4 w-4" />
              Retry
            </button>
          </>
        ) : (
          <p className="flex items-center gap-2" role="status">
            <LoaderCircle aria-hidden="true" className="h-4 w-4 animate-spin" />
            Loading board...
          </p>
        )}
      </main>
    );
  }

  const activeCard = activeCardId ? cardsById[activeCardId] : null;
  const cardCount = Object.keys(board.cards).length;

  return (
    <main className="mx-auto flex min-h-screen max-w-[1800px] flex-col gap-6 px-4 pb-12 pt-6 sm:px-6">
      <header className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[var(--stroke)] bg-white px-5 py-4 shadow-[var(--shadow)]">
        <div className="flex items-center gap-4">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-[var(--navy-dark)] text-[var(--accent-yellow)]">
            <SquareKanban aria-hidden="true" className="h-6 w-6" />
          </span>
          <div>
            <h1 className="font-display text-2xl font-semibold text-[var(--navy-dark)]">
              Kanban Studio
            </h1>
            <p className="text-sm text-[var(--text-secondary)]">
              {cardCount} {cardCount === 1 ? "card" : "cards"} across{" "}
              {board.columns.length} columns. Drag cards to move them, click a
              column title to rename it.
            </p>
          </div>
        </div>
        {onLogout && (
          <button
            type="button"
            onClick={onLogout}
            className="flex items-center gap-2 rounded-full border border-[var(--stroke)] px-4 py-2 text-sm font-semibold text-[var(--text-secondary)] transition hover:border-[var(--navy-dark)] hover:text-[var(--navy-dark)]"
          >
            <LogOut aria-hidden="true" className="h-4 w-4" />
            Log out
          </button>
        )}
      </header>

      {error && (
        <p
          className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
          role="alert"
        >
          <CircleAlert aria-hidden="true" className="h-4 w-4 shrink-0" />
          {error}
        </p>
      )}

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <section aria-label="Kanban board">
          <DndContext
            sensors={sensors}
            collisionDetection={collisionDetection}
            onDragStart={handleDragStart}
            onDragEnd={handleDragEnd}
          >
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-5 lg:gap-3">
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
  );
};
