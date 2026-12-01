import type { BoardData, Card, Column, Priority } from "@/lib/kanban";
import type { Theme } from "@/lib/theme";

export type ChatMessage = {
  role: "user" | "assistant";
  content: string;
};

export type ChatResult = {
  response: string;
  board: BoardData | null;
  boardUpdated: boolean;
};

export type User = {
  id: string;
  username: string;
  displayName: string;
  theme: Theme;
};

export type BoardSummary = {
  id: string;
  name: string;
  description: string;
  cardCount: number;
  createdAt: string;
};

export type CardFields = {
  title: string;
  details: string;
  priority: Priority;
  dueDate: string | null;
};

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number
  ) {
    super(message);
  }
}

const readErrorMessage = (status: number, body: string) => {
  if (!body) {
    return `Request failed with status ${status}.`;
  }
  try {
    const parsed: unknown = JSON.parse(body);
    if (typeof parsed === "object" && parsed !== null && "detail" in parsed) {
      if (typeof parsed.detail === "string") {
        return parsed.detail;
      }
      // FastAPI validation errors arrive as a list of {msg} objects.
      if (Array.isArray(parsed.detail) && typeof parsed.detail[0]?.msg === "string") {
        return parsed.detail[0].msg as string;
      }
    }
  } catch {
    // Not JSON; fall through to the raw body.
  }
  return body;
};

const request = async (path: string, init?: RequestInit): Promise<Response> => {
  const response = await fetch(path, init);
  if (!response.ok) {
    throw new ApiError(readErrorMessage(response.status, await response.text()), response.status);
  }
  return response;
};

const sendJson = (path: string, method: string, body: unknown) =>
  request(path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

const id = encodeURIComponent;

// Accounts

export const getCurrentUser = async (): Promise<User | null> => {
  try {
    return (await (await request("/api/auth/me")).json()) as User;
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      return null;
    }
    throw error;
  }
};

export const login = async (username: string, password: string): Promise<User> =>
  (await sendJson("/api/auth/login", "POST", { username, password })).json() as Promise<User>;

export const register = async (
  username: string,
  password: string,
  displayName: string
): Promise<User> =>
  (await sendJson("/api/auth/register", "POST", { username, password, displayName })).json() as Promise<User>;

export const logout = async () => {
  await request("/api/auth/logout", { method: "POST" });
};

export const updateProfile = async (changes: Partial<Pick<User, "displayName" | "theme">>): Promise<User> =>
  (await sendJson("/api/auth/me", "PATCH", changes)).json() as Promise<User>;

export const changePassword = async (currentPassword: string, newPassword: string) => {
  await sendJson("/api/auth/password", "POST", { currentPassword, newPassword });
};

export const deleteAccount = async (password: string) => {
  await sendJson("/api/auth/me", "DELETE", { password });
};

// Boards

export const listBoards = async (): Promise<BoardSummary[]> =>
  (await request("/api/boards")).json() as Promise<BoardSummary[]>;

export const createBoard = async (name: string, description = ""): Promise<BoardSummary> =>
  (await sendJson("/api/boards", "POST", { name, description })).json() as Promise<BoardSummary>;

export const updateBoard = async (
  boardId: string,
  changes: { name?: string; description?: string }
): Promise<BoardSummary> =>
  (await sendJson(`/api/boards/${id(boardId)}`, "PATCH", changes)).json() as Promise<BoardSummary>;

export const deleteBoard = async (boardId: string) => {
  await request(`/api/boards/${id(boardId)}`, { method: "DELETE" });
};

export const getBoard = async (boardId: string): Promise<BoardData> =>
  (await request(`/api/boards/${id(boardId)}`)).json() as Promise<BoardData>;

export const sendChat = async (
  boardId: string,
  prompt: string,
  history: ChatMessage[]
): Promise<ChatResult> =>
  (await sendJson(`/api/boards/${id(boardId)}/chat`, "POST", { prompt, history })).json() as Promise<ChatResult>;

// Columns

export const createColumn = async (boardId: string, title: string): Promise<Column> =>
  (await sendJson(`/api/boards/${id(boardId)}/columns`, "POST", { title })).json() as Promise<Column>;

export const renameColumn = async (columnId: string, title: string) => {
  await sendJson(`/api/columns/${id(columnId)}`, "PUT", { title });
};

export const moveColumn = async (columnId: string, position: number) => {
  await sendJson(`/api/columns/${id(columnId)}/move`, "POST", { position });
};

export const deleteColumn = async (columnId: string) => {
  await request(`/api/columns/${id(columnId)}`, { method: "DELETE" });
};

// Cards

export const createCard = async (columnId: string, fields: CardFields): Promise<Card> =>
  (await sendJson("/api/cards", "POST", { columnId, ...fields })).json() as Promise<Card>;

export const updateCard = async (cardId: string, fields: CardFields): Promise<Card> =>
  (await sendJson(`/api/cards/${id(cardId)}`, "PUT", fields)).json() as Promise<Card>;

export const deleteCard = async (cardId: string) => {
  await request(`/api/cards/${id(cardId)}`, { method: "DELETE" });
};

export const moveCard = async (cardId: string, columnId: string, position: number) => {
  await sendJson(`/api/cards/${id(cardId)}/move`, "POST", { columnId, position });
};
