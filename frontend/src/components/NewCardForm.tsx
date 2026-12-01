import { useState } from "react";
import { Plus } from "lucide-react";
import { CardForm, emptyCardFields } from "@/components/CardForm";
import type { CardFields } from "@/lib/api";

type NewCardFormProps = {
  onAdd: (fields: CardFields) => Promise<boolean>;
};

export const NewCardForm = ({ onAdd }: NewCardFormProps) => {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <div className="mt-3">
      {isOpen ? (
        <CardForm
          initial={emptyCardFields}
          onCancel={() => setIsOpen(false)}
          onSubmit={async (fields) => {
            const saved = await onAdd(fields);
            if (saved) {
              setIsOpen(false);
            }
            return saved;
          }}
          submitLabel="Add card"
        />
      ) : (
        <button
          type="button"
          onClick={() => setIsOpen(true)}
          className="flex w-full items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-[var(--stroke)] px-3 py-2 text-sm font-semibold text-[var(--link)] transition hover:border-[var(--primary-blue)] hover:bg-[var(--surface-muted)]"
        >
          <Plus aria-hidden="true" className="h-4 w-4" />
          Add a card
        </button>
      )}
    </div>
  );
};
