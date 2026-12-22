import { describe, expect, it } from "vitest";
import { readImageDimensions, sniffImageType } from "@/lib/image-meta";

function png(width: number, height: number): Buffer {
  const bytes = Buffer.alloc(32);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(bytes, 0);
  bytes.writeUInt32BE(13, 8);
  bytes.write("IHDR", 12, "ascii");
  bytes.writeUInt32BE(width, 16);
  bytes.writeUInt32BE(height, 20);
  return bytes;
}

function jpeg(width: number, height: number): Buffer {
  const bytes = Buffer.alloc(20);
  bytes[0] = 0xff;
  bytes[1] = 0xd8;
  bytes[2] = 0xff;
  bytes[3] = 0xc0;
  bytes.writeUInt16BE(17, 4);
  bytes[6] = 0x08;
  bytes.writeUInt16BE(height, 7);
  bytes.writeUInt16BE(width, 9);
  return bytes;
}

function webpVp8x(width: number, height: number): Buffer {
  const bytes = Buffer.alloc(30);
  bytes.write("RIFF", 0, "ascii");
  bytes.write("WEBP", 8, "ascii");
  bytes.write("VP8X", 12, "ascii");
  const w = width - 1;
  const h = height - 1;
  bytes[24] = w & 0xff;
  bytes[25] = (w >> 8) & 0xff;
  bytes[26] = (w >> 16) & 0xff;
  bytes[27] = h & 0xff;
  bytes[28] = (h >> 8) & 0xff;
  bytes[29] = (h >> 16) & 0xff;
  return bytes;
}

describe("sniffImageType", () => {
  it("detects png, jpeg and webp by magic bytes", () => {
    expect(sniffImageType(png(800, 600))).toBe("image/png");
    expect(sniffImageType(jpeg(1200, 800))).toBe("image/jpeg");
    expect(sniffImageType(webpVp8x(1024, 768))).toBe("image/webp");
  });

  it("detects avif via the ftyp box", () => {
    const avif = Buffer.from([
      0x00, 0x00, 0x00, 0x1c, 0x66, 0x74, 0x79, 0x70, 0x61, 0x76, 0x69, 0x66, 0x00,
      0x00, 0x00, 0x00,
    ]);
    expect(sniffImageType(avif)).toBe("image/avif");
    const avis = Buffer.from(avif);
    avis.write("avis", 8, "ascii");
    expect(sniffImageType(avis)).toBe("image/avif");
  });

  it("rejects other formats and short buffers", () => {
    expect(
      sniffImageType(Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'/>")),
    ).toBeNull();
    expect(sniffImageType(Buffer.from("GIF89a"))).toBeNull();
    expect(sniffImageType(Buffer.from("hello world"))).toBeNull();
    expect(sniffImageType(Buffer.alloc(2))).toBeNull();
  });
});

describe("readImageDimensions", () => {
  it("reads PNG dimensions from the IHDR chunk", () => {
    expect(readImageDimensions(png(1600, 900))).toEqual({ width: 1600, height: 900 });
  });

  it("reads JPEG dimensions from the SOF marker", () => {
    expect(readImageDimensions(jpeg(1200, 800))).toEqual({ width: 1200, height: 800 });
  });

  it("reads WebP VP8X dimensions", () => {
    expect(readImageDimensions(webpVp8x(1024, 768))).toEqual({
      width: 1024,
      height: 768,
    });
  });

  it("returns null for unknown or truncated data", () => {
    expect(readImageDimensions(Buffer.alloc(0))).toBeNull();
    expect(readImageDimensions(Buffer.from("not an image at all"))).toBeNull();
    expect(readImageDimensions(png(0, 600))).toBeNull();
    expect(readImageDimensions(Buffer.alloc(16))).toBeNull();
  });
});
