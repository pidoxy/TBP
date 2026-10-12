import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Brimble only accepts a Dockerfile at the repo root, so Dockerfile.api is a copy of services/api/Dockerfile (apart from its first
// two comment lines). If this fails: copy the changes across.
describe("API Dockerfile copies", () => {
  it("the root Dockerfile.api matches services/api/Dockerfile", () => {
    const root = path.resolve(__dirname, "../../..");
    const body = (f: string) => readFileSync(path.join(root, f), "utf8").split("\n").filter((l) => !l.startsWith("#")).join("\n");
    expect(body("Dockerfile.api")).toBe(body("services/api/Dockerfile"));
  });
});
