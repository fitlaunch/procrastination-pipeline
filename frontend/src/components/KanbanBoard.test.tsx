import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, vi } from "vitest";
import { KanbanBoard } from "@/components/KanbanBoard";
import {
  createCard,
  deleteCard,
  getBoard,
  moveCard,
  renameColumn,
  sendChat,
  updateCard,
} from "@/lib/api";
import { initialData } from "@/lib/kanban";

vi.mock("@/lib/api", () => ({
  createCard: vi.fn(),
  deleteCard: vi.fn(),
  getBoard: vi.fn(),
  moveCard: vi.fn(),
  renameColumn: vi.fn(),
  sendChat: vi.fn(),
  updateCard: vi.fn(),
}));

const getFirstColumn = async () => (await screen.findAllByTestId(/column-/i))[0];

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getBoard).mockResolvedValue(structuredClone(initialData));
  vi.mocked(createCard).mockResolvedValue({
    id: "card-new",
    title: "New card",
    details: "Notes",
  });
  vi.mocked(deleteCard).mockResolvedValue(undefined);
  vi.mocked(moveCard).mockResolvedValue(undefined);
  vi.mocked(renameColumn).mockResolvedValue(undefined);
  vi.mocked(sendChat).mockResolvedValue({
    response: "Done.",
    board: null,
    boardUpdated: false,
  });
  vi.mocked(updateCard).mockImplementation(async (id, title, details) => ({
    id,
    title,
    details,
  }));
});

describe("KanbanBoard", () => {
  it("loads five columns from the API", async () => {
    render(<KanbanBoard />);
    expect(await screen.findAllByTestId(/column-/i)).toHaveLength(5);
    expect(getBoard).toHaveBeenCalledOnce();
  });

  it("renames a column", async () => {
    render(<KanbanBoard />);
    const column = await getFirstColumn();
    const input = within(column).getByLabelText("Column title");
    await userEvent.clear(input);
    await userEvent.type(input, "New Name");
    await userEvent.tab();

    await waitFor(() => {
      expect(within(column).getByLabelText("Column title")).toHaveValue(
        "New Name"
      );
    });
    expect(renameColumn).toHaveBeenCalledWith("col-backlog", "New Name");
  });

  it("adds and removes a card", async () => {
    render(<KanbanBoard />);
    const column = await getFirstColumn();
    const addButton = within(column).getByRole("button", {
      name: /add a card/i,
    });
    await userEvent.click(addButton);

    const titleInput = within(column).getByPlaceholderText(/card title/i);
    await userEvent.type(titleInput, "New card");
    const detailsInput = within(column).getByPlaceholderText(/details/i);
    await userEvent.type(detailsInput, "Notes");

    await userEvent.click(within(column).getByRole("button", { name: /add card/i }));

    expect(within(column).getByText("New card")).toBeInTheDocument();
    expect(createCard).toHaveBeenCalledWith("col-backlog", "New card", "Notes");

    const deleteButton = within(column).getByRole("button", {
      name: /delete new card/i,
    });
    await userEvent.click(deleteButton);

    await waitFor(() => {
      expect(within(column).queryByText("New card")).not.toBeInTheDocument();
    });
    expect(deleteCard).toHaveBeenCalledWith("card-new");
  });

  it("edits a card through the API", async () => {
    render(<KanbanBoard />);
    const card = await screen.findByTestId("card-card-1");

    await userEvent.click(within(card).getByRole("button", { name: "Edit Align roadmap themes" }));
    await userEvent.clear(screen.getByLabelText("Edit card title"));
    await userEvent.type(screen.getByLabelText("Edit card title"), "Updated roadmap");
    await userEvent.clear(screen.getByLabelText("Edit card details"));
    await userEvent.type(screen.getByLabelText("Edit card details"), "New details");
    await userEvent.click(screen.getByRole("button", { name: "Save changes" }));

    expect(await within(card).findByText("Updated roadmap")).toBeInTheDocument();
    expect(updateCard).toHaveBeenCalledWith(
      "card-1",
      "Updated roadmap",
      "New details"
    );
  });

  it("reports board load failures and allows retry", async () => {
    vi.mocked(getBoard)
      .mockRejectedValueOnce(new Error("Backend unavailable"))
      .mockResolvedValueOnce(structuredClone(initialData));
    render(<KanbanBoard />);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Backend unavailable"
    );
    await userEvent.click(screen.getByRole("button", { name: "Retry" }));

    expect(await screen.findByTestId("column-col-backlog")).toBeInTheDocument();
  });

  it("reports failed card saves and leaves the form open", async () => {
    vi.mocked(createCard).mockRejectedValueOnce(new Error("Card save failed"));
    render(<KanbanBoard />);
    const column = await getFirstColumn();

    await userEvent.click(within(column).getByRole("button", { name: /add a card/i }));
    await userEvent.type(within(column).getByPlaceholderText("Card title"), "Unsaved");
    await userEvent.click(within(column).getByRole("button", { name: /add card/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Card save failed");
    expect(within(column).getByPlaceholderText("Card title")).toHaveValue("Unsaved");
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
    render(<KanbanBoard />);

    await userEvent.type(
      await screen.findByLabelText("Message the AI assistant"),
      "Update the roadmap"
    );
    await userEvent.click(screen.getByRole("button", { name: "Send message" }));

    expect(await screen.findByText("AI updated roadmap")).toBeInTheDocument();
    expect(getBoard).toHaveBeenCalledTimes(2);
  });
});
