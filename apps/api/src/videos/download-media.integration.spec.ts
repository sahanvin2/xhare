import assert from "node:assert/strict";
import test from "node:test";
import { spawnSync } from "node:child_process";
import { createServer } from "node:http";
import { promises as fs } from "node:fs";
import * as path from "node:path";
import * as os from "node:os";
import { DownloadMediaService } from "./download-media.service";

test("HLS downloads produce complete playable MP4s, with and without AAC audio", {
  skip: !process.env.XHARE_MEDIA_FFMPEG_TEST_PATH,
}, async () => {
  const ffmpeg = process.env.XHARE_MEDIA_FFMPEG_TEST_PATH!;
  const ffprobe = path.join(path.dirname(ffmpeg), process.platform === "win32" ? "ffprobe.exe" : "ffprobe");
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "xhare-media-test-"));
  const media = new DownloadMediaService({ get: (key: string) => key === "FFMPEG_PATH" ? ffmpeg : undefined } as any);
  let source: { url: string; hls: boolean };
  let userAgent = "";
  const server = createServer((req, res) => {
    void (async () => {
      if (req.url === "/download") {
        await media.send(source, "test.mp4", res as any);
        return;
      }
      userAgent = String(req.headers["user-agent"]);
      const name = path.basename(req.url || "");
      try {
        const bytes = await fs.readFile(path.join(directory, name));
        res.setHeader("Content-Type", name.endsWith(".m3u8") ? "application/vnd.apple.mpegurl" : "video/mp2t");
        res.end(req.method === "HEAD" ? undefined : bytes);
      } catch { res.writeHead(404).end(); }
    })().catch(() => res.destroy());
  });
  try {
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address() as { port: number };
    const base = `http://127.0.0.1:${address.port}`;
    for (const audio of [true, false]) {
      const fixture = path.join(directory, "480p.m3u8");
      const generation = spawnSync(ffmpeg, [
        "-y", "-v", "error", "-f", "lavfi", "-i", "testsrc2=size=854x480:rate=24",
        ...(audio ? ["-f", "lavfi", "-i", "sine=frequency=440"] : []),
        "-t", "2", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p",
        ...(audio ? ["-c:a", "aac"] : ["-an"]),
        "-force_key_frames", "expr:gte(t,n_forced*1)", "-hls_time", "1", "-hls_playlist_type", "vod", fixture,
      ], { windowsHide: true, timeout: 30_000 });
      assert.equal(generation.status, 0, generation.stderr?.toString());
      source = await media.prepare(`${base}/missing.mp4`, `${base}/480p.m3u8`);
      assert.equal(source.hls, true);
      assert.equal(userAgent, "Mozilla/5.0");
      const response = await fetch(`${base}/download`);
      assert.equal(response.headers.get("content-type"), "video/mp4");
      assert.equal(response.headers.get("accept-ranges"), "none");
      const output = path.join(directory, audio ? "audio.mp4" : "silent.mp4");
      await fs.writeFile(output, Buffer.from(await response.arrayBuffer()));
      const probe = spawnSync(ffprobe, ["-v", "error", "-show_streams", "-show_format", "-of", "json", output], { windowsHide: true });
      assert.equal(probe.status, 0, probe.stderr?.toString());
      const metadata = JSON.parse(probe.stdout.toString());
      assert.ok(Number(metadata.format.duration) >= 1.9);
      assert.equal(metadata.streams.some((stream: any) => stream.codec_type === "audio"), audio);
      const video = metadata.streams.find((stream: any) => stream.codec_type === "video");
      assert.equal(Math.min(video.width, video.height), 480);
    }
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    // Only remove the unique directory this test created directly under the system temp folder.
    assert.equal(path.dirname(path.resolve(directory)), path.resolve(os.tmpdir()));
    assert.ok(path.basename(directory).startsWith("xhare-media-test-"));
    await fs.rm(directory, { recursive: true, force: true });
  }
});
