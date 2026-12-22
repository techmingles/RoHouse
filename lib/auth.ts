import NextAuth, { CredentialsSignin } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { verifyPassword } from "@/lib/password";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

/**
 * Admin authentication (Auth.js v5 / NextAuth beta).
 *
 * - Credentials provider only; the admin console is separate from guest flows.
 * - Passwords are verified against the scrypt hashes in `users.password_hash`
 *   (`lib/password.ts` - the repo's Argon2-style memory-hard hasher).
 * - JWT sessions carry `userId` + `role` (no DB session table needed).
 * - Only ADMIN and MANAGER roles may sign in; OWNER/GUEST accounts are
 *   rejected with a dedicated error code (see `dev/04-api-spec.md`).
 */

export const ADMIN_ROLES = ["ADMIN", "MANAGER"] as const;
export type AdminRole = (typeof ADMIN_ROLES)[number];

export function isAdminRole(role: unknown): role is AdminRole {
  return typeof role === "string" && (ADMIN_ROLES as readonly string[]).includes(role);
}

/** Error codes surfaced in the `?code=` query param and `signIn()` response. */
export class InvalidCredentialsError extends CredentialsSignin {
  override code = "invalid_credentials";
}

export class NotAuthorisedError extends CredentialsSignin {
  override code = "not_authorised";
}

export class AuthRateLimitedError extends CredentialsSignin {
  override code = "rate_limited";
}

const credentialsSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email()),
  password: z.string().min(1).max(200),
});

/** 10 sign-in attempts per IP per 10 minutes (in-memory; see lib/rate-limit.ts). */
const AUTH_RATE_LIMIT = { limit: 10, windowMs: 10 * 60_000 };

export const { handlers, auth, signIn, signOut } = NextAuth({
  trustHost: true,
  session: { strategy: "jwt", maxAge: 8 * 60 * 60 },
  pages: { signIn: "/admin/login" },
  providers: [
    Credentials({
      name: "Admin sign in",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials, request) {
        const limit = checkRateLimit(`auth:${getClientIp(request)}`, AUTH_RATE_LIMIT);
        if (!limit.allowed) throw new AuthRateLimitedError();

        const parsed = credentialsSchema.safeParse(credentials);
        if (!parsed.success) throw new InvalidCredentialsError();
        const { email, password } = parsed.data;

        const user = await prisma.user.findUnique({
          where: { email },
          select: {
            id: true,
            name: true,
            email: true,
            role: true,
            avatarUrl: true,
            passwordHash: true,
          },
        });

        if (!user?.passwordHash || !verifyPassword(password, user.passwordHash)) {
          throw new InvalidCredentialsError();
        }
        if (!isAdminRole(user.role)) throw new NotAuthorisedError();

        return {
          id: user.id,
          name: user.name,
          email: user.email,
          image: user.avatarUrl,
          role: user.role,
        };
      },
    }),
  ],
  callbacks: {
    jwt({ token, user }) {
      if (user) {
        token.userId = user.id ?? token.sub;
        token.role = user.role;
      }
      return token;
    },
    session({ session, token }) {
      if (session.user) {
        session.user.id = token.userId ?? token.sub ?? "";
        if (token.role) session.user.role = token.role;
      }
      return session;
    },
  },
});
