import { describe, expect, it } from "vitest";
import {
  boardStats,
  isOverdue,
  matchesFilter,
  moveCard,
  moveItem,
  type Column,
} from "@/lib/kanban";
import { initialData } from "@/test/fixtures";

describe("moveCard", () => {
  const baseColumns: Column[] = [
    { id: "col-a", title: "A", cardIds: ["card-1", "card-2"] },
    { id: "col-b", title: "B", cardIds: ["card-3"] },
  ];

  it("reorders cards in the same column", () => {
    const result = moveCard(baseColumns, "card-2", "card-1");
    expect(result[0].cardIds).toEqual(["card-2", "card-1"]);
  });

  it("moves cards to another column", () => {
    const result = moveCard(baseColumns, "card-2", "card-3");
    expect(result[0].cardIds).toEqual(["card-1"]);
    expect(result[1].cardIds).toEqual(["card-2", "card-3"]);
  });

  it("drops cards to the end of a column", () => {
    const result = moveCard(baseColumns, "card-1", "col-b");
    expect(result[0].cardIds).toEqual(["card-2"]);
    expect(result[1].cardIds).toEqual(["card-3", "card-1"]);
  });

  it("moves a card to the end of its own column", () => {
    const result = moveCard(baseColumns, "card-1", "col-a");
    expect(result[0].cardIds).toEqual(["card-2", "card-1"]);
  });

  it("ignores unknown ids", () => {
    expect(moveCard(baseColumns, "missing", "card-1")).toBe(baseColumns);
  });
});

describe("card helpers", () => {
  const card = initialData.cards["card-1"];

  it("detects overdue cards by ISO date", () => {
    expect(isOverdue(card, "2026-01-01")).toBe(true);
    expect(isOverdue(card, "2000-01-01")).toBe(false);
    expect(isOverdue({ ...card, dueDate: null }, "2026-01-01")).toBe(false);
  });

  it("filters by text in title or details and by priority", () => {
    expect(matchesFilter(card, { query: "ROADMAP", priority: "all" })).toBe(true);
    expect(matchesFilter(card, { query: "impact", priority: "all" })).toBe(true);
    expect(matchesFilter(card, { query: "missing", priority: "all" })).toBe(false);
    expect(matchesFilter(card, { query: "", priority: "high" })).toBe(true);
    expect(matchesFilter(card, { query: "", priority: "low" })).toBe(false);
  });

  it("summarizes the board, ignoring overdue cards that are done", () => {
    expect(boardStats(initialData, "2026-01-01")).toEqual({
      total: 8,
      overdue: 1,
      highPriority: 2,
      done: 2,
    });
  });

  it("moves an item within a list", () => {
    expect(moveItem(["a", "b", "c"], 0, 2)).toEqual(["b", "c", "a"]);
    expect(moveItem(["a", "b", "c"], 2, 0)).toEqual(["c", "a", "b"]);
  });
});
