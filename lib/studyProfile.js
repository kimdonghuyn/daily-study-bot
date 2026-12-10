import { TOPIC_POOL, TYPE_SEQUENCE, CYCLE_LENGTH, CURRICULUM, CURRICULUM_SKILL } from './topics.js';

const OWNER = 'kimdonghuyn';
const REPO = 'daily-study';
const BRANCH = 'master';

const TOPIC_SKILL = { ...CURRICULUM_SKILL };

const TYPE_XP = { concept: 10, problem: 15, interview: 15 };

const LEVEL_XP = [0, 100, 250, 500, 900, 1400, 2000, 2700, 3500];
const SKILL_XP = [0, 50, 120, 210, 330, 500];

const SKILL_NAMES = {
  java:   '☕ Java / Kotlin',
  spring: '🍃 Spring Boot',
  db:     '🗄️ DB (MySQL, Redis)',
  kafka:  '📨 Kafka / 메시징',
  msa:    '🏗️ MSA / 아키텍처',
  aws:    '☁️ AWS / 인프라',
  cs:     '🧠 CS 기초',
};

const DEFAULT_PROFILE = {
  totalXP: 0,
  streak: 0,
  dayNumber: 0,
  lastStudyDate: null,
  questsCompleted: 0,
  skills: { java: 0, spring: 0, db: 0, kafka: 0, msa: 0, aws: 0, cs: 0 },
  badges: [],
};

// ── GitHub API helpers ────────────────────────────────────────────────────────

async function getFile(path) {
  const res = await fetch(
    `https://api.github.com/repos/${OWNER}/${REPO}/contents/${path}?ref=${BRANCH}`,
    { headers: apiHeaders() }
  );
  if (!res.ok) return null;
  const data = await res.json();
  return { content: Buffer.from(data.content, 'base64').toString('utf-8'), sha: data.sha };
}

async function putFile(path, content, message, sha) {
  const body = {
    message,
    content: Buffer.from(content, 'utf-8').toString('base64'),
    branch: BRANCH,
    committer: { name: 'Daily Study Bot', email: 'bot@daily-study-bot.app' },
  };
  if (sha) body.sha = sha;

  const res = await fetch(
    `https://api.github.com/repos/${OWNER}/${REPO}/contents/${path}`,
    { method: 'PUT', headers: apiHeaders(), body: JSON.stringify(body) }
  );
  if (!res.ok) throw new Error(`GitHub PUT ${path} 실패: ${res.status} ${await res.text()}`);
}

function apiHeaders() {
  return {
    Authorization: `Bearer ${process.env.STUDY_GITHUB_TOKEN}`,
    'Content-Type': 'application/json',
    'User-Agent': 'daily-study-bot',
  };
}

// ── 계산 유틸 ─────────────────────────────────────────────────────────────────

function calcLevel(xp, thresholds) {
  let lv = 1;
  for (let i = 0; i < thresholds.length; i++) {
    if (xp >= thresholds[i]) lv = i + 1;
    else break;
  }
  return lv;
}

function calcStreak(lastDate, streak, today) {
  if (!lastDate) return 1;
  const diff = Math.floor((new Date(today) - new Date(lastDate)) / 86400000);
  if (diff === 1) return streak + 1;
  if (diff === 0) return streak;
  return 1;
}

function checkBadges(profile) {
  const earned = new Set(profile.badges);
  const newly = [];
  const add = (badge, cond) => { if (!earned.has(badge) && cond) newly.push(badge); };
  const skillLv = (s) => calcLevel(profile.skills[s] || 0, SKILL_XP);

  add('🔥 첫 불꽃',        profile.questsCompleted >= 1);
  add('📅 3일 연속',        profile.streak >= 3);
  add('💪 일주일 전사',     profile.streak >= 7);
  add('🗓️ 한 달의 습관',   profile.streak >= 30);
  add('🚀 취준생의 각오',   profile.totalXP >= 100);
  add('💎 꾸준함의 증거',   profile.totalXP >= 500);
  add('☕ Java 견습생',     skillLv('java') >= 3);
  add('🍃 Spring 마스터',   skillLv('spring') >= 5);
  add('🗄️ DB 장인',        skillLv('db') >= 5);
  add('📨 메시지 전령',     skillLv('kafka') >= 3);
  add('🏗️ 아키텍트',       skillLv('msa') >= 5);
  add('☁️ 클라우드 라이더', skillLv('aws') >= 3);

  return newly;
}

// ── 렌더링 ────────────────────────────────────────────────────────────────────

function renderDailyLog({ date, dayNumber, topic, questions, userAnswer, feedback, modelAnswers, xpGained, newBadges }) {
  const answerBlock = userAnswer
    ? `## 💬 내 답변\n\n${userAnswer}`
    : `## 💬 내 답변\n\n_(답변 없음)_`;

  const feedbackBlock = feedback
    ? `## 🤖 AI 피드백\n\n${feedback}`
    : `## 🤖 AI 피드백\n\n_(피드백 없음)_`;

  const badgeBlock = newBadges.length > 0
    ? `\n---\n\n## 🏅 새로 획득한 뱃지\n\n${newBadges.join(' · ')}\n`
    : '';

  const questionsSection = questions
    .map((q, i) => `### ${i + 1}. ${q.typeLabel}\n\n${q.question}`)
    .join('\n\n');

  const answersSection = questions
    .map((q, i) => `### ${i + 1}. ${q.typeLabel}\n\n${modelAnswers[i]}`)
    .join('\n\n---\n\n');

  return `# ${date} (Day ${dayNumber})

## 📌 오늘의 학습

| 항목 | 내용 |
|------|------|
| **토픽** | ${topic} |
| **유형** | ${questions[0].typeLabel} |
| **획득 XP** | +${xpGained} XP |

---

## ❓ 오늘의 질문

${questionsSection}

---

${answerBlock}

---

${feedbackBlock}

---

## 📚 모범 답안 & 개념 정리

${answersSection}
${badgeBlock}`;
}

// ── README 렌더링 ─────────────────────────────────────────────────────────────

function progressBar(current, max, len = 20) {
  const filled = Math.round((current / max) * len);
  return '█'.repeat(Math.min(filled, len)) + '░'.repeat(Math.max(len - filled, 0));
}

function renderCurriculumProgress(dayNumber) {
  const cycle = Math.floor(dayNumber / CYCLE_LENGTH);
  const cycleLabel = cycle === 0 ? '기본' : '심화';
  const dayInCycle = dayNumber % CYCLE_LENGTH;
  const bar = progressBar(dayInCycle, CYCLE_LENGTH);
  const pct = Math.round((dayInCycle / CYCLE_LENGTH) * 100);

  const currentTopicIdx = Math.floor(dayNumber / 3) % TOPIC_POOL.length;
  const currentTopic = TOPIC_POOL[currentTopicIdx];
  const TYPE_LABELS_KR = ['📖 개념', '🔧 문제', '🎤 면접'];
  const currentTypeLabel = TYPE_LABELS_KR[dayNumber % 3];

  // 카테고리별 요약 행
  const categoryRows = CURRICULUM.map(({ category, topics }) => {
    const startIdx = TOPIC_POOL.indexOf(topics[0]);
    const completedCount = topics.filter((_, ti) => (startIdx + ti) * 3 + 2 < dayNumber).length;
    const inProgress = topics.some((_, ti) => {
      const g = startIdx + ti;
      return g * 3 <= dayNumber && dayNumber < g * 3 + 3;
    });
    const icon = completedCount === topics.length ? '✅' : inProgress ? '🔄' : '⬜';
    const catBar = progressBar(completedCount, topics.length, topics.length);
    return `| ${icon} ${category} | ${completedCount} / ${topics.length} | \`${catBar}\` |`;
  }).join('\n');

  // 전체 토픽 상세 (접힘)
  const topicDetails = CURRICULUM.map(({ category, topics }) => {
    const startIdx = TOPIC_POOL.indexOf(topics[0]);
    const rows = topics.map((topic, ti) => {
      const g = startIdx + ti;
      const marks = [0, 1, 2].map(j => {
        const pos = g * 3 + j;
        if (pos < dayNumber) return '✅';
        if (pos === dayNumber) return '🔄';
        return '⬜';
      });
      return `| ${topic} | ${marks[0]} | ${marks[1]} | ${marks[2]} |`;
    }).join('\n');
    return `### ${category}\n| 토픽 | 📖 | 🔧 | 🎤 |\n|------|:--:|:--:|:--:|\n${rows}`;
  }).join('\n\n');

  return `## 📚 커리큘럼 진행 현황

**Cycle ${cycle} · ${cycleLabel} 기준** | Day ${dayInCycle} / ${CYCLE_LENGTH} | \`${bar}\` ${pct}%

> 🔄 현재: **${currentTopic}** — ${currentTypeLabel}

| 카테고리 | 완료 | 진행도 |
|---------|:----:|--------|
${categoryRows}

<details>
<summary>📋 전체 토픽 목록 펼치기</summary>

${topicDetails}

</details>`;
}

function renderReadme(profile, recentLogs = []) {
  const lv = calcLevel(profile.totalXP, LEVEL_XP);
  const nextXP = LEVEL_XP[lv] ?? profile.totalXP;
  const prevXP = LEVEL_XP[lv - 1] ?? 0;
  const lvProgress = nextXP === profile.totalXP
    ? progressBar(1, 1)
    : progressBar(profile.totalXP - prevXP, nextXP - prevXP);

  const skillRows = Object.entries(SKILL_NAMES).map(([k, name]) => {
    const xp = profile.skills[k] || 0;
    const slv = calcLevel(xp, SKILL_XP);
    const next = SKILL_XP[slv] ?? xp;
    const prev = SKILL_XP[slv - 1] ?? 0;
    const bar = next === xp ? progressBar(1, 1) : progressBar(xp - prev, next - prev);
    return `| ${name} | Lv.${slv} | \`${bar}\` |`;
  }).join('\n');

  const badgeSection = profile.badges.length > 0
    ? profile.badges.join(' · ')
    : '_아직 없음 — 첫 퀘스트를 완료해 뱃지를 획득하세요!_';

  const recentSection = recentLogs.length > 0
    ? recentLogs.map(l => `| ${l.date} | ${l.topic} | +${l.xp} XP |`).join('\n')
    : '| - | - | - |';

  const streakFire = profile.streak >= 7 ? '🔥🔥' : profile.streak >= 3 ? '🔥' : '';

  return `# 📚 Daily Study

매일 목표 회사들의 기술 스택을 분석하고, AI 기반 질문으로 복습하며 백엔드 역량을 키우는 학습 기록입니다.

---

## 🎮 학습 현황

> **Lv.${lv}** 백엔드 개발자 지망생 ${lv >= 5 ? '🚀' : ''}

| 총 XP | 연속 학습 | 완료 퀘스트 |
|-------|-----------|------------|
| **${profile.totalXP}** / ${nextXP} XP | **${profile.streak}일** ${streakFire} | **${profile.questsCompleted}개** |

**레벨 진행도** \`${lvProgress}\` ${profile.totalXP - prevXP} / ${nextXP - prevXP} XP

---

## ⚡ 스킬 레벨

| 스킬 | 레벨 | 진행도 |
|------|------|--------|
${skillRows}

---

## 🏅 획득 뱃지

${badgeSection}

---

${renderCurriculumProgress(profile.curriculumDay || 0)}

---

## 📅 최근 학습 기록

| 날짜 | 토픽 | 획득 XP |
|------|------|---------|
${recentSection}

---

## 🏢 목표 회사 분석

- 오늘의집 (버킷플레이스)
- 무신사
- 컬리
- 올리브영
- 배달의민족

> 회사별 상세 기술 스택 분석 → [\`companies/\`](./companies/)

---

## 📂 구조

\`\`\`
daily-study/
├── companies/        # 목표 회사별 기술 스택 분석
│   └── [회사명]/
│       ├── overview.md      # 회사 개요 & 채용 요건
│       ├── tech-stack.md    # 기술 스택 정리
│       └── study-notes.md   # 학습 내용 메모
├── daily-log/        # 날짜별 학습 일지 (질문 · 답변 · 피드백 · 모범답안)
├── portfolio/        # 프로젝트 포트폴리오 문서
├── profile.json      # 통계 원본 (봇이 자동 관리)
└── profile.md        # 상세 프로필
\`\`\`

## 진행 방식

1. 저녁 — Slack에 \`!학습 [오늘 배운 내용]\` 입력 → 내일 아침 관련 토픽 질문 발송
2. 08:00 — AI가 오늘의 유형(개념/문제/면접 순환) 질문 1개 발송 (사이클별 난이도 자동 조절)
3. 낮 — 채널에 답변 입력 → 즉시 피드백 + 정확도 채점 (0~100점)
4. 23:07 — 모범 답안 공개 + XP 적립 + 학습 기록 GitHub 자동 커밋

> 이 README는 [daily-study-bot](https://github.com/kimdonghuyn/daily-study-bot)이 매일 자동으로 업데이트합니다.
`;
}

// ── GitHub 프로필 README 렌더링 ────────────────────────────────────────────────

function renderGitHubProfile(profile) {
  const lv = calcLevel(profile.totalXP, LEVEL_XP);
  const nextXP = LEVEL_XP[lv] ?? profile.totalXP;
  const prevXP = LEVEL_XP[lv - 1] ?? 0;
  const streakFire = profile.streak >= 7 ? '🔥🔥' : profile.streak >= 3 ? '🔥' : '';
  const badgeStr = profile.badges.length > 0 ? profile.badges.join(' · ') : '없음';
  const updatedAt = new Date(Date.now() + 9 * 60 * 60 * 1000).toISOString().split('T')[0];

  const filled = typeof nextXP === 'number'
    ? Math.round(((profile.totalXP - prevXP) / (nextXP - prevXP)) * 20)
    : 20;
  const bar = '█'.repeat(Math.min(filled, 20)) + '░'.repeat(Math.max(20 - filled, 0));

  const recentSection = (profile.recentLogs || []).slice(0, 5)
    .map(l => `| ${l.date} | ${l.topic} | +${l.xp} XP |`)
    .join('\n') || '| - | - | - |';

  return `<h1 align="center">안녕하세요, 김동현입니다 👋</h1>
<p align="center">백엔드 개발자 · Java / Spring Boot 로 교육 서비스를 만듭니다</p>

<p align="center">
  <a href="https://kimdonghuyn.github.io/"><img src="https://img.shields.io/badge/Blog-kimdonghuyn.github.io-16191d?style=for-the-badge&logo=jekyll&logoColor=white" alt="Blog"></a>
  <a href="https://kimdonghuyn.github.io/made/"><img src="https://img.shields.io/badge/Made-jigkit_·_dotfiles-2B6FD6?style=for-the-badge&logo=github&logoColor=white" alt="Made"></a>
  <a href="https://kimdonghuyn.github.io/roadmap/"><img src="https://img.shields.io/badge/Roadmap-38_topics-C98A12?style=for-the-badge&logo=bookstack&logoColor=white" alt="Roadmap"></a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Java-ED8B00?style=flat-square&logo=openjdk&logoColor=white" alt="Java">
  <img src="https://img.shields.io/badge/Spring_Boot-6DB33F?style=flat-square&logo=springboot&logoColor=white" alt="Spring Boot">
  <img src="https://img.shields.io/badge/MySQL-4479A1?style=flat-square&logo=mysql&logoColor=white" alt="MySQL">
  <img src="https://img.shields.io/badge/PostgreSQL-4169E1?style=flat-square&logo=postgresql&logoColor=white" alt="PostgreSQL">
  <img src="https://img.shields.io/badge/Redis-DC382D?style=flat-square&logo=redis&logoColor=white" alt="Redis">
  <img src="https://img.shields.io/badge/Kafka-231F20?style=flat-square&logo=apachekafka&logoColor=white" alt="Kafka">
  <img src="https://img.shields.io/badge/RabbitMQ-FF6600?style=flat-square&logo=rabbitmq&logoColor=white" alt="RabbitMQ">
  <img src="https://img.shields.io/badge/Claude_Code-D97757?style=flat-square&logo=anthropic&logoColor=white" alt="Claude Code">
</p>

### 무엇을 하나

- 강의 · 진도 · 수강처럼 **같은 행에 동시에 손이 가는 API** — 잠금을 어디에 걸고 스냅숏이 언제 찍히는지
- **망분리 환경**에서 외부망과 내부망 사이 데이터를 맞추는 일, 납품처마다 모듈을 빼고 넣어도 되는 구조
- 부하 테스트로 병목을 찾고 **숫자로 확인**하는 일
- Claude Code 와 Codex 를 같이 쓰면서, 지적이 규칙이 되고 규칙이 훅이 되는 **일하는 방식**을 다듬는 일

### 어디서 볼 수 있나

| | |
|---|---|
| 📝 [글](https://kimdonghuyn.github.io/posts/) | 일하다 막힌 문제 하나를 어떻게 풀었는지. 트랜잭션·락, 커넥션 풀, 테스트와 성능, 아키텍처, AI와 일하기 |
| 🎤 [세미나와 밋업](https://kimdonghuyn.github.io/category/seminar/) | 가서 들은 것 중 가져온 것과 제 세팅에 적용한 것 |
| 🧰 [만든 것](https://kimdonghuyn.github.io/made/) | [jigkit](https://github.com/kimdonghuyn/jigkit) — AI와 만든 프로젝트에 "끝났다"의 증거를 요구하는 도구 · [dotfiles](https://github.com/kimdonghuyn/dotfiles) — 어느 PC든 같은 AI 규칙·권한 · 플러그인 둘 |
| 🗺️ [로드맵](https://kimdonghuyn.github.io/roadmap/) | 공부할 주제 38개. 글을 쓰면 체크가 붙습니다 |

---

## 🎮 Daily Study 현황

> 매일 아침 AI가 내 이력서 맥락으로 기술 질문 1개 → Slack 에서 답하고 대화 → 밤에 채점 결과로 XP 적립

| | |
|---|---|
| **레벨** | Lv.${lv} |
| **총 XP** | ${profile.totalXP} / ${nextXP} |
| **연속 학습** | ${profile.streak}일 ${streakFire} |
| **누적 학습일** | ${profile.dayNumber || 0}일 |
| **완료 퀘스트** | ${profile.questsCompleted}개 |

**레벨 진행도**
\`${bar}\`

🏅 **획득 뱃지** ${badgeStr}

---

## 📅 최근 학습

| 날짜 | 토픽 | 획득 XP |
|------|------|---------|
${recentSection}

---

## 🛠 기술 스택

**Backend** · Java · Spring Boot · JPA · MySQL · Redis · Kafka

**Infra** · Docker · AWS · GitHub Actions

---

> 🤖 이 프로필은 [daily-study-bot](https://github.com/kimdonghuyn/daily-study-bot)이 매일 자동으로 업데이트합니다. (마지막: ${updatedAt})
`;
}

async function updateGitHubProfile(profile) {
  const profileRepo = 'kimdonghuyn';
  const apiUrl = `https://api.github.com/repos/${profileRepo}/${profileRepo}/contents/README.md`;
  const headers = {
    Authorization: `Bearer ${process.env.STUDY_GITHUB_TOKEN}`,
    'Content-Type': 'application/json',
    'User-Agent': 'daily-study-bot',
  };

  let sha;
  const existing = await fetch(apiUrl, { headers });
  if (existing.ok) {
    const data = await existing.json();
    sha = data.sha;
  }

  const body = {
    message: `profile: 학습 현황 업데이트 (Lv.${calcLevel(profile.totalXP, LEVEL_XP)} | ${profile.totalXP} XP)`,
    content: Buffer.from(renderGitHubProfile(profile), 'utf-8').toString('base64'),
    committer: { name: 'Daily Study Bot', email: 'bot@daily-study-bot.app' },
  };
  if (sha) body.sha = sha;

  const res = await fetch(apiUrl, { method: 'PUT', headers, body: JSON.stringify(body) });
  if (!res.ok) {
    console.warn(`GitHub 프로필 업데이트 실패: ${res.status}`);
  } else {
    console.log('✅ GitHub 프로필 README 업데이트 완료');
  }
}

// ── 포트폴리오 문서 렌더링 ──────────────────────────────────────────────────────

// ── 메인 export ───────────────────────────────────────────────────────────────

export async function regenerateFilesFromProfile() {
  const profileFile = await getFile('profile.json');
  const profile = profileFile ? JSON.parse(profileFile.content) : { ...DEFAULT_PROFILE };

  const readmeFile = await getFile('README.md');
  await putFile('README.md', renderReadme(profile, profile.recentLogs || []), 'reset: README 재생성', readmeFile?.sha);

  await updateGitHubProfile(profile);

  console.log('✅ README + GitHub 프로필 재생성 완료');
}

export async function updateStudyProfile({ date, topic, questions, userAnswer, feedback, modelAnswers, answerScore }) {
  // 현재 프로필 읽기
  const profileFile = await getFile('profile.json');
  const profile = profileFile ? JSON.parse(profileFile.content) : { ...DEFAULT_PROFILE };

  // XP 계산 — 정확도 반영
  // 답변 있으면: baseXP(40) × (score/100), 최소 5XP / 답변 없으면: 5XP
  const baseXP = questions.reduce((sum, q) => sum + (TYPE_XP[q.type] || 10), 0);
  const xpGained = userAnswer
    ? Math.max(5, Math.round(baseXP * (answerScore != null ? answerScore / 100 : 0.5)))
    : 5;

  // 스트릭 & 보너스
  const newStreak = calcStreak(profile.lastStudyDate, profile.streak, date);
  let streakBonus = 0;
  if (newStreak === 3) streakBonus = 10;
  else if (newStreak === 7) streakBonus = 30;
  else if (newStreak === 30) streakBonus = 100;

  const totalXP = xpGained + streakBonus;

  // 프로필 업데이트
  const skill = TOPIC_SKILL[topic] || 'cs';
  profile.totalXP += totalXP;
  profile.skills[skill] = (profile.skills[skill] || 0) + xpGained;
  profile.streak = newStreak;
  profile.lastStudyDate = date;
  // dayNumber 는 이제 쓰지 않는다(옛 로컬 세션용)
  // curriculumDay는 Slack 답변을 낸 날에만 증가 — 답변 안 한 주제는 다음 날 다시 나온다
  if (userAnswer) {
    profile.questsCompleted += questions.length;
    profile.curriculumDay = (profile.curriculumDay || 0) + 1;
  }

  // 뱃지 체크
  const newBadges = checkBadges(profile);
  profile.badges = [...profile.badges, ...newBadges];

  // 최근 학습 기록 (README용) — 최대 7개 유지
  if (!profile.recentLogs) profile.recentLogs = [];
  profile.recentLogs.unshift({ date, topic, xp: totalXP });
  if (profile.recentLogs.length > 7) profile.recentLogs = profile.recentLogs.slice(0, 7);

  // profile.json 커밋
  await putFile('profile.json', JSON.stringify(profile, null, 2),
    `study: ${date} 프로필 업데이트 (+${totalXP} XP)`, profileFile?.sha);

  // README.md 업데이트
  const readmeFile = await getFile('README.md');
  await putFile('README.md', renderReadme(profile, profile.recentLogs),
    `study: ${date} README 진행도 업데이트`, readmeFile?.sha);

  // daily-log 생성
  const logPath = `daily-log/${date}.md`;
  const logFile = await getFile(logPath);
  await putFile(logPath, renderDailyLog({
    date, dayNumber: profile.dayNumber, topic, questions,
    userAnswer, feedback, modelAnswers, xpGained: totalXP, newBadges,
  }), `study: ${date} 학습 일지`, logFile?.sha);

  // GitHub 프로필 페이지 업데이트 (kimdonghuyn/kimdonghuyn)
  await updateGitHubProfile(profile);

  const badgeMsg = newBadges.length > 0 ? ` | 새 뱃지: ${newBadges.join(' ')}` : '';
  console.log(`✅ daily-study 업데이트 완료: +${totalXP} XP | 스트릭 ${newStreak}일${badgeMsg}`);
}
