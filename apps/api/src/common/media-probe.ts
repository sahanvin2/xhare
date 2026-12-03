import * as fs from "node:fs/promises";

export interface ProbedMediaInfo {
  durationMs?: number;
  width?: number;
  height?: number;
}

/**
 * Pure TypeScript MP4/MOV (`mvhd` / `tkhd`) metadata parser.
 * Computes exact playback duration in milliseconds and track dimensions directly
 * from ISO-BMFF boxes without requiring external `ffprobe` binaries.
 */
export function probeMediaBuffer(buf: Buffer): ProbedMediaInfo {
  const out: ProbedMediaInfo = {};
  if (!buf || buf.length < 32) return out;

  // Locate ISO-BMFF Movie Header (`mvhd`) box
  const mvhdIdx = buf.indexOf("mvhd");
  if (mvhdIdx !== -1 && mvhdIdx + 28 <= buf.length) {
    const version = buf[mvhdIdx + 4];
    if (version === 0 && mvhdIdx + 24 <= buf.length) {
      const timescale = buf.readUInt32BE(mvhdIdx + 16);
      const duration = buf.readUInt32BE(mvhdIdx + 20);
      if (timescale > 0 && duration > 0) {
        out.durationMs = Math.round((duration / timescale) * 1000);
      }
    } else if (version === 1 && mvhdIdx + 36 <= buf.length) {
      const timescale = buf.readUInt32BE(mvhdIdx + 24);
      const hi = buf.readUInt32BE(mvhdIdx + 28);
      const lo = buf.readUInt32BE(mvhdIdx + 32);
      const duration = hi * 4294967296 + lo;
      if (timescale > 0 && duration > 0) {
        out.durationMs = Math.round((duration / timescale) * 1000);
      }
    }
  }

  // Locate Track Header (`tkhd`) boxes with non-zero 16.16 fixed-point width/height
  let searchPos = 0;
  while (searchPos < buf.length - 84) {
    const idx = buf.indexOf("tkhd", searchPos);
    if (idx === -1) break;
    const version = buf[idx + 4];
    const dimsOffset = version === 1 ? idx + 92 : idx + 80;
    if (dimsOffset + 8 <= buf.length) {
      const w = buf.readUInt32BE(dimsOffset) >>> 16;
      const h = buf.readUInt32BE(dimsOffset + 4) >>> 16;
      if (w >= 64 && w <= 7680 && h >= 64 && h <= 7680) {
        out.width = w;
        out.height = h;
        break;
      }
    }
    searchPos = idx + 4;
  }

  return out;
}

/**
 * Probes an MP4/MOV object by fetching leading bytes (and trailing moov tail
 * if fast-start moov header sits at end of file) via HTTP Range requests.
 */
export async function probeMediaUrl(url: string, knownSizeBytes?: number): Promise<ProbedMediaInfo> {
  try {
    const headRes = await fetch(url, {
      headers: { Range: "bytes=0-524287" },
    });
    if (!headRes.ok) return {};
    const headBuf = Buffer.from(await headRes.arrayBuffer());
    const cr = headRes.headers.get("content-range") || "";
    const parsedTotal = cr.includes("/") ? Number(cr.split("/").pop()) : 0;
    const totalSize = Number.isFinite(parsedTotal) && parsedTotal > 0 ? parsedTotal : knownSizeBytes || headBuf.length;

    const headInfo = probeMediaBuffer(headBuf);
    if (headInfo.durationMs && headInfo.durationMs > 0) {
      return headInfo;
    }

    if (totalSize > 524_288) {
      const tailStart = Math.max(0, totalSize - 1_572_864);
      const tailRes = await fetch(url, {
        headers: { Range: `bytes=${tailStart}-${totalSize - 1}` },
      });
      if (tailRes.ok) {
        const tailBuf = Buffer.from(await tailRes.arrayBuffer());
        return probeMediaBuffer(tailBuf);
      }
    }
  } catch {}
  return {};
}

/**
 * Probes an MP4/MOV file on disk by reading only the leading 512 KB and trailing 1.5 MB
 * (where ISO-BMFF `moov`/`mvhd`/`tkhd` atoms live) — uses < 2 MB RAM even for 500 MB videos.
 */
export async function probeMediaFile(filePath: string): Promise<ProbedMediaInfo> {
  let handle: fs.FileHandle | null = null;
  try {
    handle = await fs.open(filePath, "r");
    const stat = await handle.stat();
    const totalSize = stat.size;
    if (totalSize < 32) return {};

    const headLen = Math.min(524_288, totalSize);
    const headBuf = Buffer.allocUnsafe(headLen);
    await handle.read(headBuf, 0, headLen, 0);
    const headInfo = probeMediaBuffer(headBuf);
    if (headInfo.durationMs && headInfo.durationMs > 0 && headInfo.width && headInfo.height) {
      return headInfo;
    }

    if (totalSize > 524_288) {
      const tailLen = Math.min(1_572_864, totalSize);
      const tailStart = Math.max(0, totalSize - tailLen);
      const tailBuf = Buffer.allocUnsafe(tailLen);
      await handle.read(tailBuf, 0, tailLen, tailStart);
      const tailInfo = probeMediaBuffer(tailBuf);
      return {
        durationMs: headInfo.durationMs ?? tailInfo.durationMs,
        width: headInfo.width ?? tailInfo.width,
        height: headInfo.height ?? tailInfo.height,
      };
    }
    return headInfo;
  } catch {
    return {};
  } finally {
    await handle?.close().catch(() => {});
  }
}
