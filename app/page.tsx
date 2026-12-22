'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Box, ChevronRight, Plus, Trash2 } from 'lucide-react';
import { SceneProject } from '@/types/scene';
import { countProjects, deleteProject, listProjects, saveProject } from '@/lib/db';
import { createId, formatRelativeTime } from '@/lib/scene-helpers';
import { TopNav } from '@/components/TopNav';

export default function HomePage() {
  const router = useRouter();
  const [projects, setProjects] = useState<SceneProject[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<SceneProject | null>(null);

  useEffect(() => {
    let cancelled = false;
    listProjects()
      .then((items) => {
        if (cancelled) return;
        setProjects(items);
        setError(null);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(
          err instanceof Error
            ? err.message
            : 'Could not read saved projects from browser storage.',
        );
      })
      .finally(() => {
        if (cancelled) return;
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleNewProject = useCallback(async () => {
    if (creating) return;
    setCreating(true);
    try {
      const existingCount = await countProjects().catch(() => projects.length);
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
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not create a new project.',
      );
      setCreating(false);
    }
  }, [creating, projects.length, router]);

  const handleConfirmDelete = useCallback(async () => {
    if (!pendingDelete) return;
    const id = pendingDelete.id;
    setPendingDelete(null);
    try {
      await deleteProject(id);
      setProjects((prev) => prev.filter((item) => item.id !== id));
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not delete project.',
      );
    }
  }, [pendingDelete]);

  return (
    <div className="min-h-dvh bg-white text-slate-900">
      <TopNav onNewProject={handleNewProject} creating={creating} />

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-12">
        {/* Hero section */}
        <section className="flex flex-col gap-6 border-b border-slate-200 pb-8 sm:flex-row sm:items-end sm:justify-between sm:pb-10">
          <div className="max-w-xl">
            <h1 className="text-[clamp(2rem,4vw,3rem)] font-bold leading-tight tracking-tight text-slate-900 text-balance">
              Build simple 3D scenes by touch.
            </h1>
            <p className="mt-3 text-base leading-relaxed text-slate-600">
              Add shapes, move them around a grid, pick colors, and save everything right in your browser.
            </p>
          </div>

          <button
            type="button"
            onClick={handleNewProject}
            disabled={creating}
            className="inline-flex h-14 items-center justify-center gap-2.5 rounded-2xl bg-blue-600 px-7 text-base font-semibold text-white whitespace-nowrap shrink-0 shadow-sm shadow-blue-600/20 transition-colors hover:bg-blue-700 active:scale-[0.98] disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 cursor-pointer"
          >
            <Plus className="h-5 w-5" />
            <span>{creating ? 'Creating…' : 'New Project'}</span>
          </button>
        </section>

        {/* Saved projects list */}
        <section className="pt-8 sm:pt-10" aria-labelledby="saved-heading">
          <div className="mb-5 flex items-baseline justify-between gap-4">
            <h2 id="saved-heading" className="text-lg font-semibold text-slate-900">
              Saved Projects
            </h2>
            {!loading && (
              <span className="text-sm text-slate-500 tabular-nums">
                {projects.length} {projects.length === 1 ? 'project' : 'projects'}
              </span>
            )}
          </div>

          {error && (
            <div className="mb-6 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              {error}
            </div>
          )}

          {loading ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {[0, 1, 2].map((i) => (
                <div
                  key={i}
                  className="h-60 rounded-2xl border border-slate-200 bg-slate-50"
                />
              ))}
            </div>
          ) : projects.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-slate-300 bg-slate-50 px-6 py-16 text-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-50 text-blue-600">
                <Box className="h-7 w-7" />
              </div>
              <h3 className="mt-4 text-base font-semibold text-slate-900">
                No saved projects yet
              </h3>
              <p className="mt-1.5 max-w-xs text-sm text-slate-600">
                Create your first project to start arranging cubes, spheres, cylinders, cones, and planes.
              </p>
              <button
                type="button"
                onClick={handleNewProject}
                disabled={creating}
                className="mt-6 inline-flex h-12 items-center gap-2 rounded-xl bg-blue-600 px-5 text-sm font-semibold text-white transition-colors hover:bg-blue-700 cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                <span>New Project</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {projects.map((project) => (
                <article
                  key={project.id}
                  className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white transition-colors hover:border-blue-300"
                >
                  <Link
                    href={`/studio/${project.id}`}
                    className="flex flex-1 flex-col focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue-600"
                  >
                    <div className="relative aspect-[16/10] w-full overflow-hidden border-b border-slate-100 bg-[#f4f6f9]">
                      {project.thumbnail ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={project.thumbnail}
                          alt={`Preview of ${project.name}`}
                          className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center">
                          <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-slate-200 bg-white text-slate-400">
                            <Box className="h-6 w-6" />
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-3 px-4 pt-4 pb-3">
                      <div className="min-w-0">
                        <h3 className="truncate text-base font-semibold text-slate-900">
                          {project.name}
                        </h3>
                        <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
                          {project.objects.length}{' '}
                          {project.objects.length === 1 ? 'object' : 'objects'}
                          <span className="mx-1.5" aria-hidden="true">
                            ·
                          </span>
                          {formatRelativeTime(project.updatedAt)}
                        </p>
                      </div>
                      <ChevronRight className="h-5 w-5 shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-blue-600" />
                    </div>
                  </Link>

                  <div className="flex items-center justify-between border-t border-slate-100 px-3 py-2">
                    <Link
                      href={`/studio/${project.id}`}
                      className="inline-flex h-10 items-center rounded-lg px-2 text-xs font-semibold text-blue-600 hover:bg-blue-50"
                    >
                      Open Studio
                    </Link>
                    <button
                      type="button"
                      onClick={() => setPendingDelete(project)}
                      aria-label={`Delete ${project.name}`}
                      className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600 cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </main>

      {/* Inline Delete Confirmation Dialog */}
      {pendingDelete && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/35 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-dialog-title"
        >
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <h2
              id="delete-dialog-title"
              className="text-base font-semibold text-slate-900"
            >
              Delete “{pendingDelete.name}”?
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              This removes the project permanently from this browser.
            </p>
            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setPendingDelete(null)}
                className="h-11 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="h-11 rounded-xl bg-red-600 px-4 text-sm font-semibold text-white hover:bg-red-700 cursor-pointer"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
