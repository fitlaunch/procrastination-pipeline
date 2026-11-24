import type { BoardData, Card } from "@/lib/kanban";

export type ChatMessage = {
  role: "user" | "assistant";
  content: string;
};

export type ChatResult = {
  response: string;
  board: BoardData | null;
  boardUpdated: boolean;
};

const request = async (
  path: string,
  init?: RequestInit
): Promise<Response> => {
  const response = await fetch(path, init);
  if (!response.ok) {
    const body = await response.text();
    let message = `Request failed with status ${response.status}.`;
    if (body) {
      try {
        const parsed: unknown = JSON.parse(body);
        if (
          typeof parsed === "object" &&
          parsed !== null &&
          "detail" in parsed &&
          typeof parsed.detail === "string"
        ) {
          message = parsed.detail;
        } else {
          message = body;
        }
      } catch {
        message = body;
      }
    }
    throw new Error(message);
  }
  return response;
};

const sendJson = (path: string, method: string, body: unknown) =>
  request(path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

export const getBoard = async (): Promise<BoardData> =>
  (await request("/api/board")).json() as Promise<BoardData>;

export const sendChat = async (
  prompt: string,
  history: ChatMessage[]
): Promise<ChatResult> =>
  (await sendJson("/api/chat", "POST", { prompt, history })).json() as Promise<ChatResult>;

export const renameColumn = async (columnId: string, title: string) => {
  await sendJson(`/api/columns/${encodeURIComponent(columnId)}`, "PUT", {
    title,
  });
};

export const createCard = async (
  columnId: string,
  title: string,
  details: string
): Promise<Card> =>
  (await sendJson("/api/cards", "POST", {
    columnId,
    title,
    details,
  })).json() as Promise<Card>;

export const updateCard = async (
  cardId: string,
  title: string,
  details: string
): Promise<Card> =>
  (await sendJson(`/api/cards/${encodeURIComponent(cardId)}`, "PUT", {
    title,
    details,
  })).json() as Promise<Card>;

export const deleteCard = async (cardId: string) => {
  await request(`/api/cards/${encodeURIComponent(cardId)}`, {
    method: "DELETE",
  });
};

export const moveCard = async (
  cardId: string,
  columnId: string,
  position: number
) => {
  await sendJson(
    `/api/cards/${encodeURIComponent(cardId)}/move`,
    "POST",
    { columnId, position }
  );
};
