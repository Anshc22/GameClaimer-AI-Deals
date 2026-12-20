import path from 'node:path';
import nodemailer from 'nodemailer';
import {
  INTERNAL_DATA_DIR,
  PUBLIC_DATA_DIR,
  fetchWithTimeout,
  loadDotEnv,
  readJsonSafe,
  writeJsonAtomic,
} from './lib/env.mjs';

loadDotEnv();

const SENT_ALERTS_PATH = path.join(INTERNAL_DATA_DIR, 'sent-alerts.json');

export async function sendEmailAlert({ subject, text, html }) {
  const host = process.env.SMTP_HOST || 'smtp.gmail.com';
  const port = Number(process.env.SMTP_PORT || 465);
  const user = (process.env.SMTP_USER || '').trim();
  const pass = (process.env.SMTP_PASS || '').trim();
  const to = (process.env.ALERT_EMAIL_TO || user).trim();

  if (!user || !pass || !to) {
    return { ok: false, skipped: true, reason: 'SMTP_USER / SMTP_PASS / ALERT_EMAIL_TO not set' };
  }

  try {
    const transporter = nodemailer.createTransport({
      host,
      port,
      secure: port === 465,
      auth: { user, pass },
    });
    const info = await transporter.sendMail({
      from: `"Loot & AI Deals" <${user}>`,
      to,
      subject,
      text,
      html,
    });
    return { ok: true, messageId: info.messageId };
  } catch (err) {
    return { ok: false, skipped: false, reason: err.message };
  }
}

export async function sendWhatsAppCallMeBot(message) {
  const phone = (process.env.CALLMEBOT_PHONE || '').replace(/[^+\d]/g, '');
  const apiKey = (process.env.CALLMEBOT_APIKEY || '').trim();

  if (!phone || !apiKey) {
    return { ok: false, skipped: true, reason: 'CALLMEBOT_PHONE / CALLMEBOT_APIKEY not set' };
  }

  // CallMeBot prefers concise messages (< 900 chars)
  const compact = String(message).slice(0, 880);
  const url = `https://api.callmebot.com/whatsapp.php?phone=${encodeURIComponent(phone)}&text=${encodeURIComponent(compact)}&apikey=${encodeURIComponent(apiKey)}`;

  try {
    const res = await fetchWithTimeout(url, {}, 15000);
    const body = await res.text();
    if (!res.ok || /error|invalid|apikey/i.test(body)) {
      return { ok: false, skipped: false, reason: `HTTP ${res.status}: ${body.slice(0, 140)}` };
    }
    return { ok: true, response: body.slice(0, 140) };
  } catch (err) {
    return { ok: false, skipped: false, reason: err.message };
  }
}

export async function dispatchAlerts({ title, lines, dashboardUrl }) {
  const url = dashboardUrl || process.env.DASHBOARD_URL || 'http://localhost:5178';
  const plainText = [title, '', ...lines, '', `Dashboard: ${url}`].join('\n');
  const html = `
    <div style="font-family: 'Segoe UI', sans-serif; color: #0F1B2D; max-width: 600px;">
      <h2 style="margin: 0 0 12px; color: #0F1B2D;">${title}</h2>
      <ul style="padding-left: 18px; line-height: 1.6;">
        ${lines.map((line) => `<li>${line.replace(/</g, '&lt;').replace(/>/g, '&gt;')}</li>`).join('')}
      </ul>
      <p style="margin-top: 16px;">
        <a href="${url}" style="display:inline-block;padding:10px 16px;background:#1D4ED8;color:#fff;text-decoration:none;border-radius:8px;font-weight:600;">Open Personal Dashboard</a>
      </p>
    </div>
  `;

  const waResult = await sendWhatsAppCallMeBot(plainText);
  const emailSubject = waResult.ok || waResult.skipped ? title : `[WhatsApp Fallback] ${title}`;
  const emailText =
    waResult.ok || waResult.skipped
      ? plainText
      : `${plainText}\n\n(Note: WhatsApp CallMeBot delivery failed: ${waResult.reason})`;

  const emailResult = await sendEmailAlert({
    subject: emailSubject,
    text: emailText,
    html,
  });

  return { whatsapp: waResult, email: emailResult };
}

export async function runNotify({ isTest = false } = {}) {
  if (isTest) {
    const res = await dispatchAlerts({
      title: 'Loot & AI Deals — Test Alert',
      lines: [
        'Steam & GOG monitor + India AI Offer tracker alerts are connected.',
        `Timestamp: ${new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST`,
      ],
    });
    console.log('[notify] Test result:', JSON.stringify(res, null, 2));
    return res;
  }

  const games = readJsonSafe(path.join(PUBLIC_DATA_DIR, 'games.json'), { items: [] });
  const aiOffers = readJsonSafe(path.join(PUBLIC_DATA_DIR, 'ai-offers.json'), { plans: [] });
  const sentState = readJsonSafe(SENT_ALERTS_PATH, { sentKeys: {} });
  const sentKeys = sentState.sentKeys || {};

  const newLines = [];
  const newlySent = [];

  for (const item of games.items || []) {
    if (item.claimStatus === 'claimed' || item.claimStatus === 'demo_cap_reached') continue;
    const key = `game::${item.id}`;
    if (sentKeys[key]) continue;
    const label =
      item.category === 'full_game'
        ? 'FREE GAME'
        : item.category === 'dlc'
          ? 'FREE DLC'
          : item.category === 'wishlist_demo'
            ? 'WISHLIST DEMO'
            : 'DEMO';
    newLines.push(`[${item.store.toUpperCase()} ${label}] ${item.title} — ${item.storeUrl}`);
    newlySent.push(key);
  }

  for (const plan of aiOffers.plans || []) {
    if (!plan.hasActiveOffer) continue;
    const key = `ai::${plan.id}::${plan.sourceUrl}`;
    if (sentKeys[key]) continue;
    const trust = plan.trustLevel === 'verified_official' ? 'OFFICIAL' : 'BUNDLE/DEAL';
    const priceTag = plan.offerPriceInr
      ? `₹${plan.offerPriceInr} (was ₹${plan.regularPriceInr})`
      : plan.savingsPercent
        ? `${plan.savingsPercent}% off (reg ₹${plan.regularPriceInr})`
        : `reg ₹${plan.regularPriceInr}`;
    newLines.push(`[AI ${trust}] ${plan.product} ${plan.plan}: ${priceTag} — ${plan.offerHeadline} (${plan.sourceUrl})`);
    newlySent.push(key);
  }

  if (newLines.length === 0) {
    console.log('[notify] No new unalerted deals or games.');
    return { sent: 0 };
  }

  const dispatchResult = await dispatchAlerts({
    title: `Loot & AI Deals: ${newLines.length} new update${newLines.length === 1 ? '' : 's'}`,
    lines: newLines.slice(0, 12),
  });

  // Mark keys sent only if at least one channel succeeded (or both channels intentionally unconfigured during local dev)
  const delivered = dispatchResult.email.ok || dispatchResult.whatsapp.ok;
  if (delivered) {
    const now = new Date().toISOString();
    for (const key of newlySent) {
      sentKeys[key] = now;
    }
    writeJsonAtomic(SENT_ALERTS_PATH, { updatedAt: now, sentKeys });
  }

  console.log('[notify] Dispatch summary:', JSON.stringify(dispatchResult));
  return { sent: delivered ? newlySent.length : 0, dispatchResult };
}

if (import.meta.url === `file:///${process.argv[1].replace(/\\/g, '/')}`) {
  const isTest = process.argv.includes('--test');
  runNotify({ isTest }).catch((err) => {
    console.error('[notify] Fatal:', err);
    process.exitCode = 1;
  });
}
