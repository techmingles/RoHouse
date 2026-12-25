import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";

const requireRoleMock = vi.hoisted(() => vi.fn());
const listAssistantConversationsMock = vi.hoisted(() => vi.fn());

vi.mock("@/lib/auth-guard", () => ({
  requireRole: requireRoleMock,
}));

vi.mock("@/lib/ai/conversation", () => ({
  listAssistantConversations: listAssistantConversationsMock,
}));

import { GET } from "@/app/api/admin/assistant/conversations/route";

function request(url: string) {
  return new NextRequest(url);
}

describe("GET /api/admin/assistant/conversations", () => {
  beforeEach(() => {
    requireRoleMock.mockReset();
    listAssistantConversationsMock.mockReset();
  });

  it("requires the ADMIN role and passes through a 401 response", async () => {
    requireRoleMock.mockResolvedValue({
      ok: false,
      response: NextResponse.json(
        { error: { code: "UNAUTHORIZED", message: "Sign in required." } },
        { status: 401 },
      ),
    });

    const response = await GET(
      request("http://localhost/api/admin/assistant/conversations"),
    );

    expect(requireRoleMock).toHaveBeenCalledWith(["ADMIN"]);
    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toMatchObject({
      error: { code: "UNAUTHORIZED" },
    });
    expect(listAssistantConversationsMock).not.toHaveBeenCalled();
  });

  it("passes through a 403 response for non-admin roles", async () => {
    requireRoleMock.mockResolvedValue({
      ok: false,
      response: NextResponse.json(
        { error: { code: "FORBIDDEN", message: "You do not have access." } },
        { status: 403 },
      ),
    });

    const response = await GET(
      request("http://localhost/api/admin/assistant/conversations"),
    );

    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toMatchObject({
      error: { code: "FORBIDDEN" },
    });
    expect(listAssistantConversationsMock).not.toHaveBeenCalled();
  });

  it("returns redacted conversations for ADMIN with parsed query params", async () => {
    requireRoleMock.mockResolvedValue({
      ok: true,
      user: { id: "admin-1", name: "Admin", email: "admin@example.com", role: "ADMIN" },
    });
    const payload = {
      data: [
        {
          id: "conv-1",
          channel: "WEB",
          guestLabel: "Guest session",
          userEmail: null,
          messageCount: 2,
          createdAt: "2027-01-01T06:00:00.000Z",
          updatedAt: "2027-01-01T06:01:00.000Z",
          messages: [
            {
              id: "m-1",
              role: "user",
              content: "Check RH-7F3K9Q",
              toolName: null,
              toolArgs: null,
              createdAt: "2027-01-01T06:00:00.000Z",
            },
          ],
        },
      ],
      meta: { total: 1, limit: 10, q: "goa" },
    };
    listAssistantConversationsMock.mockResolvedValue(payload);

    const response = await GET(
      request("http://localhost/api/admin/assistant/conversations?q=goa&limit=10"),
    );

    expect(listAssistantConversationsMock).toHaveBeenCalledWith({
      q: "goa",
      limit: 10,
    });
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    await expect(response.json()).resolves.toEqual(payload);
  });

  it.each(["abc", "10.5", "-5", ""])(
    "drops a non-integer limit (%j) and defaults q to an empty string",
    async (rawLimit) => {
      requireRoleMock.mockResolvedValue({
        ok: true,
        user: {
          id: "admin-1",
          name: "Admin",
          email: "admin@example.com",
          role: "ADMIN",
        },
      });
      listAssistantConversationsMock.mockResolvedValue({
        data: [],
        meta: { total: 0, limit: 20, q: "" },
      });

      const response = await GET(
        request(
          `http://localhost/api/admin/assistant/conversations?limit=${encodeURIComponent(rawLimit)}`,
        ),
      );

      expect(response.status).toBe(200);
      expect(listAssistantConversationsMock).toHaveBeenCalledWith({
        q: "",
        limit: undefined,
      });
    },
  );

  it("returns 500 INTERNAL when the query fails", async () => {
    requireRoleMock.mockResolvedValue({
      ok: true,
      user: { id: "admin-1", name: "Admin", email: "admin@example.com", role: "ADMIN" },
    });
    listAssistantConversationsMock.mockRejectedValue(new Error("db down"));
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});

    const response = await GET(
      request("http://localhost/api/admin/assistant/conversations?limit=5"),
    );

    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toMatchObject({
      error: { code: "INTERNAL" },
    });
    expect(listAssistantConversationsMock).toHaveBeenCalledWith({ q: "", limit: 5 });
    expect(consoleError).toHaveBeenCalled();
    consoleError.mockRestore();
  });
});
