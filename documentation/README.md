# RoHouse — Application Documentation

Generated application documentation for **RoHouse v0.1.0** (Phases 0–8 complete, 25 December 2026).

| File                                                                                | Format                              | Use                                            |
| ----------------------------------------------------------------------------------- | ----------------------------------- | ---------------------------------------------- |
| [`RoHouse-Application-Documentation.html`](./RoHouse-Application-Documentation.html) | Standalone HTML (no external assets) | Open in any browser; print to PDF if needed   |
| [`RoHouse-Application-Documentation.doc`](./RoHouse-Application-Documentation.doc)   | Word-compatible document (HTML-based `.doc`) | Open in Microsoft Word / LibreOffice Writer    |

## Contents

1. Executive summary
2. Implemented features (guest site, admin console, platform services, phase status)
3. Architecture & tech stack
4. Data model & business rules (enums, tables, integrity rules, pricing, cancellation policies, migrations, seed)
5. User flows (guest booking, admin sign-in/publishing, bookings & calendar, AI assistant chat)
6. API reference (conventions, public endpoints, admin endpoints, chat SSE contract, error codes)
7. AI booking assistant — "Ask RoHouse" (provider config, tool catalogue, agent loop & guardrails, sessions/persistence, widget)
8. Security, privacy & reliability
9. Configuration & local setup (prerequisites, quick start, environment variables, scripts, demo credentials)
10. Testing & verification (quality gates, 423 unit tests across 24 files, build/runtime smoke, Phase 8 browser audit)
11. Deployment & operations
12. Roadmap & known limitations (remaining Phase 9, post-v1 backlog)
13. Glossary

## Source of truth

The documentation is derived from the repository code, `prisma/schema.prisma` + migrations, `dev/09-ai-booking-assistant.md`, and the Phase 0–8 verification notes in `dev/06-task-plan.md`.

> The `.doc` file is a Word-compatible HTML document (Word namespaces, A4 page setup and print-friendly overrides). Word opens it directly; if it prompts about the extension, choose **Yes** to open. For PDF output, open either file and print/save as PDF.

## Regeneration

The HTML source is the master copy. The `.doc` is produced from it by wrapping the same body content with Word-specific CSS/XML. After editing the HTML, regenerate the `.doc` and keep the section anchors (`#overview` … `#glossary`) intact.
