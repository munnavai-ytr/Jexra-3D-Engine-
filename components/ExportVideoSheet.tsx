'use client';

import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AlertCircle, CheckCircle2, Film, Loader2, X } from 'lucide-react';
import { VideoAspect, VideoExportProgress } from '@/types/animation';
import {
  EXPORT_FPS,
  checkMp4ExportSupport,
  exportSceneToMp4,
  getExportDimensions,
} from '@/lib/video-export';

interface ExportVideoSheetProps {
  open: boolean;
  duration: number;
  projectName: string;
  onClose: () => void;
  onPrepareExport: (width: number, height: number) => void;
  onRenderFrame: (
    timeSeconds: number,
    width: number,
    height: number,
  ) => HTMLCanvasElement | null;
  onFinishExport: () => void;
}

export function ExportVideoSheet({
  open,
  duration,
  projectName,
  onClose,
  onPrepareExport,
  onRenderFrame,
  onFinishExport,
}: ExportVideoSheetProps) {
  const [aspect, setAspect] = useState<VideoAspect>('16:9');
  const [supportChecked, setSupportChecked] = useState(false);
  const [supported, setSupported] = useState(true);
  const [supportReason, setSupportReason] = useState<string | null>(null);

  const [exporting, setExporting] = useState(false);
  const [progress, setProgress] = useState<VideoExportProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;

    async function probe() {
      const res = await checkMp4ExportSupport(aspect);
      if (cancelled) return;
      setSupported(res.supported);
      setSupportReason(res.reason ?? null);
      setSupportChecked(true);
    }

    void probe();

    return () => {
      cancelled = true;
    };
  }, [open, aspect]);

  const handleSelectAspect = (nextAspect: VideoAspect) => {
    if (nextAspect === aspect) return;
    setAspect(nextAspect);
    setSupportChecked(false);
    setError(null);
    setDone(false);
  };

  const handleClose = () => {
    if (exporting) {
      abortRef.current?.abort();
      return;
    }
    setError(null);
    setDone(false);
    onClose();
  };

  const handleCancelExport = () => {
    abortRef.current?.abort();
  };

  const handleStartExport = async () => {
    if (exporting) return;
    setError(null);
    setDone(false);
    setExporting(true);

    const controller = new AbortController();
    abortRef.current = controller;

    const dims = getExportDimensions(aspect);
    const safeName =
      projectName.replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '') ||
      'shapebox-video';

    try {
      onPrepareExport(dims.width, dims.height);

      await exportSceneToMp4({
        aspect,
        duration,
        fps: EXPORT_FPS,
        fileName: `${safeName}-${aspect.replace(':', 'x')}.mp4`,
        signal: controller.signal,
        renderFrame: (timeSeconds, width, height) => {
          const canvas = onRenderFrame(timeSeconds, width, height);
          if (!canvas) throw new Error('3D canvas is not ready for video export.');
          return canvas;
        },
        onProgress: (p) => setProgress(p),
        onCleanup: () => {
          onFinishExport();
        },
      });

      setDone(true);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setError('Export cancelled.');
      } else {
        setError(
          err instanceof Error
            ? err.message
            : 'Could not export MP4 video in this browser.',
        );
      }
    } finally {
      abortRef.current = null;
      setExporting(false);
    }
  };

  const totalFrames = Math.max(1, Math.round(duration * EXPORT_FPS));
  const dims = getExportDimensions(aspect);

  return (
    <AnimatePresence>
      {open && (
        <div className="pointer-events-auto fixed inset-0 z-50 flex flex-col justify-end sm:items-center sm:justify-center sm:p-4">
          <motion.div
            key="video-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={handleClose}
            className="absolute inset-0 bg-slate-900/30"
          />

          <motion.section
            key="video-modal"
            initial={{ y: '100%', opacity: 0.9 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: '100%', opacity: 0.9 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            aria-label="Export MP4 video"
            className="relative max-h-[90%] w-full max-w-md overflow-y-auto rounded-t-3xl border border-slate-200 bg-white p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl shadow-slate-900/15 sm:rounded-3xl"
          >
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Film className="h-5 w-5 text-blue-600" />
                <h2 className="text-base font-semibold text-slate-900">
                  Export MP4 Video
                </h2>
              </div>
              <button
                type="button"
                disabled={exporting}
                onClick={handleClose}
                aria-label="Close export video dialog"
                className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-35 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Aspect ratio selector */}
            <div className="grid grid-cols-2 gap-2.5">
              {(['16:9', '9:16'] as VideoAspect[]).map((option) => {
                const selected = aspect === option;
                return (
                  <button
                    key={option}
                    type="button"
                    disabled={exporting}
                    onClick={() => handleSelectAspect(option)}
                    className={`flex min-h-[76px] flex-col items-center justify-center gap-1 rounded-2xl border px-3 py-3 transition-colors disabled:opacity-50 cursor-pointer ${
                      selected
                        ? 'border-blue-600 bg-blue-50 text-blue-700 ring-1 ring-inset ring-blue-200'
                        : 'border-slate-200 bg-slate-50 text-slate-800 hover:bg-slate-100'
                    }`}
                  >
                    <span className="text-sm font-semibold">{option}</span>
                    <span className="text-xs text-slate-500 tabular-nums">
                      {option === '16:9' ? '1280 × 720' : '720 × 1280'}
                    </span>
                  </button>
                );
              })}
            </div>

            <p className="mt-3 text-xs text-slate-500 tabular-nums">
              {dims.width}×{dims.height} · 720p · {EXPORT_FPS} fps · {duration}s (
              {totalFrames} frames). Rendered frame by frame without grid or gizmos.
            </p>

            {/* Support check message */}
            {supportChecked && !supported && (
              <div className="mt-4 flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50 p-3.5 text-sm text-amber-900">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                <p>{supportReason ?? 'This browser cannot encode MP4 video.'}</p>
              </div>
            )}

            {/* Progress state */}
            {exporting && progress && (
              <div className="mt-4 space-y-2 rounded-2xl border border-blue-100 bg-blue-50/70 p-3.5">
                <div className="flex items-center justify-between text-xs font-semibold text-blue-900 tabular-nums">
                  <span className="inline-flex items-center gap-1.5">
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-600" />
                    {progress.phase === 'finalizing'
                      ? 'Saving MP4 file…'
                      : `Rendering frame ${progress.frame} of ${progress.totalFrames}`}
                  </span>
                  <span>{progress.percent}%</span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-blue-100">
                  <div
                    className="h-full rounded-full bg-blue-600 transition-[width] duration-150"
                    style={{ width: `${progress.percent}%` }}
                  />
                </div>
              </div>
            )}

            {error && !exporting && (
              <div className="mt-4 flex items-start gap-2.5 rounded-2xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-700">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <p>{error}</p>
              </div>
            )}

            {done && !exporting && (
              <div className="mt-4 flex items-center gap-2 rounded-2xl border border-blue-200 bg-blue-50 p-3.5 text-sm font-medium text-blue-800">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-blue-600" />
                <span>MP4 exported and downloaded.</span>
              </div>
            )}

            <div className="mt-5 flex items-center gap-2.5">
              {exporting ? (
                <button
                  type="button"
                  onClick={handleCancelExport}
                  className="h-12 w-full rounded-xl border border-red-200 bg-red-50 text-sm font-semibold text-red-700 hover:bg-red-100 cursor-pointer"
                >
                  Cancel Export
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={handleClose}
                    className="h-12 flex-1 rounded-xl border border-slate-200 bg-white text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    Close
                  </button>
                  <button
                    type="button"
                    disabled={!supportChecked || !supported}
                    onClick={handleStartExport}
                    className="inline-flex h-12 flex-[1.6] items-center justify-center gap-2 rounded-xl bg-blue-600 text-sm font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
                  >
                    {!supportChecked ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span>Checking…</span>
                      </>
                    ) : (
                      <span>Export MP4</span>
                    )}
                  </button>
                </>
              )}
            </div>
          </motion.section>
        </div>
      )}
    </AnimatePresence>
  );
}
