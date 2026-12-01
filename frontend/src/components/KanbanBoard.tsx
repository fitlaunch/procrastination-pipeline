"use client";

import { useCallback, useEffect, useState, type CSSProperties, type FormEvent } from "react";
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
  Columns3,
  LoaderCircle,
  RotateCw,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { KanbanColumn } from "@/components/KanbanColumn";
import { KanbanCardPreview } from "@/components/KanbanCardPreview";
import { ChatSidebar } from "@/components/ChatSidebar";
import {
  createCard as createCardRequest,
  createColumn as createColumnRequest,
  deleteBoard as deleteBoardRequest,
  deleteCard as deleteCardRequest,
  deleteColumn as deleteColumnRequest,
  getBoard,
  moveCard as moveCardRequest,
  moveColumn as moveColumnRequest,
  renameColumn as renameColumnRequest,
  updateBoard as updateBoardRequest,
  updateCard as updateCardRequest,
  type CardFields,
} from "@/lib/api";
import {
  PRIORITIES,
  boardStats,
  matchesFilter,
  moveCard,
  moveItem,
  todayIso,
  type BoardData,
  type CardFilter,
} from "@/lib/kanban";

const collisionDetection = (args: Parameters<typeof pointerWithin>[0]) => {
  const pointerCollisions = pointerWithin(args);
  return pointerCollisions.length > 0 ? pointerCollisions : closestCorners(args);
};

const errorMessage = (error: unknown, fallback: string) =>
  error instanceof Error ? error.message : fallback;

type KanbanBoardProps = {
  boardId: string;
  onBoardChanged?: (board: { id: string; name: string; description: string }) => void;
  onBoardDeleted?: (boardId: string) => void;
};

export const KanbanBoard = ({ boardId, onBoardChanged, onBoardDeleted }: KanbanBoardProps) => {
  const [board, setBoard] = useState<BoardData | null>(null);
  const [activeCardId, setActiveCardId] = useState<string | null>(null);
  const [activeCardWidth, setActiveCardWidth] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<CardFilter>({ query: "", priority: "all" });
  const [isAddingColumn, setIsAddingColumn] = useState(false);
  const [newColumnTitle, setNewColumnTitle] = useState("");
  const today = todayIso();

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 6 },
    })
  );

  const refreshBoard = useCallback(async () => {
    try {
      setBoard(await getBoard(boardId));
      setError(null);
    } catch (requestError) {
      setError(errorMessage(requestError, "Unable to load the board."));
    }
  }, [boardId]);

  useEffect(() => {
    let isMounted = true;
    getBoard(boardId).then(
      (loadedBoard) => {
        if (isMounted) {
          setBoard(loadedBoard);
          setError(null);
        }
      },
      (requestError: unknown) => {
        if (isMounted) {
          setError(errorMessage(requestError, "Unable to load the board."));
        }
      }
    );
    return () => {
      isMounted = false;
    };
  }, [boardId]);

  const runMutation = async (mutation: () => Promise<void>) => {
    setError(null);
    try {
      await mutation();
      return true;
    } catch (requestError) {
      setError(errorMessage(requestError, "Unable to save the board change."));
      return false;
    }
  };

  const updateBoardState = (update: (board: BoardData) => BoardData) =>
    setBoard((previous) => (previous ? update(previous) : previous));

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
    const nextColumns = moveCard(board.columns, activeId, overId);
    const targetColumn = nextColumns.find((column) => column.cardIds.includes(activeId));
    if (!targetColumn) {
      return;
    }
    const position = targetColumn.cardIds.indexOf(activeId);

    updateBoardState((previous) => ({ ...previous, columns: moveCard(previous.columns, activeId, overId) }));
    void runMutation(() => moveCardRequest(activeId, targetColumn.id, position)).then((saved) => {
      if (!saved) {
        // Resync with the saved board; the move error stays on screen.
        getBoard(boardId).then(setBoard, () => undefined);
      }
    });
  };

  const saveBoardField = (field: "name" | "description", value: string) => {
    if (!board || value === board[field] || (field === "name" && !value)) {
      return Promise.resolve(false);
    }
    return runMutation(async () => {
      const summary = await updateBoardRequest(boardId, { [field]: value });
      updateBoardState((previous) => ({ ...previous, name: summary.name, description: summary.description }));
      onBoardChanged?.(summary);
    });
  };

  const handleDeleteBoard = async () => {
    if (!board || !window.confirm(`Delete the board "${board.name}" and all of its cards?`)) {
      return;
    }
    const deleted = await runMutation(() => deleteBoardRequest(boardId));
    if (deleted) {
      onBoardDeleted?.(boardId);
    }
  };

  const handleAddColumn = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const title = newColumnTitle.trim();
    if (!title) {
      return;
    }
    const saved = await runMutation(async () => {
      const column = await createColumnRequest(boardId, title);
      updateBoardState((previous) => ({ ...previous, columns: [...previous.columns, column] }));
    });
    if (saved) {
      setNewColumnTitle("");
      setIsAddingColumn(false);
    }
  };

  const handleRenameColumn = (columnId: string, title: string) =>
    runMutation(async () => {
      await renameColumnRequest(columnId, title);
      updateBoardState((previous) => ({
        ...previous,
        columns: previous.columns.map((column) => (column.id === columnId ? { ...column, title } : column)),
      }));
    });

  const handleMoveColumn = (columnId: string, direction: -1 | 1) => {
    if (!board) {
      return Promise.resolve(false);
    }
    const from = board.columns.findIndex((column) => column.id === columnId);
    const to = from + direction;
    return runMutation(async () => {
      await moveColumnRequest(columnId, to);
      updateBoardState((previous) => ({ ...previous, columns: moveItem(previous.columns, from, to) }));
    });
  };

  const handleDeleteColumn = (columnId: string) => {
    const column = board?.columns.find((item) => item.id === columnId);
    if (!column) {
      return Promise.resolve(false);
    }
    const cardNote = column.cardIds.length
      ? ` and its ${column.cardIds.length} ${column.cardIds.length === 1 ? "card" : "cards"}`
      : "";
    if (!window.confirm(`Delete the column "${column.title}"${cardNote}?`)) {
      return Promise.resolve(false);
    }
    return runMutation(async () => {
      await deleteColumnRequest(columnId);
      updateBoardState((previous) => ({
        ...previous,
        columns: previous.columns.filter((item) => item.id !== columnId),
        cards: Object.fromEntries(
          Object.entries(previous.cards).filter(([cardId]) => !column.cardIds.includes(cardId))
        ),
      }));
    });
  };

  const handleAddCard = (columnId: string, fields: CardFields) =>
    runMutation(async () => {
      const card = await createCardRequest(columnId, fields);
      updateBoardState((previous) => ({
        ...previous,
        cards: { ...previous.cards, [card.id]: card },
        columns: previous.columns.map((column) =>
          column.id === columnId ? { ...column, cardIds: [...column.cardIds, card.id] } : column
        ),
      }));
    });

  const handleUpdateCard = (cardId: string, fields: CardFields) =>
    runMutation(async () => {
      const card = await updateCardRequest(cardId, fields);
      updateBoardState((previous) => ({ ...previous, cards: { ...previous.cards, [card.id]: card } }));
    });

  const handleDeleteCard = (columnId: string, cardId: string) =>
    runMutation(async () => {
      await deleteCardRequest(cardId);
      updateBoardState((previous) => ({
        ...previous,
        cards: Object.fromEntries(Object.entries(previous.cards).filter(([id]) => id !== cardId)),
        columns: previous.columns.map((column) =>
          column.id === columnId
            ? { ...column, cardIds: column.cardIds.filter((id) => id !== cardId) }
            : column
        ),
      }));
    });

  if (!board) {
    return (
      <div className="flex flex-col items-center justify-center gap-4 py-24 text-sm text-[var(--text-secondary)]">
        {error ? (
          <>
            <p className="alert" role="alert">
              <CircleAlert aria-hidden="true" className="h-4 w-4 shrink-0" />
              {error}
            </p>
            <button className="btn-primary" onClick={() => void refreshBoard()} type="button">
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
      </div>
    );
  }

  const activeCard = activeCardId ? board.cards[activeCardId] : null;
  const stats = boardStats(board, today);
  const isFiltering = filter.query.trim() !== "" || filter.priority !== "all";
  const visibleCount = Object.values(board.cards).filter((card) => matchesFilter(card, filter)).length;

  return (
    <div className="flex flex-col gap-6">
      <section aria-label="Board details" className="panel flex flex-col gap-4 px-5 py-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <input
              aria-label="Board name"
              className="w-full max-w-xl rounded-lg bg-transparent px-2 py-1 font-display text-xl font-semibold text-[var(--text-primary)] outline-none transition hover:bg-[var(--surface-muted)] focus:bg-[var(--surface-muted)]"
              defaultValue={board.name}
              key={`name-${board.name}`}
              maxLength={80}
              onBlur={(event) => {
                const input = event.currentTarget;
                void saveBoardField("name", input.value.trim()).then((saved) => {
                  if (!saved) {
                    input.value = board.name;
                  }
                });
              }}
              onKeyDown={(event) => event.key === "Enter" && event.currentTarget.blur()}
            />
            <input
              aria-label="Board description"
              className="mt-1 w-full max-w-xl rounded-lg bg-transparent px-2 py-1 text-sm text-[var(--text-secondary)] outline-none transition placeholder:text-[var(--gray-text)] hover:bg-[var(--surface-muted)] focus:bg-[var(--surface-muted)]"
              defaultValue={board.description}
              key={`description-${board.description}`}
              maxLength={500}
              onBlur={(event) => void saveBoardField("description", event.currentTarget.value.trim())}
              onKeyDown={(event) => event.key === "Enter" && event.currentTarget.blur()}
              placeholder="Add a description"
            />
          </div>
          <dl className="flex flex-wrap gap-2 text-sm" aria-label="Board summary">
            {[
              ["Cards", stats.total],
              ["Done", stats.done],
              ["High priority", stats.highPriority],
              ["Overdue", stats.overdue],
            ].map(([label, value]) => (
              <div
                className={`rounded-xl px-3 py-1.5 ${
                  label === "Overdue" && Number(value) > 0
                    ? "bg-[var(--danger-bg)] text-[var(--danger-text)]"
                    : "bg-[var(--surface-muted)] text-[var(--text-secondary)]"
                }`}
                key={label}
              >
                <dt className="inline">{label}: </dt>
                <dd className="inline font-semibold">{value}</dd>
              </div>
            ))}
          </dl>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="relative min-w-52 flex-1 sm:max-w-xs">
            <span className="sr-only">Search cards</span>
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--gray-text)]"
            />
            <input
              className="field py-2 pl-9"
              onChange={(event) => setFilter((current) => ({ ...current, query: event.target.value }))}
              placeholder="Search cards"
              type="search"
              value={filter.query}
            />
          </label>
          <label className="text-sm">
            <span className="sr-only">Filter by priority</span>
            <select
              className="field w-auto py-2"
              onChange={(event) =>
                setFilter((current) => ({ ...current, priority: event.target.value as CardFilter["priority"] }))
              }
              value={filter.priority}
            >
              <option value="all">All priorities</option>
              {PRIORITIES.map((priority) => (
                <option key={priority} value={priority}>
                  {priority[0].toUpperCase() + priority.slice(1)} priority
                </option>
              ))}
            </select>
          </label>
          {isFiltering && (
            <>
              <p className="text-sm text-[var(--text-secondary)]" role="status">
                Showing {visibleCount} of {stats.total} cards
              </p>
              <button
                className="btn-secondary py-1.5"
                onClick={() => setFilter({ query: "", priority: "all" })}
                type="button"
              >
                <X aria-hidden="true" className="h-4 w-4" />
                Clear filters
              </button>
            </>
          )}
          <div className="ml-auto flex flex-wrap gap-2">
            {isAddingColumn ? (
              <form className="flex flex-wrap gap-2" onSubmit={(event) => void handleAddColumn(event)}>
                <input
                  aria-label="New column title"
                  autoFocus
                  className="field w-44 py-2"
                  maxLength={60}
                  onChange={(event) => setNewColumnTitle(event.target.value)}
                  placeholder="Column title"
                  required
                  value={newColumnTitle}
                />
                <button className="btn-primary" type="submit">
                  Add
                </button>
                <button
                  className="btn-secondary"
                  onClick={() => {
                    setIsAddingColumn(false);
                    setNewColumnTitle("");
                  }}
                  type="button"
                >
                  Cancel
                </button>
              </form>
            ) : (
              <button className="btn-secondary" onClick={() => setIsAddingColumn(true)} type="button">
                <Columns3 aria-hidden="true" className="h-4 w-4" />
                Add column
              </button>
            )}
            <button className="btn-danger" onClick={() => void handleDeleteBoard()} type="button">
              <Trash2 aria-hidden="true" className="h-4 w-4" />
              Delete board
            </button>
          </div>
        </div>
      </section>

      {error && (
        <p className="alert px-4 py-3" role="alert">
          <CircleAlert aria-hidden="true" className="h-4 w-4 shrink-0" />
          {error}
        </p>
      )}

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <section aria-label="Kanban board" className="min-w-0">
          <DndContext
            sensors={sensors}
            collisionDetection={collisionDetection}
            onDragStart={handleDragStart}
            onDragEnd={handleDragEnd}
          >
            <div
              className="grid gap-4 pb-2 md:grid-cols-2 lg:grid-cols-[repeat(var(--column-count),minmax(180px,1fr))] lg:gap-3 lg:overflow-x-auto"
              style={{ "--column-count": board.columns.length } as CSSProperties}
            >
              {board.columns.map((column, index) => (
                <KanbanColumn
                  key={column.id}
                  column={column}
                  cards={column.cardIds
                    .map((cardId) => board.cards[cardId])
                    .filter((card) => matchesFilter(card, filter))}
                  isFirst={index === 0}
                  isLast={index === board.columns.length - 1}
                  today={today}
                  onRename={handleRenameColumn}
                  onMove={handleMoveColumn}
                  onDelete={handleDeleteColumn}
                  onAddCard={handleAddCard}
                  onUpdateCard={handleUpdateCard}
                  onDeleteCard={handleDeleteCard}
                />
              ))}
            </div>
            <DragOverlay adjustScale={false}>
              {activeCard ? (
                <div className="h-full" style={activeCardWidth ? { width: activeCardWidth } : undefined}>
                  <KanbanCardPreview card={activeCard} />
                </div>
              ) : null}
            </DragOverlay>
          </DndContext>
        </section>
        <ChatSidebar boardId={boardId} onBoardUpdated={refreshBoard} />
      </div>
    </div>
  );
};
