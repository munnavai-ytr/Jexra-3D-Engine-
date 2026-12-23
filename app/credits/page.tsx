'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  CheckCircle2,
  ExternalLink,
  HardDrive,
  Image as ImageIcon,
  Sun,
  Trash2,
} from 'lucide-react';
import { SceneProject } from '@/types/scene';
import { countProjects, saveProject } from '@/lib/db';
import { createId } from '@/lib/scene-helpers';
import {
  CC0_HDRIS,
  CC0_TEXTURES,
  clearCC0Cache,
  getCC0CacheStats,
} from '@/lib/cc0-assets';
import { TopNav } from '@/components/TopNav';

const OPEN_SOURCE_LIBRARIES = [
  {
    name: 'Three.js',
    license: 'MIT License',
    purpose: '3D rendering, HDRI lighting, instancing, shadows, and GLB export.',
    url: 'https://threejs.org/',
  },
  {
    name: 'Next.js & React',
    license: 'MIT License',
    purpose: 'Application framework and UI components.',
    url: 'https://nextjs.org/',
  },
  {
    name: 'Tailwind CSS',
    license: 'MIT License',
    purpose: 'Clean responsive styling.',
    url: 'https://tailwindcss.com/',
  },
  {
    name: 'Lucide Icons',
    license: 'ISC License',
    purpose: 'Simple line icons throughout the interface.',
    url: 'https://lucide.dev/',
  },
  {
    name: 'mp4-muxer',
    license: 'MIT License',
    purpose: 'Browser-side MP4 video muxing with WebCodecs.',
    url: 'https://github.com/Vanilagy/mp4-muxer',
  },
  {
    name: 'opentype.js',
    license: 'MIT License',
    purpose: 'Extruded English 3D text geometry.',
    url: 'https://opentype.js.org/',
  },
  {
    name: '@dgreenheck/ez-tree',
    license: 'MIT License',
    purpose: 'Procedural realistic trees with bark, leaf cards, and wind sway.',
    url: 'https://github.com/dgreenheck/ez-tree',
  },
  {
    name: 'Google Draco',
    license: 'Apache 2.0',
    purpose: 'Local offline decoding for Draco-compressed GLB geometry.',
    url: 'https://github.com/google/draco',
  },
  {
    name: 'meshoptimizer',
    license: 'MIT License',
    purpose: 'Local decoding for Meshopt-compressed GLB models.',
    url: 'https://github.com/zeux/meshoptimizer',
  },
  {
    name: 'Basis Universal (KTX2)',
    license: 'Apache 2.0',
    purpose: 'Local transcoding for KTX2 GPU-compressed GLB textures.',
    url: 'https://github.com/BinomialLLC/basis_universal',
  },
] as const;

export default function CreditsPage() {
  const router = useRouter();
  const [creating, setCreating] = useState(false);
  const [cacheStats, setCacheStats] = useState<{ count: number; totalKB: number } | null>(
    null,
  );
  const [cleared, setCleared] = useState(false);

  const refreshStats = useCallback(async () => {
    const stats = await getCC0CacheStats();
    setCacheStats(stats);
  }, []);

  useEffect(() => {
    let cancelled = false;
    getCC0CacheStats().then((stats) => {
      if (!cancelled) setCacheStats(stats);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleNewProject = useCallback(async () => {
    if (creating) return;
    setCreating(true);
    try {
      const existingCount = await countProjects().catch(() => 0);
      const now = Date.now();
      const project: SceneProject = {
        id: createId('proj'),
        name: `Project ${existingCount + 1}`,
        createdAt: now,
        updatedAt: now,
        objects: [],
      };
      await saveProject(project);
      router.push(`/studio/${project.id}`);
    } catch {
      setCreating(false);
    }
  }, [creating, router]);

  const handleClearCache = useCallback(async () => {
    await clearCC0Cache();
    setCleared(true);
    await refreshStats();
    window.setTimeout(() => setCleared(false), 2400);
  }, [refreshStats]);

  const hdriList = Object.values(CC0_HDRIS);
  const textureList = Object.values(CC0_TEXTURES);

  return (
    <div className="min-h-dvh bg-white text-slate-900">
      <TopNav onNewProject={handleNewProject} creating={creating} />

      <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6 sm:py-12">
        <div className="border-b border-slate-200 pb-6">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            Asset &amp; License Credits
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600 sm:text-base">
            ShapeBox uses only free open-source libraries and CC0 1.0 Universal public-domain skies and PBR textures from Poly Haven. Assets download only when used and are cached in your browser for offline work.
          </p>
        </div>

        {/* Offline Cache Status */}
        <section className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-slate-50 px-5 py-4">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
              <HardDrive className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Offline Asset Cache</h2>
              <p className="mt-0.5 text-sm text-slate-600">
                {cacheStats === null
                  ? 'Checking browser cache…'
                  : cacheStats.count === 0
                    ? 'No skies or textures cached yet. Open a project in Studio to cache them automatically.'
                    : `${cacheStats.count} cached files (${(cacheStats.totalKB / 1024).toFixed(2)} MB) saved for offline use.`}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleClearCache}
            disabled={!cacheStats || cacheStats.count === 0}
            className="inline-flex h-11 items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-45 cursor-pointer"
          >
            {cleared ? (
              <>
                <CheckCircle2 className="h-4 w-4 text-blue-600" />
                <span>Cleared</span>
              </>
            ) : (
              <>
                <Trash2 className="h-4 w-4" />
                <span>Clear Cache</span>
              </>
            )}
          </button>
        </section>

        {/* HDRI Environments */}
        <section className="mt-10" aria-labelledby="hdri-heading">
          <div className="flex items-center gap-2.5">
            <Sun className="h-5 w-5 text-blue-600" />
            <h2 id="hdri-heading" className="text-lg font-semibold text-slate-900">
              Sky &amp; Lighting HDRIs (1K, CC0)
            </h2>
          </div>

          <div className="mt-4 divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white">
            {hdriList.map((entry) => (
              <div
                key={entry.id}
                className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900">
                    {entry.name}
                    <span className="ml-2 text-xs font-medium text-blue-600 capitalize">
                      {entry.key}
                    </span>
                  </p>
                  <p className="mt-0.5 text-xs text-slate-600">
                    By {entry.authors.join(', ')} · {entry.source} · {entry.license} · {entry.resolution} ({entry.sizeKB} KB)
                  </p>
                </div>

                <a
                  href={entry.pageUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 transition-colors hover:border-blue-300 hover:text-blue-600"
                >
                  <span>Poly Haven</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
            ))}
          </div>
        </section>

        {/* PBR Textures */}
        <section className="mt-10" aria-labelledby="textures-heading">
          <div className="flex items-center gap-2.5">
            <ImageIcon className="h-5 w-5 text-blue-600" />
            <h2 id="textures-heading" className="text-lg font-semibold text-slate-900">
              PBR Surface Textures (512–768 px, CC0)
            </h2>
          </div>

          <div className="mt-4 divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white">
            {textureList.map((entry) => (
              <div
                key={entry.id}
                className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900">
                    {entry.name}
                    <span className="ml-2 text-xs font-medium text-blue-600 capitalize">
                      {entry.key}
                    </span>
                  </p>
                  <p className="mt-0.5 text-xs text-slate-600">
                    By {entry.authors.join(', ')} · {entry.source} · {entry.license} · Color, Normal &amp; Roughness
                  </p>
                </div>

                <a
                  href={entry.pageUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 transition-colors hover:border-blue-300 hover:text-blue-600"
                >
                  <span>Poly Haven</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
            ))}
          </div>
        </section>

        {/* Open-Source Libraries */}
        <section className="mt-10 pb-6" aria-labelledby="libs-heading">
          <h2 id="libs-heading" className="text-lg font-semibold text-slate-900">
            Open-Source Libraries
          </h2>
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {OPEN_SOURCE_LIBRARIES.map((lib) => (
              <a
                key={lib.name}
                href={lib.url}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-start justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 transition-colors hover:border-blue-300"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900">{lib.name}</p>
                  <p className="mt-0.5 text-xs text-slate-600">{lib.purpose}</p>
                  <p className="mt-1.5 text-[11px] font-medium text-blue-600">{lib.license}</p>
                </div>
                <ExternalLink className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
              </a>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}
