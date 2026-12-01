import type { BoardSummary, User } from "@/lib/api";
import type { BoardData } from "@/lib/kanban";

export const demoUser: User = {
  id: "user-1",
  username: "user",
  displayName: "Demo User",
  theme: "system",
};

export const boardSummaries: BoardSummary[] = [
  { id: "board-1", name: "Product launch", description: "", cardCount: 8, createdAt: "2026-11-01 00:00:00" },
  { id: "board-2", name: "Website", description: "Relaunch", cardCount: 0, createdAt: "2026-11-02 00:00:00" },
];

const card = (id: string, title: string, details: string, priority: "low" | "medium" | "high" = "medium", dueDate: string | null = null) => ({
  id,
  title,
  details,
  priority,
  dueDate,
});

export const initialData: BoardData = {
  id: "board-1",
  name: "Product launch",
  description: "Q4 launch plan",
  columns: [
    { id: "col-backlog", title: "Backlog", cardIds: ["card-1", "card-2"] },
    { id: "col-discovery", title: "Discovery", cardIds: ["card-3"] },
    { id: "col-progress", title: "In Progress", cardIds: ["card-4", "card-5"] },
    { id: "col-review", title: "Review", cardIds: ["card-6"] },
    { id: "col-done", title: "Done", cardIds: ["card-7", "card-8"] },
  ],
  cards: {
    "card-1": card("card-1", "Align roadmap themes", "Draft quarterly themes with impact statements and metrics.", "high", "2000-01-01"),
    "card-2": card("card-2", "Gather customer signals", "Review support tags, sales notes, and churn feedback."),
    "card-3": card("card-3", "Prototype analytics view", "Sketch initial dashboard layout and key drill-downs."),
    "card-4": card("card-4", "Refine status language", "Standardize column labels and tone across the board.", "low"),
    "card-5": card("card-5", "Design card layout", "Add hierarchy and spacing for scanning dense lists."),
    "card-6": card("card-6", "QA micro-interactions", "Verify hover, focus, and loading states.", "high"),
    "card-7": card("card-7", "Ship marketing page", "Final copy approved and asset pack delivered.", "medium", "2000-01-01"),
    "card-8": card("card-8", "Close onboarding sprint", "Document release notes and share internally.", "low"),
  },
};
