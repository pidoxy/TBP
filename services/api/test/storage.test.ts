import { describe, expect, it } from "vitest";
import { GetObjectCommand, PutObjectCommand, DeleteObjectCommand } from "@aws-sdk/client-s3";
import { loadConfig } from "../src/config";
import { makeS3Storage } from "../src/lib/storage";

const base = { STORAGE_BUCKET: "docs", STORAGE_REGION: "auto", STORAGE_KEY_ID: "k", STORAGE_SECRET: "s", STORAGE_FORCE_PATH_STYLE: false } as const;
const env = (o: Record<string, string> = {}) => ({ NODE_ENV: "production", DATABASE_URL: "postgresql://x", SESSION_SECRET: "x".repeat(40), ENGINE_INTERNAL_KEY: "y".repeat(20), CORS_ORIGIN: "https://aidcare.pidoxy.com", ...o });

describe("S3 storage driver", () => {
  it("sends put/get/delete to the right bucket and key, and returns the bytes", async () => {
    const sent: any[] = []; const store: Record<string, Buffer> = {};
    const client = { send: async (cmd: any) => {
      sent.push(cmd);
      if (cmd instanceof PutObjectCommand) store[cmd.input.Key!] = cmd.input.Body as Buffer;
      if (cmd instanceof GetObjectCommand) return { Body: { transformToByteArray: async () => new Uint8Array(store[cmd.input.Key!]!) } };
      if (cmd instanceof DeleteObjectCommand) delete store[cmd.input.Key!];
      return {};
    } } as any;
    const s = makeS3Storage(base, client);
    await s.put("org/1/doc.pdf", Buffer.from("hello")); expect((await s.get("org/1/doc.pdf")).toString()).toBe("hello"); await s.delete("org/1/doc.pdf");
    expect(sent.map((c) => c.constructor.name)).toEqual(["PutObjectCommand", "GetObjectCommand", "DeleteObjectCommand"]); expect(sent[0].input.Bucket).toBe("docs");
  });
  it("rejects keys that could escape the prefix", async () => {
    const s = makeS3Storage(base, { send: async () => ({}) } as any);
    for (const k of ["../x", "a/../b", "/abs", "a\\b", ""]) await expect(s.put(k, Buffer.from("x"))).rejects.toThrow("invalid storage key");
  });
  it("production refuses local-disk storage and incomplete S3 settings", () => {
    expect(() => loadConfig(env({ STORAGE_DRIVER: "fs", EMAIL_DRIVER: "smtp" }) as any)).toThrow(/STORAGE_DRIVER=s3/);
    expect(() => loadConfig(env({ STORAGE_DRIVER: "s3" }) as any)).toThrow(/STORAGE_BUCKET/);
    expect(loadConfig(env({ STORAGE_DRIVER: "s3", STORAGE_BUCKET: "b", STORAGE_KEY_ID: "k", STORAGE_SECRET: "s" }) as any).STORAGE_DRIVER).toBe("s3");
    expect(loadConfig(env({ STORAGE_DRIVER: "fs", STORAGE_ALLOW_FS_IN_PROD: "true" }) as any).STORAGE_DRIVER).toBe("fs");   // explicit, visible override (e.g. a mounted volume)
  });
});
