import { escapeEmailHtml } from "../notification-policy";

export interface EmailVideoHighlight {
  id: string;
  title: string;
  authorHandle: string;
  thumbUrl: string | null;
  durationLabel: string;
  hasSinhalaAi?: boolean;
  url: string;
}

export interface DigestEmailExtras {
  recipientName?: string;
  badge?: string;
  eventType?: string;
  ctaUrl?: string;
  ctaLabel?: string;
  secondaryLabel?: string;
  secondaryUrl?: string;
  highlights?: EmailVideoHighlight[];
}

const LOGO_URL = "https://xhare.cc/images/logo.png";

function renderNumberedRows(
  rows: Array<{ num: string; bg: string; fg: string; html: string }>,
): string {
  const trs = rows
    .map((r, i) => {
      const border = i < rows.length - 1 ? "border-bottom:1px dashed #e5e7eb;" : "";
      return `
        <tr>
          <td width="34" style="padding:10px 0;${border}vertical-align:middle;">
            <span style="display:inline-block;width:24px;height:24px;line-height:24px;text-align:center;border-radius:999px;background-color:${r.bg};color:${r.fg};font-size:10.5px;font-weight:800;">
              ${escapeEmailHtml(r.num)}
            </span>
          </td>
          <td style="padding:10px 0 10px 8px;${border}font-size:13.5px;color:#27272a;line-height:1.5;vertical-align:middle;">
            ${r.html}
          </td>
        </tr>`;
    })
    .join("");
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;">${trs}</table>`;
}

function renderBrandShell(opts: {
  site: string;
  preheader: string;
  badge: string;
  eyebrowHtml: string;
  headlineHtml: string;
  heroBodyHtml: string;
  ctaLabel: string;
  ctaUrl: string;
  secondaryLabel?: string;
  secondaryUrl?: string;
  extraCardsHtml?: string;
  unsubscribeUrl?: string;
}): string {
  const safeSite = escapeEmailHtml(opts.site);
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="color-scheme" content="light" />
  </head>
  <body style="margin:0;padding:0;background-color:#f4f5f7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#18181b;-webkit-font-smoothing:antialiased;">
    <div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;">${escapeEmailHtml(opts.preheader)}</div>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f4f5f7;padding:30px 14px 36px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;margin:0 auto;">
            <!-- Centered XHARE Logo -->
            <tr>
              <td align="center" style="padding:0 0 22px;">
                <a href="${safeSite}" style="text-decoration:none;display:inline-block;">
                  <div style="display:inline-block;background:#ffffff;border:1px solid #e5e7eb;border-radius:14px;padding:8px;box-shadow:0 2px 8px rgba(15,23,42,0.05);">
                    <img src="${LOGO_URL}" width="36" height="36" alt="XHARE" style="display:block;width:36px;height:36px;border:0;" />
                  </div>
                  <div style="margin-top:7px;font-size:11px;font-weight:800;letter-spacing:0.26em;color:#18181b;text-transform:uppercase;">XHARE</div>
                </a>
              </td>
            </tr>

            <!-- Hero Soft-Rose Card -->
            <tr>
              <td style="background-color:#fff5f7;background-image:linear-gradient(155deg,#fff0f4 0%,#fff8fa 46%,#ffffff 100%);border:1px solid #f2e4e9;border-radius:24px;padding:30px 28px;box-shadow:0 8px 24px rgba(15,23,42,0.04);">
                <div style="margin:0 0 18px;">
                  <span style="display:inline-block;background-color:#ffe4ec;color:#c81e4b;font-size:10px;font-weight:800;letter-spacing:0.09em;text-transform:uppercase;padding:5px 12px;border-radius:999px;">
                    ${escapeEmailHtml(opts.badge)}
                  </span>
                </div>
                <p style="margin:0 0 8px;font-size:13.5px;color:#52525b;line-height:1.5;">
                  ${opts.eyebrowHtml}
                </p>
                <h1 style="margin:0 0 18px;font-size:26px;line-height:1.22;font-weight:800;letter-spacing:-0.025em;color:#0f172a;">
                  ${opts.headlineHtml}
                </h1>
                ${opts.heroBodyHtml}
                <table role="presentation" cellpadding="0" cellspacing="0" style="margin-top:24px;">
                  <tr>
                    <td style="vertical-align:middle;">
                      <a href="${escapeEmailHtml(opts.ctaUrl)}" style="display:inline-block;background-color:#111111;color:#ffffff;text-decoration:none;font-size:13.5px;font-weight:700;padding:12px 24px;border-radius:999px;line-height:1.2;">
                        ${escapeEmailHtml(opts.ctaLabel)} &rarr;
                      </a>
                    </td>
                    ${
                      opts.secondaryLabel && opts.secondaryUrl
                        ? `<td style="vertical-align:middle;padding-left:16px;">
                            <a href="${escapeEmailHtml(opts.secondaryUrl)}" style="color:#c81e4b;text-decoration:none;font-size:13px;font-weight:700;">
                              ${escapeEmailHtml(opts.secondaryLabel)}
                            </a>
                          </td>`
                        : ""
                    }
                  </tr>
                </table>
              </td>
            </tr>

            ${opts.extraCardsHtml || ""}

            <!-- Footer -->
            <tr>
              <td align="center" style="padding:24px 12px 4px;font-size:12px;color:#71717a;line-height:1.7;">
                <p style="margin:0 0 4px;">
                  <strong style="color:#27272a;">Team XHARE</strong> &middot;
                  <a href="${safeSite}" style="color:#52525b;text-decoration:none;font-weight:600;">xhare.cc</a>
                </p>
                <p style="margin:0;">
                  <a href="${safeSite}/settings/notifications" style="color:#71717a;text-decoration:none;">Notification preferences</a>${
                    opts.unsubscribeUrl
                      ? ` &middot; <a href="${escapeEmailHtml(opts.unsubscribeUrl)}" style="color:#71717a;text-decoration:none;">Unsubscribe</a>`
                      : ""
                  }
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

function splitAccentHeadline(subject: string): string {
  const clean = subject.trim();
  if (/catch up on xhare/i.test(clean)) {
    return `Catch up on <span style="color:#d92652;">XHARE.</span>`;
  }
  const words = clean.split(/\s+/);
  if (words.length <= 2) {
    return `<span style="color:#d92652;">${escapeEmailHtml(clean)}</span>`;
  }
  const tail = words.slice(-2).join(" ");
  const head = words.slice(0, -2).join(" ");
  return `${escapeEmailHtml(head)} <span style="color:#d92652;">${escapeEmailHtml(tail)}</span>`;
}

function renderVideoHighlightsCard(site: string, highlights: EmailVideoHighlight[]): string {
  if (highlights.length === 0) return "";
  const rows = highlights
    .slice(0, 3)
    .map((v, idx) => {
      const border = idx < Math.min(highlights.length, 3) - 1 ? "border-bottom:1px dashed #e5e7eb;" : "";
      const thumb = v.thumbUrl
        ? `<img src="${escapeEmailHtml(v.thumbUrl)}" width="96" height="58" alt="${escapeEmailHtml(v.title)}" style="display:block;width:96px;height:58px;object-fit:cover;border-radius:10px;border:1px solid #e4e4e7;background:#18181b;" />`
        : `<div style="width:96px;height:58px;border-radius:10px;background:#18181b;color:#ffffff;font-size:11px;font-weight:700;line-height:58px;text-align:center;">XHARE</div>`;
      const siPill = v.hasSinhalaAi
        ? `<span style="display:inline-block;margin-left:6px;background:#ecfdf5;color:#15803d;border:1px solid #bbf7d0;font-size:10px;font-weight:700;padding:1px 6px;border-radius:999px;">සිංහල AI</span>`
        : "";
      return `
        <tr>
          <td width="108" style="padding:11px 0;${border}vertical-align:middle;">
            <a href="${escapeEmailHtml(v.url)}" style="text-decoration:none;display:block;">${thumb}</a>
          </td>
          <td style="padding:11px 0 11px 8px;${border}vertical-align:middle;">
            <a href="${escapeEmailHtml(v.url)}" style="text-decoration:none;color:#0f172a;font-size:13.5px;font-weight:700;line-height:1.35;display:block;">
              ${escapeEmailHtml(v.title.slice(0, 72))}
            </a>
            <div style="margin-top:4px;font-size:11.5px;color:#64748b;">
              @${escapeEmailHtml(v.authorHandle)}${v.durationLabel ? ` &middot; ${escapeEmailHtml(v.durationLabel)}` : ""}${siPill}
            </div>
          </td>
          <td width="58" align="right" style="padding:11px 0;${border}vertical-align:middle;">
            <a href="${escapeEmailHtml(v.url)}" style="display:inline-block;background:#fff1f5;color:#c81e4b;text-decoration:none;font-size:11.5px;font-weight:700;padding:6px 10px;border-radius:999px;">
              Watch
            </a>
          </td>
        </tr>`;
    })
    .join("");

  return `
    <tr><td style="height:14px;line-height:14px;font-size:1px;">&nbsp;</td></tr>
    <tr>
      <td style="background-color:#ffffff;border:1px solid #e9eaee;border-radius:24px;padding:24px 24px;box-shadow:0 4px 16px rgba(15,23,42,0.03);">
        <p style="margin:0 0 6px;font-size:11px;font-weight:800;color:#c81e4b;letter-spacing:0.04em;text-align:center;">
          01 / Fresh on XHARE
        </p>
        <h2 style="margin:0 0 6px;font-size:18px;font-weight:800;color:#0f172a;text-align:center;line-height:1.3;">
          Picked for your feed today
        </h2>
        <p style="margin:0 0 14px;font-size:12.5px;color:#64748b;text-align:center;">
          Watch with Original EN or සිංහල (AI) audio &amp; subtitles straight on xhare.cc
        </p>
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;">
          ${rows}
        </table>
        <div style="margin-top:16px;text-align:center;">
          <a href="${escapeEmailHtml(site)}/explore" style="display:inline-block;background:#111111;color:#ffffff;text-decoration:none;font-size:12.5px;font-weight:700;padding:9px 20px;border-radius:999px;">
            Browse All Videos &rarr;
          </a>
        </div>
      </td>
    </tr>`;
}

export function renderDigestEmailHtml(opts: {
  site: string;
  to: string;
  subject: string;
  text: string;
  unsubscribeUrl?: string;
  extras?: DigestEmailExtras;
}): string {
  const ex = opts.extras ?? {};
  const isCatchUp = ex.eventType === "INACTIVITY_REMINDER" || /catch up/i.test(opts.subject);
  const badge =
    ex.badge ||
    (isCatchUp
      ? "WEEKLY CATCH UP"
      : ex.eventType === "CREATOR_UPDATE"
        ? "CREATOR UPDATE"
        : ex.eventType === "ANNOUNCEMENT"
          ? "XHARE UPDATE"
          : "ACTIVITY UPDATE");

  const eyebrowHtml = ex.recipientName
    ? `Hi <strong>${escapeEmailHtml(ex.recipientName)}</strong> &middot; ${escapeEmailHtml(opts.to)}`
    : `Update for <strong>${escapeEmailHtml(opts.to)}</strong>`;

  const heroBodyHtml = isCatchUp
    ? `
      <p style="margin:0 0 14px;font-size:14px;color:#3f3f46;line-height:1.65;">
        ${escapeEmailHtml(opts.text)}
      </p>
      ${renderNumberedRows([
        {
          num: "01",
          bg: "#fce7f3",
          fg: "#be185d",
          html: `<strong>1,700+ HD videos</strong> now streaming on For You &amp; Explore`,
        },
        {
          num: "02",
          bg: "#fef3c7",
          fg: "#b45309",
          html: `Try our new <strong>සිංහල (AI) voice-over &amp; subtitles</strong> right inside the player`,
        },
        {
          num: "03",
          bg: "#dcfce7",
          fg: "#15803d",
          html: `Fresh posts, articles, communities &amp; instant MP4 downloads with audio`,
        },
      ])}
    `
    : `<p style="margin:0;font-size:14.5px;color:#27272a;line-height:1.7;white-space:pre-line;">${escapeEmailHtml(opts.text)}</p>`;

  const highlightsCard = renderVideoHighlightsCard(opts.site, ex.highlights ?? []);
  const sinhalaNoteCard = isCatchUp
    ? `
      <tr><td style="height:14px;line-height:14px;font-size:1px;">&nbsp;</td></tr>
      <tr>
        <td style="background-color:#ffffff;border:1px solid #e9eaee;border-radius:24px;padding:22px 24px;box-shadow:0 4px 16px rgba(15,23,42,0.03);">
          <p style="margin:0 0 5px;font-size:11px;font-weight:800;color:#15803d;letter-spacing:0.04em;text-align:center;">
            ${ex.highlights && ex.highlights.length > 0 ? "02" : "01"} / සිංහලෙන් කෙටියෙන්
          </p>
          <h2 style="margin:0 0 12px;font-size:17px;font-weight:800;color:#0f172a;text-align:center;">
            අලුත් වීඩියෝ සිංහල හඬින්ම බලන්න!
          </h2>
          <div style="background:#ecfdf5;border:1px solid #bbf7d0;border-radius:16px;padding:14px 16px;font-size:13px;color:#1f2937;line-height:1.7;">
            දැන් XHARE වල අලුත් HD වීඩියෝ සිංහල AI කටහඬින් සහ සිංහල/ඉංග්‍රීසි subtitles එක්ක නරඹන්න පුළුවන්. ඔබේ feed එකට ගිහින් දැන්ම බලන්න.
          </div>
        </td>
      </tr>`
    : "";

  return renderBrandShell({
    site: opts.site,
    preheader: opts.text.slice(0, 140),
    badge,
    eyebrowHtml,
    headlineHtml: splitAccentHeadline(opts.subject),
    heroBodyHtml,
    ctaLabel: ex.ctaLabel || (isCatchUp ? "Open XHARE" : "View Update"),
    ctaUrl: ex.ctaUrl || opts.site,
    secondaryLabel: ex.secondaryLabel || "Explore Feed",
    secondaryUrl: ex.secondaryUrl || `${opts.site}/explore`,
    extraCardsHtml: highlightsCard + sinhalaNoteCard,
    unsubscribeUrl: opts.unsubscribeUrl,
  });
}

export function renderWelcomeEmailHtml(opts: {
  site: string;
  to: string;
  name: string;
  verifyUrl?: string;
}): string {
  const safeName = escapeEmailHtml(opts.name);
  const actionUrl = opts.verifyUrl || opts.site;

  const heroBodyHtml = renderNumberedRows([
    {
      num: "01",
      bg: "#fce7f3",
      fg: "#be185d",
      html: `Watch <strong>HD short &amp; full-length videos</strong> with multi-language audio &amp; subtitles`,
    },
    {
      num: "02",
      bg: "#fef3c7",
      fg: "#b45309",
      html: `Follow your favourite creators, read articles &amp; join <strong>communities</strong>`,
    },
    {
      num: "03",
      bg: "#dcfce7",
      fg: "#15803d",
      html: `Share your own ideas, stream <strong>LIVE</strong> &amp; earn directly from fans`,
    },
  ]);

  const sinhalaCard = `
    <tr><td style="height:14px;line-height:14px;font-size:1px;">&nbsp;</td></tr>
    <tr>
      <td style="background-color:#ffffff;border:1px solid #e9eaee;border-radius:24px;padding:24px 24px;box-shadow:0 4px 16px rgba(15,23,42,0.03);">
        <p style="margin:0 0 5px;font-size:11px;font-weight:800;color:#15803d;letter-spacing:0.04em;text-align:center;">
          01 / සිංහලෙන් කෙටියෙන්
        </p>
        <h2 style="margin:0 0 12px;font-size:18px;font-weight:800;color:#0f172a;text-align:center;">
          XHARE වෙත සාදරයෙන් පිළිගනිමු!
        </h2>
        <div style="background:#ecfdf5;border:1px solid #bbf7d0;border-radius:16px;padding:14px 16px;font-size:13px;color:#1f2937;line-height:1.75;">
          ඔබේ XHARE ගිණුම දැන් සූදානම්. සිංහල/ඉංග්‍රීසි subtitles හා audio එක්ක HD වීඩියෝ නරඹන්න,
          ඔබේම වීඩියෝ හා ලිපි share කරන්න, communities වලට එකතු වෙන්න.
        </div>
      </td>
    </tr>`;

  return renderBrandShell({
    site: opts.site,
    preheader: opts.verifyUrl
      ? `Verify your email to get started on XHARE, ${opts.name}.`
      : `Welcome to XHARE, ${opts.name}! Your account is ready.`,
    badge: opts.verifyUrl ? "VERIFY YOUR EMAIL" : "WELCOME TO XHARE",
    eyebrowHtml: `Welcome aboard, <strong>${safeName}</strong> (${escapeEmailHtml(opts.to)})`,
    headlineHtml: `XHARE like <span style="color:#d92652;">never before.</span>`,
    heroBodyHtml,
    ctaLabel: opts.verifyUrl ? "Verify Email" : "Explore XHARE",
    ctaUrl: actionUrl,
    secondaryLabel: "Open Feed",
    secondaryUrl: opts.site,
    extraCardsHtml: sinhalaCard,
  });
}
