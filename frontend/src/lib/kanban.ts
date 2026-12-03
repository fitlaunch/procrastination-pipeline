export type Priority = "low" | "medium" | "high";

export const PRIORITIES: Priority[] = ["low", "medium", "high"];

export type Card = {
  id: string;
  title: string;
  details: string;
  priority: Priority;
  dueDate: string | null;
};

export type Column = {
  id: string;
  title: string;
  cardIds: string[];
};

export type BoardData = {
  id: string;
  name: string;
  description: string;
  columns: Column[];
  cards: Record<string, Card>;
};

export type CardFilter = {
  query: string;
  priority: Priority | "all";
};

export const todayIso = () => {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
};

// ISO dates (YYYY-MM-DD) compare correctly as strings.
export const isOverdue = (card: Card, today: string) =>
  card.dueDate !== null && card.dueDate < today;

export const formatDueDate = (dueDate: string) =>
  new Date(`${dueDate}T00:00:00`).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });

export const matchesFilter = (card: Card, filter: CardFilter) => {
  const query = filter.query.trim().toLowerCase();
  if (filter.priority !== "all" && card.priority !== filter.priority) {
    return false;
  }
  return (
    !query ||
    card.title.toLowerCase().includes(query) ||
    card.details.toLowerCase().includes(query)
  );
};

export const boardStats = (board: BoardData, today: string) => {
  const cards = Object.values(board.cards);
  const lastColumn = board.columns[board.columns.length - 1];
  return {
    total: cards.length,
    overdue: cards.filter(
      (card) => isOverdue(card, today) && !lastColumn?.cardIds.includes(card.id)
    ).length,
    highPriority: cards.filter((card) => card.priority === "high").length,
    done: lastColumn?.cardIds.length ?? 0,
  };
};

export const moveItem = <T>(items: T[], from: number, to: number): T[] => {
  const next = [...items];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
};

// A column id resolves to that column; a card id resolves to the column holding it.
const findColumn = (columns: Column[], id: string) =>
  columns.find((column) => column.id === id) ??
  columns.find((column) => column.cardIds.includes(id));

// Dropping on a card takes its place; dropping on a column moves the card to the end.
export const moveCard = (
  columns: Column[],
  activeId: string,
  overId: string
): Column[] => {
  const activeColumn = findColumn(columns, activeId);
  const overColumn = findColumn(columns, overId);
  const activeIndex = activeColumn?.cardIds.indexOf(activeId) ?? -1;
  if (!activeColumn || !overColumn || activeIndex === -1) {
    return columns;
  }
  const overIndex = overColumn.cardIds.indexOf(overId);

  if (activeColumn.id === overColumn.id) {
    const targetIndex = overIndex === -1 ? activeColumn.cardIds.length - 1 : overIndex;
    if (targetIndex === activeIndex) {
      return columns;
    }
    return columns.map((column) =>
      column.id === activeColumn.id
        ? { ...column, cardIds: moveItem(column.cardIds, activeIndex, targetIndex) }
        : column
    );
  }

  const nextOverCardIds = [...overColumn.cardIds];
  nextOverCardIds.splice(overIndex === -1 ? nextOverCardIds.length : overIndex, 0, activeId);

  return columns.map((column) => {
    if (column.id === activeColumn.id) {
      return { ...column, cardIds: column.cardIds.filter((cardId) => cardId !== activeId) };
    }
    if (column.id === overColumn.id) {
      return { ...column, cardIds: nextOverCardIds };
    }
    return column;
  });
};
