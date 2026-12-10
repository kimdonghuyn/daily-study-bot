// 하루 마감 (밤 23:07 KST) — 모범 답안 발송, 마지막 점수로 XP, 학습 기록 커밋, README 갱신.
// GitHub 스케줄이 밀려 자정(KST)을 넘겨 돌면 어제 것을 처리한다. 처리한 날은 processed 로 표시해 두 번 적립되지 않게 한다.
import { generateModelAnswer } from '../lib/ai.js';
import { getDayState, getTodayDateKST, getYesterdayDateKST, markProcessed } from '../lib/store.js';
import { postModelAnswer } from '../lib/slack.js';
import { commitDailyLog, formatDailyLog } from '../lib/github.js';
import { updateStudyProfile } from '../lib/studyProfile.js';

async function main() {
  let date = getTodayDateKST();
  let state = await getDayState(date);
  if (!Array.isArray(state.question) || state.question.length === 0) {
    const y = getYesterdayDateKST(), prev = await getDayState(y);
    if (Array.isArray(prev.question) && prev.question.length > 0 && !prev.processed) { date = y; state = prev; }
  }
  if (!Array.isArray(state.question) || state.question.length === 0) { console.error('마감할 질문이 없습니다.'); process.exit(1); }
  if (state.processed) { console.log(`${date} 은 이미 마감했습니다.`); return; }

  const questions = state.question, topic = questions[0].topic;
  console.log(`마감: ${date} · ${topic} · 답변 ${state.answer ? '있음' : '없음'} · 점수 ${state.answerScore ?? '-'}`);

  const modelAnswer = await generateModelAnswer(questions);
  await postModelAnswer({ topic, questions, modelAnswers: [modelAnswer], answered: !!state.answer, score: state.answerScore ?? null });

  const content = formatDailyLog({ date, topic, questions, userAnswer: state.answer ?? null, feedback: state.feedback ?? null, modelAnswers: [modelAnswer], conversation: state.conversation || [] });
  await commitDailyLog(date, content);
  await updateStudyProfile({ date, topic, questions, userAnswer: state.answer ?? null, feedback: state.feedback ?? null, modelAnswers: [modelAnswer], answerScore: state.answerScore ?? null });
  await markProcessed(date);
}

main().catch((e) => { console.error(e); process.exit(1); });
