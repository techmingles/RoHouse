"use client";

import Image from "next/image";
import { useCallback, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Images } from "lucide-react";
import { cn } from "@/lib/utils";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";

export type GalleryImage = {
  id: string;
  url: string;
  alt: string;
};

const MAX_GRID_THUMBS = 4;

export function ListingGallery({
  images,
  title,
}: {
  images: GalleryImage[];
  title: string;
}) {
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [carouselIndex, setCarouselIndex] = useState(0);
  const touchStartX = useRef<number | null>(null);

  const openLightbox = useCallback((index: number) => {
    setActiveIndex(index);
    setLightboxOpen(true);
  }, []);

  const showPrev = useCallback(() => {
    setActiveIndex((index) => (index - 1 + images.length) % images.length);
  }, [images.length]);

  const showNext = useCallback(() => {
    setActiveIndex((index) => (index + 1) % images.length);
  }, [images.length]);

  if (images.length === 0) {
    return (
      <div className="flex aspect-[16/9] w-full items-center justify-center rounded-2xl border border-border bg-muted text-sm text-muted-foreground md:aspect-[2/1]">
        Photos coming soon
      </div>
    );
  }

  const gridImages = images.slice(0, 1 + MAX_GRID_THUMBS);
  const hiddenCount = images.length - gridImages.length;

  function handleCarouselScroll(event: React.UIEvent<HTMLDivElement>) {
    const target = event.currentTarget;
    if (target.clientWidth === 0) return;
    setCarouselIndex(Math.round(target.scrollLeft / target.clientWidth));
  }

  function handleTouchStart(event: React.TouchEvent) {
    touchStartX.current = event.touches[0]?.clientX ?? null;
  }

  function handleTouchEnd(event: React.TouchEvent) {
    const startX = touchStartX.current;
    const endX = event.changedTouches[0]?.clientX ?? null;
    touchStartX.current = null;
    if (startX === null || endX === null || images.length < 2) return;
    const delta = endX - startX;
    if (Math.abs(delta) < 40) return;
    if (delta < 0) showNext();
    else showPrev();
  }

  return (
    <>
      {/* Mobile: swipeable carousel */}
      <div className="relative md:hidden">
        <div
          className="flex snap-x snap-mandatory [scrollbar-width:none] overflow-x-auto rounded-2xl [&::-webkit-scrollbar]:hidden"
          onScroll={handleCarouselScroll}
          aria-label="Photo carousel"
        >
          {images.map((image, index) => (
            <button
              key={image.id}
              type="button"
              onClick={() => openLightbox(index)}
              className="relative aspect-[4/3] w-full shrink-0 snap-center overflow-hidden bg-muted"
              aria-label={`Open photo ${index + 1} of ${images.length}: ${image.alt}`}
            >
              <Image
                src={image.url}
                alt={image.alt}
                fill
                sizes="100vw"
                priority={index === 0}
                className="object-cover"
              />
            </button>
          ))}
        </div>
        <span
          className="pointer-events-none absolute right-3 bottom-3 rounded-full bg-black/70 px-2.5 py-1 text-xs font-medium text-white tabular-nums"
          aria-live="polite"
        >
          {carouselIndex + 1} / {images.length}
        </span>
      </div>

      {/* Desktop: hero + thumbnails grid */}
      <div className="hidden md:block">
        {gridImages.length === 1 ? (
          <button
            type="button"
            onClick={() => openLightbox(0)}
            className="relative aspect-[2/1] w-full overflow-hidden rounded-2xl bg-muted"
            aria-label={`Open photo 1 of ${images.length}: ${gridImages[0]?.alt ?? title}`}
          >
            {gridImages[0] && (
              <Image
                src={gridImages[0].url}
                alt={gridImages[0].alt}
                fill
                priority
                sizes="(max-width: 1240px) 100vw, 1240px"
                className="object-cover transition-transform duration-200 hover:scale-[1.02]"
              />
            )}
          </button>
        ) : gridImages.length === 2 ? (
          <div className="grid h-[340px] grid-cols-2 gap-2 lg:h-[420px]">
            {gridImages.map((image, index) => (
              <button
                key={image.id}
                type="button"
                onClick={() => openLightbox(index)}
                className="relative overflow-hidden rounded-2xl bg-muted"
                aria-label={`Open photo ${index + 1} of ${images.length}: ${image.alt}`}
              >
                <Image
                  src={image.url}
                  alt={image.alt}
                  fill
                  priority={index === 0}
                  sizes="50vw"
                  className="object-cover transition-transform duration-200 hover:scale-[1.02]"
                />
              </button>
            ))}
          </div>
        ) : (
          <div className="relative grid h-[340px] grid-cols-4 grid-rows-2 gap-2 lg:h-[420px]">
            {gridImages.map((image, index) => {
              const isHero = index === 0;
              return (
                <button
                  key={image.id}
                  type="button"
                  onClick={() => openLightbox(index)}
                  className={cn(
                    "relative overflow-hidden bg-muted",
                    isHero ? "col-span-2 row-span-2 rounded-l-2xl" : "rounded-xl",
                    index === 2 && "rounded-tr-2xl",
                    index === gridImages.length - 1 && "rounded-br-2xl",
                  )}
                  aria-label={`Open photo ${index + 1} of ${images.length}: ${image.alt}`}
                >
                  <Image
                    src={image.url}
                    alt={image.alt}
                    fill
                    priority={index === 0}
                    sizes={
                      isHero
                        ? "(max-width: 1240px) 50vw, 620px"
                        : "(max-width: 1240px) 25vw, 310px"
                    }
                    className="object-cover transition-transform duration-200 hover:scale-[1.02]"
                  />
                </button>
              );
            })}
            {(hiddenCount > 0 || images.length > 1) && (
              <button
                type="button"
                onClick={() => openLightbox(0)}
                className="absolute right-3 bottom-3 inline-flex items-center gap-1.5 rounded-lg border border-foreground/20 bg-white px-3 py-1.5 text-sm font-medium text-foreground shadow-sm transition-colors hover:bg-muted"
              >
                <Images className="size-4" aria-hidden />
                Show all {images.length} photos
              </button>
            )}
          </div>
        )}
      </div>

      {/* Lightbox */}
      <Dialog open={lightboxOpen} onOpenChange={setLightboxOpen}>
        <DialogContent
          showCloseButton
          className="max-h-[92vh] w-full max-w-5xl gap-0 overflow-hidden border-0 bg-black p-0 text-white ring-white/10 sm:max-w-5xl [&_[data-slot=dialog-close]]:top-3 [&_[data-slot=dialog-close]]:right-3 [&_[data-slot=dialog-close]]:z-10 [&_[data-slot=dialog-close]]:bg-black/60 [&_[data-slot=dialog-close]]:text-white [&_[data-slot=dialog-close]]:hover:bg-black/80"
          onKeyDown={(event) => {
            if (event.key === "ArrowLeft") {
              event.preventDefault();
              showPrev();
            } else if (event.key === "ArrowRight") {
              event.preventDefault();
              showNext();
            }
          }}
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
                  className="absolute top-1/2 left-3 flex size-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/60 text-white transition-colors hover:bg-black/80"
                >
                  <ChevronLeft className="size-5" aria-hidden />
                </button>
                <button
                  type="button"
                  onClick={showNext}
                  aria-label="Next photo"
                  className="absolute top-1/2 right-3 flex size-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/60 text-white transition-colors hover:bg-black/80"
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
    </>
  );
}
