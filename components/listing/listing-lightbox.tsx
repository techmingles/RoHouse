"use client";

import Image from "next/image";
import { useRef, type KeyboardEvent, type TouchEvent } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";

export type LightboxImage = {
  id: string;
  url: string;
  alt: string;
};

/**
 * Fullscreen photo viewer, loaded on demand by ListingGallery only when a
 * guest opens it (`next/dynamic` + `ssr: false`).
 */
export function ListingLightbox({
  images,
  title,
  activeIndex,
  onIndexChange,
  onClose,
}: {
  images: LightboxImage[];
  title: string;
  activeIndex: number;
  onIndexChange: (index: number) => void;
  onClose: () => void;
}) {
  const touchStartX = useRef<number | null>(null);

  const showPrev = () =>
    onIndexChange((activeIndex - 1 + images.length) % images.length);
  const showNext = () => onIndexChange((activeIndex + 1) % images.length);

  function handleTouchStart(event: TouchEvent) {
    touchStartX.current = event.touches[0]?.clientX ?? null;
  }

  function handleTouchEnd(event: TouchEvent) {
    const startX = touchStartX.current;
    const endX = event.changedTouches[0]?.clientX ?? null;
    touchStartX.current = null;
    if (startX === null || endX === null || images.length < 2) return;
    const delta = endX - startX;
    if (Math.abs(delta) < 40) return;
    if (delta < 0) showNext();
    else showPrev();
  }

  function handleKeyDown(event: KeyboardEvent) {
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      showPrev();
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      showNext();
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        showCloseButton
        className="max-h-[92vh] w-full max-w-5xl gap-0 overflow-hidden border-0 bg-black p-0 text-white ring-white/10 sm:max-w-5xl [&_[data-slot=dialog-close]]:top-3 [&_[data-slot=dialog-close]]:right-3 [&_[data-slot=dialog-close]]:z-10 [&_[data-slot=dialog-close]]:bg-black/60 [&_[data-slot=dialog-close]]:text-white [&_[data-slot=dialog-close]]:hover:bg-black/80"
        onKeyDown={handleKeyDown}
      >
        <DialogTitle className="sr-only">{title} — photo viewer</DialogTitle>
        <div
          className="relative flex h-[65vh] w-full items-center justify-center md:h-[78vh]"
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
        >
          {images[activeIndex] && (
            <Image
              src={images[activeIndex].url}
              alt={images[activeIndex].alt}
              fill
              sizes="(max-width: 1024px) 100vw, 1024px"
              className="object-contain"
            />
          )}
          {images.length > 1 && (
            <>
              <button
                type="button"
                onClick={showPrev}
                aria-label="Previous photo"
                className="absolute top-1/2 left-3 flex size-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/60 text-white transition-colors hover:bg-black/80 focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none"
              >
                <ChevronLeft className="size-5" aria-hidden />
              </button>
              <button
                type="button"
                onClick={showNext}
                aria-label="Next photo"
                className="absolute top-1/2 right-3 flex size-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/60 text-white transition-colors hover:bg-black/80 focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none"
              >
                <ChevronRight className="size-5" aria-hidden />
              </button>
            </>
          )}
        </div>
        <div className="flex items-center justify-between gap-4 border-t border-white/10 px-4 py-3">
          <p className="truncate text-sm text-white/85">{images[activeIndex]?.alt}</p>
          <p
            className="shrink-0 text-sm font-medium text-white tabular-nums"
            aria-live="polite"
          >
            {activeIndex + 1} / {images.length}
          </p>
        </div>
      </DialogContent>
    </Dialog>
  );
}
