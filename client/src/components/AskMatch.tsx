import { useRef, useState } from 'react';
import { api } from '../api';
import { Card, Empty, ErrorBox } from './ui';

const SUGGESTIONS = [
  'Who is the top scorer?',
  'Who has taken the most wickets?',
  'What is the current run rate?',
  'How many sixes have been hit?',
  "Who's leading the leaderboard?",
];

/** Minimal Web Speech API types (not in the standard DOM lib). */
interface SpeechResultLike {
  transcript: string;
}
interface SpeechEventLike {
  resultIndex: number;
  results: { [index: number]: { [alt: number]: SpeechResultLike } };
}
interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start(): void;
  stop(): void;
  onresult: ((e: SpeechEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
}
type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognition(): SpeechRecognitionCtor | null {
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

interface Qa {
  question: string;
  answer: string;
}

export function AskMatch({ matchId }: { matchId: string }) {
  const [question, setQuestion] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [log, setLog] = useState<Qa[]>([]);
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const speechSupported = getSpeechRecognition() !== null;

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

  const startVoice = () => {
    const Ctor = getSpeechRecognition();
    if (!Ctor || busy || listening) return;
    const rec = new Ctor();
    rec.lang = 'en-US';
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.onresult = (e) => {
      const text = e.results[e.resultIndex]?.[0]?.transcript?.trim() ?? '';
      if (text) {
        setQuestion(text);
        void ask(text);
      }
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    recognitionRef.current = rec;
    setListening(true);
    try {
      rec.start();
    } catch {
      setListening(false);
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
        {speechSupported && (
          <button
            type="button"
            onClick={startVoice}
            disabled={busy || listening}
            aria-label={listening ? 'Listening, speak your question' : 'Ask by voice'}
            title={listening ? 'Listening…' : 'Ask by voice'}
            className={`flex items-center justify-center rounded-xl px-3 py-2 transition disabled:opacity-40 ${
              listening
                ? 'animate-pulse bg-rose-500 text-white'
                : 'bg-pitch-900 text-slate-200 ring-1 ring-slate-700 hover:bg-pitch-800'
            }`}
          >
            <svg
              viewBox="0 0 24 24"
              className="h-4 w-4"
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <rect x="9" y="2" width="6" height="11" rx="3" />
              <path d="M5 10a7 7 0 0 0 14 0" />
              <path d="M12 17v4" />
            </svg>
          </button>
        )}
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
