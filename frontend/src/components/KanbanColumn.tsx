import clsx from "clsx";
import { useState } from "react";
import { useDroppable } from "@dnd-kit/core";
import { ArrowLeft, ArrowRight, Ellipsis, Inbox, Pencil, Trash2 } from "lucide-react";
import { SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import type { CardFields } from "@/lib/api";
import type { Card, Column } from "@/lib/kanban";
import { KanbanCard } from "@/components/KanbanCard";
import { NewCardForm } from "@/components/NewCardForm";

type KanbanColumnProps = {
  column: Column;
  cards: Card[];
  isFirst: boolean;
  isLast: boolean;
  today: string;
  onRename: (columnId: string, title: string) => Promise<boolean>;
  onMove: (columnId: string, direction: -1 | 1) => Promise<boolean>;
  onDelete: (columnId: string) => Promise<boolean>;
  onAddCard: (columnId: string, fields: CardFields) => Promise<boolean>;
  onUpdateCard: (cardId: string, fields: CardFields) => Promise<boolean>;
  onDeleteCard: (columnId: string, cardId: string) => Promise<boolean>;
};

const menuItemClass =
  "flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-medium text-[var(--text-primary)] transition hover:bg-[var(--surface-muted)] disabled:cursor-not-allowed disabled:opacity-40";

export const KanbanColumn = ({
  column,
  cards,
  isFirst,
  isLast,
  today,
  onRename,
  onMove,
  onDelete,
  onAddCard,
  onUpdateCard,
  onDeleteCard,
}: KanbanColumnProps) => {
  const { setNodeRef, isOver } = useDroppable({ id: column.id });
  const [isMenuOpen, setIsMenuOpen] = useState(false);

  const runMenuAction = (action: () => Promise<boolean>) => {
    setIsMenuOpen(false);
    void action();
  };

  return (
    <section
      ref={setNodeRef}
      aria-label={column.title}
      className={clsx(
        "flex min-h-[520px] flex-col rounded-2xl border-t-4 border-[var(--accent-yellow)] bg-[var(--surface-strong)] p-3 shadow-[var(--shadow)] transition",
        isOver && "ring-2 ring-[var(--primary-blue)] ring-offset-2 ring-offset-[var(--surface)]"
      )}
      data-testid={`column-${column.id}`}
    >
      <div className="relative flex items-center gap-1">
        <label className="group relative flex min-w-0 flex-1 items-center">
          <input
            key={`${column.id}-${column.title}`}
            defaultValue={column.title}
            maxLength={60}
            onBlur={(event) => {
              const nextTitle = event.currentTarget.value.trim();
              if (!nextTitle || nextTitle === column.title) {
                event.currentTarget.value = column.title;
                return;
              }
              const input = event.currentTarget;
              void onRename(column.id, nextTitle).then((saved) => {
                if (!saved) {
                  input.value = column.title;
                }
              });
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.currentTarget.blur();
              }
            }}
            className="w-full truncate rounded-lg bg-transparent px-1.5 py-1 font-display text-base font-semibold text-[var(--text-primary)] outline-none transition hover:bg-[var(--surface-muted)] focus:bg-[var(--surface-muted)] focus:ring-2 focus:ring-[var(--primary-blue)]/30"
            aria-label="Column title"
            title="Click to rename"
          />
          <Pencil
            aria-hidden="true"
            className="pointer-events-none absolute right-1 box-content h-3.5 w-3.5 rounded bg-[var(--surface-muted)] p-1 pl-2 text-[var(--text-secondary)] opacity-0 transition group-hover:opacity-100 group-focus-within:opacity-100"
          />
        </label>
        <span
          className="shrink-0 rounded-full bg-[var(--surface-muted)] px-2 py-0.5 text-sm font-semibold text-[var(--text-secondary)]"
          title={`${cards.length} ${cards.length === 1 ? "card" : "cards"}`}
        >
          {cards.length}
        </span>
        <button
          aria-expanded={isMenuOpen}
          aria-label={`Column options for ${column.title}`}
          className="grid h-6 w-6 shrink-0 place-items-center rounded-full text-[var(--text-secondary)] transition hover:bg-[var(--surface-muted)] hover:text-[var(--text-primary)]"
          onClick={() => setIsMenuOpen((open) => !open)}
          type="button"
        >
          <Ellipsis aria-hidden="true" className="h-4 w-4" />
        </button>
        {isMenuOpen && (
          <div
            className="panel absolute right-0 top-9 z-20 w-48 p-1.5"
            onKeyDown={(event) => event.key === "Escape" && setIsMenuOpen(false)}
            role="menu"
          >
            <button
              className={menuItemClass}
              disabled={isFirst}
              onClick={() => runMenuAction(() => onMove(column.id, -1))}
              role="menuitem"
              type="button"
            >
              <ArrowLeft aria-hidden="true" className="h-4 w-4" />
              Move left
            </button>
            <button
              className={menuItemClass}
              disabled={isLast}
              onClick={() => runMenuAction(() => onMove(column.id, 1))}
              role="menuitem"
              type="button"
            >
              <ArrowRight aria-hidden="true" className="h-4 w-4" />
              Move right
            </button>
            <button
              className={clsx(menuItemClass, "text-[var(--danger-text)]")}
              disabled={isFirst && isLast}
              onClick={() => runMenuAction(() => onDelete(column.id))}
              role="menuitem"
              type="button"
            >
              <Trash2 aria-hidden="true" className="h-4 w-4" />
              Delete column
            </button>
          </div>
        )}
      </div>
      <div className="mt-3 flex flex-1 flex-col gap-3">
        <SortableContext items={cards.map((card) => card.id)} strategy={verticalListSortingStrategy}>
          {cards.map((card) => (
            <KanbanCard
              key={card.id}
              card={card}
              today={today}
              isDone={isLast}
              onUpdate={onUpdateCard}
              onDelete={(cardId) => onDeleteCard(column.id, cardId)}
            />
          ))}
        </SortableContext>
        {cards.length === 0 && (
          <div className="flex flex-1 flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-[var(--stroke)] px-3 py-6 text-center text-sm text-[var(--text-secondary)]">
            <Inbox aria-hidden="true" className="h-5 w-5 text-[var(--gray-text)]" />
            Drop a card here
          </div>
        )}
      </div>
      <NewCardForm onAdd={(fields) => onAddCard(column.id, fields)} />
    </section>
  );
};
