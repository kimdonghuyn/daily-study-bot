// 하루치 상태(질문·답변·피드백 등)를 이 저장소의 bot-state 브랜치에 날짜별 JSON 파일로 둔다.
// 예전에는 Upstash Redis 를 썼는데, 봇이 쉬는 동안 무료 DB 가 사라져 전체가 멈춘 적이 있어 외부 저장소를 없앴다.
// GitHub Actions(Node)와 Vercel Edge 양쪽에서 돌기 때문에 Buffer 대신 TextEncoder/btoa 를 쓴다.

const OWNER = 'kimdonghuyn';
const REPO = 'daily-study-bot';
const STATE_BRANCH = 'bot-state';
const BASE_BRANCH = 'main';
const API = `https://api.github.com/repos/${OWNER}/${REPO}`;

function headers() {
  const token = process.env.STUDY_GITHUB_TOKEN || process.env.GITHUB_TOKEN;
  if (!token) throw new Error('STUDY_GITHUB_TOKEN 또는 GITHUB_TOKEN 이 없어 상태를 읽고 쓸 수 없습니다.');
  return {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
    'User-Agent': 'daily-study-bot',
  };
}

function encode(text) {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary);
}

function decode(base64) {
  const binary = atob(base64.replace(/\n/g, ''));
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

function kstDate(offsetDays = 0) {
  const kst = new Date(Date.now() + 9 * 60 * 60 * 1000);
  kst.setUTCDate(kst.getUTCDate() + offsetDays);
  return kst.toISOString().split('T')[0];
}

async function readDay(date) {
  const res = await fetch(`${API}/contents/state/${date}.json?ref=${STATE_BRANCH}`, { headers: headers() });
  if (res.status === 404) return { data: {}, sha: undefined };
  if (!res.ok) throw new Error(`상태 조회 실패: ${res.status} ${await res.text()}`);
  const file = await res.json();
  return { data: JSON.parse(decode(file.content)), sha: file.sha };
}

async function ensureStateBranch() {
  const ref = await fetch(`${API}/git/ref/heads/${STATE_BRANCH}`, { headers: headers() });
  if (ref.ok) return;
  const base = await fetch(`${API}/git/ref/heads/${BASE_BRANCH}`, { headers: headers() });
  if (!base.ok) throw new Error(`기준 브랜치 조회 실패: ${base.status} ${await base.text()}`);
  const { object } = await base.json();
  const created = await fetch(`${API}/git/refs`, {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify({ ref: `refs/heads/${STATE_BRANCH}`, sha: object.sha }),
  });
  // 422 는 다른 실행이 먼저 만든 경우라 그대로 진행한다
  if (!created.ok && created.status !== 422) {
    throw new Error(`상태 브랜치 생성 실패: ${created.status} ${await created.text()}`);
  }
}

async function putDay(date, data, sha) {
  const body = {
    message: `state: ${date}`,
    content: encode(JSON.stringify(data, null, 2)),
    branch: STATE_BRANCH,
    committer: { name: 'Daily Study Bot', email: 'bot@daily-study-bot.app' },
  };
  if (sha) body.sha = sha;
  return fetch(`${API}/contents/state/${date}.json`, {
    method: 'PUT',
    headers: headers(),
    body: JSON.stringify(body),
  });
}

// 같은 날짜 파일에 값을 합쳐 쓴다. 다른 실행과 겹쳐 sha 가 어긋나면(409) 다시 읽고 한 번 더 시도한다.
async function writeDay(date, patch) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const { data, sha } = await readDay(date);
    const res = await putDay(date, { ...data, ...patch }, sha);
    if (res.ok) return;
    if (res.status === 404 || res.status === 422) {
      const text = await res.text();
      if (!/branch/i.test(text)) throw new Error(`상태 저장 실패: ${res.status} ${text}`);
      await ensureStateBranch();
      continue;
    }
    if (res.status === 409) continue;
    throw new Error(`상태 저장 실패: ${res.status} ${await res.text()}`);
  }
  throw new Error(`상태 저장 실패: ${date} 재시도 초과`);
}

// 하루치 상태 전체. 오후 작업이 자정을 넘겨 돌았을 때 어제 것을 쓰기 위해 날짜를 받는다.
export async function getDayState(date) {
  const { data } = await readDay(date);
  return data;
}

export async function writeDayState(date, patch) {
  await writeDay(date, patch);
}

export async function markProcessed(date) {
  await writeDay(date, { processed: true });
}

export function getTodayDateKST() {
  return kstDate();
}

async function getToday(key) {
  const { data } = await readDay(kstDate());
  return data[key] ?? null;
}

// ── 오늘의 질문 ───────────────────────────────────────────────────────────────

export async function saveQuestion(questions) {
  await writeDay(kstDate(), { question: questions });
}

export async function getQuestion() {
  return getToday('question');
}

// 자정 이후 답변 시 어제 질문 fallback용
export async function getQuestionForDate(date) {
  const { data } = await readDay(date);
  return data.question ?? null;
}

export function getYesterdayDateKST() {
  return kstDate(-1);
}

// ── 질문 메시지 ts (쓰레드 연결용) ───────────────────────────────────────────

export async function saveQuestionTs(ts) {
  await writeDay(kstDate(), { questionTs: String(ts) });
}

export async function getQuestionTs() {
  return getToday('questionTs');
}

// ── 사용자 답변 · AI 피드백 · 점수 ────────────────────────────────────────────

export async function saveUserAnswer(answer) {
  await writeDay(kstDate(), { answer });
}

export async function getUserAnswer() {
  return getToday('answer');
}

export async function saveFeedback(feedback) {
  await writeDay(kstDate(), { feedback });
}

export async function getFeedback() {
  return getToday('feedback');
}

// 답변 점수 (0~100) — 오후 XP 계산에 사용
export async function saveAnswerScore(score) {
  await writeDay(kstDate(), { answerScore: Number(score) });
}

export async function getAnswerScore() {
  return getToday('answerScore');
}

// ── 학습 노트 & 요약 (!학습 커맨드) ──────────────────────────────────────────

export async function saveStudyNote(note) {
  await writeDay(kstDate(), { studyNote: note });
}

export async function getStudyNote() {
  return getToday('studyNote');
}

export async function saveStudySummary(summary) {
  await writeDay(kstDate(), { studySummary: summary });
}

export async function getYesterdayStudySummary() {
  const { data } = await readDay(kstDate(-1));
  return data.studySummary ?? null;
}

// ── 내일 토픽 요청 (!학습 → 다음 날 아침 반영) ────────────────────────────────

export async function saveTopicRequest(topic) {
  await writeDay(kstDate(1), { topicRequest: topic });
}

export async function getTopicRequest() {
  return getToday('topicRequest');
}

// ── 프로필 (!상태 커맨드) — 원본인 daily-study/profile.json 을 바로 읽는다 ─────

export async function getProfile() {
  const res = await fetch(
    `https://api.github.com/repos/${OWNER}/daily-study/contents/profile.json?ref=master`,
    { headers: headers() }
  );
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`프로필 조회 실패: ${res.status} ${await res.text()}`);
  const file = await res.json();
  return JSON.parse(decode(file.content));
}
