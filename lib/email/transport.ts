import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

/**
 * Email transport: Resend when RESEND_API_KEY is configured, otherwise the
 * console adapter (logs a line without PII and writes the message to
 * `dev-mail/` for inspection). Email failures must never break a booking flow.
 */

export type SendEmailInput = {
  to: string;
  subject: string;
  html: string;
  text: string;
  /** Template name for logs/dev-mail filename. */
  template: string;
  /** Booking reference (non-PII) for logs/filenames. */
  reference?: string;
};

export type SendEmailResult = {
  delivered: boolean;
  provider: "resend" | "console";
  file?: string;
};

function resendKey(): string | null {
  const key = process.env.RESEND_API_KEY?.trim();
  if (!key || key.includes("replace")) return null;
  return key;
}

function safeFilePart(value: string): string {
  return value.replace(/[^A-Za-z0-9_-]+/g, "-").slice(0, 60);
}

async function writeDevMail(input: SendEmailInput): Promise<string | null> {
  try {
    const dir = path.join(process.cwd(), "dev-mail");
    await mkdir(dir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const filename = `${stamp}-${safeFilePart(input.template)}-${safeFilePart(
      input.reference ?? "mail",
    )}.html`;
    const filePath = path.join(dir, filename);
    const document = `<!doctype html>
<html><head><meta charset="utf-8" /><title>${input.subject.replace(/</g, "&lt;")}</title></head>
<body>
<!-- dev-mail console adapter -->
<pre style="max-width:720px;white-space:pre-wrap;font:13px/1.5 monospace;padding:12px;background:#f3eee7;border-radius:8px;">To: ${input.to}
Subject: ${input.subject}
Template: ${input.template}
Reference: ${input.reference ?? "-"}</pre>
${input.html}
<hr />
<pre style="max-width:720px;white-space:pre-wrap;font:13px/1.5 monospace;">${input.text}</pre>
</body></html>`;
    await writeFile(filePath, document, "utf8");
    return path.relative(process.cwd(), filePath);
  } catch {
    return null;
  }
}

export async function sendEmail(input: SendEmailInput): Promise<SendEmailResult> {
  const key = resendKey();
  if (key) {
    try {
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${key}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: process.env.EMAIL_FROM?.trim() || "bookings@rohouse.test",
          to: [input.to],
          subject: input.subject,
          html: input.html,
          text: input.text,
        }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok) {
        console.error(
          `[email] Resend responded ${response.status} for ${input.template} (${input.reference ?? "-"})`,
        );
        return { delivered: false, provider: "resend" };
      }
      return { delivered: true, provider: "resend" };
    } catch {
      console.error(
        `[email] Resend request failed for ${input.template} (${input.reference ?? "-"})`,
      );
      return { delivered: false, provider: "resend" };
    }
  }

  const file = await writeDevMail(input);
  console.info(
    `[email] ${input.template} written to console adapter${file ? ` → ${file}` : ""}`,
  );
  return { delivered: true, provider: "console", ...(file ? { file } : {}) };
}
