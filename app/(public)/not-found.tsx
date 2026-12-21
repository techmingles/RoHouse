import { NotFoundContent } from "@/components/layout/not-found-content";

/** 404 raised inside (public) routes — rendered inside the public shell layout. */
export default function PublicNotFound() {
  return <NotFoundContent />;
}
