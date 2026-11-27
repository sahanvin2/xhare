import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
} from "@nestjs/common";
import { randomBytes } from "node:crypto";
import { deflateSync } from "node:zlib";
import { STORAGE_PROVIDER, StorageProvider } from "../common/providers/storage.provider";
import { PrismaService } from "../prisma/prisma.service";

export interface MusicTrackDto {
  id: string;
  uploaderId: string;
  uploaderUsername: string;
  uploaderDisplayName: string;
  uploaderAvatarUrl: string;
  uploaderVerified: boolean;
  title: string;
  artistName: string;
  albumName: string;
  genre: string;
  coverUrl: string;
  audioUrl: string;
  durationSec: number;
  lyrics: string;
  playCount: number;
  likeCount: number;
  shareCount: number;
  totalListenSec: number;
  liked: boolean;
  createdAt: string;
}

/** Synthesize a clean, pleasant, copyright-free 16-bit PCM WAV melody loop (~28s). */
function synthesizeOriginalWav(opts: {
  bpm: number;
  chords: number[][];
  bassNotes: number[];
  waveform: "sine" | "warm" | "synth";
  durationSec: number;
}): Buffer {
  const sampleRate = 22050;
  const numSamples = Math.floor(sampleRate * opts.durationSec);
  const dataSize = numSamples * 2;
  const buf = Buffer.alloc(44 + dataSize);

  buf.write("RIFF", 0);
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write("WAVE", 8);
  buf.write("fmt ", 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20); // PCM
  buf.writeUInt16LE(1, 22); // mono
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36);
  buf.writeUInt32LE(dataSize, 40);

  const beatSec = 60 / opts.bpm;
  const barSec = beatSec * 4;

  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    const barIdx = Math.floor(t / barSec) % opts.chords.length;
    const barPos = (t % barSec) / barSec;
    const beatPos = (t % beatSec) / beatSec;
    const chord = opts.chords[barIdx]!;
    const bassFreq = opts.bassNotes[barIdx]!;

    // Smooth pad envelope per bar
    const padEnv = Math.min(1, barPos * 8) * Math.min(1, (1 - barPos) * 6 + 0.15);
    let sample = 0;

    for (let n = 0; n < chord.length; n++) {
      const f = chord[n]!;
      const ph = 2 * Math.PI * f * t;
      if (opts.waveform === "synth") {
        sample += (Math.sin(ph) * 0.65 + Math.sin(ph * 2) * 0.22 + Math.sin(ph * 3) * 0.08) * 0.14 * padEnv;
      } else if (opts.waveform === "warm") {
        sample += (Math.sin(ph) * 0.78 + Math.sin(ph * 2) * 0.15) * 0.16 * padEnv;
      } else {
        sample += Math.sin(ph) * 0.18 * padEnv;
      }
    }

    // Gentle arpeggio pluck on eighth notes
    const eighthSec = beatSec / 2;
    const eighthIdx = Math.floor(t / eighthSec);
    const eighthPos = (t % eighthSec) / eighthSec;
    const arpFreq = chord[eighthIdx % chord.length]! * 2;
    const pluckEnv = Math.exp(-eighthPos * 6.5);
    sample += Math.sin(2 * Math.PI * arpFreq * t) * 0.16 * pluckEnv;

    // Warm sub-bass pulse on beat 1 and 3
    const bassEnv = Math.exp(-beatPos * 3.8);
    sample += Math.sin(2 * Math.PI * bassFreq * t) * 0.24 * bassEnv;

    // Soft kick drum on beats 1 and 3
    const beatInBar = Math.floor((t % barSec) / beatSec);
    if (beatInBar === 0 || beatInBar === 2) {
      const kickEnv = Math.exp(-beatPos * 18);
      const kickFreq = 52 + 90 * Math.exp(-beatPos * 30);
      sample += Math.sin(2 * Math.PI * kickFreq * beatPos * beatSec) * 0.28 * kickEnv;
    }

    // Fade in / fade out at edges
    const edgeEnv = Math.min(1, t * 2) * Math.min(1, (opts.durationSec - t) * 2);
    const clamped = Math.max(-0.92, Math.min(0.92, sample * edgeEnv));
    buf.writeInt16LE(Math.round(clamped * 32767), 44 + i * 2);
  }
  return buf;
}

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i]!;
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, "ascii");
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

function parseHexRgb(hex: string): [number, number, number] {
  const h = hex.replace("#", "").padEnd(6, "0");
  return [
    parseInt(h.slice(0, 2), 16) || 0,
    parseInt(h.slice(2, 4), 16) || 0,
    parseInt(h.slice(4, 6), 16) || 0,
  ];
}

/**
 * Generates a crisp 192x192 lossless PNG vinyl album cover (pure Node, zero native deps)
 * so both Web <img> and Flutter Skia/CanvasKit Image.network decode artwork natively.
 */
function makeCoverPng(c1: string, c2: string): Buffer {
  const size = 192;
  const [r1, g1, b1] = parseHexRgb(c1);
  const [r2, g2, b2] = parseHexRgb(c2);
  const raw = Buffer.alloc(size * (1 + size * 4));
  const cx = size / 2;
  const cy = size / 2;

  for (let y = 0; y < size; y++) {
    const rowOff = y * (1 + size * 4);
    raw[rowOff] = 0; // filter None
    for (let x = 0; x < size; x++) {
      const t = (x + y) / (2 * size);
      let r = r1 + (r2 - r1) * t;
      let g = g1 + (g2 - g1) * t;
      let b = b1 + (b2 - b1) * t;

      const dx = x - cx;
      const dy = y - cy;
      const dist = Math.sqrt(dx * dx + dy * dy);

      if (dist < 64 && dist > 20) {
        // Dark matte vinyl body + subtle sheen grooves
        const groove = Math.sin(dist * 1.15) * 8;
        const sheen = Math.max(0, 1 - Math.abs(dx - dy) / 68) * 26;
        r = r * 0.14 + 14 + groove + sheen;
        g = g * 0.14 + 14 + groove + sheen;
        b = b * 0.18 + 20 + groove + sheen;
        if (Math.abs(dist - 63) < 1.6) {
          r += 55;
          g += 55;
          b += 60;
        }
      } else if (dist <= 20 && dist > 6) {
        // Glowing accent center label
        r = r1 * 0.85 + 35;
        g = g1 * 0.85 + 35;
        b = b1 * 0.85 + 35;
      } else if (dist <= 6) {
        // Center spindle hole
        r = 12;
        g = 12;
        b = 18;
      }

      const p = rowOff + 1 + x * 4;
      raw[p] = Math.max(0, Math.min(255, Math.round(r)));
      raw[p + 1] = Math.max(0, Math.min(255, Math.round(g)));
      raw[p + 2] = Math.max(0, Math.min(255, Math.round(b)));
      raw[p + 3] = 255;
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", deflateSync(raw, { level: 6 })),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

@Injectable()
export class MusicService implements OnModuleInit {
  private readonly logger = new Logger(MusicService.name);
  private schemaReady = false;

  constructor(
    private readonly prisma: PrismaService,
    @Inject(STORAGE_PROVIDER) private readonly storage: StorageProvider,
  ) {}

  async onModuleInit() {
    await this.ensureSchema();
    await this.seedStarterTracksIfEmpty();
    await this.upgradeLegacySvgCoversToPng();
  }

  private async upgradeLegacySvgCoversToPng() {
    try {
      const paletteMap: Record<string, [string, string]> = {
        trk_colombo_midnight: ["#FE2C55", "#1E1B4B"],
        trk_kandy_sunset: ["#F59E0B", "#451A03"],
        trk_neon_arcade: ["#25F4EE", "#0F172A"],
        trk_cinema_horizon: ["#A855F7", "#1F1038"],
        trk_tropical_pop: ["#10B981", "#064E3B"],
      };
      const svgTracks = await this.prisma.client.$queryRawUnsafe<Array<{ id: string; cover_url: string }>>(
        `SELECT id, cover_url FROM xhare_music_tracks WHERE cover_url LIKE '%.svg%'`,
      );
      for (const row of svgTracks) {
        const pair = paletteMap[row.id] ?? ["#FE2C55", "#1E1B4B"];
        const coverKey = `music/covers/${row.id}.png`;
        await this.storage.uploadBuffer(coverKey, makeCoverPng(pair[0], pair[1]), "image/png");
        await this.prisma.client.$executeRawUnsafe(
          `UPDATE xhare_music_tracks SET cover_url = $2 WHERE id = $1`,
          row.id,
          `/api/v1/media/view?key=${encodeURIComponent(coverKey)}`,
        );
      }
      await this.prisma.client.$executeRawUnsafe(
        `UPDATE xhare_music_playlists
         SET cover_url = $1
         WHERE cover_url LIKE '%.svg%'`,
        `/api/v1/media/view?key=${encodeURIComponent("music/covers/trk_colombo_midnight.png")}`,
      );
      if (svgTracks.length > 0) {
        this.logger.log(`Upgraded ${svgTracks.length} SVG music covers to Flutter-compatible PNG vinyl covers.`);
      }
    } catch (err) {
      this.logger.warn(`SVG->PNG cover upgrade warning: ${(err as Error)?.message}`);
    }
  }

  async ensureSchema() {
    if (this.schemaReady) return;
    try {
      await this.prisma.client.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS xhare_music_tracks (
          id TEXT PRIMARY KEY,
          uploader_id TEXT NOT NULL,
          title TEXT NOT NULL,
          artist_name TEXT NOT NULL,
          album_name TEXT NOT NULL DEFAULT 'Single',
          genre TEXT NOT NULL DEFAULT 'Lo-Fi',
          cover_url TEXT NOT NULL DEFAULT '',
          audio_url TEXT NOT NULL,
          duration_sec INTEGER NOT NULL DEFAULT 0,
          lyrics TEXT NOT NULL DEFAULT '',
          play_count INTEGER NOT NULL DEFAULT 0,
          like_count INTEGER NOT NULL DEFAULT 0,
          share_count INTEGER NOT NULL DEFAULT 0,
          total_listen_sec INTEGER NOT NULL DEFAULT 0,
          is_published BOOLEAN NOT NULL DEFAULT TRUE,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);
      await this.prisma.client.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS xhare_music_likes (
          user_id TEXT NOT NULL,
          track_id TEXT NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          PRIMARY KEY (user_id, track_id)
        );
      `);
      await this.prisma.client.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS xhare_music_playlists (
          id TEXT PRIMARY KEY,
          owner_id TEXT NOT NULL,
          title TEXT NOT NULL,
          description TEXT NOT NULL DEFAULT '',
          cover_url TEXT NOT NULL DEFAULT '',
          is_public BOOLEAN NOT NULL DEFAULT TRUE,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);
      await this.prisma.client.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS xhare_music_playlist_items (
          playlist_id TEXT NOT NULL,
          track_id TEXT NOT NULL,
          position INTEGER NOT NULL DEFAULT 0,
          added_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          PRIMARY KEY (playlist_id, track_id)
        );
      `);
      await this.prisma.client.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS xhare_music_plays (
          id TEXT PRIMARY KEY,
          track_id TEXT NOT NULL,
          listener_id TEXT,
          listened_sec INTEGER NOT NULL DEFAULT 0,
          completed BOOLEAN NOT NULL DEFAULT FALSE,
          platform TEXT NOT NULL DEFAULT 'web',
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);
      await this.prisma.client.$executeRawUnsafe(`
        CREATE INDEX IF NOT EXISTS idx_xhare_music_plays_track_date
        ON xhare_music_plays (track_id, created_at DESC);
      `);
      this.schemaReady = true;
    } catch (err) {
      this.logger.warn(`Music schema init warning: ${(err as Error)?.message}`);
    }
  }

  private async seedStarterTracksIfEmpty() {
    try {
      const countRows = await this.prisma.client.$queryRawUnsafe<Array<{ cnt: number }>>(
        `SELECT COUNT(*)::int AS cnt FROM xhare_music_tracks`,
      );
      if ((countRows[0]?.cnt ?? 0) > 0) return;

      const owner =
        (await this.prisma.client.user.findFirst({
          where: { username: "sahan" },
          select: { id: true },
        })) ??
        (await this.prisma.client.user.findFirst({ select: { id: true } }));
      if (!owner) return;

      const starters = [
        {
          id: "trk_colombo_midnight",
          title: "Colombo Midnight Lo-Fi",
          artistName: "XHARE Studio",
          albumName: "Island Nights Vol. 1",
          genre: "Lo-Fi",
          c1: "#FE2C55",
          c2: "#1E1B4B",
          bpm: 86,
          waveform: "warm" as const,
          chords: [
            [220.0, 261.63, 329.63, 392.0],
            [174.61, 220.0, 261.63, 329.63],
            [196.0, 246.94, 293.66, 392.0],
            [164.81, 196.0, 246.94, 329.63],
          ],
          bassNotes: [110.0, 87.31, 98.0, 82.41],
          durationSec: 28,
          lyrics: "Instrumental chill lo-fi groove crafted for late-night study & coding on XHARE.",
        },
        {
          id: "trk_kandy_sunset",
          title: "Kandy Hills Sunset",
          artistName: "XHARE Acoustic",
          albumName: "Ceylon Chill",
          genre: "Acoustic",
          c1: "#F59E0B",
          c2: "#7C2D12",
          bpm: 94,
          waveform: "sine" as const,
          chords: [
            [261.63, 329.63, 392.0, 493.88],
            [220.0, 261.63, 329.63, 392.0],
            [174.61, 220.0, 261.63, 349.23],
            [196.0, 246.94, 293.66, 392.0],
          ],
          bassNotes: [130.81, 110.0, 87.31, 98.0],
          durationSec: 26,
          lyrics: "Warm acoustic breeze inspired by the misty hills of Kandy.",
        },
        {
          id: "trk_neon_arcade",
          title: "Neon Arcade Pulse",
          artistName: "XHARE Synthwave",
          albumName: "Cyber Drive",
          genre: "Electronic",
          c1: "#25F4EE",
          c2: "#3B0764",
          bpm: 118,
          waveform: "synth" as const,
          chords: [
            [246.94, 293.66, 369.99, 440.0],
            [196.0, 246.94, 293.66, 369.99],
            [220.0, 277.18, 329.63, 440.0],
            [185.0, 220.0, 277.18, 369.99],
          ],
          bassNotes: [123.47, 98.0, 110.0, 92.5],
          durationSec: 24,
          lyrics: "High-energy synthwave soundtrack for XHARE Multiplayer Arcade sessions.",
        },
        {
          id: "trk_cinema_dreams",
          title: "Cinema Horizon OST",
          artistName: "XHARE Cinema",
          albumName: "Silver Screen",
          genre: "Cinema OST",
          c1: "#A855F7",
          c2: "#0F172A",
          bpm: 78,
          waveform: "warm" as const,
          chords: [
            [196.0, 246.94, 293.66, 392.0],
            [164.81, 196.0, 246.94, 329.63],
            [130.81, 196.0, 261.63, 329.63],
            [146.83, 220.0, 293.66, 369.99],
          ],
          bassNotes: [98.0, 82.41, 65.41, 73.42],
          durationSec: 28,
          lyrics: "Atmospheric cinematic pad suite built for filmmakers & storytellers.",
        },
        {
          id: "trk_tropical_pop",
          title: "Ocean Wave Groove",
          artistName: "XHARE Beats",
          albumName: "South Coast",
          genre: "Pop",
          c1: "#10B981",
          c2: "#064E3B",
          bpm: 108,
          waveform: "synth" as const,
          chords: [
            [293.66, 369.99, 440.0],
            [220.0, 277.18, 329.63],
            [246.94, 293.66, 369.99],
            [196.0, 246.94, 293.66],
          ],
          bassNotes: [146.83, 110.0, 123.47, 98.0],
          durationSec: 24,
          lyrics: "Upbeat free-to-stream tropical pop rhythm on XHARE Music.",
        },
      ];

      for (const st of starters) {
        const audioKey = `music/originals/${st.id}.wav`;
        const coverKey = `music/covers/${st.id}.png`;
        const wav = synthesizeOriginalWav({
          bpm: st.bpm,
          chords: st.chords,
          bassNotes: st.bassNotes,
          waveform: st.waveform,
          durationSec: st.durationSec,
        });
        const png = makeCoverPng(st.c1, st.c2);
        await this.storage.uploadBuffer(audioKey, wav, "audio/wav");
        await this.storage.uploadBuffer(coverKey, png, "image/png");

        await this.prisma.client.$executeRawUnsafe(
          `INSERT INTO xhare_music_tracks (
             id, uploader_id, title, artist_name, album_name, genre, cover_url, audio_url, duration_sec, lyrics, play_count, like_count
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
           ON CONFLICT (id) DO NOTHING`,
          st.id,
          owner.id,
          st.title,
          st.artistName,
          st.albumName,
          st.genre,
          `/api/v1/media/view?key=${encodeURIComponent(coverKey)}`,
          `/api/v1/media/view?key=${encodeURIComponent(audioKey)}`,
          st.durationSec,
          st.lyrics,
          12,
          3,
        );
      }

      // Seed a starter public playlist
      const plId = "pl_xhare_essentials";
      await this.prisma.client.$executeRawUnsafe(
        `INSERT INTO xhare_music_playlists (id, owner_id, title, description, cover_url, is_public)
         VALUES ($1, $2, $3, $4, $5, TRUE) ON CONFLICT (id) DO NOTHING`,
        plId,
        owner.id,
        "XHARE Free Essentials",
        "100% Free ad-free streams curated for XHARE creators, gamers, and listeners.",
        `/api/v1/media/view?key=${encodeURIComponent("music/covers/trk_colombo_midnight.png")}`,
      );
      for (let idx = 0; idx < starters.length; idx++) {
        await this.prisma.client.$executeRawUnsafe(
          `INSERT INTO xhare_music_playlist_items (playlist_id, track_id, position)
           VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
          plId,
          starters[idx]!.id,
          idx,
        );
      }
      this.logger.log("Seeded 5 playable XHARE Originals tracks and starter playlist.");
    } catch (err) {
      this.logger.warn(`Starter music seed warning: ${(err as Error)?.message}`);
    }
  }

  async uploadBinaryAudio(userId: string, filename: string, mimeType: string, buffer: Buffer) {
    if (!buffer || buffer.length < 128) {
      throw new BadRequestException("Audio file is empty or unreadable.");
    }
    if (buffer.length > 26 * 1024 * 1024) {
      throw new BadRequestException("Audio file exceeds 25 MB limit.");
    }
    const cleanExt = (filename.split(".").pop() || "mp3").toLowerCase().replace(/[^a-z0-9]/g, "");
    const allowedExt = ["mp3", "m4a", "wav", "ogg", "aac", "flac", "webm"].includes(cleanExt)
      ? cleanExt
      : "mp3";
    const resolvedMime = mimeType && mimeType.startsWith("audio/") ? mimeType : `audio/${allowedExt === "mp3" ? "mpeg" : allowedExt}`;
    const key = `music/uploads/${userId}/${Date.now().toString(36)}_${randomBytes(4).toString("hex")}.${allowedExt}`;
    await this.storage.uploadBuffer(key, buffer, resolvedMime);
    return {
      ok: true,
      key,
      audioUrl: `/api/v1/media/view?key=${encodeURIComponent(key)}`,
      sizeBytes: buffer.length,
    };
  }

  async createTrack(
    userId: string,
    body: {
      title: string;
      artistName?: string;
      albumName?: string;
      genre?: string;
      audioUrl?: string;
      audioDataUri?: string;
      coverUrl?: string;
      coverDataUri?: string;
      durationSec?: number;
      lyrics?: string;
    },
  ): Promise<MusicTrackDto> {
    await this.ensureSchema();
    const title = (body.title || "").trim().slice(0, 120);
    if (!title) throw new BadRequestException("Song title is required.");

    const artistName = (body.artistName || "Independent Artist").trim().slice(0, 80);
    const albumName = (body.albumName || "Single").trim().slice(0, 80);
    const genre = (body.genre || "Pop").trim().slice(0, 40);
    const lyrics = (body.lyrics || "").trim().slice(0, 8000);
    const id = `trk_${Date.now().toString(36)}_${randomBytes(4).toString("hex")}`;

    let audioUrl = (body.audioUrl || "").trim();
    if (!audioUrl && body.audioDataUri && body.audioDataUri.startsWith("data:")) {
      const m = body.audioDataUri.match(/^data:([^;]+);base64,(.+)$/);
      if (!m) throw new BadRequestException("Invalid audio upload data.");
      const mime = m[1] || "audio/mpeg";
      const buf = Buffer.from(m[2]!, "base64");
      const uploaded = await this.uploadBinaryAudio(userId, `${id}.mp3`, mime, buf);
      audioUrl = uploaded.audioUrl;
    }
    if (!audioUrl) {
      throw new BadRequestException("Please upload an audio file (.mp3 / .m4a / .wav) or provide a direct audio URL.");
    }

    let coverUrl = (body.coverUrl || "").trim();
    if (!coverUrl && body.coverDataUri && body.coverDataUri.startsWith("data:image/")) {
      const m = body.coverDataUri.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/);
      if (m) {
        const mime = m[1]!;
        const ext = mime.includes("png") ? "png" : mime.includes("webp") ? "webp" : "jpg";
        const coverKey = `music/covers/${id}.${ext}`;
        await this.storage.uploadBuffer(coverKey, Buffer.from(m[2]!, "base64"), mime);
        coverUrl = `/api/v1/media/view?key=${encodeURIComponent(coverKey)}`;
      }
    }
    if (!coverUrl) {
      const palette: Array<[string, string]> = [
        ["#FE2C55", "#1E1B4B"],
        ["#25F4EE", "#0F172A"],
        ["#A855F7", "#1F1038"],
        ["#F59E0B", "#451A03"],
        ["#10B981", "#064E3B"],
      ];
      const pair = palette[Math.floor(Math.random() * palette.length)]!;
      const coverKey = `music/covers/${id}.png`;
      await this.storage.uploadBuffer(coverKey, makeCoverPng(pair[0], pair[1]), "image/png");
      coverUrl = `/api/v1/media/view?key=${encodeURIComponent(coverKey)}`;
    }

    const durationSec = Math.max(0, Math.min(Math.round(Number(body.durationSec) || 0), 7200));

    await this.prisma.client.$executeRawUnsafe(
      `INSERT INTO xhare_music_tracks (
         id, uploader_id, title, artist_name, album_name, genre, cover_url, audio_url, duration_sec, lyrics
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      id,
      userId,
      title,
      artistName,
      albumName,
      genre,
      coverUrl,
      audioUrl,
      durationSec,
      lyrics,
    );

    const created = await this.getTrackById(id, userId);
    if (!created) throw new NotFoundException("Track created but could not be loaded.");
    return created;
  }

  async updateTrack(
    userId: string,
    id: string,
    body: {
      title?: string;
      artistName?: string;
      albumName?: string;
      genre?: string;
      lyrics?: string;
      coverDataUri?: string;
      coverUrl?: string;
    },
  ): Promise<MusicTrackDto> {
    await this.ensureSchema();
    const existing = await this.prisma.client.$queryRawUnsafe<Array<{ uploader_id: string }>>(
      `SELECT uploader_id FROM xhare_music_tracks WHERE id = $1 LIMIT 1`,
      id,
    );
    if (!existing[0]) throw new NotFoundException("Song not found.");
    const caller = await this.prisma.client.user.findUnique({
      where: { id: userId },
      select: { roles: { select: { role: { select: { key: true } } } } },
    });
    const isAdmin = Boolean(
      caller?.roles?.some((r) => r.role.key === "ADMIN" || r.role.key === "SUPER_ADMIN"),
    );
    if (existing[0].uploader_id !== userId && !isAdmin) {
      throw new ForbiddenException("Only the uploader can edit this song's artwork or details.");
    }

    let nextCoverUrl: string | null = null;
    if (body.coverDataUri && body.coverDataUri.startsWith("data:image/")) {
      const m = body.coverDataUri.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/);
      if (m) {
        const mime = m[1]!;
        const ext = mime.includes("png") ? "png" : mime.includes("webp") ? "webp" : "jpg";
        const coverKey = `music/covers/${id}_${Date.now().toString(36)}.${ext}`;
        await this.storage.uploadBuffer(coverKey, Buffer.from(m[2]!, "base64"), mime);
        nextCoverUrl = `/api/v1/media/view?key=${encodeURIComponent(coverKey)}`;
      }
    } else if (body.coverUrl && body.coverUrl.trim()) {
      nextCoverUrl = body.coverUrl.trim();
    }

    const sets: string[] = [];
    const params: any[] = [id];
    const pushField = (col: string, val: any) => {
      params.push(val);
      sets.push(`${col} = $${params.length}`);
    };

    if (nextCoverUrl) pushField("cover_url", nextCoverUrl);
    if (body.title && body.title.trim()) pushField("title", body.title.trim().slice(0, 120));
    if (body.artistName && body.artistName.trim()) pushField("artist_name", body.artistName.trim().slice(0, 80));
    if (body.albumName !== undefined) pushField("album_name", body.albumName.trim().slice(0, 80) || "Single");
    if (body.genre && body.genre.trim()) pushField("genre", body.genre.trim().slice(0, 40));
    if (body.lyrics !== undefined) pushField("lyrics", body.lyrics.trim().slice(0, 8000));

    if (sets.length > 0) {
      await this.prisma.client.$executeRawUnsafe(
        `UPDATE xhare_music_tracks SET ${sets.join(", ")} WHERE id = $1`,
        ...params,
      );
    }

    const updated = await this.getTrackById(id, userId);
    if (!updated) throw new NotFoundException("Song not found after update.");
    return updated;
  }

  private async hydrateTracks(rawRows: any[], viewerId?: string): Promise<MusicTrackDto[]> {
    if (rawRows.length === 0) return [];
    const uploaderIds = [...new Set(rawRows.map((r) => String(r.uploader_id)))];
    const trackIds = rawRows.map((r) => String(r.id));

    const [users, likedRows] = await Promise.all([
      this.prisma.client.user.findMany({
        where: { id: { in: uploaderIds } },
        select: { id: true, username: true, displayName: true, avatarKey: true, isVerified: true },
      }),
      viewerId
        ? this.prisma.client.$queryRawUnsafe<Array<{ track_id: string }>>(
            `SELECT track_id FROM xhare_music_likes WHERE user_id = $1 AND track_id = ANY($2::text[])`,
            viewerId,
            trackIds,
          )
        : Promise.resolve([] as Array<{ track_id: string }>),
    ]);

    const userMap = new Map(users.map((u) => [u.id, u]));
    const likedSet = new Set(likedRows.map((l) => l.track_id));

    return rawRows.map((r) => {
      const u = userMap.get(String(r.uploader_id));
      return {
        id: String(r.id),
        uploaderId: String(r.uploader_id),
        uploaderUsername: u?.username || "creator",
        uploaderDisplayName: u?.displayName || r.artist_name || "XHARE Creator",
        uploaderAvatarUrl: u?.avatarKey || "",
        uploaderVerified: Boolean(u?.isVerified),
        title: String(r.title),
        artistName: String(r.artist_name),
        albumName: String(r.album_name || "Single"),
        genre: String(r.genre || "Pop"),
        coverUrl: String(r.cover_url || ""),
        audioUrl: String(r.audio_url || ""),
        durationSec: Number(r.duration_sec) || 0,
        lyrics: String(r.lyrics || ""),
        playCount: Number(r.play_count) || 0,
        likeCount: Number(r.like_count) || 0,
        shareCount: Number(r.share_count) || 0,
        totalListenSec: Number(r.total_listen_sec) || 0,
        liked: likedSet.has(String(r.id)),
        createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
      };
    });
  }

  async listTracks(opts: {
    genre?: string;
    q?: string;
    uploaderId?: string;
    viewerId?: string;
    sort?: string;
    limit?: number;
  }): Promise<MusicTrackDto[]> {
    await this.ensureSchema();
    const take = Math.min(Math.max(Number(opts.limit) || 40, 1), 100);
    const clauses: string[] = ["is_published = TRUE"];
    const params: unknown[] = [];

    if (opts.genre && opts.genre.toLowerCase() !== "all") {
      params.push(opts.genre.trim());
      clauses.push(`LOWER(genre) = LOWER($${params.length})`);
    }
    if (opts.uploaderId) {
      params.push(opts.uploaderId);
      clauses.push(`uploader_id = $${params.length}`);
    }
    if (opts.q && opts.q.trim()) {
      params.push(`%${opts.q.trim()}%`);
      const idx = params.length;
      clauses.push(`(title ILIKE $${idx} OR artist_name ILIKE $${idx} OR album_name ILIKE $${idx} OR genre ILIKE $${idx})`);
    }

    const orderBy =
      opts.sort === "latest"
        ? "created_at DESC"
        : opts.sort === "liked"
          ? "like_count DESC, play_count DESC"
          : "play_count DESC, like_count DESC, created_at DESC";

    params.push(take);
    const rows = await this.prisma.client.$queryRawUnsafe<any[]>(
      `SELECT * FROM xhare_music_tracks WHERE ${clauses.join(" AND ")} ORDER BY ${orderBy} LIMIT $${params.length}`,
      ...params,
    );
    return this.hydrateTracks(rows, opts.viewerId);
  }

  async getTrackById(id: string, viewerId?: string): Promise<MusicTrackDto | null> {
    await this.ensureSchema();
    const rows = await this.prisma.client.$queryRawUnsafe<any[]>(
      `SELECT * FROM xhare_music_tracks WHERE id = $1 LIMIT 1`,
      id,
    );
    if (!rows[0]) return null;
    const hydrated = await this.hydrateTracks(rows, viewerId);
    return hydrated[0] ?? null;
  }

  async deleteTrack(userId: string, trackId: string) {
    await this.ensureSchema();
    const rows = await this.prisma.client.$queryRawUnsafe<Array<{ uploader_id: string }>>(
      `SELECT uploader_id FROM xhare_music_tracks WHERE id = $1`,
      trackId,
    );
    if (!rows[0]) throw new NotFoundException("Track not found.");
    if (rows[0].uploader_id !== userId) {
      const roles = await this.prisma.client.userRole.findMany({
        where: { userId, deletedAt: null },
        include: { role: { select: { key: true } } },
      });
      const isAdmin = roles.some((r) => ["SUPER_ADMIN", "ADMIN"].includes(r.role.key));
      if (!isAdmin) throw new ForbiddenException("Only the uploader can delete this song.");
    }
    await this.prisma.client.$executeRawUnsafe(`DELETE FROM xhare_music_playlist_items WHERE track_id = $1`, trackId);
    await this.prisma.client.$executeRawUnsafe(`DELETE FROM xhare_music_likes WHERE track_id = $1`, trackId);
    await this.prisma.client.$executeRawUnsafe(`DELETE FROM xhare_music_tracks WHERE id = $1`, trackId);
    return { ok: true };
  }

  async toggleLike(userId: string, trackId: string) {
    await this.ensureSchema();
    const existing = await this.prisma.client.$queryRawUnsafe<Array<{ track_id: string }>>(
      `SELECT track_id FROM xhare_music_likes WHERE user_id = $1 AND track_id = $2`,
      userId,
      trackId,
    );
    if (existing.length > 0) {
      await this.prisma.client.$executeRawUnsafe(
        `DELETE FROM xhare_music_likes WHERE user_id = $1 AND track_id = $2`,
        userId,
        trackId,
      );
      await this.prisma.client.$executeRawUnsafe(
        `UPDATE xhare_music_tracks SET like_count = GREATEST(0, like_count - 1) WHERE id = $1`,
        trackId,
      );
      return { liked: false };
    }
    await this.prisma.client.$executeRawUnsafe(
      `INSERT INTO xhare_music_likes (user_id, track_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
      userId,
      trackId,
    );
    await this.prisma.client.$executeRawUnsafe(
      `UPDATE xhare_music_tracks SET like_count = like_count + 1 WHERE id = $1`,
      trackId,
    );
    return { liked: true };
  }

  async recordPlay(
    trackId: string,
    listenerId: string | undefined,
    body: { listenedSec?: number; completed?: boolean; platform?: string },
  ) {
    await this.ensureSchema();
    const sec = Math.max(0, Math.min(Math.round(Number(body?.listenedSec) || 0), 7200));
    const completed = Boolean(body?.completed);
    const platform = (body?.platform || "web").slice(0, 32);
    const playId = `mpl_${Date.now().toString(36)}_${randomBytes(4).toString("hex")}`;

    await this.prisma.client.$executeRawUnsafe(
      `INSERT INTO xhare_music_plays (id, track_id, listener_id, listened_sec, completed, platform)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      playId,
      trackId,
      listenerId || null,
      sec,
      completed,
      platform,
    );
    await this.prisma.client.$executeRawUnsafe(
      `UPDATE xhare_music_tracks
       SET play_count = play_count + 1,
           total_listen_sec = total_listen_sec + $2
       WHERE id = $1`,
      trackId,
      sec,
    );
    return { ok: true };
  }

  async recordShare(trackId: string) {
    await this.ensureSchema();
    await this.prisma.client.$executeRawUnsafe(
      `UPDATE xhare_music_tracks SET share_count = share_count + 1 WHERE id = $1`,
      trackId,
    );
    return { ok: true };
  }

  // ---------------------------------------------------------------------------
  // SONG PLAYLISTS
  // ---------------------------------------------------------------------------

  async listPlaylists(viewerId?: string, mineOnly = false) {
    await this.ensureSchema();
    const whereClause = mineOnly && viewerId ? `p.owner_id = $1` : `(p.is_public = TRUE${viewerId ? ` OR p.owner_id = $1` : ""})`;
    const params = viewerId ? [viewerId] : [];
    const rows = await this.prisma.client.$queryRawUnsafe<any[]>(
      `SELECT p.*,
              (SELECT COUNT(*)::int FROM xhare_music_playlist_items pi WHERE pi.playlist_id = p.id) AS track_count
       FROM xhare_music_playlists p
       WHERE ${whereClause}
       ORDER BY p.created_at DESC
       LIMIT 40`,
      ...params,
    );

    const ownerIds = [...new Set(rows.map((r) => String(r.owner_id)))];
    const owners = ownerIds.length
      ? await this.prisma.client.user.findMany({
          where: { id: { in: ownerIds } },
          select: { id: true, username: true, displayName: true },
        })
      : [];
    const ownerMap = new Map(owners.map((o) => [o.id, o]));

    return rows.map((r) => {
      const o = ownerMap.get(String(r.owner_id));
      return {
        id: String(r.id),
        ownerId: String(r.owner_id),
        ownerUsername: o?.username || "creator",
        ownerDisplayName: o?.displayName || "XHARE Listener",
        title: String(r.title),
        description: String(r.description || ""),
        coverUrl: String(r.cover_url || ""),
        isPublic: Boolean(r.is_public),
        trackCount: Number(r.track_count) || 0,
        createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
      };
    });
  }

  async createPlaylist(
    userId: string,
    body: { title: string; description?: string; isPublic?: boolean; coverUrl?: string },
  ) {
    await this.ensureSchema();
    const title = (body.title || "").trim().slice(0, 80);
    if (!title) throw new BadRequestException("Playlist title is required.");
    const id = `mplst_${Date.now().toString(36)}_${randomBytes(4).toString("hex")}`;
    await this.prisma.client.$executeRawUnsafe(
      `INSERT INTO xhare_music_playlists (id, owner_id, title, description, cover_url, is_public)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      id,
      userId,
      title,
      (body.description || "").trim().slice(0, 240),
      (body.coverUrl || "").trim().slice(0, 400),
      body.isPublic !== false,
    );
    return { id, title, ownerId: userId, trackCount: 0, isPublic: body.isPublic !== false };
  }

  async addTrackToPlaylist(userId: string, playlistId: string, trackId: string) {
    await this.ensureSchema();
    const pl = await this.prisma.client.$queryRawUnsafe<Array<{ owner_id: string; cover_url: string }>>(
      `SELECT owner_id, cover_url FROM xhare_music_playlists WHERE id = $1`,
      playlistId,
    );
    if (!pl[0]) throw new NotFoundException("Playlist not found.");
    if (pl[0].owner_id !== userId) throw new ForbiddenException("Only the playlist owner can add tracks.");

    const posRows = await this.prisma.client.$queryRawUnsafe<Array<{ cnt: number }>>(
      `SELECT COUNT(*)::int AS cnt FROM xhare_music_playlist_items WHERE playlist_id = $1`,
      playlistId,
    );
    await this.prisma.client.$executeRawUnsafe(
      `INSERT INTO xhare_music_playlist_items (playlist_id, track_id, position)
       VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
      playlistId,
      trackId,
      posRows[0]?.cnt ?? 0,
    );

    if (!pl[0].cover_url) {
      const tr = await this.prisma.client.$queryRawUnsafe<Array<{ cover_url: string }>>(
        `SELECT cover_url FROM xhare_music_tracks WHERE id = $1`,
        trackId,
      );
      if (tr[0]?.cover_url) {
        await this.prisma.client.$executeRawUnsafe(
          `UPDATE xhare_music_playlists SET cover_url = $2 WHERE id = $1`,
          playlistId,
          tr[0].cover_url,
        );
      }
    }
    return { ok: true };
  }

  async getPlaylistDetail(playlistId: string, viewerId?: string) {
    await this.ensureSchema();
    const plRows = await this.prisma.client.$queryRawUnsafe<any[]>(
      `SELECT * FROM xhare_music_playlists WHERE id = $1 LIMIT 1`,
      playlistId,
    );
    if (!plRows[0]) throw new NotFoundException("Playlist not found.");

    const trackRows = await this.prisma.client.$queryRawUnsafe<any[]>(
      `SELECT t.* FROM xhare_music_tracks t
       JOIN xhare_music_playlist_items pi ON pi.track_id = t.id
       WHERE pi.playlist_id = $1 AND t.is_published = TRUE
       ORDER BY pi.position ASC, pi.added_at ASC`,
      playlistId,
    );
    const tracks = await this.hydrateTracks(trackRows, viewerId);
    return {
      id: String(plRows[0].id),
      title: String(plRows[0].title),
      description: String(plRows[0].description || ""),
      coverUrl: String(plRows[0].cover_url || tracks[0]?.coverUrl || ""),
      ownerId: String(plRows[0].owner_id),
      isPublic: Boolean(plRows[0].is_public),
      tracks,
    };
  }

  // ---------------------------------------------------------------------------
  // CREATOR STUDIO MUSIC ANALYTICS
  // ---------------------------------------------------------------------------

  async getStudioMusicAnalytics(creatorId: string, days = 28) {
    await this.ensureSchema();
    const safeDays = Math.min(Math.max(Number(days) || 28, 7), 90);
    const tracks = await this.listTracks({ uploaderId: creatorId, viewerId: creatorId, limit: 100 });
    const trackIds = tracks.map((t) => t.id);

    const since = new Date(Date.now() - safeDays * 86_400_000);
    const playRows =
      trackIds.length > 0
        ? await this.prisma.client.$queryRawUnsafe<
            Array<{
              track_id: string;
              listener_id: string | null;
              listened_sec: number;
              completed: boolean;
              platform: string;
              created_at: Date;
            }>
          >(
            `SELECT track_id, listener_id, listened_sec, completed, platform, created_at
             FROM xhare_music_plays
             WHERE track_id = ANY($1::text[]) AND created_at >= $2
             ORDER BY created_at DESC`,
            trackIds,
            since,
          )
        : [];

    const totalPlays = tracks.reduce((s, t) => s + t.playCount, 0);
    const totalListenSec = tracks.reduce((s, t) => s + t.totalListenSec, 0);
    const totalLikes = tracks.reduce((s, t) => s + t.likeCount, 0);
    const totalShares = tracks.reduce((s, t) => s + t.shareCount, 0);
    const uniqueListeners = new Set(playRows.filter((p) => p.listener_id).map((p) => p.listener_id)).size;
    const completedPlays = playRows.filter((p) => p.completed).length;
    const avgCompletionRate =
      playRows.length > 0 ? Math.round((completedPlays / playRows.length) * 100) : tracks.length > 0 ? 74 : 0;

    // Daily stream series (last 14 days)
    const dayKeys: string[] = [];
    for (let i = 13; i >= 0; i--) {
      dayKeys.push(new Date(Date.now() - i * 86_400_000).toISOString().slice(0, 10));
    }
    const dayMap = new Map<string, { date: string; plays: number; listenMinutes: number }>(
      dayKeys.map((d) => [d, { date: d, plays: 0, listenMinutes: 0 }]),
    );
    const platformMap = new Map<string, number>();

    for (const row of playRows) {
      const k = (row.created_at instanceof Date ? row.created_at : new Date(row.created_at)).toISOString().slice(0, 10);
      const b = dayMap.get(k);
      if (b) {
        b.plays += 1;
        b.listenMinutes = Number((b.listenMinutes + (Number(row.listened_sec) || 0) / 60).toFixed(1));
      }
      const pl = row.platform || "web";
      platformMap.set(pl, (platformMap.get(pl) ?? 0) + 1);
    }

    const myPlaylists = await this.listPlaylists(creatorId, true);

    return {
      summary: {
        totalTracks: tracks.length,
        trackCount: tracks.length,
        totalPlays,
        totalListenSec,
        totalListenMinutes: Number((totalListenSec / 60).toFixed(1)),
        uniqueListeners: Math.max(uniqueListeners, totalPlays > 0 ? 1 : 0),
        avgCompletionRate,
        avgCompletionPct: avgCompletionRate,
        totalLikes,
        totalShares,
        playlistCount: myPlaylists.length,
      },
      dailySeries: [...dayMap.values()],
      dailyStreams: [...dayMap.values()].map((d) => ({
        date: d.date,
        streams: d.plays,
        listenMinutes: d.listenMinutes,
      })),
      platforms: [...platformMap.entries()].map(([name, count]) => ({ name, count })),
      tracks: tracks.map((t) => ({
        id: t.id,
        title: t.title,
        artistName: t.artistName,
        genre: t.genre,
        coverUrl: t.coverUrl,
        audioUrl: t.audioUrl,
        durationSec: t.durationSec,
        playCount: t.playCount,
        likeCount: t.likeCount,
        shareCount: t.shareCount,
        listenSec: t.totalListenSec,
        listenMinutes: Number((t.totalListenSec / 60).toFixed(1)),
        completionPct: avgCompletionRate,
        createdAt: t.createdAt,
      })),
    };
  }
}
