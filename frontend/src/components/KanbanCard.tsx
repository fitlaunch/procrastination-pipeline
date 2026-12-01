import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import clsx from "clsx";
import { useState, type FormEvent } from "react";
import { Check, Pencil, Trash2, X } from "lucide-react";
import type { Card } from "@/lib/kanban";

const actionIconClass =
  "h-4 w-4 text-[var(--primary-blue)] transition-colors group-hover:text-[var(--accent-yellow)] group-active:text-[var(--accent-yellow)]";

const actionButtonClass =
  "group inline-flex shrink-0 items-center justify-center rounded-full border border-[var(--accent-yellow)] bg-white px-3 py-1.5 text-sm font-semibold lg:px-2 text-[var(--navy-dark)] shadow-[0_3px_0_rgba(3,33,71,0.28)] transition-all duration-150 hover:-translate-y-0.5 hover:border-[var(--primary-blue)] hover:shadow-[0_4px_0_rgba(3,33,71,0.25)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--navy-dark)] focus-visible:ring-offset-2 active:translate-y-[2px] active:border-[var(--primary-blue)] active:shadow-[0_1px_0_rgba(3,33,71,0.2)]";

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
        "cursor-grab rounded-xl border border-[var(--stroke)] bg-white p-3.5 shadow-[0_2px_6px_rgba(3,33,71,0.06)]",
        "transition-all duration-150 hover:border-[var(--primary-blue)]/40 hover:shadow-[0_6px_16px_rgba(3,33,71,0.1)]",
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
            className="field font-semibold"
            onChange={(event) => setTitle(event.target.value)}
            required
            value={title}
          />
          <textarea
            aria-label="Edit card details"
            className="field resize-none text-[var(--text-secondary)]"
            onChange={(event) => setDetails(event.target.value)}
            rows={3}
            value={details}
          />
          <div className="flex flex-wrap gap-2">
            <button
              className="flex items-center gap-1.5 rounded-full bg-[var(--secondary-purple)] px-3 py-2 text-sm font-semibold text-white transition hover:brightness-110"
              type="submit"
            >
              <Check aria-hidden="true" className="h-4 w-4" />
              Save changes
            </button>
            <button
              className="flex items-center gap-1.5 rounded-full border border-[var(--stroke)] px-3 py-2 text-sm font-semibold text-[var(--text-secondary)] transition hover:text-[var(--navy-dark)]"
              onClick={() => setIsEditing(false)}
              type="button"
            >
              <X aria-hidden="true" className="h-4 w-4" />
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <div>
          <h4 className="break-words font-display text-base font-semibold leading-6 text-[var(--navy-dark)]">
            {card.title}
          </h4>
          <p className="mt-1.5 break-words text-sm leading-6 text-[var(--text-secondary)]">
            {card.details}
          </p>
          <div className="mt-3 flex flex-wrap justify-end gap-2">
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
