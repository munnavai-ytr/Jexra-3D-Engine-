'use client';

import { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { X } from 'lucide-react';

interface DepthSheetProps {
  open: boolean;
  title: string;
  initialDepth: number;
  min?: number;
  max?: number;
  step?: number;
  confirmLabel?: string;
  onClose: () => void;
  onConfirm: (depth: number) => void;
}

export function DepthSheet({
  open,
  title,
  initialDepth,
  min = 0.05,
  max = 1.5,
  step = 0.05,
  confirmLabel = 'Apply',
  onClose,
  onConfirm,
}: DepthSheetProps) {
  const [depth, setDepth] = useState(initialDepth);

  return (
    <AnimatePresence>
      {open && (
        <div className="pointer-events-auto fixed inset-0 z-50 flex flex-col justify-end">
          <motion.div
            key="depth-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={onClose}
            className="absolute inset-0 bg-slate-900/25"
          />

          <motion.div
            key="depth-sheet"
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            className="relative mx-auto max-h-[90%] w-full max-w-md overflow-y-auto rounded-t-3xl border border-b-0 border-slate-200 bg-white p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl"
          >
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900">{title}</h2>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close"
                className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <div className="mb-1.5 flex items-center justify-between text-xs font-semibold text-slate-700">
                  <label htmlFor="extrude-depth-range">Extrude depth</label>
                  <span className="font-mono text-slate-500 tabular-nums">
                    {depth.toFixed(2)} m
                  </span>
                </div>
                <input
                  id="extrude-depth-range"
                  type="range"
                  min={min}
                  max={max}
                  step={step}
                  value={depth}
                  onChange={(e) => setDepth(Number(e.target.value))}
                  className="h-10 w-full accent-blue-600 cursor-pointer"
                />
              </div>

              <button
                type="button"
                onClick={() => {
                  onConfirm(depth);
                  onClose();
                }}
                className="h-12 w-full rounded-xl bg-blue-600 text-sm font-semibold text-white transition-colors hover:bg-blue-700 cursor-pointer"
              >
                {confirmLabel}
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
