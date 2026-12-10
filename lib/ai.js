// 모델 호출은 전부 `claude -p`(Claude Code CLI, 구독 과금)로 한다. API 키는 쓰지 않는다.
// GitHub Actions 에서는 CLAUDE_CODE_OAUTH_TOKEN(= `claude setup-token`)으로 로그인된다.
import { execFile } from 'node:child_process';
import { TOPIC_POOL, TOPIC_CONTEXT } from './topics.js';

const SYSTEM = `당신은 백엔드 개발 멘토다. 학습자는 Java/Spring 백엔드 3년차이고, 이력서에 적은 경험을 면접에서 말로 설명할 수 있게 되는 것이 목표다.
한국어로, 짧고 구체적으로 말한다. 마크다운 헤더(#)는 쓰지 않는다. Slack 에 그대로 올라가니 *굵게* 와 - 목록 정도만 쓴다.`;

export function ask(prompt, { model = process.env.CLAUDE_MODEL || 'sonnet', timeoutMs = 180_000, system = SYSTEM } = {}) {
  return new Promise((resolve, reject) => {
    const args = ['-p', '--output-format', 'text', '--tools', '', '--strict-mcp-config', '--no-session-persistence',
      '--model', model, '--system-prompt', system];
    const child = execFile('claude', args, { timeout: timeoutMs, maxBuffer: 4 * 1024 * 1024, env: { ...process.env, CLAUDECODE: '' } },
      (err, stdout, stderr) => {
        if (err) return reject(new Error(`claude -p 실패 (exit ${err.code}${err.signal ? ', ' + err.signal : ''}): stderr=${(stderr || '').slice(-800) || '(없음)'} stdout=${String(stdout || '').slice(-400) || '(없음)'}`));
        const text = String(stdout).trim();
        if (!text) return reject(new Error('claude -p 빈 응답'));
        resolve(text);
      });
    child.stdin.end(prompt);
  });
}

// 응답에서 JSON 하나를 꺼낸다. 코드블록이나 앞뒤 말이 섞여도 받는다.
export function parseJson(text) {
  const m = text.match(/\{[\s\S]*\}/);
  if (!m) return null;
  try { return JSON.parse(m[0]); } catch { return null; }
}

export const TYPE_LABELS = { concept: '📖 개념 설명', problem: '🔧 문제 상황', interview: '🎤 면접 질문' };

function difficulty(cycle) {
  return cycle === 0
    ? '대상: 실무 3년차지만 이 주제를 말로 설명해 본 적이 없는 개발자. 쉬운 말로 한 번에 한 가지만, 3줄로 답할 수 있는 크기. 용어 암기가 아니라 "왜 그렇게 되는가".'
    : '대상: 같은 주제를 한 번 돌고 온 3년차 개발자. 내부 동작과 트레이드오프까지. 5줄 안팎으로 답할 수 있는 크기.';
}

// ── 아침 질문 1개 ─────────────────────────────────────────────────────────────
export async function generateDailyQuestion(topic, type, cycle) {
  const context = TOPIC_CONTEXT[topic] ? `\n학습자가 이력서에 쓴 실제 경험:\n"${TOPIC_CONTEXT[topic]}"\n` : '';
  const byType = {
    concept: '위 경험을 이해하는 데 필요한 기본 개념을 묻는 질문 1개. 2~3문장. 경험 자체를 캐묻지 않는다.',
    problem: '위 경험의 상황을 그대로 가져와 "왜 이런 일이 생겼고 어떻게 고치겠는가"를 묻는 문제 상황 1개. 3~5문장.',
    interview: `기술 면접관으로서 이력서의 위 경험을 근거로 메인 질문 1개 + 꼬리 질문 ${cycle === 0 ? 1 : 2}개. 지원자가 직접 이해하고 있는지 확인하는 질문.`,
  };
  const question = await ask(`주제: "${topic}"\n${difficulty(cycle)}\n${context}\n${byType[type]}\n질문만 쓴다(답 포함 금지).`);
  return [{ topic, type, typeLabel: TYPE_LABELS[type], question }];
}

// ── 대화: 첫 답은 채점, 그 뒤는 멘토 대화 ─────────────────────────────────────
// conversation: [{ role: 'user'|'bot', text }]. 마지막 묶음이 아직 답하지 않은 사용자 글이다.
export async function chatReply({ question, conversation, graded }) {
  const q = question[0];
  const history = conversation.map(m => `${m.role === 'user' ? '학습자' : '멘토'}: ${m.text}`).join('\n\n');
  const context = TOPIC_CONTEXT[q.topic] ? `학습자의 이력서 경험: "${TOPIC_CONTEXT[q.topic]}"` : '';
  const mode = graded
    ? `이미 첫 답을 채점했다. 이번 글은 이어지는 대화다. 질문이면 답하고, 힌트를 원하면 답을 바로 주지 말고 한 단계만, 다시 답한 것이면 다시 채점한다(score 에 새 점수). 대화가 마무리 분위기면 오늘 배운 것 한 줄로 정리한다.`
    : `이번 글이 오늘 질문에 대한 첫 답이다. 채점하고 피드백한다. 방향이 맞으면 50점 이상, 핵심 메커니즘까지 맞으면 80점 이상. 빠진 것은 감점보다 "다음에 이 한 문장을 더하면 된다"로. 보완점은 가장 중요한 것 1~2개만. 마지막에 꼬리 질문 하나를 던져 대화를 잇는다.`;
  const raw = await ask(`오늘의 질문 (${q.topic} · ${q.typeLabel}):\n${q.question}\n\n${context}\n\n지금까지의 대화:\n${history}\n\n${mode}

반드시 아래 JSON 으로만 답한다(코드블록 없이):
{"reply": "Slack 에 그대로 올릴 답. 300자 안팎, 줄바꿈은 \\n", "score": ${graded ? '다시 채점했으면 0~100 정수, 아니면 null' : '0~100 정수'}}`);
  const parsed = parseJson(raw);
  if (!parsed || typeof parsed.reply !== 'string') return { reply: raw, score: graded ? null : 50 };
  const score = Number.isFinite(Number(parsed.score)) && parsed.score !== null ? Math.max(0, Math.min(100, Math.round(Number(parsed.score)))) : null;
  return { reply: parsed.reply, score };
}

// ── 하루 마감: 모범 답안 ──────────────────────────────────────────────────────
export async function generateModelAnswer(question) {
  const q = question[0];
  return ask(`[주제] ${q.topic}\n[유형] ${q.typeLabel}\n[질문] ${q.question}\n\n모범 답안을 쓴다. 형식:\n*모범 답안*\n(핵심을 짚는 답, 5~8줄)\n\n*핵심 개념*\n- 알아야 할 것 3~5개\n\n*실무 포인트*\n- 현장에서 어떻게 쓰이는지 2~3개`);
}

// ── !학습 ────────────────────────────────────────────────────────────────────
export async function matchTopic(studyNote) {
  const result = (await ask(`사용자가 오늘 공부한 내용:\n"${studyNote}"\n\n아래 목록에서 가장 관련 있는 주제 하나를 골라 그 문장만 그대로 출력한다.\n\n${TOPIC_POOL.join('\n')}`, { model: 'haiku' })).trim();
  return TOPIC_POOL.find(t => t === result)
    || TOPIC_POOL.find(t => result.includes(t.slice(0, 8)) || t.includes(result.slice(0, 8)))
    || TOPIC_POOL[Math.floor(Math.random() * TOPIC_POOL.length)];
}

export async function generateStudySummary(studyNote, topic) {
  return ask(`학습 내용: "${studyNote}"\n관련 주제: ${topic}\n\n형식:\n✅ 핵심 요약 (2~3줄)\n🔑 놓치지 말 것 (- 2~3개)\n📚 내일 복습 포인트 (1줄)`);
}
