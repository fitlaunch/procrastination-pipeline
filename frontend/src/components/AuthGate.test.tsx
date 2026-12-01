import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, vi } from "vitest";
import { AuthGate } from "@/components/AuthGate";
import { getBoard } from "@/lib/api";
import { initialData } from "@/lib/kanban";

vi.mock("@/lib/api", () => ({
  getBoard: vi.fn(),
}));

describe("AuthGate", () => {
  beforeEach(() => {
    sessionStorage.clear();
    vi.mocked(getBoard).mockResolvedValue(structuredClone(initialData));
  });

  it("rejects invalid credentials", async () => {
    render(<AuthGate />);

    await userEvent.type(screen.getByLabelText("Username"), "wrong");
    await userEvent.type(screen.getByLabelText("Password"), "wrong");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Incorrect username or password."
    );
    expect(screen.queryByRole("heading", { name: "Kanban Studio" })).not.toBeInTheDocument();
  });

  it("signs in and stores the session across mounts in the same tab", async () => {
    const user = userEvent.setup();
    const { unmount } = render(<AuthGate />);

    await user.type(screen.getByLabelText("Username"), "user");
    await user.type(screen.getByLabelText("Password"), "password");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    expect(screen.getByRole("heading", { name: "Kanban Studio" })).toBeInTheDocument();
    expect(sessionStorage.getItem("pm-authenticated")).toBe("true");

    unmount();
    render(<AuthGate />);

    expect(await screen.findByRole("heading", { name: "Kanban Studio" })).toBeInTheDocument();
  });

  it("logs out and clears the stored session and saved chats", async () => {
    sessionStorage.setItem("pm-authenticated", "true");
    localStorage.setItem("pm-ai-chats", "[]");
    render(<AuthGate />);

    await userEvent.click(await screen.findByRole("button", { name: "Log out" }));

    expect(screen.getByRole("heading", { name: "Sign in" })).toBeInTheDocument();
    expect(sessionStorage.getItem("pm-authenticated")).toBeNull();
    expect(localStorage.getItem("pm-ai-chats")).toBeNull();
  });
});
