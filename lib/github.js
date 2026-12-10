const OWNER = 'kimdonghuyn';
const REPO = 'daily-study-bot';

export async function commitDailyLog(date, content) {
  const token = process.env.STUDY_GITHUB_TOKEN || process.env.GITHUB_TOKEN;
  const path = `logs/${date}.md`;
  const apiUrl = `https://api.github.com/repos/${OWNER}/${REPO}/contents/${path}`;

  const headers = {
    Authorization: `Bearer ${token}`,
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
    message: `study: ${date} 학습 기록`,
    content: Buffer.from(content, 'utf-8').toString('base64'),
    committer: { name: 'Daily Study Bot', email: 'bot@daily-study-bot.app' },
  };
  if (sha) body.sha = sha;

  const res = await fetch(apiUrl, {
    method: 'PUT',
    headers,
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`GitHub commit 실패: ${res.status} ${err}`);
  }

  console.log(`✅ GitHub 커밋 완료: ${path}`);
}

export function formatDailyLog({ date, topic, questions, userAnswer, feedback, modelAnswers, conversation = [] }) {
  const q = questions[0];
  const talk = conversation.length
    ? conversation.map(m => `**${m.role === 'user' ? '나' : '멘토'}**: ${m.text}`).join('\n\n')
    : '(대화 없음)';
  return `# ${date} 학습 기록

## 📌 토픽

${topic}

## ❓ 질문 · ${q.typeLabel}

${q.question}

## 💬 나의 답변

${userAnswer || '(답변 없음)'}

## 🗣️ 대화

${talk}

## 📚 모범 답안

${modelAnswers[0]}
`;
}
