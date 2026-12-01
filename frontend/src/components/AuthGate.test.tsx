import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, vi } from "vitest";
import { AuthGate } from "@/components/AuthGate";
import {
  ApiError,
  getBoard,
  getCurrentUser,
  listBoards,
  login,
  logout,
  register,
} from "@/lib/api";
import { boardSummaries, demoUser, initialData } from "@/test/fixtures";

vi.mock("@/lib/api", async (importOriginal) => ({
  ApiError: (await importOriginal<typeof import("@/lib/api")>()).ApiError,
  getBoard: vi.fn(),
  getCurrentUser: vi.fn(),
  listBoards: vi.fn(),
  login: vi.fn(),
  logout: vi.fn(),
  register: vi.fn(),
  updateProfile: vi.fn(),
}));

describe("AuthGate", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    delete document.documentElement.dataset.theme;
    vi.mocked(getCurrentUser).mockResolvedValue(null);
    vi.mocked(listBoards).mockResolvedValue(structuredClone(boardSummaries));
    vi.mocked(getBoard).mockResolvedValue(structuredClone(initialData));
    vi.mocked(logout).mockResolvedValue(undefined);
  });

  it("shows the sign-in form when there is no session", async () => {
    render(<AuthGate />);
    expect(await screen.findByRole("heading", { name: "Sign in" })).toBeInTheDocument();
  });

  it("shows the server error for invalid credentials", async () => {
    vi.mocked(login).mockRejectedValue(new ApiError("Incorrect username or password.", 401));
    render(<AuthGate />);

    await userEvent.type(await screen.findByLabelText("Username"), "wrong");
    await userEvent.type(screen.getByLabelText("Password"), "wrong");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Incorrect username or password.");
    expect(login).toHaveBeenCalledWith("wrong", "wrong");
    expect(screen.queryByRole("heading", { name: "Kanban Studio" })).not.toBeInTheDocument();
  });

  it("signs in, applies the saved theme, and opens the workspace", async () => {
    vi.mocked(login).mockResolvedValue({ ...demoUser, theme: "dark" });
    render(<AuthGate />);

    await userEvent.type(await screen.findByLabelText("Username"), "user");
    await userEvent.type(screen.getByLabelText("Password"), "password");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));

    expect(await screen.findByRole("heading", { name: "Kanban Studio" })).toBeInTheDocument();
    expect(screen.getByText("Signed in as Demo User")).toBeInTheDocument();
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(localStorage.getItem("pm-theme")).toBe("dark");
  });

  it("restores an existing session", async () => {
    vi.mocked(getCurrentUser).mockResolvedValue(demoUser);
    render(<AuthGate />);

    expect(await screen.findByRole("heading", { name: "Kanban Studio" })).toBeInTheDocument();
    expect(login).not.toHaveBeenCalled();
  });

  it("registers a new account", async () => {
    vi.mocked(register).mockResolvedValue({ ...demoUser, username: "alice", displayName: "Alice" });
    render(<AuthGate />);

    await userEvent.click(await screen.findByRole("button", { name: "Register a new account" }));
    expect(screen.getByRole("heading", { name: "Create your account" })).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText("Username"), "alice");
    await userEvent.type(screen.getByLabelText("Display name"), "Alice");
    await userEvent.type(screen.getByLabelText("Password"), "alice-password");
    await userEvent.click(screen.getByRole("button", { name: "Create account" }));

    expect(await screen.findByText("Signed in as Alice")).toBeInTheDocument();
    expect(register).toHaveBeenCalledWith("alice", "alice-password", "Alice");
  });

  it("switches back to sign in and clears errors", async () => {
    vi.mocked(register).mockRejectedValue(new ApiError("That username is already taken.", 409));
    render(<AuthGate />);

    await userEvent.click(await screen.findByRole("button", { name: "Register a new account" }));
    await userEvent.type(screen.getByLabelText("Username"), "user");
    await userEvent.type(screen.getByLabelText("Password"), "password1");
    await userEvent.click(screen.getByRole("button", { name: "Create account" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("That username is already taken.");

    await userEvent.click(screen.getByRole("button", { name: "I already have an account" }));
    expect(screen.getByRole("heading", { name: "Sign in" })).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("logs out and clears saved chats and the selected board", async () => {
    vi.mocked(getCurrentUser).mockResolvedValue(demoUser);
    localStorage.setItem("pm-ai-chats:board-1", "[]");
    render(<AuthGate />);

    await userEvent.click(await screen.findByRole("button", { name: "Log out" }));

    expect(await screen.findByRole("heading", { name: "Sign in" })).toBeInTheDocument();
    expect(logout).toHaveBeenCalledOnce();
    expect(localStorage.getItem("pm-ai-chats:board-1")).toBeNull();
    expect(localStorage.getItem("pm-active-board")).toBeNull();
  });

  it("offers a retry when the session check fails", async () => {
    vi.mocked(getCurrentUser)
      .mockRejectedValueOnce(new Error("Server unavailable"))
      .mockResolvedValueOnce(null);
    render(<AuthGate />);

    expect(await screen.findByRole("alert")).toHaveTextContent("Server unavailable");
    await userEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByRole("heading", { name: "Sign in" })).toBeInTheDocument();
  });
});
