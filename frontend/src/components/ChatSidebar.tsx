"use client";

import { useEffect, useState, type FormEvent } from "react";
import {
  Bot,
  CircleAlert,
  History,
  LoaderCircle,
  MessageSquare,
  SendHorizontal,
  Sparkles,
  SquarePen,
  User,
} from "lucide-react";
import { sendChat, type ChatMessage } from "@/lib/api";

type ChatConversation = {
  id: string;
  title: string;
  messages: ChatMessage[];
  history: ChatMessage[];
  updatedAt: number;
};

type ChatSidebarProps = {
  boardId: string;
  onBoardUpdated: () => Promise<void>;
};

export const CHAT_STORAGE_PREFIX = "pm-ai-chats:";

export const chatStorageKey = (boardId: string) => `${CHAT_STORAGE_PREFIX}${boardId}`;

export const clearSavedChats = () => {
  Object.keys(localStorage)
    .filter((key) => key.startsWith(CHAT_STORAGE_PREFIX))
    .forEach((key) => localStorage.removeItem(key));
};
const MAX_RECENT_CHATS = 20;
const MAX_HISTORY_MESSAGES = 20;

const isChatMessage = (value: unknown): value is ChatMessage =>
  typeof value === "object" &&
  value !== null &&
  "role" in value &&
  (value.role === "user" || value.role === "assistant") &&
  "content" in value &&
  typeof value.content === "string";

const isChatConversation = (value: unknown): value is ChatConversation =>
  typeof value === "object" &&
  value !== null &&
  "id" in value &&
  typeof value.id === "string" &&
  "title" in value &&
  typeof value.title === "string" &&
  "messages" in value &&
  Array.isArray(value.messages) &&
  value.messages.every(isChatMessage) &&
  "history" in value &&
  Array.isArray(value.history) &&
  value.history.every(isChatMessage) &&
  "updatedAt" in value &&
  typeof value.updatedAt === "number";

const mostRecentFirst = (chats: ChatConversation[]) =>
  [...chats]
    .sort((left, right) => right.updatedAt - left.updatedAt)
    .slice(0, MAX_RECENT_CHATS);

const createChatId = () =>
  `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

const createChatTitle = (message: string) =>
  message.length > 48 ? `${message.slice(0, 48)}...` : message;

export const ChatSidebar = ({ boardId, onBoardUpdated }: ChatSidebarProps) => {
  const [chats, setChats] = useState<ChatConversation[]>([]);
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [prompt, setPrompt] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [storageError, setStorageError] = useState<string | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [historyLoaded, setHistoryLoaded] = useState(false);

  useEffect(() => {
    try {
      const savedChats = window.localStorage.getItem(chatStorageKey(boardId));
      if (savedChats) {
        const parsed: unknown = JSON.parse(savedChats);
        if (!Array.isArray(parsed) || !parsed.every(isChatConversation)) {
          throw new Error("Saved chat history has an invalid format.");
        }
        const recentChats = mostRecentFirst(parsed);
        setChats(recentChats);
        setActiveChatId(recentChats[0]?.id ?? null);
      }
    } catch {
      setStorageError("Unable to load saved chats from this browser.");
    } finally {
      setHistoryLoaded(true);
    }
  }, [boardId]);

  useEffect(() => {
    if (!historyLoaded || storageError) {
      return;
    }
    try {
      window.localStorage.setItem(chatStorageKey(boardId), JSON.stringify(chats));
    } catch {
      setStorageError("Unable to save chats in this browser.");
    }
  }, [boardId, chats, historyLoaded, storageError]);

  const activeChat = chats.find((chat) => chat.id === activeChatId);

  const startNewChat = () => {
    setActiveChatId(null);
    setPrompt("");
    setError(null);
  };

  const selectChat = (chat: ChatConversation) => {
    setActiveChatId(chat.id);
    setPrompt("");
    setError(null);
  };

  const submitMessage = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const message = prompt.trim();
    if (!message || isSending || !historyLoaded) {
      return;
    }

    const conversation =
      activeChat ??
      ({
        id: createChatId(),
        title: createChatTitle(message),
        messages: [],
        history: [],
        updatedAt: Date.now(),
      } satisfies ChatConversation);
    const userMessage: ChatMessage = { role: "user", content: message };
    const conversationWithUser = {
      ...conversation,
      messages: [...conversation.messages, userMessage],
      updatedAt: Date.now(),
    };

    setActiveChatId(conversation.id);
    setChats((current) =>
      mostRecentFirst([
        conversationWithUser,
        ...current.filter((chat) => chat.id !== conversation.id),
      ])
    );
    setError(null);
    setIsSending(true);

    try {
      const result = await sendChat(
        boardId,
        message,
        conversation.history.slice(-MAX_HISTORY_MESSAGES)
      );
      const assistantMessage: ChatMessage = {
        role: "assistant",
        content: result.response,
      };
      setChats((current) =>
        mostRecentFirst(
          current.map((chat) =>
            chat.id === conversation.id
              ? {
                  ...chat,
                  messages: [...chat.messages, assistantMessage],
                  history: [...chat.history, userMessage, assistantMessage],
                  updatedAt: Date.now(),
                }
              : chat
          )
        )
      );
      setPrompt("");
      if (result.boardUpdated) {
        await onBoardUpdated();
      }
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to send your message."
      );
    } finally {
      setIsSending(false);
    }
  };

  return (
    <aside
      aria-labelledby="ai-chat-title"
      className="flex min-h-[480px] flex-col overflow-hidden rounded-2xl border border-[var(--stroke)] bg-[var(--surface-strong)] shadow-[var(--shadow)] xl:sticky xl:top-6 xl:h-[calc(100vh-3rem)] xl:min-h-[560px]"
    >
      <header className="flex items-center justify-between gap-3 border-b border-[var(--stroke)] px-5 py-4">
        <div className="flex items-center gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[var(--secondary-purple)]/10 text-[var(--secondary-purple)]">
            <Sparkles aria-hidden="true" className="h-5 w-5" />
          </span>
          <div>
            <h2
              id="ai-chat-title"
              className="font-display text-xl font-semibold text-[var(--text-primary)]"
            >
              AI chat
            </h2>
            <p className="text-sm text-[var(--text-secondary)]">
              Ask questions or describe changes to your board.
            </p>
          </div>
        </div>
        <button
          aria-label="Start a new chat"
          className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-[var(--stroke)] text-[var(--secondary-purple)] transition hover:border-[var(--accent-yellow)] hover:bg-[var(--surface-muted)] disabled:opacity-50"
          disabled={isSending || !historyLoaded}
          onClick={startNewChat}
          title="Start a new chat"
          type="button"
        >
          <SquarePen aria-hidden="true" className="h-5 w-5" />
        </button>
      </header>

      {chats.length > 0 && (
        <nav
          aria-label="Recent chats"
          className="max-h-44 shrink-0 overflow-y-auto border-b border-[var(--stroke)] px-3 py-3"
        >
          <p className="mb-1.5 flex items-center gap-1.5 px-2 text-xs font-semibold text-[var(--text-secondary)]">
            <History aria-hidden="true" className="h-3.5 w-3.5" />
            Recent chats
          </p>
          <ul className="flex flex-col gap-0.5">
            {chats.map((chat) => (
              <li key={chat.id}>
                <button
                  aria-current={chat.id === activeChatId ? "page" : undefined}
                  className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm transition ${
                    chat.id === activeChatId
                      ? "bg-[var(--surface-muted)] font-semibold text-[var(--text-primary)]"
                      : "text-[var(--text-secondary)] hover:bg-[var(--surface-muted)] hover:text-[var(--text-primary)]"
                  }`}
                  disabled={isSending}
                  onClick={() => selectChat(chat)}
                  type="button"
                >
                  <MessageSquare
                    aria-hidden="true"
                    className="h-4 w-4 shrink-0 text-[var(--gray-text)]"
                  />
                  <span className="truncate">{chat.title}</span>
                </button>
              </li>
            ))}
          </ul>
        </nav>
      )}

      {storageError && (
        <p
          className="flex items-center gap-2 px-5 pt-3 text-sm text-[var(--danger-text)]"
          role="alert"
        >
          <CircleAlert aria-hidden="true" className="h-4 w-4 shrink-0" />
          {storageError}
        </p>
      )}

      <div
        aria-label="Chat messages"
        aria-live="polite"
        aria-relevant="additions"
        className="flex flex-1 flex-col gap-4 overflow-y-auto p-5"
        role="log"
      >
        {!historyLoaded ? (
          <p
            className="m-auto flex items-center gap-2 text-sm text-[var(--text-secondary)]"
            role="status"
          >
            <LoaderCircle aria-hidden="true" className="h-4 w-4 animate-spin" />
            Loading saved chats...
          </p>
        ) : !activeChat?.messages.length ? (
          <div className="m-auto flex max-w-[280px] flex-col items-center gap-3 text-center">
            <MessageSquare
              aria-hidden="true"
              className="h-8 w-8 text-[var(--gray-text)]"
            />
            <p className="text-sm leading-6 text-[var(--text-secondary)]">
              Try &ldquo;What should I focus on next?&rdquo; or ask me to update
              a card.
            </p>
          </div>
        ) : (
          activeChat.messages.map((message, index) => {
            const isUser = message.role === "user";
            const RoleIcon = isUser ? User : Bot;
            return (
              <div
                className={`flex max-w-[92%] items-start gap-2 ${
                  isUser ? "ml-auto flex-row-reverse" : "mr-auto"
                }`}
                key={`${activeChat.id}-${index}-${message.role}`}
              >
                <span
                  aria-hidden="true"
                  className={`mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full ${
                    isUser
                      ? "bg-[var(--secondary-purple)]/10 text-[var(--secondary-purple)]"
                      : "bg-[var(--primary-blue)]/10 text-[var(--primary-blue)]"
                  }`}
                >
                  <RoleIcon className="h-4 w-4" />
                </span>
                <div
                  className={`min-w-0 whitespace-pre-wrap break-words rounded-2xl px-4 py-2.5 text-[15px] leading-6 ${
                    isUser
                      ? "rounded-tr-sm bg-[var(--secondary-purple)] text-white"
                      : "rounded-tl-sm border border-[var(--stroke)] bg-[var(--surface-muted)] text-[var(--text-primary)]"
                  }`}
                >
                  <p className="sr-only">{isUser ? "You" : "Assistant"}</p>
                  <p>{message.content}</p>
                </div>
              </div>
            );
          })
        )}
        {isSending && (
          <p
            className="mr-auto flex items-center gap-2 text-sm text-[var(--text-secondary)]"
            role="status"
          >
            <LoaderCircle aria-hidden="true" className="h-4 w-4 animate-spin" />
            Thinking...
          </p>
        )}
      </div>

      <form
        className="border-t border-[var(--stroke)] p-4"
        onSubmit={(event) => void submitMessage(event)}
      >
        {error && (
          <p
            className="alert mb-3"
            role="alert"
          >
            <CircleAlert aria-hidden="true" className="h-4 w-4 shrink-0" />
            {error}
          </p>
        )}
        <label className="sr-only" htmlFor="chat-prompt">
          Message the AI assistant
        </label>
        <textarea
          className="field min-h-24 resize-y rounded-2xl px-4 py-3"
          id="chat-prompt"
          onChange={(event) => setPrompt(event.target.value)}
          placeholder="Ask a question or request a board change..."
          value={prompt}
        />
        <button
          className="mt-3 flex w-full items-center justify-center gap-2 rounded-full bg-[var(--secondary-purple)] px-5 py-3 text-sm font-semibold text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
          disabled={isSending || !historyLoaded || !prompt.trim()}
          type="submit"
        >
          {isSending ? (
            <LoaderCircle aria-hidden="true" className="h-4 w-4 animate-spin" />
          ) : (
            <SendHorizontal aria-hidden="true" className="h-4 w-4" />
          )}
          {isSending ? "Sending..." : "Send message"}
        </button>
      </form>
    </aside>
  );
};
