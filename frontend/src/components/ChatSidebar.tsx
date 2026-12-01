"use client";

import { useEffect, useState, type FormEvent } from "react";
import { sendChat, type ChatMessage } from "@/lib/api";

type ChatConversation = {
  id: string;
  title: string;
  messages: ChatMessage[];
  history: ChatMessage[];
  updatedAt: number;
};

type ChatSidebarProps = {
  onBoardUpdated: () => Promise<void>;
};

export const CHAT_STORAGE_KEY = "pm-ai-chats";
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

export const ChatSidebar = ({ onBoardUpdated }: ChatSidebarProps) => {
  const [chats, setChats] = useState<ChatConversation[]>([]);
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [prompt, setPrompt] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [storageError, setStorageError] = useState<string | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [historyLoaded, setHistoryLoaded] = useState(false);

  useEffect(() => {
    try {
      const savedChats = window.localStorage.getItem(CHAT_STORAGE_KEY);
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
  }, []);

  useEffect(() => {
    if (!historyLoaded || storageError) {
      return;
    }
    try {
      window.localStorage.setItem(CHAT_STORAGE_KEY, JSON.stringify(chats));
    } catch {
      setStorageError("Unable to save chats in this browser.");
    }
  }, [chats, historyLoaded, storageError]);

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
      className="flex min-h-[480px] flex-col overflow-hidden rounded-[28px] border border-[var(--stroke)] bg-white/90 shadow-[var(--shadow)] xl:sticky xl:top-6 xl:h-[calc(100vh-3rem)] xl:min-h-[560px]"
    >
      <header className="flex items-start justify-between gap-3 border-b border-[var(--stroke)] px-6 py-5">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.3em] text-[var(--secondary-purple)]">
            Board assistant
          </p>
          <h2
            id="ai-chat-title"
            className="mt-2 font-display text-2xl font-semibold text-[var(--navy-dark)]"
          >
            AI chat
          </h2>
          <p className="mt-2 text-sm leading-6 text-[var(--gray-text)]">
            Ask questions or describe changes to your board.
          </p>
        </div>
        <button
          aria-label="Start a new chat"
          className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-[var(--stroke)] text-[var(--secondary-purple)] transition hover:border-[var(--accent-yellow)] hover:bg-[var(--surface)] disabled:opacity-50"
          disabled={isSending || !historyLoaded}
          onClick={startNewChat}
          title="Start a new chat"
          type="button"
        >
          <svg
            aria-hidden="true"
            className="h-5 w-5"
            fill="none"
            viewBox="0 0 24 24"
          >
            <path
              d="M12 5v14M5 12h14"
              stroke="currentColor"
              strokeLinecap="round"
              strokeWidth="2"
            />
          </svg>
        </button>
      </header>

      {chats.length > 0 && (
        <nav
          aria-label="Recent chats"
          className="max-h-40 shrink-0 overflow-y-auto border-b border-[var(--stroke)] px-4 py-3"
        >
          <p className="mb-2 px-2 text-[10px] font-semibold uppercase tracking-[0.2em] text-[var(--gray-text)]">
            Recent chats
          </p>
          <ul className="flex flex-col gap-1">
            {chats.map((chat) => (
              <li key={chat.id}>
                <button
                  aria-current={chat.id === activeChatId ? "page" : undefined}
                  className={`w-full truncate rounded-xl px-3 py-2 text-left text-sm transition ${
                    chat.id === activeChatId
                      ? "bg-[var(--surface)] font-semibold text-[var(--navy-dark)]"
                      : "text-[var(--gray-text)] hover:bg-[var(--surface)] hover:text-[var(--navy-dark)]"
                  }`}
                  disabled={isSending}
                  onClick={() => selectChat(chat)}
                  type="button"
                >
                  {chat.title}
                </button>
              </li>
            ))}
          </ul>
        </nav>
      )}

      {storageError && (
        <p className="px-5 pt-3 text-xs text-red-700" role="alert">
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
          <p className="m-auto text-sm text-[var(--gray-text)]" role="status">
            Loading saved chats...
          </p>
        ) : !activeChat?.messages.length ? (
          <p className="m-auto max-w-[260px] text-center text-sm leading-6 text-[var(--gray-text)]">
            Try “What should I focus on next?” or ask me to update a card.
          </p>
        ) : (
          activeChat.messages.map((message, index) => (
            <div
              className={`max-w-[90%] whitespace-pre-wrap rounded-2xl px-4 py-3 text-sm leading-6 ${
                message.role === "user"
                  ? "ml-auto rounded-br-sm bg-[var(--secondary-purple)] text-white"
                  : "mr-auto rounded-bl-sm border border-[var(--stroke)] bg-[var(--surface)] text-[var(--navy-dark)]"
              }`}
              key={`${activeChat.id}-${index}-${message.role}`}
            >
              <p className="mb-1 text-[10px] font-semibold uppercase tracking-[0.2em] opacity-70">
                {message.role === "user" ? "You" : "Assistant"}
              </p>
              <p>{message.content}</p>
            </div>
          ))
        )}
        {isSending && (
          <p className="mr-auto text-sm text-[var(--gray-text)]" role="status">
            Thinking...
          </p>
        )}
      </div>

      <form
        className="border-t border-[var(--stroke)] p-4"
        onSubmit={(event) => void submitMessage(event)}
      >
        {error && (
          <p className="mb-3 text-sm text-red-700" role="alert">
            {error}
          </p>
        )}
        <label className="sr-only" htmlFor="chat-prompt">
          Message the AI assistant
        </label>
        <textarea
          className="min-h-24 w-full resize-y rounded-2xl border border-[var(--stroke)] bg-[var(--surface)] px-4 py-3 text-sm outline-none transition placeholder:text-[var(--gray-text)] focus:border-[var(--primary-blue)]"
          id="chat-prompt"
          onChange={(event) => setPrompt(event.target.value)}
          placeholder="Ask a question or request a board change..."
          value={prompt}
        />
        <button
          className="mt-3 w-full rounded-full bg-[var(--secondary-purple)] px-5 py-3 text-sm font-semibold text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
          disabled={isSending || !historyLoaded || !prompt.trim()}
          type="submit"
        >
          {isSending ? "Sending..." : "Send message"}
        </button>
      </form>
    </aside>
  );
};
