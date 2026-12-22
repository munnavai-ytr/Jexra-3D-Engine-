'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { AnimatePresence, motion } from 'motion/react';
import { Loader2, RotateCw, Send, Settings, X } from 'lucide-react';
import { StoredAiConfig } from '@/lib/ai-storage';

export interface AiChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'error';
  text: string;
  summary?: string;
  retryPrompt?: string;
}

const EXAMPLE_PROMPTS = [
  'Build a wooden table with 4 chairs',
  'একটি সবুজ গাছ এবং একটি ছোট ঘর বানাও',
  'Make the selected object bigger and red',
  'লাল রঙের একটি গাড়ি তৈরি করো',
];

interface AiAskSheetProps {
  open: boolean;
  onClose: () => void;
  aiConfig: StoredAiConfig;
  selectedLabel: string | null;
  messages: AiChatMessage[];
  loading: boolean;
  onSend: (message: string) => void;
  onRetry: (message: string) => void;
}

export function AiAskSheet({
  open,
  onClose,
  aiConfig,
  selectedLabel,
  messages,
  loading,
  onSend,
  onRetry,
}: AiAskSheetProps) {
  const [input, setInput] = useState('');
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const hasKey = aiConfig.apiKey.trim().length > 0;
  const hasModel = aiConfig.selectedModel.trim().length > 0;
  const ready = hasKey && hasModel;

  useEffect(() => {
    if (open) {
      endRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [open, messages.length, loading]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || loading) return;
    setInput('');
    onSend(trimmed);
  };

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-40 flex flex-col justify-end">
          {/* Backdrop without backdrop-blur so WebGL stays fast */}
          <motion.div
            key="ai-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={onClose}
            className="absolute inset-0 bg-slate-900/25"
          />

          <motion.section
            key="ai-sheet"
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
            aria-label="AI Ask"
            className="relative mx-auto flex max-h-[78dvh] w-full max-w-2xl flex-col rounded-t-3xl border border-b-0 border-slate-200 bg-white shadow-2xl shadow-slate-900/15"
          >
            {/* Drag handle */}
            <div className="flex justify-center pt-3 pb-1">
              <div className="h-1.5 w-10 rounded-full bg-slate-200" />
            </div>

            {/* Header */}
            <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-3">
              <div className="min-w-0">
                <h2 className="text-base font-semibold text-slate-900">
                  AI Ask
                </h2>
                <p className="mt-0.5 truncate text-xs text-slate-500">
                  {ready
                    ? `${aiConfig.selectedModel}${
                        selectedLabel ? ` · Selected: ${selectedLabel}` : ''
                      }`
                    : 'Add and test a Gemini API key in Settings first'}
                </p>
              </div>

              <div className="flex items-center gap-1">
                <Link
                  href="/settings"
                  aria-label="Open Settings"
                  title="Settings"
                  className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
                >
                  <Settings className="h-4 w-4" />
                </Link>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close AI Ask"
                  className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            {/* Messages / examples */}
            <div className="flex-1 overflow-y-auto px-4 py-4">
              {!ready && (
                <div className="mb-4 flex flex-col gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 sm:flex-row sm:items-center sm:justify-between">
                  <p className="text-sm text-amber-900">
                    {!hasKey
                      ? 'No Gemini API key is saved yet. Add your own key in Settings to use AI Ask.'
                      : 'Open Settings and tap Test to pick a Gemini model for your key.'}
                  </p>
                  <Link
                    href="/settings"
                    className="inline-flex h-10 shrink-0 items-center justify-center rounded-xl bg-blue-600 px-4 text-xs font-semibold text-white whitespace-nowrap hover:bg-blue-700"
                  >
                    Open Settings
                  </Link>
                </div>
              )}

              {messages.length === 0 ? (
                <div className="space-y-4">
                  <p className="text-sm text-slate-600">
                    Describe what you want to build or change in English or Bangla (বাংলা).
                  </p>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {EXAMPLE_PROMPTS.map((prompt) => (
                      <button
                        key={prompt}
                        type="button"
                        disabled={loading}
                        onClick={() => {
                          if (ready) {
                            onSend(prompt);
                          } else {
                            setInput(prompt);
                            inputRef.current?.focus();
                          }
                        }}
                        className="min-h-[48px] rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-left text-sm font-medium text-slate-800 transition-colors hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 disabled:opacity-50 cursor-pointer"
                      >
                        {prompt}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  {messages.map((msg) => (
                    <div
                      key={msg.id}
                      className={`flex ${
                        msg.role === 'user' ? 'justify-end' : 'justify-start'
                      }`}
                    >
                      <div
                        className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                          msg.role === 'user'
                            ? 'bg-blue-600 text-white'
                            : msg.role === 'error'
                              ? 'border border-red-200 bg-red-50 text-red-700'
                              : 'border border-slate-200 bg-slate-50 text-slate-900'
                        }`}
                      >
                        <p className="whitespace-pre-wrap break-words">{msg.text}</p>
                        {msg.summary && (
                          <p className="mt-1 text-xs text-slate-500 tabular-nums">
                            {msg.summary}
                          </p>
                        )}
                        {msg.role === 'error' && msg.retryPrompt && (
                          <button
                            type="button"
                            disabled={loading}
                            onClick={() => onRetry(msg.retryPrompt!)}
                            className="mt-2.5 inline-flex h-10 items-center gap-2 rounded-xl border border-red-200 bg-white px-3.5 text-xs font-semibold text-red-700 transition-colors hover:bg-red-100 disabled:opacity-50 cursor-pointer"
                          >
                            <RotateCw className="h-3.5 w-3.5" />
                            <span>Retry</span>
                          </button>
                        )}
                      </div>
                    </div>
                  ))}

                  {loading && (
                    <div className="flex justify-start">
                      <div className="inline-flex items-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm text-slate-600">
                        <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
                        <span>Thinking…</span>
                      </div>
                    </div>
                  )}

                  {/* Quick example follow-ups stay reachable */}
                  <div ref={endRef} />
                </div>
              )}
            </div>

            {/* Chat input */}
            <form
              onSubmit={handleSubmit}
              className="flex items-center gap-2 border-t border-slate-200 bg-white px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
            >
              <label htmlFor="ai-ask-input" className="sr-only">
                Ask AI to edit the 3D scene
              </label>
              <input
                ref={inputRef}
                id="ai-ask-input"
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                disabled={loading}
                placeholder="Ask in English or বাংলা…"
                className="h-12 flex-1 rounded-xl border border-slate-300 bg-white px-4 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-2 focus:outline-blue-600/20 disabled:opacity-60"
              />
              <button
                type="submit"
                disabled={loading || input.trim().length === 0}
                aria-label="Send message"
                className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
              >
                {loading ? (
                  <Loader2 className="h-5 w-5 animate-spin" />
                ) : (
                  <Send className="h-5 w-5" />
                )}
              </button>
            </form>
          </motion.section>
        </div>
      )}
    </AnimatePresence>
  );
}
