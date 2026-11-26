import assert from 'node:assert/strict';
import test from 'node:test';
import { attachAdaptiveHls, connectionTarget, levelAtOrBelow, parseMasterPlaylist, type AdaptiveHls } from './adaptive-playback';

test('poor connections start at 240p/360p; normal connections target 480p', () => {
  assert.equal(connectionTarget(), 480);
  assert.equal(connectionTarget({ saveData: true, downlink: 20 }), 240);
  assert.equal(connectionTarget({ effectiveType: 'slow-2g' }), 240);
  assert.equal(connectionTarget({ downlink: 0.5 }), 240);
  assert.equal(connectionTarget({ effectiveType: '3g' }), 360);
  assert.equal(connectionTarget({ downlink: 1.2 }), 360);
});

test('resolution selection uses the short side for portrait video and tolerates unsorted ladders', () => {
  const levels = [{ width: 720, height: 1280 }, { width: 240, height: 426 }, { width: 480, height: 854 }];
  assert.equal(levelAtOrBelow(levels, 480), 2);
  assert.equal(levelAtOrBelow(levels, 360), 1);
  assert.equal(levelAtOrBelow(levels, 100), 1);
  assert.equal(levelAtOrBelow([], 480), -1);
});

test('native HLS discovers actual relative and absolute renditions', () => {
  const variants = parseMasterPlaylist('#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=800000,RESOLUTION=640x360\n360p/video.m3u8\n#EXT-X-STREAM-INF:RESOLUTION=720x1280\n/720p.m3u8\n', 'https://cdn.example.test/id/master.m3u8');
  assert.equal(variants.length, 2);
  assert.equal(variants[0]!.src, 'https://cdn.example.test/id/360p/video.m3u8');
  assert.equal(variants[1]!.src, 'https://cdn.example.test/720p.m3u8');
});

test('HLS caps Auto at 480p, starts at SD, bounds recovery, and cleans up handlers', () => {
  const events = new Map<string, (...args: any[]) => void>();
  let recovered = 0;
  const hls: AdaptiveHls = {
    levels: [{ width: 426, height: 240 }, { width: 854, height: 480 }, { width: 1280, height: 720 }],
    on: (name, handler) => { events.set(name, handler); },
    off: (name) => { events.delete(name); },
    recoverMediaError: () => { recovered++; },
  };
  const cleanup = attachAdaptiveHls(hls);
  events.get('hlsManifestParsed')!();
  assert.equal(hls.autoLevelCapping, 1);
  assert.equal(hls.startLevel, 1);
  for (let i = 0; i < 6; i++) events.get('hlsError')!('hlsError', { fatal: true, type: 'mediaError' });
  assert.equal(recovered, 2);
  cleanup();
  assert.equal(events.size, 0);
});
