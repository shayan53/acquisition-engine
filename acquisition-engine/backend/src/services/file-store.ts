import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

type StoreShape = {
  searchJobs: Array<Record<string, unknown>>;
  leads: Array<Record<string, unknown>>;
  searchRuns: Array<Record<string, unknown>>;
};

const dataDir = path.resolve(process.cwd(), 'data');
const storePath = path.join(dataDir, 'store.json');

const emptyStore: StoreShape = {
  searchJobs: [],
  leads: [],
  searchRuns: [],
};

async function ensureStore() {
  await mkdir(dataDir, { recursive: true });
  try {
    await readFile(storePath, 'utf8');
  } catch {
    await writeFile(storePath, JSON.stringify(emptyStore, null, 2), 'utf8');
  }
}

export async function readStore(): Promise<StoreShape> {
  await ensureStore();
  const raw = await readFile(storePath, 'utf8');
  try {
    return JSON.parse(raw) as StoreShape;
  } catch {
    return emptyStore;
  }
}

export async function writeStore(store: StoreShape) {
  await ensureStore();
  await writeFile(storePath, JSON.stringify(store, null, 2), 'utf8');
}
