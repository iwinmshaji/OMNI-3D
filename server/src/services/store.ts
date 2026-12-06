import fs from 'node:fs/promises';
import path from 'node:path';
import { getStore } from '@netlify/blobs';
import { env, isNetlify, TTL_MS } from '../config/env.js';

/** Lightweight temporary key/value store. Every record expires after TEMP_TTL_HOURS. */
export interface TempStore {
  get<T>(key: string): Promise<T | null>;
  set<T>(key: string, value: T): Promise<void>;
  del(key: string): Promise<void>;
  /** Deletes expired records; returns how many were removed. */
  sweep(): Promise<number>;
}

type Envelope<T> = { expiresAt: number; value: T };
const wrap = <T>(value: T): Envelope<T> => ({ expiresAt: Date.now() + TTL_MS, value });

class FileStore implements TempStore {
  constructor(private dir: string) {}
  private file(key: string) {
    // keys are internal (prefix:randomId) — still sanitise so they can never escape the dir
    return path.join(this.dir, key.replace(/[^a-zA-Z0-9_-]/g, '_') + '.json');
  }
  async get<T>(key: string) {
    try {
      const env = JSON.parse(await fs.readFile(this.file(key), 'utf8')) as Envelope<T>;
      if (env.expiresAt < Date.now()) { await this.del(key); return null; }
      return env.value;
    } catch { return null; }
  }
  async set<T>(key: string, value: T) {
    await fs.mkdir(this.dir, { recursive: true });
    await fs.writeFile(this.file(key), JSON.stringify(wrap(value)));
  }
  async del(key: string) { await fs.rm(this.file(key), { force: true }); }
  async sweep() {
    let n = 0;
    const files = await fs.readdir(this.dir).catch(() => [] as string[]);
    for (const f of files) {
      const p = path.join(this.dir, f);
      try {
        const e = JSON.parse(await fs.readFile(p, 'utf8')) as Envelope<unknown>;
        if (e.expiresAt < Date.now()) { await fs.rm(p, { force: true }); n++; }
      } catch { /* ignore unreadable files */ }
    }
    return n;
  }
}

class NetlifyBlobStore implements TempStore {
  private store() { return getStore('omni3d-temp'); }
  async get<T>(key: string) {
    const e = (await this.store().get(key, { type: 'json' })) as Envelope<T> | null;
    if (!e) return null;
    if (e.expiresAt < Date.now()) { await this.del(key); return null; }
    return e.value;
  }
  async set<T>(key: string, value: T) { await this.store().setJSON(key, wrap(value)); }
  async del(key: string) { await this.store().delete(key); }
  async sweep() {
    let n = 0;
    const { blobs } = await this.store().list();
    for (const b of blobs) if ((await this.get(b.key)) === null) n++;
    return n;
  }
}

export const store: TempStore = isNetlify ? new NetlifyBlobStore() : new FileStore(path.resolve(env.TEMP_DIR));
