#!/usr/bin/env node
'use strict';

/**
 * XHARE v1.0.12 Google Play Early Access (Google Group + Play Store) Branded Emailer.
 *
 * SAFE DEFAULTS:
 *   - Running with NO send flag runs `--dry-run` (writes preview HTML, sends ZERO emails).
 *   - `--test-to you@gmail.com` sends ONE preview email for inbox inspection.
 *   - `--send-all --confirm` sends to all unique non-deleted @gmail.com registered users
 *     (merged & deduplicated with optional CSV), throttled safely at 1 email / 1.2s,
 *     with resumable tracking in `/tmp/sent_early_access_v12.log` (never duplicates).
 *
 * Usage on VPS (/home/ubuntu/axhare):
 *   node scripts/send-early-access-v12.cjs --dry-run
 *   node scripts/send-early-access-v12.cjs --test-to sahannawarathne2004@gmail.com
 *   node scripts/send-early-access-v12.cjs --send-all --confirm
 *
 * Reads SMTP_* and DATABASE_URL purely from environment / .env (no hardcoded secrets).
 */

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const GROUP_URL = 'https://groups.google.com/g/xhare-testers';
const PLAY_OPTIN_URL = 'https://play.google.com/apps/testing/cc.xhare.xhare_mobile';
const PLAY_STORE_URL = 'https://play.google.com/store/apps/details?id=cc.xhare.xhare_mobile';
const APP_PAGE_URL = 'https://xhare.cc/app';
const LOGO_URL = 'https://xhare.cc/images/logo.png';
const SUPPORT_EMAIL = 'sahannawarathne2004@gmail.com';
const SENT_LOG_PATH = '/tmp/sent_early_access_v12.log';
const PREVIEW_PATH = '/tmp/xhare_early_access_v12_preview.html';
const DEFAULT_CSV = '/tmp/xhare_gmail_testers.csv';
const THROTTLE_MS = 1200;

const SUBJECT = 'XHARE Android v1.0.12 is LIVE on Google Play — Sinhala AI Audio & Free HD Downloads';

function parseEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return {};
  const out = {};
  const raw = fs.readFileSync(filePath, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const idx = trimmed.indexOf('=');
    if (idx <= 0) continue;
    const key = trimmed.slice(0, idx).trim();
    let val = trimmed.slice(idx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    out[key] = val;
  }
  return out;
}

function loadConfig() {
  const rootEnv = parseEnvFile('/home/ubuntu/axhare/.env');
  const apiEnv = parseEnvFile('/home/ubuntu/axhare/apps/api/.env');
  return { ...rootEnv, ...apiEnv, ...process.env };
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function isValidGmail(email) {
  const clean = String(email || '').trim().toLowerCase();
  return /^[a-z0-9._%+-]+@gmail\.com$/.test(clean);
}

function loadRecipients(cfg) {
  const set = new Set();

  // 1. Live Postgres real @gmail.com registered users (non-deleted)
  if (cfg.DATABASE_URL) {
    const dbUrl = cfg.DATABASE_URL.split('?')[0];
    try {
      const out = execFileSync(
        'psql',
        [
          dbUrl,
          '-t',
          '-A',
          '-c',
          "SELECT DISTINCT lower(trim(email)) FROM users WHERE deleted_at IS NULL AND lower(trim(email)) LIKE '%@gmail.com' ORDER BY 1;",
        ],
        { encoding: 'utf8', timeout: 15000 },
      );
      for (const ln of out.split(/\r?\n/)) {
        const e = ln.trim().toLowerCase();
        if (isValidGmail(e)) set.add(e);
      }
    } catch (err) {
      console.error('Warning: could not query Postgres users:', err.message);
    }
  }

  // 2. Merge optional historical testers CSV (deduplicated)
  if (fs.existsSync(DEFAULT_CSV)) {
    const csv = fs.readFileSync(DEFAULT_CSV, 'utf8');
    const matches = csv.match(/[a-zA-Z0-9._%+-]+@gmail\.com/g) || [];
    for (const m of matches) {
      const e = m.trim().toLowerCase();
      if (isValidGmail(e)) set.add(e);
    }
  }

  return Array.from(set).sort();
}

function loadSentSet() {
  const sent = new Set();
  if (!fs.existsSync(SENT_LOG_PATH)) return sent;
  const raw = fs.readFileSync(SENT_LOG_PATH, 'utf8');
  for (const ln of raw.split(/\r?\n/)) {
    const parts = ln.split('\t');
    const email = (parts[1] || parts[0] || '').trim().toLowerCase();
    if (isValidGmail(email)) sent.add(email);
  }
  return sent;
}

function buildHtml(recipientEmail) {
  const safeEmail = escapeHtml(recipientEmail);
  const preheader =
    'v1.0.12 is LIVE! Join our Google Group & install/update XHARE on Google Play (20.5 MB) for 100+ Sinhala AI dubbed HD videos & free 1080p offline saving.';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1.0" />
  <meta name="color-scheme" content="light" />
  <title>${escapeHtml(SUBJECT)}</title>
</head>
<body style="margin:0;padding:0;background-color:#f4f5f7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#111111;-webkit-font-smoothing:antialiased;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;">${escapeHtml(preheader)}</div>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f4f5f7;padding:28px 14px 40px 14px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:580px;margin:0 auto;">

          <!-- Centered XHARE Logo -->
          <tr>
            <td align="center" style="padding:2px 0 22px 0;">
              <a href="https://xhare.cc" style="text-decoration:none;display:inline-block;">
                <div style="display:inline-block;background:#ffffff;border:1px solid #e5e7eb;border-radius:14px;padding:9px;box-shadow:0 2px 10px rgba(15,23,42,0.06);">
                  <img src="${LOGO_URL}" alt="XHARE" width="38" height="38" style="display:block;width:38px;height:38px;border:0;" />
                </div>
                <div style="margin-top:8px;font-size:11.5px;font-weight:800;letter-spacing:0.28em;color:#18181b;text-transform:uppercase;">XHARE</div>
              </a>
            </td>
          </tr>

          <!-- CARD 1: HERO -->
          <tr>
            <td style="background-color:#fff5f7;background-image:radial-gradient(circle at 92% 10%, rgba(254,44,85,0.11) 0%, rgba(254,44,85,0) 48%), radial-gradient(circle at 8% 90%, rgba(251,191,36,0.10) 0%, rgba(251,191,36,0) 45%), linear-gradient(155deg, #ffffff 0%, #fff6f8 55%, #ffffff 100%);border:1px solid #f2dde3;border-radius:26px;padding:32px 28px;box-shadow:0 8px 24px rgba(15,23,42,0.04);">
              <table role="presentation" cellspacing="0" cellpadding="0" style="margin:0 0 18px 0;">
                <tr>
                  <td style="background-color:#ffe4ec;border-radius:999px;padding:5px 12px;font-size:10.5px;font-weight:800;letter-spacing:0.09em;text-transform:uppercase;color:#d91b42;">
                    Early Access &middot; v1.0.12 Live
                  </td>
                </tr>
              </table>

              <p style="margin:0 0 8px 0;font-size:13.5px;color:#52525b;font-weight:500;line-height:1.5;">
                Official Android update ready for <strong style="color:#111111;">${safeEmail}</strong>
              </p>
              <h1 style="margin:0 0 20px 0;font-size:30px;line-height:1.16;font-weight:800;color:#09090b;letter-spacing:-0.6px;">
                XHARE v1.0.12 is <span style="color:#fe2c55;">here.</span>
              </h1>

              <!-- 3 Numbered Editorial Steps -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:0 0 24px 0;border-collapse:collapse;">
                <tr>
                  <td width="34" style="padding:10px 0;border-bottom:1px dashed #e4e4e7;vertical-align:middle;">
                    <span style="display:inline-block;width:24px;height:24px;line-height:24px;text-align:center;border-radius:999px;background-color:#ffdbe6;color:#9d174d;font-size:10.5px;font-weight:800;">01</span>
                  </td>
                  <td style="padding:10px 0 10px 10px;border-bottom:1px dashed #e4e4e7;font-size:13.5px;color:#18181b;line-height:1.45;vertical-align:middle;">
                    Tap <strong style="color:#09090b;">Join Early Access Group</strong> with your Play Store Gmail <em>(takes 5 sec)</em>
                  </td>
                </tr>
                <tr>
                  <td width="34" style="padding:10px 0;border-bottom:1px dashed #e4e4e7;vertical-align:middle;">
                    <span style="display:inline-block;width:24px;height:24px;line-height:24px;text-align:center;border-radius:999px;background-color:#fef08a;color:#854d0e;font-size:10.5px;font-weight:800;">02</span>
                  </td>
                  <td style="padding:10px 0 10px 10px;border-bottom:1px dashed #e4e4e7;font-size:13.5px;color:#18181b;line-height:1.45;vertical-align:middle;">
                    Tap <strong style="color:#09090b;">Become a tester</strong> &rarr; install or update <strong style="color:#09090b;">XHARE (20.5 MB)</strong> on Google Play
                  </td>
                </tr>
                <tr>
                  <td width="34" style="padding:10px 0;vertical-align:middle;">
                    <span style="display:inline-block;width:24px;height:24px;line-height:24px;text-align:center;border-radius:999px;background-color:#bbf7d0;color:#166534;font-size:10.5px;font-weight:800;">03</span>
                  </td>
                  <td style="padding:10px 0 10px 10px;font-size:13.5px;color:#18181b;line-height:1.45;vertical-align:middle;">
                    Open the app &amp; keep it installed for <strong style="color:#09090b;">14 days</strong> <em>(do not uninstall!)</em>
                  </td>
                </tr>
              </table>

              <table role="presentation" cellspacing="0" cellpadding="0">
                <tr>
                  <td style="vertical-align:middle;">
                    <a href="${GROUP_URL}" style="display:inline-block;background-color:#111111;color:#ffffff;text-decoration:none;font-size:13.5px;font-weight:700;padding:12px 22px;border-radius:999px;line-height:1.2;">
                      1. Join Group &rarr;
                    </a>
                  </td>
                  <td style="vertical-align:middle;padding-left:14px;">
                    <a href="${PLAY_OPTIN_URL}" style="display:inline-block;background-color:#fe2c55;color:#ffffff;text-decoration:none;font-size:13.5px;font-weight:700;padding:12px 20px;border-radius:999px;line-height:1.2;">
                      2. Get on Google Play
                    </a>
                  </td>
                </tr>
              </table>
              <p style="margin:14px 0 0 0;font-size:12px;color:#71717a;">
                Or use our guided 2-tap page anytime: <a href="${APP_PAGE_URL}" style="color:#d91b42;font-weight:700;text-decoration:none;">xhare.cc/app</a>
              </p>
            </td>
          </tr>

          <tr><td height="16"></td></tr>

          <!-- CARD 2: WHAT'S NEW IN v1.0.12 -->
          <tr>
            <td style="background-color:#ffffff;border:1px solid #e5e7eb;border-radius:24px;padding:26px 26px 24px 26px;box-shadow:0 4px 16px rgba(15,23,42,0.03);">
              <p style="margin:0 0 6px 0;font-size:11px;font-weight:800;letter-spacing:0.08em;text-transform:uppercase;color:#d91b42;text-align:center;">
                01 / What&rsquo;s New in v1.0.12
              </p>
              <h2 style="margin:0 0 10px 0;font-size:20px;line-height:1.25;font-weight:800;color:#0f172a;text-align:center;">
                Sinhala AI Audio, Free HD Offline &amp; Rich Chat
              </h2>
              <p style="margin:0 0 18px 0;font-size:13px;line-height:1.55;color:#52525b;text-align:center;">
                Switch between Original (EN) and natural <strong>&#3523;&#3538;&#3458;&#3524;&#3517; (AI)</strong> narration across <strong>100+ videos</strong> with background music kept intact, save 1080p MP4s offline inside the app in our brand-new red Download sheet, and chat live between Mobile &amp; Web with voice notes, photo attachments, reactions &amp; 9 arcade games.
              </p>

              <div style="background-color:#fff1f4;border:1px solid #ffd6e0;border-radius:16px;padding:16px 18px;">
                <p style="margin:0 0 8px 0;font-size:12.5px;color:#18181b;line-height:1.6;">
                  <strong>Already installed v1.0.9?</strong> We moved our tester list to a Google Group so updates are faster:<br />
                  1. Join <a href="${GROUP_URL}" style="color:#d91b42;font-weight:700;text-decoration:none;">xhare-testers@googlegroups.com</a> once<br />
                  2. Open <a href="${PLAY_STORE_URL}" style="color:#d91b42;font-weight:700;text-decoration:none;">Google Play</a> and tap <strong>Update</strong> (no need to uninstall!)
                </p>
                <a href="${APP_PAGE_URL}" style="display:inline-block;margin-top:6px;background-color:#111111;color:#ffffff;text-decoration:none;font-size:12.5px;font-weight:700;padding:9px 18px;border-radius:999px;">
                  Open 2-Step Install Guide
                </a>
              </div>
            </td>
          </tr>

          <tr><td height="16"></td></tr>

          <!-- CARD 3: SINHALA -->
          <tr>
            <td style="background-color:#ffffff;border:1px solid #e5e7eb;border-radius:24px;padding:24px 26px;box-shadow:0 4px 16px rgba(15,23,42,0.03);">
              <p style="margin:0 0 6px 0;font-size:11px;font-weight:800;letter-spacing:0.06em;color:#15803d;text-align:center;">
                02 / සිංහලෙන් කෙටියෙන්
              </p>
              <h2 style="margin:0 0 12px 0;font-size:18px;line-height:1.35;font-weight:800;color:#0f172a;text-align:center;">
                දවස් 14ක් XHARE Try කරලා අදහස් එවන්න
              </h2>
              <div style="background-color:#ecfdf5;border:1px solid #bbf7d0;border-radius:16px;padding:15px 18px;font-size:13px;line-height:1.7;color:#14532d;">
                <strong>XHARE Android v1.0.12</strong> (20.5 MB) දැන් Google Play Early Access LIVE! සිංහල AI හඬකැවූ HD වීඩියෝ 100+, නොමිලේ 1080p Offline Save, සහ Voice Notes/Photos එක්ක Real-time Chat අලුතින්ම එක් කළා.<br /><br />
                <strong>1.</strong> ඔයාගේ Play Store Gmail එකෙන් උඩ <strong>&ldquo;1. Join Group&rdquo;</strong> click කරලා <strong>&ldquo;Join group&rdquo;</strong> දෙන්න.<br />
                <strong>2.</strong> ඊළඟට <strong>&ldquo;2. Get on Google Play&rdquo;</strong> click කරලා <strong>&ldquo;Become a tester&rdquo;</strong> &rarr; <strong>Install / Update</strong> කරගන්න.<br />
                <strong>3.</strong> <strong>දවස් 14ක් uninstall නොකර</strong> පාවිච්චි කරලා ඔයාගේ අදහස් අපිට එවන්න. (කිසිම spam email එකක් එන්නේ නැහැ!)
              </div>
              <p style="margin:14px 0 0 0;font-size:12px;color:#71717a;text-align:center;">
                Found a bug or have an idea? Reply to <a href="mailto:${SUPPORT_EMAIL}" style="color:#111111;font-weight:700;text-decoration:underline;">${SUPPORT_EMAIL}</a>
              </p>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td align="center" style="padding:20px 10px 4px 10px;font-size:11.5px;color:#71717a;line-height:1.6;">
              <strong>Team XHARE</strong> &middot; <a href="https://xhare.cc" style="color:#71717a;text-decoration:none;">xhare.cc</a> &middot; <a href="https://xhare.cc/privacy" style="color:#71717a;text-decoration:none;">Privacy</a><br />
              You received this because you registered an account on xhare.cc.
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function buildText(recipientEmail) {
  return [
    `XHARE Android v1.0.12 is LIVE on Google Play (${recipientEmail})`,
    '',
    '100+ Sinhala (AI) dubbed HD videos, free 1080p offline saving, voice-note & photo chat, LIVE streams & 9 arcade games (only 20.5 MB).',
    '',
    'How to install or update (2 steps):',
    `1. Join Early Access Google Group (same Gmail as Play Store): ${GROUP_URL}`,
    `2. Become a tester & download on Google Play: ${PLAY_OPTIN_URL}`,
    `   (Already a tester? Update directly: ${PLAY_STORE_URL})`,
    '3. Open XHARE & keep it installed for 14 days (do not uninstall!).',
    '',
    `Guided 2-step page: ${APP_PAGE_URL}`,
    `Support & feedback: ${SUPPORT_EMAIL}`,
    '',
    'Team XHARE · https://xhare.cc',
  ].join('\n');
}

function createTransporter(cfg) {
  const candidates = [
    '/home/ubuntu/axhare/apps/api/node_modules/nodemailer',
    '/home/ubuntu/axhare/apps/worker/node_modules/nodemailer',
    'nodemailer',
  ];
  let nodemailer = null;
  for (const c of candidates) {
    try {
      nodemailer = require(c);
      break;
    } catch {
      // try next
    }
  }
  if (!nodemailer) {
    throw new Error('nodemailer not found. Run this script on the VPS inside /home/ubuntu/axhare.');
  }
  const host = cfg.SMTP_HOST;
  const user = cfg.SMTP_USER;
  const pass = cfg.SMTP_PASS;
  if (!host || !user || !pass) {
    throw new Error('Missing SMTP_HOST / SMTP_USER / SMTP_PASS in environment or apps/api/.env.');
  }
  const port = Number(cfg.SMTP_PORT || 465);
  const secure = cfg.SMTP_SECURE ? cfg.SMTP_SECURE === 'true' : port === 465;
  return nodemailer.createTransport({ host, port, secure, auth: { user, pass } });
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function main() {
  const args = process.argv.slice(2);
  const testIdx = args.indexOf('--test-to');
  const testTo = testIdx >= 0 ? (args[testIdx + 1] || '').trim().toLowerCase() : '';
  const sendAll = args.includes('--send-all');
  const confirmed = args.includes('--confirm');
  const cfg = loadConfig();
  const from = cfg.SMTP_FROM || `XHARE <${cfg.SMTP_USER || 'noreply@xhare.cc'}>`;

  if (testTo) {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(testTo)) {
      console.error('Invalid --test-to email.');
      process.exit(1);
    }
    const transporter = createTransporter(cfg);
    await transporter.sendMail({
      from,
      to: testTo,
      replyTo: SUPPORT_EMAIL,
      subject: `[TEST] ${SUBJECT}`,
      text: buildText(testTo),
      html: buildHtml(testTo),
    });
    console.log(`TEST_EMAIL_SENT -> ${testTo}`);
    return;
  }

  const recipients = loadRecipients(cfg);
  const alreadySent = loadSentSet();
  const pending = recipients.filter((e) => !alreadySent.has(e));

  fs.writeFileSync(PREVIEW_PATH, buildHtml('you@gmail.com'), 'utf8');
  console.log(`PREVIEW_WRITTEN=${PREVIEW_PATH}`);
  console.log(`TOTAL_UNIQUE_GMAIL=${recipients.length}`);
  console.log(`ALREADY_SENT=${alreadySent.size}`);
  console.log(`PENDING=${pending.length}`);

  if (!sendAll) {
    console.log('MODE=DRY_RUN (0 emails sent). Pass --test-to <email> or --send-all --confirm to send.');
    return;
  }
  if (!confirmed) {
    console.error('Refusing to bulk send without explicit --confirm flag.');
    process.exit(2);
  }

  const transporter = createTransporter(cfg);
  let ok = 0;
  let fail = 0;
  for (let i = 0; i < pending.length; i += 1) {
    const email = pending[i];
    try {
      await transporter.sendMail({
        from,
        to: email,
        replyTo: SUPPORT_EMAIL,
        subject: SUBJECT,
        text: buildText(email),
        html: buildHtml(email),
      });
      fs.appendFileSync(SENT_LOG_PATH, `${new Date().toISOString()}\t${email}\n`, 'utf8');
      ok += 1;
      if (ok % 10 === 0 || i === pending.length - 1) {
        console.log(`PROGRESS ${i + 1}/${pending.length} (sent=${ok}, failed=${fail})`);
      }
    } catch (err) {
      fail += 1;
      console.error(`FAILED [${i + 1}/${pending.length}]: ${err.message}`);
    }
    if (i < pending.length - 1) {
      await sleep(THROTTLE_MS);
    }
  }
  console.log(`DONE sent=${ok} failed=${fail} total_logged=${alreadySent.size + ok}`);
}

main().catch((err) => {
  console.error('FATAL:', err.message);
  process.exit(1);
});
