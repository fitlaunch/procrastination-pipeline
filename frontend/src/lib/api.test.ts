import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, createCard, deleteAccount, getBoard, getCurrentUser, moveColumn } from "@/lib/api";

const fetchMock = vi.fn();

const respond = (status: number, body?: unknown) =>
  new Response(body === undefined ? null : typeof body === "string" ? body : JSON.stringify(body), {
    status,
  });

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("api", () => {
  it("returns null for the current user when signed out", async () => {
    fetchMock.mockResolvedValue(respond(401, { detail: "Sign in to continue." }));
    await expect(getCurrentUser()).resolves.toBeNull();
  });

  it("rethrows other session errors", async () => {
    fetchMock.mockResolvedValue(respond(500, "boom"));
    await expect(getCurrentUser()).rejects.toThrow("boom");
  });

  it("uses the detail message and status from error responses", async () => {
    fetchMock.mockResolvedValue(respond(404, { detail: "Board not found." }));

    const error = await getBoard("missing").catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).status).toBe(404);
    expect((error as ApiError).message).toBe("Board not found.");
  });

  it("reads the first validation message from FastAPI errors", async () => {
    fetchMock.mockResolvedValue(respond(422, { detail: [{ msg: "Field required" }] }));
    await expect(moveColumn("col", 1)).rejects.toThrow("Field required");
  });

  it("falls back to the status when the body is empty", async () => {
    fetchMock.mockResolvedValue(respond(503));
    await expect(getBoard("b")).rejects.toThrow("Request failed with status 503.");
  });

  it("sends JSON bodies and encodes ids", async () => {
    fetchMock.mockResolvedValue(respond(201, { id: "c1" }));

    await createCard("col 1", { title: "T", details: "", priority: "low", dueDate: null });

    expect(fetchMock).toHaveBeenCalledWith("/api/cards", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ columnId: "col 1", title: "T", details: "", priority: "low", dueDate: null }),
    });
    fetchMock.mockResolvedValue(respond(204));
    await moveColumn("a/b", 2);
    expect(fetchMock).toHaveBeenLastCalledWith("/api/columns/a%2Fb/move", expect.objectContaining({ method: "POST" }));
  });

  it("sends the password when deleting an account", async () => {
    fetchMock.mockResolvedValue(respond(204));
    await deleteAccount("secret");
    expect(fetchMock).toHaveBeenCalledWith("/api/auth/me", expect.objectContaining({
      method: "DELETE",
      body: JSON.stringify({ password: "secret" }),
    }));
  });
});
