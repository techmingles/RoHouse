import { SiteHeader } from "@/components/layout/site-header";
import { SiteFooter } from "@/components/layout/site-footer";
import { NotFoundContent } from "@/components/layout/not-found-content";

export default function RootNotFound() {
  return (
    <div className="flex flex-1 flex-col">
      <SiteHeader variant="solid" />
      <main
        id="main"
        tabIndex={-1}
        className="flex flex-1 items-center focus:outline-none"
      >
        <NotFoundContent />
      </main>
      <SiteFooter />
    </div>
  );
}
