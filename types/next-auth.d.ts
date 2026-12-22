import type { DefaultSession } from "next-auth";
import type { UserRole } from "@/lib/generated/prisma/enums";

/**
 * Auth.js v5 module augmentation: JWT carries `userId` + `role`, and the
 * session exposes them to server components / route handlers.
 */
declare module "next-auth" {
  interface Session {
    user: {
      id: string;
      role: UserRole;
    } & DefaultSession["user"];
  }

  interface User {
    role?: UserRole;
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    userId?: string;
    role?: UserRole;
  }
}

// The callback's `token` parameter is typed from @auth/core/jwt; augmenting
// both keeps `next-auth/jwt` and callback typings in sync.
declare module "@auth/core/jwt" {
  interface JWT {
    userId?: string;
    role?: UserRole;
  }
}
