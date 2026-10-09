import type { UserRole } from "@prisma/client";
import type { Logger } from "./lib/logger";

declare global {
  namespace Express {
    interface Request {
      id: string;
      log: Logger;
      auth?: { userId: string; orgId: string; role: UserRole; sessionId: string };
    }
  }
}
export {};
