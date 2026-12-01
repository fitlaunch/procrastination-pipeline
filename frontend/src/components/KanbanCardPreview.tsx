import { CardMeta } from "@/components/KanbanCard";
import type { Card } from "@/lib/kanban";

type KanbanCardPreviewProps = {
  card: Card;
};

export const KanbanCardPreview = ({ card }: KanbanCardPreviewProps) => (
  <article
    className="h-full w-full cursor-grabbing rounded-xl border border-[var(--primary-blue)] bg-[var(--surface-strong)] p-3.5 shadow-[0_18px_32px_rgba(3,33,71,0.18)]"
    data-testid={`card-preview-${card.id}`}
  >
    <CardMeta card={card} overdue={false} />
    <h4 className="break-words font-display text-base font-semibold leading-6 text-[var(--text-primary)]">
      {card.title}
    </h4>
    {card.details && (
      <p className="mt-1.5 break-words text-sm leading-6 text-[var(--text-secondary)]">{card.details}</p>
    )}
  </article>
);
