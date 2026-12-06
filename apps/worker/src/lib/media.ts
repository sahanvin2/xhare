import { spawn } from "node:child_process";
import { env } from "../env";

/** Parsed media metadata returned by ffprobe. */
export interface ProbeResult {
  width: number;
  height: number;
  durationMs: number;
  hasAudio: boolean;
  codecName: string;
}

interface SpawnResult {
  code: number | null;
  stdout: string;
  stderr: string;
}

/**
 * Spawn a child process and capture its stdout/stderr. `code` is `null` when
 * the binary could not be spawned at all (e.g. not installed / not in PATH).
 */
function run(binary: string, args: string[], timeoutMs = 0, cwd?: string): Promise<SpawnResult> {
  return new Promise((resolve) => {
    const child = spawn(binary, args, { shell: false, windowsHide: true, ...(cwd ? { cwd } : {}) });
    let stdout = "";
    let stderr = "";
    child.stdout?.on("data", (chunk: Buffer) => {
      stdout += chunk.toString();
    });
    child.stderr?.on("data", (chunk: Buffer) => {
      stderr += chunk.toString();
    });
    child.on("error", (err) => {
      resolve({ code: null, stdout, stderr: stderr || String(err) });
    });
    child.on("close", (code) => {
      resolve({ code, stdout, stderr });
    });
    if (timeoutMs > 0) {
      const timer = setTimeout(() => {
        try {
          child.kill("SIGKILL");
        } catch {
          // The process already exited.
        }
      }, timeoutMs);
      if (typeof timer.unref === "function") timer.unref();
    }
  });
}

/** Return true when `binary` is installed and responds to `-version`. */
export async function binaryAvailable(binary: string): Promise<boolean> {
  const result = await run(binary, ["-version"], 10_000);
  return result.code === 0;
}

/** Validate an input file with ffprobe and return its dimensions and duration. */
export async function probeMedia(inputPath: string): Promise<ProbeResult> {
  const { code, stdout, stderr } = await run(env.ffprobePath, [
    "-v",
    "error",
    "-print_format",
    "json",
    "-show_format",
    "-show_streams",
    inputPath,
  ]);
  if (code !== 0) {
    throw new Error(`ffprobe failed (exit ${code}): ${stderr.slice(-1000)}`);
  }

  const parsed = JSON.parse(stdout) as {
    format?: { duration?: string };
    streams?: Array<{
      codec_type?: string;
      codec_name?: string;
      width?: number;
      height?: number;
      tags?: { rotate?: string };
      side_data_list?: Array<{ rotation?: number }>;
    }>;
  };

  const videoStream = parsed.streams?.find((stream) => stream.codec_type === "video");
  const audioStream = parsed.streams?.find((stream) => stream.codec_type === "audio");
  const durationMs = Math.round(Number(parsed.format?.duration ?? 0) * 1000);

  let width = videoStream?.width ?? 1080;
  let height = videoStream?.height ?? 1920;
  const rawRotation =
    videoStream?.side_data_list?.find((item) => typeof item.rotation === "number")?.rotation ??
    (videoStream?.tags?.rotate ? Number(videoStream.tags.rotate) : 0);
  const absRot = Math.abs(Math.round(rawRotation)) % 360;
  if (absRot === 90 || absRot === 270) {
    [width, height] = [height, width];
  }

  return {
    width,
    height,
    durationMs,
    hasAudio: Boolean(audioStream),
    codecName: videoStream?.codec_name ?? "unknown",
  };
}

/** Run ffmpeg with the supplied arguments, throwing on a non-zero exit. */
export async function runFfmpeg(args: string[], cwd?: string): Promise<void> {
  const { code, stderr } = await run(env.ffmpegPath, args, 0, cwd);
  if (code !== 0) {
    throw new Error(`ffmpeg failed (exit ${code}): ${stderr.slice(-1000)}`);
  }
}