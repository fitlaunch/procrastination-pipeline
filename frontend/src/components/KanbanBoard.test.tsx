import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, vi } from "vitest";
import { KanbanBoard } from "@/components/KanbanBoard";
import {
  createCard,
  createColumn,
  deleteBoard,
  deleteCard,
  deleteColumn,
  getBoard,
  moveColumn,
  renameColumn,
  sendChat,
  updateBoard,
  updateCard,
} from "@/lib/api";
import { initialData } from "@/test/fixtures";

vi.mock("@/lib/api", () => ({
  createCard: vi.fn(),
  createColumn: vi.fn(),
  deleteBoard: vi.fn(),
  deleteCard: vi.fn(),
  deleteColumn: vi.fn(),
  getBoard: vi.fn(),
  moveCard: vi.fn(),
  moveColumn: vi.fn(),
  renameColumn: vi.fn(),
  sendChat: vi.fn(),
  updateBoard: vi.fn(),
  updateCard: vi.fn(),
}));

const columnTitles = () =>
  screen.getAllByLabelText("Column title").map((input) => (input as HTMLInputElement).value);

const renderBoard = () => {
  const onBoardChanged = vi.fn();
  const onBoardDeleted = vi.fn();
  render(<KanbanBoard boardId="board-1" onBoardChanged={onBoardChanged} onBoardDeleted={onBoardDeleted} />);
  return { onBoardChanged, onBoardDeleted };
};

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  vi.mocked(getBoard).mockResolvedValue(structuredClone(initialData));
  vi.mocked(createCard).mockImplementation(async (_columnId, fields) => ({ id: "card-new", ...fields }));
  vi.mocked(updateCard).mockImplementation(async (id, fields) => ({ id, ...fields }));
  vi.mocked(sendChat).mockResolvedValue({ response: "Done.", board: null, boardUpdated: false });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("KanbanBoard", () => {
  it("loads the board columns and summary from the API", async () => {
    renderBoard();

    expect(await screen.findAllByTestId(/^column-/)).toHaveLength(5);
    expect(getBoard).toHaveBeenCalledWith("board-1");
    expect(screen.getByLabelText("Board name")).toHaveValue("Product launch");
    expect(screen.getByLabelText("Board description")).toHaveValue("Q4 launch plan");
    const summary = screen.getByLabelText("Board summary");
    expect(summary).toHaveTextContent("Cards: 8");
    expect(summary).toHaveTextContent("Done: 2");
    expect(summary).toHaveTextContent("High priority: 2");
    // card-7 is overdue but sits in the last (done) column, so it does not count.
    expect(summary).toHaveTextContent("Overdue: 1");
  });

  it("shows priority and overdue due dates on cards", async () => {
    renderBoard();

    const overdueCard = await screen.findByTestId("card-card-1");
    expect(within(overdueCard).getByText("high")).toBeInTheDocument();
    expect(within(overdueCard).getByText(/Overdue:/)).toBeInTheDocument();
    const doneCard = screen.getByTestId("card-card-7");
    expect(within(doneCard).getByText(/Due/)).toBeInTheDocument();
    expect(within(doneCard).queryByText(/Overdue/)).not.toBeInTheDocument();
  });

  it("renames the board and its description", async () => {
    vi.mocked(updateBoard).mockImplementation(async (_id, changes) => ({
      id: "board-1",
      name: changes.name ?? "Product launch",
      description: changes.description ?? "Q4 launch plan",
      cardCount: 8,
      createdAt: "",
    }));
    const { onBoardChanged } = renderBoard();

    const name = await screen.findByLabelText("Board name");
    await userEvent.clear(name);
    await userEvent.type(name, "Launch v2{Enter}");

    await waitFor(() => expect(updateBoard).toHaveBeenCalledWith("board-1", { name: "Launch v2" }));
    expect(onBoardChanged).toHaveBeenCalledWith(expect.objectContaining({ name: "Launch v2" }));

    const description = screen.getByLabelText("Board description");
    await userEvent.clear(description);
    await userEvent.type(description, "Ship it{Enter}");
    await waitFor(() =>
      expect(updateBoard).toHaveBeenCalledWith("board-1", { description: "Ship it" })
    );
  });

  it("restores a blank board name without saving", async () => {
    renderBoard();
    const name = await screen.findByLabelText("Board name");

    await userEvent.clear(name);
    await userEvent.tab();

    await waitFor(() => expect(name).toHaveValue("Product launch"));
    expect(updateBoard).not.toHaveBeenCalled();
  });

  it("deletes the board after confirmation", async () => {
    vi.mocked(deleteBoard).mockResolvedValue(undefined);
    vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    const { onBoardDeleted } = renderBoard();

    await userEvent.click(await screen.findByRole("button", { name: "Delete board" }));
    expect(deleteBoard).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole("button", { name: "Delete board" }));
    expect(deleteBoard).toHaveBeenCalledWith("board-1");
    expect(onBoardDeleted).toHaveBeenCalledWith("board-1");
  });

  it("renames a column", async () => {
    renderBoard();
    const column = (await screen.findAllByTestId(/^column-/))[0];
    const input = within(column).getByLabelText("Column title");
    await userEvent.clear(input);
    await userEvent.type(input, "New Name");
    await userEvent.tab();

    await waitFor(() => expect(within(column).getByLabelText("Column title")).toHaveValue("New Name"));
    expect(renameColumn).toHaveBeenCalledWith("col-backlog", "New Name");
  });

  it("adds a column", async () => {
    vi.mocked(createColumn).mockResolvedValue({ id: "col-new", title: "Blocked", cardIds: [] });
    renderBoard();

    await userEvent.click(await screen.findByRole("button", { name: "Add column" }));
    await userEvent.type(screen.getByLabelText("New column title"), "Blocked");
    await userEvent.click(screen.getByRole("button", { name: "Add" }));

    expect(createColumn).toHaveBeenCalledWith("board-1", "Blocked");
    expect(await screen.findByTestId("column-col-new")).toBeInTheDocument();
    expect(columnTitles()).toHaveLength(6);
  });

  it("moves columns left and right from the column menu", async () => {
    renderBoard();
    const discovery = await screen.findByTestId("column-col-discovery");

    await userEvent.click(within(discovery).getByRole("button", { name: "Column options for Discovery" }));
    await userEvent.click(within(discovery).getByRole("menuitem", { name: "Move left" }));

    expect(moveColumn).toHaveBeenCalledWith("col-discovery", 0);
    await waitFor(() => expect(columnTitles().slice(0, 2)).toEqual(["Discovery", "Backlog"]));

    await userEvent.click(within(discovery).getByRole("button", { name: "Column options for Discovery" }));
    expect(within(discovery).getByRole("menuitem", { name: "Move left" })).toBeDisabled();
    await userEvent.click(within(discovery).getByRole("menuitem", { name: "Move right" }));
    expect(moveColumn).toHaveBeenLastCalledWith("col-discovery", 1);
  });

  it("deletes a column and its cards after confirmation", async () => {
    vi.mocked(deleteColumn).mockResolvedValue(undefined);
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    renderBoard();
    const backlog = await screen.findByTestId("column-col-backlog");

    await userEvent.click(within(backlog).getByRole("button", { name: "Column options for Backlog" }));
    await userEvent.click(within(backlog).getByRole("menuitem", { name: "Delete column" }));

    expect(confirm).toHaveBeenCalledWith('Delete the column "Backlog" and its 2 cards?');
    expect(deleteColumn).toHaveBeenCalledWith("col-backlog");
    await waitFor(() => expect(screen.queryByTestId("column-col-backlog")).not.toBeInTheDocument());
    expect(screen.queryByText("Align roadmap themes")).not.toBeInTheDocument();
  });

  it("adds a card with priority and due date, then removes it", async () => {
    renderBoard();
    const column = await screen.findByTestId("column-col-backlog");
    await userEvent.click(within(column).getByRole("button", { name: /add a card/i }));

    await userEvent.type(within(column).getByLabelText("Card title"), "New card");
    await userEvent.type(within(column).getByLabelText("Card details"), "Notes");
    await userEvent.selectOptions(within(column).getByLabelText("Priority"), "high");
    await userEvent.type(within(column).getByLabelText("Due date"), "2099-05-01");
    await userEvent.click(within(column).getByRole("button", { name: "Add card" }));

    expect(createCard).toHaveBeenCalledWith("col-backlog", {
      title: "New card",
      details: "Notes",
      priority: "high",
      dueDate: "2099-05-01",
    });
    const card = await within(column).findByTestId("card-card-new");
    expect(within(card).getByText(/Due/)).toBeInTheDocument();

    await userEvent.click(within(column).getByRole("button", { name: /delete new card/i }));
    await waitFor(() => expect(within(column).queryByText("New card")).not.toBeInTheDocument());
    expect(deleteCard).toHaveBeenCalledWith("card-new");
  });

  it("edits a card through the API", async () => {
    renderBoard();
    const card = await screen.findByTestId("card-card-2");

    await userEvent.click(within(card).getByRole("button", { name: "Edit Gather customer signals" }));
    await userEvent.clear(within(card).getByLabelText("Edit card title"));
    await userEvent.type(within(card).getByLabelText("Edit card title"), "Updated signals");
    await userEvent.selectOptions(within(card).getByLabelText("Priority"), "low");
    await userEvent.click(within(card).getByRole("button", { name: "Save changes" }));

    expect(await within(card).findByText("Updated signals")).toBeInTheDocument();
    expect(updateCard).toHaveBeenCalledWith("card-2", {
      title: "Updated signals",
      details: "Review support tags, sales notes, and churn feedback.",
      priority: "low",
      dueDate: null,
    });
  });

  it("filters cards by text and priority", async () => {
    renderBoard();
    await screen.findByTestId("card-card-1");

    await userEvent.type(screen.getByLabelText("Search cards"), "dashboard");
    expect(screen.getByTestId("card-card-3")).toBeInTheDocument();
    expect(screen.queryByTestId("card-card-1")).not.toBeInTheDocument();
    expect(screen.getByText("Showing 1 of 8 cards")).toBeInTheDocument();

    await userEvent.clear(screen.getByLabelText("Search cards"));
    await userEvent.selectOptions(screen.getByLabelText("Filter by priority"), "high");
    expect(screen.getByText("Showing 2 of 8 cards")).toBeInTheDocument();
    expect(screen.getByTestId("card-card-6")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(screen.getAllByTestId(/^card-card-/)).toHaveLength(8);
  });

  it("reports board load failures and allows retry", async () => {
    vi.mocked(getBoard)
      .mockRejectedValueOnce(new Error("Backend unavailable"))
      .mockResolvedValueOnce(structuredClone(initialData));
    renderBoard();

    expect(await screen.findByRole("alert")).toHaveTextContent("Backend unavailable");
    await userEvent.click(screen.getByRole("button", { name: "Retry" }));

    expect(await screen.findByTestId("column-col-backlog")).toBeInTheDocument();
  });

  it("reports failed card saves and leaves the form open", async () => {
    vi.mocked(createCard).mockRejectedValueOnce(new Error("Card save failed"));
    renderBoard();
    const column = await screen.findByTestId("column-col-backlog");

    await userEvent.click(within(column).getByRole("button", { name: /add a card/i }));
    await userEvent.type(within(column).getByLabelText("Card title"), "Unsaved");
    await userEvent.click(within(column).getByRole("button", { name: "Add card" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Card save failed");
    expect(within(column).getByLabelText("Card title")).toHaveValue("Unsaved");
  });

  it("reloads the board after an AI operation", async () => {
    const updatedBoard = structuredClone(initialData);
    updatedBoard.cards["card-1"].title = "AI updated roadmap";
    vi.mocked(getBoard)
      .mockResolvedValueOnce(structuredClone(initialData))
      .mockResolvedValueOnce(updatedBoard);
    vi.mocked(sendChat).mockResolvedValueOnce({
      response: "I updated the roadmap card.",
      board: updatedBoard,
      boardUpdated: true,
    });
    renderBoard();

    await userEvent.type(await screen.findByLabelText("Message the AI assistant"), "Update the roadmap");
    await userEvent.click(screen.getByRole("button", { name: "Send message" }));

    expect(await screen.findByText("AI updated roadmap")).toBeInTheDocument();
    expect(sendChat).toHaveBeenCalledWith("board-1", "Update the roadmap", []);
    expect(getBoard).toHaveBeenCalledTimes(2);
  });
});
