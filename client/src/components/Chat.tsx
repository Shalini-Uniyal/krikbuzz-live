import { useEffect, useRef, useState } from 'react';
import { ApiError, api } from '../api';
import type { ChatMessage, User } from '../types';
import { formatTime } from '../lib/cricket';
import { Card, Empty, ErrorBox } from './ui';

export function Chat({
  matchId,
  user,
  messages,
  setMessages,
  onNeedAuth,
}: {
  matchId: string;
  user: User | null;
  messages: ChatMessage[];
  setMessages: React.Dispatch<React.SetStateAction<ChatMessage[]>>;
  onNeedAuth: () => void;
}) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const listRef = useRef<HTMLUListElement | null>(null);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [messages.length]);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      onNeedAuth();
      return;
    }
    const value = text.trim();
    if (!value || busy) return;
    setBusy(true);
    setError(null);
    try {
      const { message } = await api.sendChat(matchId, value);
      setText('');
      setMessages((prev) => (prev.some((m) => m.id === message.id) ? prev : [...prev, message]));
    } catch (err) {
      if (err instanceof ApiError && (err.status === 429 || err.status === 422)) {
        setError(err.message);
      } else if (err instanceof ApiError && err.status === 401) {
        onNeedAuth();
      } else {
        setError(err instanceof Error ? err.message : 'Could not send the message');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card title="Fan chat" right={<span className="text-[11px] text-slate-500">max 5 / 10s</span>}>
      <ul
        ref={listRef}
        className="max-h-72 space-y-2 overflow-y-auto pr-1"
        aria-live="polite"
        aria-label="Chat messages"
      >
        {messages.length === 0 ? (
          <Empty title="No messages yet" hint="Say hello to the other fans." />
        ) : (
          messages.map((m) => {
            const mine = user?.id === m.userId;
            return (
              <li key={m.id} className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}>
                <div
                  className={`max-w-[85%] rounded-2xl px-3 py-1.5 text-sm ${
                    mine ? 'bg-sky-500/20 text-sky-50' : 'bg-pitch-900 text-slate-200'
                  }`}
                >
                  <span className="mr-1 text-[11px] font-semibold text-slate-400">{m.name}</span>
                  <span>{m.text}</span>
                </div>
                <span className="mt-0.5 px-1 text-[10px] text-slate-600">{formatTime(m.createdAt)}</span>
              </li>
            );
          })
        )}
      </ul>

      {error && (
        <div className="mt-2">
          <ErrorBox message={error} />
        </div>
      )}

      <form onSubmit={send} className="mt-3 flex gap-2">
        <label htmlFor="chat-input" className="sr-only">
          Message
        </label>
        <input
          id="chat-input"
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={500}
          placeholder={user ? 'Message the fans…' : 'Log in to chat'}
          className="min-w-0 flex-1 rounded-xl border border-slate-700 bg-pitch-900 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-600 focus:border-sky-500 focus:outline-none"
        />
        <button
          type="submit"
          disabled={busy || !text.trim()}
          className="rounded-xl bg-sky-500 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-sky-400 disabled:opacity-40"
        >
          Send
        </button>
      </form>
    </Card>
  );
}
