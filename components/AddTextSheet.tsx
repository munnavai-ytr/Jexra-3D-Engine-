'use client';

import { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, X } from 'lucide-react';
import { DEFAULT_COLOR_PALETTE, hasBanglaText } from '@/lib/scene-helpers';

export interface AddTextOptions {
  text: string;
  color: string;
  size: number;
  depth: number;
  isBangla: boolean;
}

interface AddTextSheetProps {
  open: boolean;
  onClose: () => void;
  onSubmit: (options: AddTextOptions) => void;
}

export function AddTextSheet({ open, onClose, onSubmit }: AddTextSheetProps) {
  const [text, setText] = useState('Hello');
  const [color, setColor] = useState('#2563EB');
  const [size, setSize] = useState(0.8);
  const [depth, setDepth] = useState(0.2);

  const isBangla = hasBanglaText(text);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = text.trim();
    if (!cleaned) return;
    onSubmit({
      text: cleaned.slice(0, 64),
      color,
      size,
      depth,
      isBangla,
    });
    onClose();
  };

  return (
    <AnimatePresence>
      {open && (
        <div className="pointer-events-auto fixed inset-0 z-50 flex flex-col justify-end">
          <motion.div
            key="text-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={onClose}
            className="absolute inset-0 bg-slate-900/25"
          />

          <motion.form
            key="text-sheet"
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            onSubmit={handleSubmit}
            className="relative mx-auto max-h-[90%] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-b-0 border-slate-200 bg-white p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl"
          >
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h2 className="text-base font-semibold text-slate-900">Add 3D Text</h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  {isBangla
                    ? 'Bangla detected — renders as a flat shaped sign'
                    : 'English renders as extruded 3D geometry'}
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close Add Text"
                className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <label
                  htmlFor="add-text-value"
                  className="mb-1.5 block text-xs font-semibold text-slate-700"
                >
                  Text
                </label>
                <input
                  id="add-text-value"
                  type="text"
                  maxLength={64}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder="Type English or বাংলা…"
                  autoFocus
                  className="h-12 w-full rounded-xl border border-slate-300 bg-white px-4 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-2 focus:outline-blue-600/20"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <div className="mb-1.5 flex items-center justify-between text-xs font-semibold text-slate-700">
                    <label htmlFor="add-text-size">Size</label>
                    <span className="font-mono text-slate-500 tabular-nums">
                      {size.toFixed(1)} m
                    </span>
                  </div>
                  <input
                    id="add-text-size"
                    type="range"
                    min={0.3}
                    max={2.4}
                    step={0.1}
                    value={size}
                    onChange={(e) => setSize(Number(e.target.value))}
                    className="h-10 w-full accent-blue-600 cursor-pointer"
                  />
                </div>

                <div>
                  <div className="mb-1.5 flex items-center justify-between text-xs font-semibold text-slate-700">
                    <label htmlFor="add-text-depth">Depth</label>
                    <span className="font-mono text-slate-500 tabular-nums">
                      {depth.toFixed(2)} m
                    </span>
                  </div>
                  <input
                    id="add-text-depth"
                    type="range"
                    min={0.05}
                    max={0.8}
                    step={0.05}
                    value={depth}
                    onChange={(e) => setDepth(Number(e.target.value))}
                    className="h-10 w-full accent-blue-600 cursor-pointer"
                  />
                </div>
              </div>

              <div>
                <span className="mb-2 block text-xs font-semibold text-slate-700">
                  Color
                </span>
                <div className="grid grid-cols-6 gap-2">
                  {DEFAULT_COLOR_PALETTE.slice(0, 11).map((swatch) => {
                    const active = color.toLowerCase() === swatch.hex.toLowerCase();
                    return (
                      <button
                        key={swatch.hex}
                        type="button"
                        aria-label={swatch.label}
                        onClick={() => setColor(swatch.hex)}
                        className={`flex h-10 items-center justify-center rounded-xl border transition-transform active:scale-95 cursor-pointer ${
                          active
                            ? 'border-blue-600 ring-2 ring-blue-600 ring-offset-1'
                            : 'border-slate-300'
                        }`}
                        style={{ backgroundColor: swatch.hex }}
                      >
                        {active && (
                          <Check
                            className={`h-4 w-4 ${
                              swatch.hex === '#F8FAFC' || swatch.hex === '#CBD5E1'
                                ? 'text-slate-900'
                                : 'text-white'
                            }`}
                          />
                        )}
                      </button>
                    );
                  })}
                  <label
                    aria-label="Pick custom color"
                    className="relative flex h-10 cursor-pointer items-center justify-center overflow-hidden rounded-xl border border-dashed border-slate-400 bg-slate-50 text-[11px] font-semibold text-slate-700"
                  >
                    <span>More</span>
                    <input
                      type="color"
                      value={color}
                      onChange={(e) => setColor(e.target.value)}
                      className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                    />
                  </label>
                </div>
              </div>

              <button
                type="submit"
                disabled={text.trim().length === 0}
                className="h-12 w-full rounded-xl bg-blue-600 text-sm font-semibold text-white transition-colors hover:bg-blue-700 disabled:opacity-40 cursor-pointer"
              >
                Add to Scene
              </button>
            </div>
          </motion.form>
        </div>
      )}
    </AnimatePresence>
  );
}
