import { CardContent } from "@/components/KanbanCard";
import type { Card } from "@/lib/kanban";

type KanbanCardPreviewProps = {
  card: Card;
};

export const KanbanCardPreview = ({ card }: KanbanCardPreviewProps) => (
  <article
    className="h-full w-full cursor-grabbing rounded-xl border border-[var(--primary-blue)] bg-[var(--surface-strong)] p-3.5 shadow-[0_18px_32px_rgba(3,33,71,0.18)]"
    data-testid={`card-preview-${card.id}`}
  >
    <CardContent card={card} overdue={false} />
  </article>
);
