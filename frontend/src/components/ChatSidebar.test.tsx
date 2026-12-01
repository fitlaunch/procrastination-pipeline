import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, vi } from "vitest";
import { ChatSidebar, clearSavedChats } from "@/components/ChatSidebar";
import { sendChat } from "@/lib/api";

vi.mock("@/lib/api", () => ({
  sendChat: vi.fn(),
}));

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
});

describe("ChatSidebar", () => {
  it("displays messages and sends conversation history", async () => {
    vi.mocked(sendChat)
      .mockResolvedValueOnce({
        response: "Your next focus is analytics.",
        board: null,
        boardUpdated: false,
      })
      .mockResolvedValueOnce({
        response: "I updated the board.",
        board: null,
        boardUpdated: true,
      });
    const onBoardUpdated = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup();
    render(<ChatSidebar boardId="board-1" onBoardUpdated={onBoardUpdated} />);

    await user.type(
      screen.getByLabelText("Message the AI assistant"),
      "What should I focus on?"
    );
    await user.click(screen.getByRole("button", { name: "Send message" }));

    expect(await screen.findByText("Your next focus is analytics.")).toBeInTheDocument();
    expect(sendChat).toHaveBeenNthCalledWith(1, "board-1", "What should I focus on?", []);

    await user.type(
      screen.getByLabelText("Message the AI assistant"),
      "Move a card"
    );
    await user.click(screen.getByRole("button", { name: "Send message" }));

    await waitFor(() => {
      expect(onBoardUpdated).toHaveBeenCalledOnce();
    });
    expect(sendChat).toHaveBeenNthCalledWith(2, "board-1", "Move a card", [
      { role: "user", content: "What should I focus on?" },
      { role: "assistant", content: "Your next focus is analytics." },
    ]);
    expect(await screen.findByText("I updated the board.")).toBeInTheDocument();
  });

  it("sends only the 20 most recent history messages", async () => {
    const history = Array.from({ length: 30 }, (_, index) => ({
      role: (index % 2 === 0 ? "user" : "assistant") as "user" | "assistant",
      content: `Message ${index}`,
    }));
    window.localStorage.setItem(
      "pm-ai-chats:board-1",
      JSON.stringify([
        { id: "long-chat", title: "Long chat", messages: history, history, updatedAt: 1 },
      ])
    );
    vi.mocked(sendChat).mockResolvedValueOnce({
      response: "Noted.",
      board: null,
      boardUpdated: false,
    });
    const user = userEvent.setup();
    render(<ChatSidebar boardId="board-1" onBoardUpdated={vi.fn()} />);

    await user.type(screen.getByLabelText("Message the AI assistant"), "Next");
    await user.click(screen.getByRole("button", { name: "Send message" }));

    await waitFor(() => {
      expect(sendChat).toHaveBeenCalledWith("board-1", "Next", history.slice(-20));
    });
  });

  it("shows loading state and reports request failures", async () => {
    let rejectRequest: (error: Error) => void = () => undefined;
    vi.mocked(sendChat).mockImplementation(
      () =>
        new Promise((_, reject) => {
          rejectRequest = reject;
        })
    );
    const user = userEvent.setup();
    render(<ChatSidebar boardId="board-1" onBoardUpdated={vi.fn()} />);

    await user.type(
      screen.getByLabelText("Message the AI assistant"),
      "Please help"
    );
    await user.click(screen.getByRole("button", { name: "Send message" }));

    expect(screen.getByRole("status")).toHaveTextContent("Thinking...");
    rejectRequest(new Error("Chat service unavailable"));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Chat service unavailable"
    );
    expect(screen.getByLabelText("Message the AI assistant")).toHaveValue(
      "Please help"
    );
  });

  it("starts a fresh chat and restores a selected recent chat", async () => {
    vi.mocked(sendChat)
      .mockResolvedValueOnce({
        response: "First answer.",
        board: null,
        boardUpdated: false,
      })
      .mockResolvedValueOnce({
        response: "Second answer.",
        board: null,
        boardUpdated: false,
      });
    const user = userEvent.setup();
    const { unmount } = render(<ChatSidebar boardId="board-1" onBoardUpdated={vi.fn()} />);
    const prompt = screen.getByLabelText("Message the AI assistant");

    await user.type(prompt, "First conversation");
    await user.click(screen.getByRole("button", { name: "Send message" }));
    expect(await screen.findByText("First answer.")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Start a new chat" }));
    expect(screen.queryByText("First answer.")).not.toBeInTheDocument();

    await user.type(prompt, "Second conversation");
    await user.click(screen.getByRole("button", { name: "Send message" }));
    expect(await screen.findByText("Second answer.")).toBeInTheDocument();

    const recentChats = screen.getByRole("navigation", { name: "Recent chats" });
    await user.click(within(recentChats).getByRole("button", {
      name: "First conversation",
    }));
    expect(screen.getByText("First answer.")).toBeInTheDocument();
    expect(screen.queryByText("Second answer.")).not.toBeInTheDocument();

    unmount();
    render(<ChatSidebar boardId="board-1" onBoardUpdated={vi.fn()} />);
    expect(await screen.findByText("Second answer.")).toBeInTheDocument();
    const restoredChats = screen.getByRole("navigation", {
      name: "Recent chats",
    });
    await user.click(within(restoredChats).getByRole("button", {
      name: "First conversation",
    }));
    expect(screen.getByText("First answer.")).toBeInTheDocument();
  });

  it("lists the most recent 20 saved chats", async () => {
    window.localStorage.setItem(
      "pm-ai-chats:board-1",
      JSON.stringify(
        Array.from({ length: 22 }, (_, index) => ({
          id: `chat-${index}`,
          title: `Saved chat ${index}`,
          messages: [{ role: "user", content: `Message ${index}` }],
          history: [{ role: "user", content: `Message ${index}` }],
          updatedAt: index,
        }))
      )
    );
    render(<ChatSidebar boardId="board-1" onBoardUpdated={vi.fn()} />);

    const recentChats = await screen.findByRole("navigation", {
      name: "Recent chats",
    });
    expect(within(recentChats).getAllByRole("button")).toHaveLength(20);
    expect(within(recentChats).getByRole("button", { name: "Saved chat 21" }))
      .toBeInTheDocument();
    expect(within(recentChats).queryByRole("button", { name: "Saved chat 1" }))
      .not.toBeInTheDocument();
  });
});

describe("ChatSidebar storage", () => {
  it("keeps chat history separate for each board", async () => {
    window.localStorage.setItem(
      "pm-ai-chats:board-2",
      JSON.stringify([
        {
          id: "other",
          title: "Other board chat",
          messages: [{ role: "user", content: "Hello other board" }],
          history: [],
          updatedAt: 1,
        },
      ])
    );
    const { unmount } = render(<ChatSidebar boardId="board-1" onBoardUpdated={vi.fn()} />);
    expect(screen.queryByText("Hello other board")).not.toBeInTheDocument();
    unmount();

    render(<ChatSidebar boardId="board-2" onBoardUpdated={vi.fn()} />);
    expect(await screen.findByText("Hello other board")).toBeInTheDocument();
  });

  it("reports saved history in an invalid format", async () => {
    window.localStorage.setItem("pm-ai-chats:board-1", "{not json");
    render(<ChatSidebar boardId="board-1" onBoardUpdated={vi.fn()} />);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Unable to load saved chats from this browser."
    );
  });

  it("clears saved chats for every board", () => {
    window.localStorage.setItem("pm-ai-chats:board-1", "[]");
    window.localStorage.setItem("pm-ai-chats:board-2", "[]");
    window.localStorage.setItem("pm-theme", "dark");

    clearSavedChats();

    expect(window.localStorage.getItem("pm-ai-chats:board-1")).toBeNull();
    expect(window.localStorage.getItem("pm-ai-chats:board-2")).toBeNull();
    expect(window.localStorage.getItem("pm-theme")).toBe("dark");
  });
});
