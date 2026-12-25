import { SceneAsset, SceneProject } from '@/types/scene';

const DB_NAME = 'shapebox-db';
const DB_VERSION = 3;
const PROJECTS_STORE = 'projects';
const ASSETS_STORE = 'assets';
const AI_MEMORY_STORE = 'ai_memory';

export interface AiMemoryTask {
  userMessage: string;
  finalReply: string;
  affectedObjectIds: string[];
  timestamp: number;
}

export const MAX_AI_MEMORY_TASKS = 6;

export const MAX_GLB_BYTES = 50 * 1024 * 1024; // 50 MB
export const GLB_WARN_BYTES = 15 * 1024 * 1024; // 15 MB warning threshold
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_SVG_BYTES = 2 * 1024 * 1024; // 2 MB
export const MAX_HDR_BYTES = 20 * 1024 * 1024; // 20 MB

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !window.indexedDB) {
      reject(new Error('IndexedDB is not available in this browser.'));
      return;
    }

    const request = window.indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(PROJECTS_STORE)) {
        const store = db.createObjectStore(PROJECTS_STORE, { keyPath: 'id' });
        store.createIndex('updatedAt', 'updatedAt', { unique: false });
      }
      if (!db.objectStoreNames.contains(ASSETS_STORE)) {
        const assets = db.createObjectStore(ASSETS_STORE, { keyPath: 'id' });
        assets.createIndex('projectId', 'projectId', { unique: false });
      }
      if (!db.objectStoreNames.contains(AI_MEMORY_STORE)) {
        db.createObjectStore(AI_MEMORY_STORE, { keyPath: 'projectId' });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error('Could not open local storage database.'));
  });
}

export async function listProjects(): Promise<SceneProject[]> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(PROJECTS_STORE, 'readonly');
    const store = tx.objectStore(PROJECTS_STORE);
    const request = store.getAll();

    request.onsuccess = () => {
      const items = (request.result as SceneProject[]) ?? [];
      items.sort((a, b) => b.updatedAt - a.updatedAt);
      resolve(items);
    };
    request.onerror = () =>
      reject(request.error ?? new Error('Could not load saved projects.'));
    tx.oncomplete = () => db.close();
  });
}

export async function getProject(id: string): Promise<SceneProject | null> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(PROJECTS_STORE, 'readonly');
    const store = tx.objectStore(PROJECTS_STORE);
    const request = store.get(id);

    request.onsuccess = () => {
      resolve((request.result as SceneProject | undefined) ?? null);
    };
    request.onerror = () =>
      reject(request.error ?? new Error('Could not load project.'));
    tx.oncomplete = () => db.close();
  });
}

export async function saveProject(project: SceneProject): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(PROJECTS_STORE, 'readwrite');
    const store = tx.objectStore(PROJECTS_STORE);
    const request = store.put(project);

    request.onerror = () =>
      reject(request.error ?? new Error('Could not save project.'));
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('Failed to commit save transaction.'));
    };
  });
}

export async function deleteProject(id: string): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction([PROJECTS_STORE, ASSETS_STORE, AI_MEMORY_STORE], 'readwrite');
    tx.objectStore(PROJECTS_STORE).delete(id);
    tx.objectStore(AI_MEMORY_STORE).delete(id);

    // Clean up any binary assets owned by this project
    const assetStore = tx.objectStore(ASSETS_STORE);
    const index = assetStore.index('projectId');
    const keyReq = index.getAllKeys(id);
    keyReq.onsuccess = () => {
      const keys = keyReq.result ?? [];
      for (const key of keys) {
        assetStore.delete(key);
      }
    };

    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('Failed to delete project.'));
    };
  });
}

export async function countProjects(): Promise<number> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(PROJECTS_STORE, 'readonly');
    const store = tx.objectStore(PROJECTS_STORE);
    const request = store.count();

    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error('Could not count projects.'));
    tx.oncomplete = () => db.close();
  });
}

export async function saveAsset(asset: SceneAsset): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(ASSETS_STORE, 'readwrite');
    tx.objectStore(ASSETS_STORE).put(asset);

    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('Could not save imported asset in storage.'));
    };
  });
}

export async function getAsset(id: string): Promise<SceneAsset | null> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(ASSETS_STORE, 'readonly');
    const request = tx.objectStore(ASSETS_STORE).get(id);

    request.onsuccess = () => {
      resolve((request.result as SceneAsset | undefined) ?? null);
    };
    request.onerror = () =>
      reject(request.error ?? new Error('Could not load imported asset.'));
    tx.oncomplete = () => db.close();
  });
}

export async function getAssetsForProject(projectId: string): Promise<SceneAsset[]> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(ASSETS_STORE, 'readonly');
    const index = tx.objectStore(ASSETS_STORE).index('projectId');
    const request = index.getAll(projectId);

    request.onsuccess = () => {
      resolve((request.result as SceneAsset[]) ?? []);
    };
    request.onerror = () =>
      reject(request.error ?? new Error('Could not load project assets.'));
    tx.oncomplete = () => db.close();
  });
}

export async function getAiMemory(projectId: string): Promise<AiMemoryTask[]> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(AI_MEMORY_STORE, 'readonly');
    const request = tx.objectStore(AI_MEMORY_STORE).get(projectId);

    request.onsuccess = () => {
      const record = request.result as { projectId: string; tasks?: AiMemoryTask[] } | undefined;
      const tasks = Array.isArray(record?.tasks) ? record.tasks : [];
      resolve(tasks.slice(-MAX_AI_MEMORY_TASKS));
    };
    request.onerror = () =>
      reject(request.error ?? new Error('Could not load AI chat memory.'));
    tx.oncomplete = () => db.close();
  });
}

export async function saveAiMemoryTask(
  projectId: string,
  task: AiMemoryTask,
): Promise<AiMemoryTask[]> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(AI_MEMORY_STORE, 'readwrite');
    const store = tx.objectStore(AI_MEMORY_STORE);
    const getReq = store.get(projectId);
    let nextTasks: AiMemoryTask[] = [];

    getReq.onsuccess = () => {
      const existing = getReq.result as { projectId: string; tasks?: AiMemoryTask[] } | undefined;
      const prev = Array.isArray(existing?.tasks) ? existing.tasks : [];
      const sanitized: AiMemoryTask = {
        userMessage: task.userMessage.trim(),
        finalReply: task.finalReply.trim().slice(0, 800),
        affectedObjectIds: Array.from(new Set(task.affectedObjectIds.filter(Boolean))),
        timestamp: task.timestamp,
      };
      nextTasks = [...prev, sanitized].slice(-MAX_AI_MEMORY_TASKS);
      store.put({ projectId, tasks: nextTasks });
    };

    getReq.onerror = () =>
      reject(getReq.error ?? new Error('Could not read AI chat memory.'));
    tx.oncomplete = () => {
      db.close();
      resolve(nextTasks);
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('Could not save AI chat memory.'));
    };
  });
}
