import clsx from "clsx";
import { useDroppable } from "@dnd-kit/core";
import { Inbox, Pencil } from "lucide-react";
import { SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import type { Card, Column } from "@/lib/kanban";
import { KanbanCard } from "@/components/KanbanCard";
import { NewCardForm } from "@/components/NewCardForm";

type KanbanColumnProps = {
  column: Column;
  cards: Card[];
  onRename: (columnId: string, title: string) => Promise<boolean>;
  onAddCard: (columnId: string, title: string, details: string) => Promise<boolean>;
  onUpdateCard: (cardId: string, title: string, details: string) => Promise<boolean>;
  onDeleteCard: (columnId: string, cardId: string) => Promise<boolean>;
};

export const KanbanColumn = ({
  column,
  cards,
  onRename,
  onAddCard,
  onUpdateCard,
  onDeleteCard,
}: KanbanColumnProps) => {
  const { setNodeRef, isOver } = useDroppable({ id: column.id });

  return (
    <section
      ref={setNodeRef}
      className={clsx(
        "flex min-h-[520px] flex-col rounded-2xl border-t-4 border-[var(--accent-yellow)] bg-[var(--surface-strong)] p-3 shadow-[var(--shadow)] transition",
        isOver && "ring-2 ring-[var(--primary-blue)] ring-offset-2"
      )}
      data-testid={`column-${column.id}`}
    >
      <div className="flex items-center gap-2">
        <label className="group relative flex min-w-0 flex-1 items-center">
          <input
            key={`${column.id}-${column.title}`}
            defaultValue={column.title}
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
            className="w-full truncate rounded-lg bg-transparent px-2 py-1 font-display text-base font-semibold text-[var(--navy-dark)] outline-none transition hover:bg-[var(--surface)] focus:bg-[var(--surface)] focus:ring-2 focus:ring-[var(--primary-blue)]/30"
            aria-label="Column title"
            title="Click to rename"
          />
          <Pencil
            aria-hidden="true"
            className="pointer-events-none absolute right-1 box-content rounded bg-[var(--surface)] p-1 pl-2 h-3.5 w-3.5 text-[var(--text-secondary)] opacity-0 transition group-hover:opacity-100 group-focus-within:opacity-100"
          />
        </label>
        <span
          className="shrink-0 rounded-full bg-[var(--surface)] px-2.5 py-0.5 text-sm font-semibold text-[var(--text-secondary)]"
          title={`${cards.length} ${cards.length === 1 ? "card" : "cards"}`}
        >
          {cards.length}
        </span>
      </div>
      <div className="mt-3 flex flex-1 flex-col gap-3">
        <SortableContext items={column.cardIds} strategy={verticalListSortingStrategy}>
          {cards.map((card) => (
            <KanbanCard
              key={card.id}
              card={card}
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
      <NewCardForm
        onAdd={(title, details) => onAddCard(column.id, title, details)}
      />
    </section>
  );
};
