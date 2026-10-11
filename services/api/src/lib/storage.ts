import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import type { Config } from "../config";

export interface Storage {
  put(key: string, data: Buffer): Promise<void>;
  get(key: string): Promise<Buffer>;
  delete(key: string): Promise<void>;
}

const safeKey = (k: string) => { if (!k || k.startsWith("/") || k.split("/").some((p) => p === ".." || p === "." ) || k.includes("\\")) throw new Error("invalid storage key"); return k; };

/** S3-compatible object storage (AWS S3, Cloudflare R2, MinIO). Objects are private; the API is the only reader. */
export function makeS3Storage(cfg: Pick<Config, "STORAGE_BUCKET" | "STORAGE_ENDPOINT" | "STORAGE_REGION" | "STORAGE_KEY_ID" | "STORAGE_SECRET" | "STORAGE_FORCE_PATH_STYLE">, client?: Pick<S3Client, "send">): Storage {
  const Bucket = cfg.STORAGE_BUCKET!;
  const c = client ?? new S3Client({ region: cfg.STORAGE_REGION, endpoint: cfg.STORAGE_ENDPOINT, forcePathStyle: cfg.STORAGE_FORCE_PATH_STYLE, credentials: { accessKeyId: cfg.STORAGE_KEY_ID!, secretAccessKey: cfg.STORAGE_SECRET! },
    // S3-compatible stores (Google Cloud Storage, R2) reject the newer default CRC32 checksum headers: send checksums only when required.
    requestChecksumCalculation: "WHEN_REQUIRED", responseChecksumValidation: "WHEN_REQUIRED" });
  return {
    async put(k, d) { await c.send(new PutObjectCommand({ Bucket, Key: safeKey(k), Body: d, ServerSideEncryption: undefined })); },
    async get(k) {
      const r = await c.send(new GetObjectCommand({ Bucket, Key: safeKey(k) }));
      if (!r.Body) throw new Error("not found");
      return Buffer.from(await r.Body.transformToByteArray());
    },
    async delete(k) { await c.send(new DeleteObjectCommand({ Bucket, Key: safeKey(k) })); },
  };
}

export function makeStorage(cfg: Config): Storage {
  if (cfg.STORAGE_DRIVER === "s3") return makeS3Storage(cfg);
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
