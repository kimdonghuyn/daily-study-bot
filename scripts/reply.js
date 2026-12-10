// Slack 에 올라온 글에 답한다. Vercel 함수가 글을 상태 파일에 적고 repository_dispatch 를 보내면 Actions 가 이걸 돌린다.
// 처리 단위는 "아직 답하지 않은 사용자 글 전부". 같은 날짜로 여러 번 돌아도 pending 이 없으면 그냥 끝난다.
import { chatReply, matchTopic, generateStudySummary } from '../lib/ai.js';
import { getDayState, getTodayDateKST, getYesterdayDateKST, writeDayState, saveTopicRequest } from '../lib/store.js';
import { postText } from '../lib/slack.js';

const date = process.env.STATE_DATE || getTodayDateKST();

async function main() {
  let d = date, state = await getDayState(d);
  // 자정을 넘긴 직후의 글은 어제 질문에 대한 것일 수 있다
  if (!(state.conversation || []).some(m => m.role === 'user' && !m.answered) && !state.question) {
    d = getYesterdayDateKST(); state = await getDayState(d);
  }
  const conv = state.conversation || [];
  const pending = conv.filter(m => m.role === 'user' && !m.answered);
  if (pending.length === 0) { console.log(`${d}: 답할 글 없음`); return; }
  const text = pending.map(m => m.text).join('\n');
  console.log(`${d}: 사용자 글 ${pending.length}건 → 답 생성`);

  let reply, score = null;
  if (text.startsWith('!학습 ')) {
    const note = text.slice('!학습 '.length).trim();
    const topic = await matchTopic(note);
    const summary = await generateStudySummary(note, topic);
    await saveTopicRequest(topic);
    reply = `📚 *오늘의 학습 기록*\n${summary}\n\n내일 아침엔 *${topic}* 질문을 보낼게요.`;
  } else if (!state.question) {
    reply = '오늘 질문이 아직 없어요. 아침 질문이 올라오면 거기에 답해 주세요. (`!상태` 로 현황, `!학습 내용` 으로 오늘 공부한 걸 기록할 수 있어요)';
  } else {
    const graded = state.answerScore != null;
    ({ reply, score } = await chatReply({ question: state.question, conversation: conv, graded }));
  }

  // 사용자가 쓰레드 댓글로 썼으면 같은 쓰레드에 댓글로 답한다 (여러 건이면 마지막 글 기준)
  await postText(reply + (score != null ? `\n\n📊 *정확도 ${score}점* ${score >= 80 ? '🏆' : score >= 60 ? '👍' : '📈'}  _(오늘 밤 마감 때 XP 에 반영)_` : ''), pending.at(-1).threadTs);

  // 상태 갱신: 답한 글 표시, 봇 답 추가, 점수·첫 답 기록
  const fresh = await getDayState(d);
  const fconv = (fresh.conversation || []).map(m => pending.some(p => p.id === m.id) ? { ...m, answered: true } : m);
  fconv.push({ id: `bot-${Date.now()}`, role: 'bot', text: reply, ts: new Date().toISOString() });
  const patch = { conversation: fconv };
  if (score != null) { patch.answerScore = score; patch.feedback = reply; }
  if (state.question && !fresh.answer && !text.startsWith('!')) patch.answer = text;   // 질문이 있는 날의 첫 글만 답변으로
  await writeDayState(d, patch);
  console.log(`✅ 답 올림${score != null ? ` (점수 ${score})` : ''}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
