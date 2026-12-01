import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, vi } from "vitest";
import { Workspace } from "@/components/Workspace";
import { createBoard, getBoard, listBoards, updateProfile } from "@/lib/api";
import { boardSummaries, demoUser, initialData } from "@/test/fixtures";

vi.mock("@/lib/api", () => ({
  createBoard: vi.fn(),
  getBoard: vi.fn(),
  listBoards: vi.fn(),
  updateProfile: vi.fn(),
}));

const renderWorkspace = () => {
  const onUserChange = vi.fn();
  render(
    <Workspace
      user={demoUser}
      onUserChange={onUserChange}
      onLogout={vi.fn()}
      onAccountDeleted={vi.fn()}
    />
  );
  return { onUserChange };
};

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  vi.mocked(listBoards).mockResolvedValue(structuredClone(boardSummaries));
  vi.mocked(getBoard).mockImplementation(async (boardId) => ({
    ...structuredClone(initialData),
    id: boardId,
    name: boardSummaries.find((board) => board.id === boardId)?.name ?? "Unknown",
  }));
});

describe("Workspace", () => {
  it("opens the first board and switches between boards", async () => {
    renderWorkspace();

    expect(await screen.findByLabelText("Board name")).toHaveValue("Product launch");
    expect(getBoard).toHaveBeenCalledWith("board-1");

    await userEvent.selectOptions(screen.getByLabelText("Board"), "board-2");

    await waitFor(() => expect(screen.getByLabelText("Board name")).toHaveValue("Website"));
    expect(localStorage.getItem("pm-active-board")).toBe("board-2");
  });

  it("reopens the last selected board", async () => {
    localStorage.setItem("pm-active-board", "board-2");
    renderWorkspace();

    expect(await screen.findByLabelText("Board name")).toHaveValue("Website");
  });

  it("creates a board and opens it", async () => {
    vi.mocked(createBoard).mockResolvedValue({
      id: "board-3",
      name: "Hiring",
      description: "",
      cardCount: 0,
      createdAt: "2026-11-03 00:00:00",
    });
    vi.mocked(getBoard).mockResolvedValue({ ...structuredClone(initialData), id: "board-3", name: "Hiring" });
    renderWorkspace();
    await screen.findByLabelText("Board name");

    await userEvent.click(screen.getByRole("button", { name: "New board" }));
    await userEvent.type(screen.getByLabelText("New board name"), "Hiring");
    await userEvent.click(screen.getByRole("button", { name: "Create board" }));

    expect(createBoard).toHaveBeenCalledWith("Hiring");
    await waitFor(() => expect(screen.getByLabelText("Board")).toHaveValue("board-3"));
    expect(screen.queryByLabelText("New board name")).not.toBeInTheDocument();
  });

  it("shows an empty state when the user has no boards", async () => {
    vi.mocked(listBoards).mockResolvedValue([]);
    renderWorkspace();

    expect(await screen.findByRole("heading", { name: "No boards yet" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Create your first board" }));
    expect(screen.getByLabelText("New board name")).toBeInTheDocument();
  });

  it("reports board list failures", async () => {
    vi.mocked(listBoards).mockRejectedValue(new Error("Boards unavailable"));
    renderWorkspace();

    expect(await screen.findByRole("alert")).toHaveTextContent("Boards unavailable");
  });

  it("toggles night mode and saves it to the account", async () => {
    vi.mocked(updateProfile).mockResolvedValue({ ...demoUser, theme: "dark" });
    const { onUserChange } = renderWorkspace();
    await screen.findByLabelText("Board name");

    await userEvent.click(screen.getByRole("button", { name: "Switch to night mode" }));

    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(updateProfile).toHaveBeenCalledWith({ theme: "dark" });
    await waitFor(() => expect(onUserChange).toHaveBeenCalledWith({ ...demoUser, theme: "dark" }));
    expect(screen.getByRole("button", { name: "Switch to day mode" })).toBeInTheDocument();
  });

  it("opens account settings and returns to the board", async () => {
    renderWorkspace();
    await screen.findByLabelText("Board name");

    await userEvent.click(screen.getByRole("button", { name: "Account" }));
    expect(screen.getByRole("heading", { name: "Account settings" })).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Back to board" }));
    expect(await screen.findByLabelText("Board name")).toBeInTheDocument();
  });
});
