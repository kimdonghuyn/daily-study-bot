import Anthropic from '@anthropic-ai/sdk';
import { TOPIC_POOL, TYPE_SEQUENCE, CYCLE_LENGTH, TOPIC_CONTEXT } from './topics.js';

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

async function generate(prompt, maxTokens = 800) {
  const response = await anthropic.messages.create({
    model: 'claude-haiku-5-5',
    // Haiku 5.5는 사고가 기본으로 켜져 있어 max_tokens를 함께 쓴다. 답변 몫(maxTokens)에 사고 여유분을 더한다
    max_tokens: maxTokens + 8000,
    messages: [{ role: 'user', content: prompt }],
  });
  // 사고 블록이 앞에 올 수 있으므로 텍스트 블록만 모은다
  const text = response.content.filter(b => b.type === 'text').map(b => b.text).join('').trim();
  if (!text) throw new Error(`빈 응답 (stop_reason: ${response.stop_reason}, blocks: ${response.content.map(b => b.type).join(',')})`);
  return text;
}

const TYPE_LABELS = {
  concept:   '📖 개념 설명',
  problem:   '🔧 문제 상황',
  interview: '🎤 면접 질문',
};

function getDifficultyGuide(cycle) {
  if (cycle === 0) {
    return `대상: 실무 3년차지만 이 주제를 말로 설명해 본 적이 없는 개발자
- 쉬운 말로, 한 번에 한 가지만 묻는다
- 3줄로 답할 수 있는 크기의 질문
- 용어 암기가 아니라 "왜 그렇게 되는가"를 묻는다`;
  }
  return `대상: 같은 주제를 한 번 돌고 온 3년차 개발자
- 내부 동작 원리와 트레이드오프까지 묻는다
- 5줄 안팎으로 답할 수 있는 크기의 질문`;
}

function buildPrompt(topic, type, diffGuide, cycle) {
  const context = TOPIC_CONTEXT[topic];
  const contextBlock = context
    ? `\n학습자가 이력서에 쓴 실제 경험:\n"${context}"\n`
    : '';

  if (type === 'concept') {
    return `당신은 백엔드 개발 멘토입니다. "${topic}"에 대한 질문을 1개 만들어주세요.
${diffGuide}
${contextBlock}
규칙:
- 질문은 2~3문장 이내로 짧게
- 위 경험을 이해하는 데 필요한 기본 개념을 묻는다 (경험 자체를 캐묻지 않는다)
- 마크다운 헤더(##, #) 절대 사용 금지
- 질문만 작성 (답변 포함 금지)`;
  }

  if (type === 'problem') {
    return `당신은 백엔드 개발 멘토입니다. "${topic}"과 관련된 문제 상황을 만들어주세요.
${diffGuide}
${contextBlock}
규칙:
- 위 경험이 있으면 그 상황을 그대로 가져와 "왜 이런 일이 생겼고 어떻게 고치겠는가"를 묻는다
- 전체 3~5문장 이내
- 마크다운 헤더(##, #) 절대 사용 금지
- 질문만 작성 (답변 포함 금지)`;
  }

  // interview
  const followUpCount = cycle === 0 ? '꼬리 질문 1개' : '꼬리 질문 2개';
  return `당신은 백엔드 기술 면접관입니다. 지원자의 이력서를 보고 "${topic}"에 대해 묻습니다.
${diffGuide}
${contextBlock}
규칙:
- 메인 질문 1개 + ${followUpCount}
- 이력서의 위 경험을 근거로, 지원자가 직접 이해하고 있는지 확인하는 질문
- 마크다운 헤더(##, #) 절대 사용 금지
- 질문만 작성 (답변 포함 금지)`;
}

// ── 질문 생성 (하루 1문제) ────────────────────────────────────────────────────

export async function generateDailyQuestion(topic, type, cycle) {
  const diffGuide = getDifficultyGuide(cycle);
  const question = await generate(buildPrompt(topic, type, diffGuide, cycle), 600);
  return [{ topic, type, typeLabel: TYPE_LABELS[type], question }];
}

// ── 피드백 + 점수 채점 ────────────────────────────────────────────────────────

export async function generateFeedback(questions, userAnswer) {
  const topic = questions[0].topic;
  const questionsText = questions
    .map((q, i) => `[질문 ${i + 1} - ${q.typeLabel}]\n${q.question}`)
    .join('\n\n');

  const raw = await generate(`백엔드 시니어 개발자로서 아래 답변을 평가하고 피드백을 주세요.

오늘의 토픽: ${topic}

${questionsText}

[사용자 답변]
${userAnswer}

채점 기준 (3줄 답변을 기대하는 학습용 문제입니다):
- 방향이 맞으면 50점 이상, 핵심 메커니즘까지 맞으면 80점 이상
- 빠진 내용은 감점보다 "다음에 이 한 문장을 더하면 된다"로 알려주기
- 보완할 점은 가장 중요한 것 1~2개만

반드시 아래 JSON 형식으로만 응답하세요 (마크다운 코드블록 없이 순수 JSON):
{
  "score": 답변 정확도 0~100 사이 정수,
  "feedback": "✅ 잘한 점 (구체적으로)\\n⚠️ 보완할 점 (구체적으로)\\n💡 핵심 포인트 (놓친 부분 있다면)"
}`, 1000);

  try {
    const jsonMatch = raw.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      const parsed = JSON.parse(jsonMatch[0]);
      return { score: Number(parsed.score), feedback: String(parsed.feedback) };
    }
  } catch { /* fall through */ }

  return { score: 50, feedback: raw };
}

// ── 모범 답안 ─────────────────────────────────────────────────────────────────

export async function generateModelAnswer(questions, topic) {
  return Promise.all(
    questions.map(q =>
      generate(`백엔드 시니어 개발자로서 아래 질문에 대한 모범 답안과 핵심 개념 정리를 작성해주세요.

[토픽] ${topic}
[유형] ${q.typeLabel}
[질문] ${q.question}

답변 형식:
## 모범 답안
(핵심을 짚는 명확한 답변)

## 핵심 개념 정리
(알아야 할 개념들을 bullet point로)

## 실무 포인트
(실제 현장에서 어떻게 적용되는지)`, 2500)
    )
  );
}

// ── !학습 커맨드 ──────────────────────────────────────────────────────────────

export async function matchTopic(studyNote) {
  const topicList = TOPIC_POOL.join('\n');
  const result = await generate(`사용자가 오늘 공부한 내용:
"${studyNote}"

아래 토픽 목록 중에서 이 내용과 가장 관련 있는 토픽 하나를 골라 정확히 그 토픽 이름만 출력하세요. 절대 다른 말은 하지 마세요.

토픽 목록:
${topicList}`, 100);

  const trimmed = result.trim();
  const exact = TOPIC_POOL.find(t => t === trimmed);
  if (exact) return exact;

  const lower = trimmed.toLowerCase();
  const fuzzy = TOPIC_POOL.find(t =>
    t.toLowerCase().includes(lower.slice(0, 5)) || lower.includes(t.toLowerCase().slice(0, 5))
  );
  return fuzzy || pickRandom(TOPIC_POOL);
}

export async function generateStudySummary(studyNote, matchedTopic) {
  return generate(`백엔드 개발자가 오늘 학습한 내용을 간결하게 정리해주세요.

학습 내용: "${studyNote}"
관련 토픽: ${matchedTopic}

형식:
✅ 핵심 개념 요약 (2~3줄)
🔑 놓치지 말아야 할 포인트 (bullet 2~3개)
📚 내일 복습 포인트`, 400);
}

// ── 학습 가이드 생성 (study.js용) ─────────────────────────────────────────────

export async function generateStudyGuide(topic, type, cycle) {
  const diffGuide = getDifficultyGuide(cycle);
  const typeContext = type === 'concept' ? '개념 이해'
    : type === 'problem' ? '문제 해결 사고력'
    : '면접 답변 능력';

  return generate(`당신은 친절한 백엔드 개발 멘토입니다. 오늘 "${topic}"을 가르쳐야 합니다.
오늘 집중할 역량: ${typeContext}

${diffGuide}

아래 형식으로 학습 가이드를 작성해주세요:

## 📌 오늘의 주제
[주제 소개 — 왜 중요하고 어떤 상황에서 만나게 되는지 2~3문장]

## 🎯 학습 목표
[오늘 이것만 이해하면 성공! 체크리스트 3~5개]

## 📖 핵심 개념 설명
[신입 눈높이 설명 — 비유·예시·단계별 흐름 위주, 어려운 용어는 바로 풀어서 설명]

## 💡 한 줄 정리
[오늘 배운 핵심을 딱 한 문장으로]`, 2000);
}

export function pickRandom(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

export { TOPIC_POOL, TYPE_LABELS, TYPE_SEQUENCE, CYCLE_LENGTH };
