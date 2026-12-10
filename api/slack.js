// Vercel Edge — Slack 이벤트를 받아 서명만 확인하고, 글을 상태 파일에 적은 뒤 GitHub Actions 에 "답해라" 신호를 보낸다.
// 모델 호출(claude -p)은 여기서 못 돌리므로 Actions(scripts/reply.js)가 한다. !상태 만 여기서 바로 답한다.
import { waitUntil } from '@vercel/functions';
import { getDayState, writeDayState, getProfile, getTodayDateKST } from '../lib/store.js';

export const config = { runtime: 'edge' };

const OWNER = 'kimdonghuyn', REPO = 'daily-study-bot';
const LEVEL_XP = [0, 100, 250, 500, 900, 1400, 2000, 2700, 3500];

async function verifySlackSignature(headers, rawBody) {
  const timestamp = headers.get('x-slack-request-timestamp');
  const signature = headers.get('x-slack-signature');
  if (!timestamp || !signature) return false;
  if (Math.abs(Date.now() / 1000 - Number(timestamp)) > 300) return false;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(process.env.SLACK_SIGNING_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`v0:${timestamp}:${rawBody}`));
  const expected = 'v0=' + Array.from(new Uint8Array(sig)).map(b => b.toString(16).padStart(2, '0')).join('');
  if (expected.length !== signature.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ signature.charCodeAt(i);
  return diff === 0;
}

async function slackPost(payload) {
  await fetch('https://slack.com/api/chat.postMessage', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.SLACK_BOT_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

// ── 글을 쌓고 Actions 를 깨운다 ─────────────────────────────────────────────
async function enqueue(event) {
  const date = getTodayDateKST();
  const id = event.client_msg_id || `${event.ts}`;
  const state = await getDayState(date);
  const conv = state.conversation || [];
  if (conv.some(m => m.id === id)) return;              // Slack 재전송 중복 방지
  conv.push({ id, role: 'user', text: event.text.trim(), ts: new Date().toISOString(), ...(event.thread_ts ? { threadTs: event.thread_ts } : {}) });
  await writeDayState(date, { conversation: conv });

  const token = process.env.STUDY_GITHUB_TOKEN;
  const res = await fetch(`https://api.github.com/repos/${OWNER}/${REPO}/dispatches`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'User-Agent': 'daily-study-bot', 'Content-Type': 'application/json' },
    body: JSON.stringify({ event_type: 'slack-message', client_payload: { date } }),
  });
  if (!res.ok) {
    await slackPost({ channel: event.channel, thread_ts: event.thread_ts, text: `⚠️ 답변 작업을 깨우지 못했어요 (GitHub ${res.status}). 잠시 뒤 다시 써 주세요.` });
  }
}

// ── !상태 ─────────────────────────────────────────────────────────────────────
async function postStatus(channel, thread_ts) {
  const profile = await getProfile();
  if (!profile) { await slackPost({ channel, thread_ts, text: '아직 학습 기록이 없습니다. 오늘 첫 답변을 남겨보세요! 🚀' }); return; }
  let level = 1;
  for (let i = 0; i < LEVEL_XP.length; i++) { if (profile.totalXP >= LEVEL_XP[i]) level = i + 1; else break; }
  const nextXP = LEVEL_XP[level] ?? null, prevXP = LEVEL_XP[level - 1] ?? 0;
  const filled = nextXP ? Math.round(((profile.totalXP - prevXP) / (nextXP - prevXP)) * 10) : 10;
  const bar = '█'.repeat(Math.min(filled, 10)) + '░'.repeat(Math.max(10 - filled, 0));
  const fire = profile.streak >= 7 ? '🔥🔥' : profile.streak >= 3 ? '🔥' : '';
  await slackPost({
    channel,
    thread_ts,
    blocks: [
      { type: 'header', text: { type: 'plain_text', text: '🎮 나의 학습 현황' } },
      { type: 'section', fields: [
        { type: 'mrkdwn', text: `*레벨*\nLv.${level}` }, { type: 'mrkdwn', text: `*총 XP*\n${profile.totalXP} / ${nextXP ?? '🏆'}` },
        { type: 'mrkdwn', text: `*연속 학습*\n${profile.streak}일 ${fire}` }, { type: 'mrkdwn', text: `*완료 퀘스트*\n${profile.questsCompleted}개` } ] },
      { type: 'section', text: { type: 'mrkdwn', text: `*레벨 진행도*\n\`${bar}\` ${nextXP ? `다음 레벨까지 ${nextXP - profile.totalXP} XP` : '최고 레벨!'}` } },
      { type: 'divider' },
      { type: 'section', text: { type: 'mrkdwn', text: `*🏅 보유 뱃지*\n${profile.badges?.length ? profile.badges.join('  ') : '없음'}` } },
    ],
    text: `Lv.${level} | ${profile.totalXP} XP | 스트릭 ${profile.streak}일`,
  });
}

export default async function handler(request) {
  if (request.method !== 'POST') return new Response(null, { status: 405 });
  const rawBody = await request.text();
  if (!await verifySlackSignature(request.headers, rawBody)) return new Response(null, { status: 401 });
  const body = JSON.parse(rawBody);
  if (body.type === 'url_verification') return new Response(JSON.stringify({ challenge: body.challenge }), { status: 200, headers: { 'Content-Type': 'application/json' } });

  if (body.type === 'event_callback') {
    const event = body.event;
    if (event.bot_id || event.subtype) return new Response(null, { status: 200 });
    if (event.type === 'message' && event.channel === process.env.SLACK_CHANNEL_ID && event.text?.trim()) {
      const text = event.text.trim();
      if (text === '!상태' || text === '!프로필') waitUntil(postStatus(event.channel, event.thread_ts));
      else waitUntil(enqueue(event));
      return new Response(null, { status: 200 });
    }
  }
  return new Response(null, { status: 200 });
}
