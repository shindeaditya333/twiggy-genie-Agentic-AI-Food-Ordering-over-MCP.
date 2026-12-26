import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Sparkles,
  Send,
  Wrench,
  CheckCircle2,
  XCircle,
  ChevronDown,
  ChevronRight,
  RotateCcw,
  PackageCheck,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

const SUGGESTED_PROMPTS = [
  'Order something spicy under ₹300, no peanuts, delivered within 30 minutes.',
  'Make it two.',
  'Replace the dish with something less spicy.',
  'Show my cart.',
  'Yes, place the order.',
];

export function GenieChatPage() {
  const {
    user,
    chatMessages: messages,
    chatSending: sending,
    chatStatusLabel: statusLabel,
    chatError: error,
    sendGenieMessage,
    resetGenieChat,
  } = useAuth();
  const [input, setInput] = useState('');
  const [expandedTools, setExpandedTools] = useState({});
  const [voiceOutput, setVoiceOutput] = useState(false);
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef(null);
  const lastSpokenIdRef = useRef(null);
  const bottomRef = useRef(null);

  const SpeechRecognitionCtor =
    typeof window !== 'undefined'
      ? window.SpeechRecognition || window.webkitSpeechRecognition
      : null;

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, statusLabel]);

  useEffect(() => {
    if (!voiceOutput || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const latest = messages[messages.length - 1];
    if (
      latest &&
      latest.role === 'assistant' &&
      !latest.streaming &&
      latest.content &&
      lastSpokenIdRef.current !== latest.id
    ) {
      lastSpokenIdRef.current = latest.id;
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(latest.content);
      utterance.lang = 'en-IN';
      window.speechSynthesis.speak(utterance);
    }
  }, [messages, voiceOutput]);

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop?.();
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  function toggleVoiceInput() {
    if (!SpeechRecognitionCtor || sending) return;
    if (listening) {
      recognitionRef.current?.stop?.();
      setListening(false);
      return;
    }
    const recognition = new SpeechRecognitionCtor();
    recognition.lang = 'en-IN';
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript?.trim();
      if (transcript) {
        setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
      }
    };
    recognition.onerror = () => setListening(false);
    recognition.onend = () => setListening(false);
    recognitionRef.current = recognition;
    setListening(true);
    recognition.start();
  }

  function toggleToolExpand(key) {
    setExpandedTools((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  async function sendMessage(text) {
    const trimmed = text.trim();
    if (!trimmed || sending) return;
    setInput('');
    await sendGenieMessage(trimmed);
  }

  function handleReset() {
    resetGenieChat();
  }

  return (
    <div className="flex h-[calc(100vh-10rem)] min-h-[540px] flex-col rounded-3xl border border-orange-100 bg-white shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-100 px-5 py-4">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-orange-500 to-rose-600 text-white">
            <Sparkles className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <h1 className="text-base font-extrabold text-zinc-900">Twiggy Genie Assistant</h1>
            <p className="text-xs text-zinc-500">
              Enforcing {user?.profile.city} · {user?.profile.diet}
              {user?.profile.allergens.length ? ` · No ${user.profile.allergens.join(', ')}` : ''}
              {user?.profile.defaultBudget ? ` · Budget ₹${user.profile.defaultBudget}` : ''}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setVoiceOutput((v) => !v)}
            className={`inline-flex items-center gap-1 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
              voiceOutput
                ? 'border-orange-300 bg-orange-50 text-orange-800'
                : 'border-zinc-200 text-zinc-700 hover:bg-zinc-50'
            }`}
            title="Toggle spoken voice replies"
          >
            {voiceOutput ? (
              <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span className="hidden sm:inline">{voiceOutput ? 'Voice On' : 'Voice'}</span>
          </button>
          <Link
            to="/orders"
            className="inline-flex items-center gap-1 rounded-xl border border-zinc-200 px-3 py-1.5 text-xs font-semibold text-zinc-700 hover:bg-zinc-50"
          >
            <PackageCheck className="h-3.5 w-3.5" aria-hidden="true" />
            Track Orders
          </Link>
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-1 rounded-xl border border-zinc-200 px-3 py-1.5 text-xs font-semibold text-zinc-700 hover:bg-zinc-50"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            New Chat
          </button>
        </div>
      </div>

      <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5">
        {messages.length === 0 && (
          <div className="mx-auto max-w-xl py-8 text-center">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-orange-50 text-orange-600">
              <Sparkles className="h-6 w-6" aria-hidden="true" />
            </div>
            <h2 className="text-lg font-extrabold text-zinc-900">
              What are you craving today?
            </h2>
            <p className="mt-1 text-sm text-zinc-500">
              Genie calls the live MCP commerce tools, checks allergens and budgets, and always
              shows an explicit order preview before placing your order.
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              {SUGGESTED_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => void sendMessage(prompt)}
                  className="rounded-full border border-orange-200 bg-orange-50/70 px-3.5 py-1.5 text-xs font-semibold text-orange-800 transition hover:bg-orange-100"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((msg) => (
          <div
            key={msg.id}
            className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
          >
            <div
              className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                msg.role === 'user'
                  ? 'bg-zinc-900 text-white'
                  : 'border border-orange-100 bg-[#FFFBF7] text-zinc-900'
              }`}
            >
              {msg.toolCalls && msg.toolCalls.length > 0 && (
                <div className="mb-3 space-y-1.5">
                  <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-orange-700">
                    <Wrench className="h-3.5 w-3.5" aria-hidden="true" />
                    MCP Tool Trace ({msg.toolCalls.length})
                  </p>
                  {msg.toolCalls.map((tc, idx) => {
                    const key = `${msg.id}_${idx}`;
                    const isOpen = Boolean(expandedTools[key]);
                    return (
                      <div
                        key={key}
                        className="overflow-hidden rounded-xl border border-orange-200/70 bg-white text-xs"
                      >
                        <button
                          type="button"
                          onClick={() => toggleToolExpand(key)}
                          className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left hover:bg-orange-50/50"
                        >
                          <span className="flex items-center gap-2 font-mono font-semibold text-zinc-800">
                            {isOpen ? (
                              <ChevronDown className="h-3.5 w-3.5 text-zinc-400" aria-hidden="true" />
                            ) : (
                              <ChevronRight className="h-3.5 w-3.5 text-zinc-400" aria-hidden="true" />
                            )}
                            {tc.name}
                          </span>
                          <span className="flex items-center gap-2">
                            <span className="text-[11px] text-zinc-400">{tc.durationMs}ms</span>
                            {tc.ok ? (
                              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                            ) : (
                              <XCircle className="h-3.5 w-3.5 text-rose-600" aria-hidden="true" />
                            )}
                          </span>
                        </button>
                        {isOpen && (
                          <div className="space-y-2 border-t border-zinc-100 bg-zinc-50 p-3 font-mono text-[11px]">
                            <div>
                              <span className="font-bold text-zinc-500">Arguments:</span>
                              <pre className="mt-1 overflow-x-auto text-zinc-800">
                                {JSON.stringify(tc.arguments, null, 2)}
                              </pre>
                            </div>
                            <div>
                              <span className="font-bold text-zinc-500">Result:</span>
                              <pre className="mt-1 max-h-48 overflow-auto text-zinc-800">
                                {JSON.stringify(tc.result, null, 2)}
                              </pre>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="whitespace-pre-wrap">
                {msg.content || (msg.streaming ? 'Thinking...' : '')}
              </div>

              {msg.latencyMs !== undefined && (
                <p className="mt-2 text-right text-[10px] font-medium text-zinc-400">
                  {msg.latencyMs} ms
                </p>
              )}
            </div>
          </div>
        ))}

        {statusLabel && (
          <div className="flex items-center gap-2 text-xs font-semibold text-orange-700" aria-live="polite">
            <span className="h-2 w-2 rounded-full bg-orange-600 animate-pulse-dot" />
            {statusLabel}
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      {error && (
        <div role="alert" className="mx-5 mb-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-medium text-rose-800">
          {error}
        </div>
      )}

      <div className="border-t border-zinc-100 p-4">
        <div className="mb-2.5 flex flex-wrap gap-1.5">
          {SUGGESTED_PROMPTS.slice(1).map((p) => (
            <button
              key={p}
              type="button"
              disabled={sending}
              onClick={() => void sendMessage(p)}
              className="rounded-full border border-zinc-200 bg-zinc-50 px-2.5 py-1 text-[11px] font-semibold text-zinc-700 hover:bg-orange-50 hover:text-orange-700 disabled:opacity-50"
            >
              {p}
            </button>
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendMessage(input);
          }}
          className="flex gap-2"
        >
          <label htmlFor="genie-chat-input" className="sr-only">
            Message Twiggy Genie
          </label>
          <input
            id="genie-chat-input"
            type="text"
            value={input}
            disabled={sending}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void sendMessage(input);
              }
            }}
            placeholder="Ask Genie in English or Hinglish, use voice, or preview an order..."
            className="flex-1 rounded-xl border border-zinc-300 px-4 py-3 text-sm"
          />
          {SpeechRecognitionCtor && (
            <button
              type="button"
              onClick={toggleVoiceInput}
              disabled={sending}
              aria-label={listening ? 'Stop voice input' : 'Start voice input'}
              className={`inline-flex items-center justify-center rounded-xl border px-3.5 py-3 text-sm font-bold transition ${
                listening
                  ? 'border-rose-300 bg-rose-50 text-rose-700 animate-pulse'
                  : 'border-zinc-300 bg-white text-zinc-700 hover:bg-orange-50'
              }`}
              title={listening ? 'Listening... click to stop' : 'Speak your order'}
            >
              {listening ? (
                <MicOff className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Mic className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          )}
          <button
            type="submit"
            disabled={sending || !input.trim()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-orange-600 px-5 py-3 text-sm font-bold text-white shadow-xs transition hover:bg-orange-700 disabled:opacity-50"
          >
            <Send className="h-4 w-4" aria-hidden="true" />
            Send
          </button>
        </form>
      </div>
    </div>
  );
}

