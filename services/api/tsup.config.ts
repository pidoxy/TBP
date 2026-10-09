import { defineConfig } from "tsup";

export default defineConfig({
  entry: ["src/index.ts"], format: ["cjs"], target: "node22", platform: "node", sourcemap: true, clean: true,
  // Workspace TS packages are bundled; npm deps (incl. zod, @prisma/client) stay external and are installed in the image.
  noExternal: ["@aidcare/contracts"], external: ["@prisma/client"],
});
