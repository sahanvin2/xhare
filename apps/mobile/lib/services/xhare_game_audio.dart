// ignore_for_file: avoid_print
import 'dart:math' as math;
import 'dart:typed_data';

import 'package:audioplayers/audioplayers.dart';

class _NoteSpec {
  final double freq;
  final double startSec;
  final double durSec;
  final double vol;
  final double slideToFreq;
  final double overtone2;

  const _NoteSpec(
    this.freq,
    this.startSec,
    this.durSec, {
    this.vol = 0.24,
    this.slideToFreq = 0,
    this.overtone2 = 0.14,
  });
}

class _WoodTapSpec {
  final double startSec;
  final double pitchHz;
  final double vol;

  const _WoodTapSpec(this.startSec, this.pitchHz, {this.vol = 0.26});
}

/// Studio-quality procedural WAV synthesizer & player pool for XHARE Arcade.
/// Synthesizes each SFX once into cached 22.05kHz PCM WAV buffers with harmonic
/// shaping, wooden cup noise bursts for dice rolls, and compressor-like soft clipping.
class XhareGameAudio {
  XhareGameAudio._();

  static const int _sampleRate = 22050;
  static final Map<String, Uint8List> _cache = {};
  static final List<AudioPlayer> _pool = List.generate(4, (_) => AudioPlayer());
  static int _poolIdx = 0;
  static bool muted = false;

  static Future<void> _playCached(String key, Uint8List Function() builder) async {
    if (muted) return;
    try {
      final wav = _cache.putIfAbsent(key, builder);
      final player = _pool[_poolIdx % _pool.length];
      _poolIdx = (_poolIdx + 1) % _pool.length;
      await player.stop();
      await player.setSource(BytesSource(wav));
      await player.resume();
    } catch (_) {}
  }

  /// Realistic wooden cup shake & board settle tumble when rolling dice.
  static Future<void> playDiceRoll() => _playCached('dice_roll', () {
        return _mixToWav(0.34, woodTaps: const [
          _WoodTapSpec(0.00, 260, vol: 0.26),
          _WoodTapSpec(0.046, 350, vol: 0.30),
          _WoodTapSpec(0.088, 290, vol: 0.28),
          _WoodTapSpec(0.138, 395, vol: 0.32),
          _WoodTapSpec(0.186, 315, vol: 0.25),
          _WoodTapSpec(0.245, 235, vol: 0.36),
        ]);
      });

  /// Warm wooden/ceramic piece placement or card flip.
  static Future<void> playMove() => _playCached('move', () {
        return _mixToWav(
          0.095,
          notes: const [_NoteSpec(420, 0, 0.075, vol: 0.20, slideToFreq: 540, overtone2: 0.08)],
          woodTaps: const [_WoodTapSpec(0, 320, vol: 0.14)],
        );
      });

  /// Crisp opponent capture / match pop.
  static Future<void> playCapture() => _playCached('capture', () {
        return _mixToWav(0.23, notes: const [
          _NoteSpec(440, 0.0, 0.095, vol: 0.24, slideToFreq: 660, overtone2: 0.2),
          _NoteSpec(784, 0.06, 0.14, vol: 0.22, overtone2: 0.12),
        ]);
      });

  /// Rolled a 6, token reached Home, or shield/bonus sparkle.
  static Future<void> playBonus() => _playCached('bonus', () {
        return _mixToWav(0.42, notes: const [
          _NoteSpec(587.33, 0.00, 0.16, vol: 0.18, overtone2: 0.12),
          _NoteSpec(739.99, 0.055, 0.16, vol: 0.18, overtone2: 0.12),
          _NoteSpec(880.00, 0.11, 0.18, vol: 0.19, overtone2: 0.12),
          _NoteSpec(1174.66, 0.165, 0.24, vol: 0.20, overtone2: 0.08),
        ]);
      });

  /// Arcade pickup / goal chime.
  static Future<void> playPoint() => _playCached('point', () {
        return _mixToWav(0.24, notes: const [
          _NoteSpec(740.0, 0.0, 0.085, vol: 0.20, overtone2: 0.1),
          _NoteSpec(1108.73, 0.055, 0.16, vol: 0.22, overtone2: 0.08),
        ]);
      });

  /// Tight Pong paddle/wall pop.
  static Future<void> playBounce() => _playCached('bounce', () {
        return _mixToWav(0.07, notes: const [
          _NoteSpec(510, 0.0, 0.05, vol: 0.22, slideToFreq: 350, overtone2: 0.05),
        ]);
      });

  /// Smooth damped low drum thud on crash/miss.
  static Future<void> playCrash() => _playCached('crash', () {
        return _mixToWav(
          0.28,
          notes: const [_NoteSpec(150, 0.0, 0.25, vol: 0.34, slideToFreq: 48, overtone2: 0.22)],
          woodTaps: const [_WoodTapSpec(0.0, 120, vol: 0.22)],
        );
      });

  /// Warm euphoric major-9th victory fanfare.
  static Future<void> playWin() => _playCached('win', () {
        return _mixToWav(1.05, notes: const [
          _NoteSpec(130.81, 0.0, 0.28, vol: 0.24, slideToFreq: 98, overtone2: 0.05),
          _NoteSpec(523.25, 0.00, 0.30, vol: 0.22, overtone2: 0.18),
          _NoteSpec(659.25, 0.095, 0.30, vol: 0.22, overtone2: 0.18),
          _NoteSpec(783.99, 0.19, 0.32, vol: 0.22, overtone2: 0.18),
          _NoteSpec(1046.5, 0.285, 0.36, vol: 0.24, overtone2: 0.12),
          _NoteSpec(523.25, 0.38, 0.62, vol: 0.13, overtone2: 0.06),
          _NoteSpec(659.25, 0.38, 0.62, vol: 0.13, overtone2: 0.06),
          _NoteSpec(783.99, 0.38, 0.62, vol: 0.13, overtone2: 0.06),
          _NoteSpec(1174.66, 0.40, 0.62, vol: 0.10, overtone2: 0.04),
        ]);
      });

  /// Gentle, warm marimba sigh on defeat — never harsh or grating.
  static Future<void> playLose() => _playCached('lose', () {
        return _mixToWav(0.85, notes: const [
          _NoteSpec(392.00, 0.00, 0.32, vol: 0.20, overtone2: 0.06),
          _NoteSpec(349.23, 0.14, 0.32, vol: 0.19, overtone2: 0.06),
          _NoteSpec(311.13, 0.28, 0.34, vol: 0.19, overtone2: 0.06),
          _NoteSpec(261.63, 0.42, 0.42, vol: 0.20, overtone2: 0.05),
        ]);
      });

  /// Balanced pleasant fifth chime on draw.
  static Future<void> playDraw() => _playCached('draw', () {
        return _mixToWav(0.66, notes: const [
          _NoteSpec(440.00, 0.00, 0.22, vol: 0.18, overtone2: 0.08),
          _NoteSpec(523.25, 0.16, 0.24, vol: 0.18, overtone2: 0.08),
          _NoteSpec(587.33, 0.32, 0.34, vol: 0.17, overtone2: 0.06),
        ]);
      });

  static Uint8List _mixToWav(
    double totalSec, {
    List<_NoteSpec> notes = const [],
    List<_WoodTapSpec> woodTaps = const [],
  }) {
    final totalSamples = (_sampleRate * totalSec).round();
    final mix = Float64List(totalSamples);

    for (final n in notes) {
      final startIdx = (n.startSec * _sampleRate).round();
      final len = (n.durSec * _sampleRate).round();
      double phase = 0;
      for (int j = 0; j < len && startIdx + j < totalSamples; j++) {
        final t = j / _sampleRate;
        final frac = t / n.durSec;
        final f = n.slideToFreq > 0
            ? n.freq + (n.slideToFreq - n.freq) * frac
            : n.freq;
        phase += 2 * math.pi * f / _sampleRate;
        final attack = (t / 0.009).clamp(0.0, 1.0);
        final decay = math.exp(-frac * 4.2);
        final tail = ((1.0 - frac) * 14.0).clamp(0.0, 1.0);
        final env = attack * decay * tail;
        final wave = math.sin(phase) +
            n.overtone2 * math.sin(phase * 2.0) +
            (n.overtone2 * 0.35) * math.sin(phase * 3.0);
        mix[startIdx + j] += wave * env * n.vol;
      }
    }

    final rng = math.Random(42);
    for (final w in woodTaps) {
      final startIdx = (w.startSec * _sampleRate).round();
      final len = (0.055 * _sampleRate).round();
      double phase = 0;
      double lp = 0;
      for (int j = 0; j < len && startIdx + j < totalSamples; j++) {
        final t = j / _sampleRate;
        final f = w.pitchHz * (1.0 - (t / 0.055) * 0.32);
        phase += 2 * math.pi * f / _sampleRate;
        final clickEnv = math.exp(-t * 110.0);
        final bodyEnv = math.exp(-t * 58.0);
        // Simple 1-pole damped noise burst for crisp wooden clatter
        lp = lp * 0.55 + (rng.nextDouble() * 2 - 1) * 0.45;
        final sample = (lp * clickEnv * 0.55 + math.sin(phase) * bodyEnv * 0.85) * w.vol;
        mix[startIdx + j] += sample;
      }
    }

    final dataSize = totalSamples * 2;
    final buf = ByteData(44 + dataSize);
    void setStr(int offset, String s) {
      for (var i = 0; i < s.length; i++) {
        buf.setUint8(offset + i, s.codeUnitAt(i));
      }
    }

    setStr(0, 'RIFF');
    buf.setUint32(4, 36 + dataSize, Endian.little);
    setStr(8, 'WAVE');
    setStr(12, 'fmt ');
    buf.setUint32(16, 16, Endian.little);
    buf.setUint16(20, 1, Endian.little);
    buf.setUint16(22, 1, Endian.little);
    buf.setUint32(24, _sampleRate, Endian.little);
    buf.setUint32(28, _sampleRate * 2, Endian.little);
    buf.setUint16(32, 2, Endian.little);
    buf.setUint16(34, 16, Endian.little);
    setStr(36, 'data');
    buf.setUint32(40, dataSize, Endian.little);

    for (int i = 0; i < totalSamples; i++) {
      // Soft tanh saturation prevents digital clipping when notes overlap
      final x = mix[i];
      final soft = x.abs() < 0.75 ? x : (x > 0 ? 0.75 + (x - 0.75) * 0.25 : -0.75 + (x + 0.75) * 0.25);
      final pcm = (soft.clamp(-0.98, 0.98) * 32767).round().clamp(-32768, 32767);
      buf.setInt16(44 + i * 2, pcm, Endian.little);
    }
    return buf.buffer.asUint8List();
  }
}
