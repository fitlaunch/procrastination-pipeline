import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import clsx from "clsx";
import { useState, type FormEvent } from "react";
import type { Card } from "@/lib/kanban";

const actionButtonClass =
  "group inline-flex shrink-0 items-center justify-center rounded-full border border-[var(--accent-yellow)] bg-white px-3 py-1.5 text-xs font-semibold text-[var(--navy-dark)] shadow-[0_3px_0_rgba(3,33,71,0.28)] transition-all duration-150 hover:-translate-y-0.5 hover:border-[var(--primary-blue)] hover:shadow-[0_4px_0_rgba(3,33,71,0.25)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--navy-dark)] focus-visible:ring-offset-2 active:translate-y-[2px] active:border-[var(--primary-blue)] active:shadow-[0_1px_0_rgba(3,33,71,0.2)]";

type KanbanCardProps = {
  card: Card;
  onUpdate: (cardId: string, title: string, details: string) => Promise<boolean>;
  onDelete: (cardId: string) => Promise<boolean>;
};

export const KanbanCard = ({ card, onUpdate, onDelete }: KanbanCardProps) => {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: card.id });
  const [isEditing, setIsEditing] = useState(false);
  const [title, setTitle] = useState(card.title);
  const [details, setDetails] = useState(card.details);

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const saved = await onUpdate(card.id, title.trim(), details.trim());
    if (saved) {
      setIsEditing(false);
    }
  };

  return (
    <article
      ref={setNodeRef}
      style={style}
      className={clsx(
        "rounded-2xl border border-transparent bg-white px-4 py-4 shadow-[0_12px_24px_rgba(3,33,71,0.08)]",
        "transition-all duration-150",
        isDragging && "opacity-60 shadow-[0_18px_32px_rgba(3,33,71,0.16)]"
      )}
      {...attributes}
      {...listeners}
      data-testid={`card-${card.id}`}
    >
      {isEditing ? (
        <form
          onSubmit={handleSubmit}
          onPointerDown={(event) => event.stopPropagation()}
          className="space-y-3"
        >
          <input
            aria-label="Edit card title"
            className="w-full rounded-xl border border-[var(--stroke)] px-3 py-2 text-sm font-semibold text-[var(--navy-dark)] outline-none focus:border-[var(--primary-blue)]"
            onChange={(event) => setTitle(event.target.value)}
            required
            value={title}
          />
          <textarea
            aria-label="Edit card details"
            className="w-full resize-none rounded-xl border border-[var(--stroke)] px-3 py-2 text-sm leading-6 text-[var(--gray-text)] outline-none focus:border-[var(--primary-blue)]"
            onChange={(event) => setDetails(event.target.value)}
            rows={3}
            value={details}
          />
          <div className="flex gap-2">
            <button
              className="rounded-full bg-[var(--secondary-purple)] px-3 py-2 text-xs font-semibold uppercase tracking-wide text-white"
              type="submit"
            >
              Save changes
            </button>
            <button
              className="rounded-full border border-[var(--stroke)] px-3 py-2 text-xs font-semibold uppercase tracking-wide text-[var(--gray-text)]"
              onClick={() => setIsEditing(false)}
              type="button"
            >
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <div>
          <div className="min-w-0">
            <h4 className="break-words font-display text-base font-semibold text-[var(--navy-dark)]">
              {card.title}
            </h4>
            <p className="mt-2 break-words text-sm leading-6 text-[var(--gray-text)]">
              {card.details}
            </p>
          </div>
          <div className="mt-4 flex flex-wrap justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setTitle(card.title);
                setDetails(card.details);
                setIsEditing(true);
              }}
              onPointerDown={(event) => event.stopPropagation()}
              className={actionButtonClass}
              aria-label={`Edit ${card.title}`}
            >
              <span
                aria-hidden="true"
                className="mr-2 h-1.5 w-1.5 rounded-full bg-[var(--primary-blue)] transition-colors group-hover:bg-[var(--accent-yellow)] group-active:bg-[var(--accent-yellow)]"
              />
              Edit
            </button>
            <button
              type="button"
              onClick={() => void onDelete(card.id)}
              onPointerDown={(event) => event.stopPropagation()}
              className={actionButtonClass}
              aria-label={`Delete ${card.title}`}
            >
              <span
                aria-hidden="true"
                className="mr-2 h-1.5 w-1.5 rounded-full bg-[var(--primary-blue)] transition-colors group-hover:bg-[var(--accent-yellow)] group-active:bg-[var(--accent-yellow)]"
              />
              Remove
            </button>
          </div>
        </div>
      )}
    </article>
  );
};
