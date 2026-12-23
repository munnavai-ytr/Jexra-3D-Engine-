'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Circle,
  Lightbulb,
  Loader2,
  RotateCw,
  Send,
  Settings,
  SkipForward,
  Square,
  X,
} from 'lucide-react';
import { StoredAiConfig } from '@/lib/ai-storage';
import { ChecklistItem } from '@/lib/agent-runner';

export interface AiChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'error' | 'question';
  text: string;
  summary?: string;
  wishlistAdded?: string[];
  retryPrompt?: string;
}

const EXAMPLE_PROMPTS = [
  'Build a red car with headlights and wheels',
  'গাড়িটা বাম থেকে ডানে চালাও',
  'Build a small house next to a green tree',
  'Add Bangla sign "স্বাগতম" above a podium',
];

interface AiAskSheetProps {
  open: boolean;
  minimized: boolean;
  onToggleMinimize: () => void;
  onClose: () => void;
  aiConfig: StoredAiConfig;
  selectedLabel: string | null;
  messages: AiChatMessage[];
  checklist: ChecklistItem[];
  running: boolean;
  statusText: string;
  requestsUsed: number;
  awaitingPlan: { planSteps: string[]; message: string } | null;
  awaitingStep: { summary: string; count: number } | null;
  canContinue: boolean;
  onSend: (message: string) => void;
  onAnswerQuestion: (answer: string) => void;
  onApprovePlan: () => void;
  onRunStep: () => void;
  onSkipStep: () => void;
  onContinue: () => void;
  onStop: () => void;
  awaitingQuestion: boolean;
  desktopLayout?: boolean;
}

function StatusGlyph({ status }: { status: ChecklistItem['status'] }) {
  switch (status) {
    case 'running':
      return <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-blue-600" />;
    case 'done':
      return <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-blue-600" />;
    case 'error':
      return <AlertCircle className="h-3.5 w-3.5 shrink-0 text-red-600" />;
    case 'skipped':
      return <SkipForward className="h-3.5 w-3.5 shrink-0 text-slate-400" />;
    case 'waiting':
    case 'pending':
    default:
      return <Circle className="h-3.5 w-3.5 shrink-0 text-slate-300" />;
  }
}

export function AiAskSheet({
  open,
  minimized,
  onToggleMinimize,
  onClose,
  aiConfig,
  selectedLabel,
  messages,
  checklist,
  running,
  statusText,
  requestsUsed,
  awaitingPlan,
  awaitingStep,
  canContinue,
  onSend,
  onAnswerQuestion,
  onApprovePlan,
  onRunStep,
  onSkipStep,
  onContinue,
  onStop,
  awaitingQuestion,
  desktopLayout = false,
}: AiAskSheetProps) {
  const [input, setInput] = useState('');
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const hasKey = aiConfig.apiKey.trim().length > 0;
  const hasModel = aiConfig.selectedModel.trim().length > 0;
  const ready = hasKey && hasModel;

  const isBusyOrWaiting = running || Boolean(awaitingPlan) || Boolean(awaitingStep);

  useEffect(() => {
    if (open && !minimized) {
      endRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [open, minimized, messages.length, checklist.length, running, awaitingPlan, awaitingStep]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || running) return;
    setInput('');
    if (awaitingQuestion) {
      onAnswerQuestion(trimmed);
    } else {
      onSend(trimmed);
    }
  };

  if (!open) return null;

  // Compact floating pill bar when minimized so user can watch the 3D scene build live
  if (minimized) {
    return (
      <div
        className={`pointer-events-none fixed z-40 flex justify-center px-3 ${
          desktopLayout
            ? 'right-[320px] bottom-4 left-[68px]'
            : 'inset-x-0 bottom-[68px]'
        }`}
      >
        <div className="pointer-events-auto flex w-full max-w-md items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white px-3 py-2 shadow-xl shadow-slate-900/12">
          <button
            type="button"
            onClick={onToggleMinimize}
            className="flex min-w-0 flex-1 items-center gap-2 text-left cursor-pointer"
          >
            {running ? (
              <Loader2 className="h-4 w-4 shrink-0 animate-spin text-blue-600" />
            ) : (
              <ChevronUp className="h-4 w-4 shrink-0 text-blue-600" />
            )}
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-slate-900">
                {running
                  ? statusText || 'AI Agent building…'
                  : awaitingPlan
                    ? 'Plan waiting for approval'
                    : awaitingStep
                      ? 'Step waiting for approval'
                      : 'AI Agent'}
              </p>
              <p className="text-[11px] text-slate-500 tabular-nums">
                {requestsUsed}/{aiConfig.maxRequestsPerTask} requests · Tap to expand
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={onStop}
            className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-red-600 px-3 text-xs font-semibold text-white hover:bg-red-700 cursor-pointer"
          >
            <Square className="h-3 w-3 fill-current" />
            <span>Stop</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <AnimatePresence>
      <div
        className={`pointer-events-auto fixed z-40 flex flex-col justify-end ${
          desktopLayout ? 'top-12 right-[320px] bottom-0 left-[68px]' : 'inset-0'
        }`}
      >
        {/* Backdrop without blur so WebGL canvas stays responsive */}
        <motion.div
          key="ai-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onClick={running ? onToggleMinimize : onClose}
          className="absolute inset-0 bg-slate-900/20"
        />

        <motion.section
          key="ai-sheet"
          initial={{ y: '100%' }}
          animate={{ y: 0 }}
          exit={{ y: '100%' }}
          transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
          aria-label="AI Agent"
          className={`relative mx-auto flex w-full max-w-2xl flex-col rounded-t-3xl border border-b-0 border-slate-200 bg-white shadow-2xl shadow-slate-900/15 ${
            desktopLayout ? 'max-h-[78%]' : 'max-h-[82%]'
          }`}
        >
          {/* Drag handle */}
          <div className="flex justify-center pt-2.5 pb-1">
            <div className="h-1.5 w-10 rounded-full bg-slate-200" />
          </div>

          {/* Header with mode label, Minimize, always-visible Stop, Settings, Close */}
          <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-2.5">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-base font-semibold text-slate-900">AI Agent</h2>
                <span className="rounded-md bg-blue-50 px-1.5 py-0.5 text-[11px] font-semibold capitalize text-blue-700">
                  {aiConfig.agentMode}
                </span>
              </div>
              <p className="mt-0.5 truncate text-xs text-slate-500 tabular-nums">
                {ready
                  ? `${aiConfig.selectedModel} · ${requestsUsed}/${aiConfig.maxRequestsPerTask} req${
                      selectedLabel ? ` · ${selectedLabel}` : ''
                    }`
                  : 'Add and test a Gemini API key in Settings'}
              </p>
            </div>

            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={onStop}
                disabled={!isBusyOrWaiting && !canContinue}
                aria-label="Stop AI Agent"
                className="inline-flex h-10 items-center gap-1 rounded-xl border border-red-200 bg-red-50 px-2.5 text-xs font-semibold text-red-700 hover:bg-red-100 disabled:opacity-35 cursor-pointer"
              >
                <Square className="h-3 w-3 fill-current" />
                <span>Stop</span>
              </button>

              <button
                type="button"
                onClick={onToggleMinimize}
                aria-label="Minimize to watch 3D scene"
                title="Minimize"
                className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
              >
                <ChevronDown className="h-5 w-5" />
              </button>

              <Link
                href="/settings"
                aria-label="Open Settings"
                title="Settings"
                className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-900"
              >
                <Settings className="h-4 w-4" />
              </Link>

              <button
                type="button"
                onClick={onClose}
                aria-label="Close AI Agent"
                className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>

          {/* Body: setup banner, messages, live checklist */}
          <div className="flex-1 space-y-3 overflow-y-auto px-4 py-3.5">
            {!ready && (
              <div className="flex flex-col gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-3.5 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-sm text-amber-900">
                  {!hasKey
                    ? 'No Gemini API key saved yet. Add your key in Settings to start building.'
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

            {messages.length === 0 && checklist.length === 0 ? (
              <div className="space-y-3.5">
                <p className="text-sm text-slate-600">
                  Tell me what to build, color, group, add text, or animate in English or Bangla (বাংলা). One whole task saves as one Undo step.
                </p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {EXAMPLE_PROMPTS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      disabled={running}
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
                    className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                  >
                    <div
                      className={`max-w-[88%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                        msg.role === 'user'
                          ? 'bg-blue-600 text-white'
                          : msg.role === 'error'
                            ? 'border border-red-200 bg-red-50 text-red-700'
                            : msg.role === 'question'
                              ? 'border border-amber-200 bg-amber-50 text-amber-900'
                              : 'border border-slate-200 bg-slate-50 text-slate-900'
                      }`}
                    >
                      <p className="whitespace-pre-wrap break-words">{msg.text}</p>
                      {msg.summary && (
                        <p className="mt-1 text-xs text-slate-500 tabular-nums">
                          {msg.summary}
                        </p>
                      )}
                      {msg.wishlistAdded && msg.wishlistAdded.length > 0 && (
                        <Link
                          href="/wishlist"
                          className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-white px-2.5 py-1.5 text-xs font-semibold text-blue-700 border border-blue-200 hover:bg-blue-50"
                        >
                          <Lightbulb className="h-3.5 w-3.5" />
                          <span>Saved to Wishlist ({msg.wishlistAdded.length})</span>
                        </Link>
                      )}
                    </div>
                  </div>
                ))}

                {/* Live step checklist */}
                {checklist.length > 0 && (
                  <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3">
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-700">
                        Live checklist
                      </span>
                      {running && (
                        <span className="text-[11px] font-medium text-blue-600">
                          {statusText}
                        </span>
                      )}
                    </div>
                    <ul className="space-y-1.5">
                      {checklist.map((item) => (
                        <li
                          key={item.id}
                          className="flex items-start justify-between gap-2 text-xs text-slate-700"
                        >
                          <div className="flex min-w-0 items-start gap-2">
                            <span className="mt-0.5">
                              <StatusGlyph status={item.status} />
                            </span>
                            <span
                              className={
                                item.status === 'skipped'
                                  ? 'text-slate-400 line-through'
                                  : item.status === 'error'
                                    ? 'text-red-700'
                                    : 'text-slate-800'
                              }
                            >
                              {item.text}
                            </span>
                          </div>
                          {item.toolName && (
                            <span className="shrink-0 rounded bg-white px-1.5 py-0.5 font-mono text-[10px] text-slate-500 border border-slate-200">
                              {item.toolName}
                            </span>
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* Guide mode approval card */}
                {awaitingPlan && (
                  <div className="rounded-2xl border border-blue-200 bg-blue-50 p-3.5">
                    <p className="text-sm font-semibold text-blue-900">
                      Plan ready for approval
                    </p>
                    <p className="mt-1 text-xs text-blue-800">{awaitingPlan.message}</p>
                    <ol className="mt-2.5 list-decimal space-y-1 pl-5 text-xs text-slate-800">
                      {awaitingPlan.planSteps.map((s, i) => (
                        <li key={i}>{s}</li>
                      ))}
                    </ol>
                    <div className="mt-3 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={onApprovePlan}
                        className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-blue-600 px-4 text-xs font-semibold text-white hover:bg-blue-700 cursor-pointer"
                      >
                        <Check className="h-3.5 w-3.5" />
                        <span>Approve Plan</span>
                      </button>
                      <button
                        type="button"
                        onClick={onStop}
                        className="inline-flex h-10 items-center rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}

                {/* Step mode approval card */}
                {awaitingStep && (
                  <div className="rounded-2xl border border-blue-200 bg-blue-50 p-3.5">
                    <p className="text-sm font-semibold text-blue-900">
                      Next step ({awaitingStep.count}{' '}
                      {awaitingStep.count === 1 ? 'tool' : 'tools'})
                    </p>
                    <p className="mt-1 text-xs text-slate-800">{awaitingStep.summary}</p>
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={onRunStep}
                        className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-blue-600 px-4 text-xs font-semibold text-white hover:bg-blue-700 cursor-pointer"
                      >
                        <Check className="h-3.5 w-3.5" />
                        <span>Run Step</span>
                      </button>
                      <button
                        type="button"
                        onClick={onSkipStep}
                        className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                      >
                        <SkipForward className="h-3.5 w-3.5" />
                        <span>Skip</span>
                      </button>
                      <button
                        type="button"
                        onClick={onStop}
                        className="inline-flex h-10 items-center rounded-xl border border-red-200 bg-white px-3.5 text-xs font-semibold text-red-700 hover:bg-red-50 cursor-pointer"
                      >
                        Stop
                      </button>
                    </div>
                  </div>
                )}

                {/* Continue button after quota/network/limit pause */}
                {canContinue && !running && !awaitingPlan && !awaitingStep && (
                  <div className="flex justify-start">
                    <button
                      type="button"
                      onClick={onContinue}
                      className="inline-flex h-11 items-center gap-2 rounded-xl bg-blue-600 px-4 text-xs font-semibold text-white hover:bg-blue-700 cursor-pointer"
                    >
                      <RotateCw className="h-3.5 w-3.5" />
                      <span>Continue</span>
                    </button>
                  </div>
                )}

                {running && checklist.length === 0 && (
                  <div className="flex justify-start">
                    <div className="inline-flex items-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm text-slate-600">
                      <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
                      <span>{statusText || 'Thinking…'}</span>
                    </div>
                  </div>
                )}

                <div ref={endRef} />
              </div>
            )}
          </div>

          {/* Input bar */}
          <form
            onSubmit={handleSubmit}
            className="flex items-center gap-2 border-t border-slate-200 bg-white px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
          >
            <label htmlFor="ai-ask-input" className="sr-only">
              Ask AI Agent to build or edit the 3D scene
            </label>
            <input
              ref={inputRef}
              id="ai-ask-input"
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={running}
              placeholder={
                awaitingQuestion
                  ? 'Type your answer…'
                  : 'Ask in English or বাংলা…'
              }
              className="h-12 flex-1 rounded-xl border border-slate-300 bg-white px-4 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-2 focus:outline-blue-600/20 disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={running || input.trim().length === 0}
              aria-label="Send message"
              className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
            >
              {running ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : (
                <Send className="h-5 w-5" />
              )}
            </button>
          </form>
        </motion.section>
      </div>
    </AnimatePresence>
  );
}
