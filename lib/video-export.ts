import { ArrayBufferTarget, Muxer } from 'mp4-muxer';
import { VideoAspect, VideoExportProgress } from '@/types/animation';

export const EXPORT_FPS = 30;

export function getExportDimensions(aspect: VideoAspect): { width: number; height: number } {
  return aspect === '9:16'
    ? { width: 720, height: 1280 }
    : { width: 1280, height: 720 };
}

const H264_CODEC_CANDIDATES = [
  'avc1.42001f', // Baseline L3.1
  'avc1.4d001f', // Main L3.1
  'avc1.4d0020', // Main L3.2
  'avc1.640028', // High L4.0
];

export interface Mp4SupportResult {
  supported: boolean;
  codec?: string;
  bitrate?: number;
  reason?: string;
}

/**
 * Checks whether the current browser supports H.264 MP4 encoding via WebCodecs.
 */
export async function checkMp4ExportSupport(
  aspect: VideoAspect,
): Promise<Mp4SupportResult> {
  if (
    typeof window === 'undefined' ||
    typeof VideoEncoder === 'undefined' ||
    typeof VideoFrame === 'undefined' ||
    typeof VideoEncoder.isConfigSupported !== 'function'
  ) {
    return {
      supported: false,
      reason:
        'This browser does not support WebCodecs MP4 video export. Please open this app in a recent version of Chrome, Edge, or Safari.',
    };
  }

  const { width, height } = getExportDimensions(aspect);
  const bitrates = [8_000_000, 5_000_000];

  for (const bitrate of bitrates) {
    for (const codec of H264_CODEC_CANDIDATES) {
      try {
        const support = await VideoEncoder.isConfigSupported({
          codec,
          width,
          height,
          bitrate,
          framerate: EXPORT_FPS,
          hardwareAcceleration: 'prefer-hardware',
        });
        if (support.supported) {
          return { supported: true, codec, bitrate };
        }
        const swSupport = await VideoEncoder.isConfigSupported({
          codec,
          width,
          height,
          bitrate,
          framerate: EXPORT_FPS,
          hardwareAcceleration: 'prefer-software',
        });
        if (swSupport.supported) {
          return { supported: true, codec, bitrate };
        }
      } catch {
        // Try next candidate
      }
    }
  }

  return {
    supported: false,
    reason:
      'Your browser or device cannot encode H.264 MP4 video at 720p. Try Chrome, Edge, or Safari on a device with hardware video encoding.',
  };
}

export interface ExportMp4Options {
  aspect: VideoAspect;
  duration: number;
  fps?: number;
  fileName: string;
  signal: AbortSignal;
  renderFrame: (timeSeconds: number, width: number, height: number) => HTMLCanvasElement;
  onProgress: (progress: VideoExportProgress) => void;
  onCleanup?: () => void;
}

function yieldToUi(): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, 0));
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.mp4') ? filename : `${filename}.mp4`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/**
 * Renders an animation frame by frame (never screen recording), encodes H.264
 * with WebCodecs VideoEncoder, muxes to MP4 using mp4-muxer, and downloads it.
 */
export async function exportSceneToMp4({
  aspect,
  duration,
  fps = EXPORT_FPS,
  fileName,
  signal,
  renderFrame,
  onProgress,
  onCleanup,
}: ExportMp4Options): Promise<void> {
  const support = await checkMp4ExportSupport(aspect);
  if (!support.supported || !support.codec) {
    throw new Error(
      support.reason ?? 'This browser cannot encode MP4 video.',
    );
  }

  const { width, height } = getExportDimensions(aspect);
  const totalFrames = Math.max(1, Math.round(duration * fps));
  const frameDurationUs = Math.round(1_000_000 / fps);

  onProgress({
    frame: 0,
    totalFrames,
    percent: 0,
    phase: 'preparing',
  });

  const target = new ArrayBufferTarget();
  const muxer = new Muxer({
    target,
    video: {
      codec: 'avc',
      width,
      height,
    },
    fastStart: 'in-memory',
  });

  let encoderError: Error | null = null;
  const encoder = new VideoEncoder({
    output: (chunk, meta) => {
      muxer.addVideoChunk(chunk, meta);
    },
    error: (err) => {
      encoderError = err instanceof Error ? err : new Error('Video encoder error.');
    },
  });

  try {
    encoder.configure({
      codec: support.codec,
      width,
      height,
      bitrate: support.bitrate ?? 8_000_000,
      framerate: fps,
      latencyMode: 'quality',
    });

    for (let i = 0; i < totalFrames; i++) {
      if (signal.aborted) {
        throw new DOMException('Export cancelled.', 'AbortError');
      }
      if (encoderError) {
        throw encoderError;
      }

      const timeSec = Math.min(duration, i / fps);
      const canvas = renderFrame(timeSec, width, height);

      const frame = new VideoFrame(canvas, {
        timestamp: i * frameDurationUs,
        duration: frameDurationUs,
      });

      const isKeyFrame = i === 0 || i % fps === 0;
      encoder.encode(frame, { keyFrame: isKeyFrame });
      frame.close();

      // Keep encode queue bounded so low-memory mobile devices never stall
      while (encoder.encodeQueueSize > 6 && !signal.aborted && !encoderError) {
        await new Promise((r) => window.setTimeout(r, 8));
      }

      onProgress({
        frame: i + 1,
        totalFrames,
        percent: Math.round(((i + 1) / totalFrames) * 95),
        phase: 'rendering',
      });

      await yieldToUi();
    }

    if (signal.aborted) {
      throw new DOMException('Export cancelled.', 'AbortError');
    }

    onProgress({
      frame: totalFrames,
      totalFrames,
      percent: 97,
      phase: 'finalizing',
    });

    await encoder.flush();
    if (encoderError) throw encoderError;

    muxer.finalize();
    const { buffer } = target;
    const blob = new Blob([buffer], { type: 'video/mp4' });
    triggerDownload(blob, fileName);

    onProgress({
      frame: totalFrames,
      totalFrames,
      percent: 100,
      phase: 'finalizing',
    });
  } finally {
    try {
      if (encoder.state !== 'closed') {
        encoder.close();
      }
    } catch {
      // Ignore already closed encoder
    }
    onCleanup?.();
  }
}
