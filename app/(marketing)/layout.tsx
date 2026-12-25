import { Suspense, type ReactNode } from "react";
import { AssistantWidget } from "@/components/assistant/assistant-widget";
import { SiteHeader } from "@/components/layout/site-header";
import { SiteFooter } from "@/components/layout/site-footer";
import { isAssistantEnabled } from "@/lib/ai/provider";

export default function MarketingLayout({ children }: { children: ReactNode }) {
  const assistantEnabled = isAssistantEnabled();
  return (
    <div className="flex min-h-full flex-col">
      <SiteHeader />
      <main id="main" tabIndex={-1} className="flex-1 focus:outline-none">
        {children}
      </main>
      <SiteFooter />
      <Suspense fallback={null}>
        <AssistantWidget enabled={assistantEnabled} />
      </Suspense>
    </div>
  );
}
