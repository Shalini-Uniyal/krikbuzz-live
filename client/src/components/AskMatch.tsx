import { useState } from 'react';
import { api } from '../api';
import { Card, Empty, ErrorBox } from './ui';

const SUGGESTIONS = [
  'Who is the top scorer?',
  'Who has taken the most wickets?',
  'What is the current run rate?',
  'How many sixes have been hit?',
  "Who's leading the leaderboard?",
];

interface Qa {
  question: string;
  answer: string;
}

export function AskMatch({ matchId }: { matchId: string }) {
  const [question, setQuestion] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [log, setLog] = useState<Qa[]>([]);

  const ask = async (q: string) => {
    const value = q.trim();
    if (!value || busy) return;
    setBusy(true);
    setError(null);
    try {
      const { answer } = await api.ask(matchId, value);
      setLog((prev) => [{ question: value, answer }, ...prev].slice(0, 8));
      setQuestion('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not answer that right now');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card title="Ask the match" right={<span className="text-[11px] text-slate-500">grounded in live data</span>}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void ask(question);
        }}
        className="flex gap-2"
      >
        <label htmlFor="ask-input" className="sr-only">
          Ask a question about the match
        </label>
        <input
          id="ask-input"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          maxLength={400}
          placeholder="e.g. Who is the top scorer?"
          className="min-w-0 flex-1 rounded-xl border border-slate-700 bg-pitch-900 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-600 focus:border-sky-500 focus:outline-none"
        />
        <button
          type="submit"
          disabled={busy || !question.trim()}
          className="rounded-xl bg-sky-500 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-sky-400 disabled:opacity-40"
        >
          {busy ? '…' : 'Ask'}
        </button>
      </form>

      <div className="mt-2 flex flex-wrap gap-1.5">
        {SUGGESTIONS.map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => void ask(s)}
            className="rounded-full bg-pitch-900 px-2.5 py-1 text-[11px] text-slate-300 ring-1 ring-slate-700 hover:bg-pitch-800"
          >
            {s}
          </button>
        ))}
      </div>

      {error && (
        <div className="mt-3">
          <ErrorBox message={error} />
        </div>
      )}

      <div className="mt-3 space-y-3" aria-live="polite">
        {log.length === 0 && !busy && (
          <Empty title="Ask anything about this match" hint="Answers come from the stored ball data — never invented." />
        )}
        {busy && <p className="text-sm text-slate-400">Thinking…</p>}
        {log.map((qa, i) => (
          <div key={i} className="rounded-xl border border-slate-800/70 bg-pitch-900/60 px-3 py-2">
            <p className="text-xs font-semibold text-slate-400">{qa.question}</p>
            <p className="mt-1 text-sm text-sky-100">{qa.answer}</p>
          </div>
        ))}
      </div>
    </Card>
  );
}
