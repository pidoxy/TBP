import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Config } from "../config";

export interface Storage {
  put(key: string, data: Buffer): Promise<void>;
  get(key: string): Promise<Buffer>;
  delete(key: string): Promise<void>;
}

export function makeStorage(cfg: Config): Storage {
  if (cfg.STORAGE_DRIVER === "memory") {
    const m = new Map<string, Buffer>();
    return {
      async put(k, d) { m.set(k, d); },
      async get(k) { const v = m.get(k); if (!v) throw new Error("not found"); return v; },
      async delete(k) { m.delete(k); },
    };
  }
  const root = path.resolve(cfg.STORAGE_DIR);
  const resolve = (key: string) => {
    const p = path.resolve(root, key);
    if (!p.startsWith(root + path.sep)) throw new Error("invalid storage key"); // no path traversal
    return p;
  };
  return {
    async put(k, d) { const p = resolve(k); await mkdir(path.dirname(p), { recursive: true }); await writeFile(p, d); },
    async get(k) { return readFile(resolve(k)); },
    async delete(k) { await rm(resolve(k), { force: true }); },
  };
}
