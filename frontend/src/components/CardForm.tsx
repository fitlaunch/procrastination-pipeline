import { useState, type FormEvent } from "react";
import { Check, LoaderCircle, X } from "lucide-react";
import type { CardFields } from "@/lib/api";
import { PRIORITIES } from "@/lib/kanban";

type CardFormProps = {
  initial: CardFields;
  submitLabel: string;
  labelPrefix?: string;
  // Resolves true when saved, which closes the form; on failure the form stays open.
  onSubmit: (fields: CardFields) => Promise<boolean>;
  onClose: () => void;
};

export const emptyCardFields: CardFields = {
  title: "",
  details: "",
  priority: "medium",
  dueDate: null,
};

export const CardForm = ({ initial, submitLabel, labelPrefix = "", onSubmit, onClose }: CardFormProps) => {
  const [fields, setFields] = useState(initial);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const update = (changes: Partial<CardFields>) => setFields((current) => ({ ...current, ...changes }));

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const title = fields.title.trim();
    if (!title) {
      return;
    }
    setIsSubmitting(true);
    const saved = await onSubmit({ ...fields, title, details: fields.details.trim() });
    setIsSubmitting(false);
    if (saved) {
      onClose();
    }
  };

  return (
    <form
      className="space-y-2.5"
      onPointerDown={(event) => event.stopPropagation()}
      onSubmit={(event) => void handleSubmit(event)}
    >
      <input
        aria-label={labelPrefix ? `${labelPrefix} card title` : "Card title"}
        className="field font-medium"
        onChange={(event) => update({ title: event.target.value })}
        placeholder="Card title"
        required
        value={fields.title}
      />
      <textarea
        aria-label={labelPrefix ? `${labelPrefix} card details` : "Card details"}
        className="field resize-none text-[var(--text-secondary)]"
        onChange={(event) => update({ details: event.target.value })}
        placeholder="Details"
        rows={3}
        value={fields.details}
      />
      <div className="grid grid-cols-2 gap-2">
        <label className="text-xs font-semibold text-[var(--text-secondary)]">
          Priority
          <select
            className="field mt-1 px-2 py-1.5"
            onChange={(event) => update({ priority: event.target.value as CardFields["priority"] })}
            value={fields.priority}
          >
            {PRIORITIES.map((priority) => (
              <option key={priority} value={priority}>
                {priority[0].toUpperCase() + priority.slice(1)}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs font-semibold text-[var(--text-secondary)]">
          Due date
          <input
            className="field mt-1 px-2 py-1.5"
            onChange={(event) => update({ dueDate: event.target.value || null })}
            type="date"
            value={fields.dueDate ?? ""}
          />
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button className="btn-primary px-3" disabled={isSubmitting} type="submit">
          {isSubmitting ? (
            <LoaderCircle aria-hidden="true" className="h-4 w-4 animate-spin" />
          ) : (
            <Check aria-hidden="true" className="h-4 w-4" />
          )}
          {isSubmitting ? "Saving..." : submitLabel}
        </button>
        <button className="btn-secondary px-3" onClick={onClose} type="button">
          <X aria-hidden="true" className="h-4 w-4" />
          Cancel
        </button>
      </div>
    </form>
  );
};
