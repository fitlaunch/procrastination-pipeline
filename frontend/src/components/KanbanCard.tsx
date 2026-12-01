import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import clsx from "clsx";
import { useState } from "react";
import { CalendarDays, Pencil, Trash2 } from "lucide-react";
import { CardForm } from "@/components/CardForm";
import type { CardFields } from "@/lib/api";
import { formatDueDate, isOverdue, type Card } from "@/lib/kanban";

const actionIconClass =
  "h-4 w-4 text-[var(--primary-blue)] transition-colors group-hover:text-[var(--accent-yellow)] group-active:text-[var(--accent-yellow)]";

const actionButtonClass =
  "group inline-flex shrink-0 items-center justify-center rounded-full border border-[var(--accent-yellow)] bg-[var(--surface-strong)] px-3 py-1.5 text-sm font-semibold lg:px-2 text-[var(--text-primary)] shadow-[0_3px_0_rgba(3,33,71,0.28)] transition-all duration-150 hover:-translate-y-0.5 hover:border-[var(--primary-blue)] hover:shadow-[0_4px_0_rgba(3,33,71,0.25)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary-blue)] focus-visible:ring-offset-2 active:translate-y-[2px] active:border-[var(--primary-blue)] active:shadow-[0_1px_0_rgba(3,33,71,0.2)]";

const priorityClass = {
  high: "bg-[var(--priority-high-bg)] text-[var(--priority-high-text)]",
  medium: "bg-[var(--priority-medium-bg)] text-[var(--priority-medium-text)]",
  low: "bg-[var(--priority-low-bg)] text-[var(--priority-low-text)]",
};

export const CardMeta = ({ card, overdue }: { card: Card; overdue: boolean }) => (
  <div className="mb-1.5 flex flex-wrap items-center gap-1.5 text-xs font-semibold">
    <span className={clsx("rounded-full px-2 py-0.5 capitalize", priorityClass[card.priority])}>
      {card.priority}
      <span className="sr-only"> priority</span>
    </span>
    {card.dueDate && (
      <span
        className={clsx(
          "flex items-center gap-1 rounded-full px-2 py-0.5",
          overdue
            ? "bg-[var(--danger-bg)] text-[var(--danger-text)]"
            : "bg-[var(--surface-muted)] text-[var(--text-secondary)]"
        )}
        title={card.dueDate}
      >
        <CalendarDays aria-hidden="true" className="h-3.5 w-3.5" />
        {overdue ? "Overdue: " : "Due "}
        {formatDueDate(card.dueDate)}
      </span>
    )}
  </div>
);

type KanbanCardProps = {
  card: Card;
  today: string;
  isDone: boolean;
  onUpdate: (cardId: string, fields: CardFields) => Promise<boolean>;
  onDelete: (cardId: string) => Promise<boolean>;
};

export const KanbanCard = ({ card, today, isDone, onUpdate, onDelete }: KanbanCardProps) => {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: card.id,
  });
  const [isEditing, setIsEditing] = useState(false);
  const overdue = !isDone && isOverdue(card, today);

  return (
    <article
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={clsx(
        "cursor-grab rounded-xl border bg-[var(--surface-strong)] p-3.5 shadow-[0_2px_6px_rgba(3,33,71,0.06)]",
        "transition-all duration-150 hover:border-[var(--primary-blue)]/40 hover:shadow-[0_6px_16px_rgba(3,33,71,0.1)]",
        overdue ? "border-[var(--danger-border)]" : "border-[var(--stroke)]",
        isDragging && "opacity-60 shadow-[0_18px_32px_rgba(3,33,71,0.16)]"
      )}
      {...attributes}
      {...listeners}
      data-testid={`card-${card.id}`}
    >
      {isEditing ? (
        <CardForm
          initial={{
            title: card.title,
            details: card.details,
            priority: card.priority,
            dueDate: card.dueDate,
          }}
          labelPrefix="Edit"
          onCancel={() => setIsEditing(false)}
          onSubmit={async (fields) => {
            const saved = await onUpdate(card.id, fields);
            if (saved) {
              setIsEditing(false);
            }
            return saved;
          }}
          submitLabel="Save changes"
        />
      ) : (
        <div>
          <CardMeta card={card} overdue={overdue} />
          <h4 className="break-words font-display text-base font-semibold leading-6 text-[var(--text-primary)]">
            {card.title}
          </h4>
          {card.details && (
            <p className="mt-1.5 break-words text-sm leading-6 text-[var(--text-secondary)]">
              {card.details}
            </p>
          )}
          <div className="mt-3 flex flex-wrap justify-end gap-2">
            <button
              type="button"
              onClick={() => setIsEditing(true)}
              onPointerDown={(event) => event.stopPropagation()}
              className={actionButtonClass}
              aria-label={`Edit ${card.title}`}
              title="Edit"
            >
              <Pencil aria-hidden="true" className={actionIconClass} />
              <span className="ml-1.5 lg:sr-only">Edit</span>
            </button>
            <button
              type="button"
              onClick={() => void onDelete(card.id)}
              onPointerDown={(event) => event.stopPropagation()}
              className={actionButtonClass}
              aria-label={`Delete ${card.title}`}
              title="Remove"
            >
              <Trash2 aria-hidden="true" className={actionIconClass} />
              <span className="ml-1.5 lg:sr-only">Remove</span>
            </button>
          </div>
        </div>
      )}
    </article>
  );
};
