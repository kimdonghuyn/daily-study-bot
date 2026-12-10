// 매일 13:00 KST 실행 — 모범 답안 생성, Slack 발송, GitHub 학습 기록 커밋
import { generateModelAnswer } from '../lib/claude.js';
import { getDayState, getTodayDateKST, getYesterdayDateKST, markProcessed } from '../lib/store.js';
import { postModelAnswer } from '../lib/slack.js';
import { commitDailyLog, formatDailyLog } from '../lib/github.js';
import { updateStudyProfile } from '../lib/studyProfile.js';

async function main() {
  console.log('📚 Afternoon job 시작...');

  // GitHub 스케줄이 몇 시간씩 밀려 자정(KST)을 넘겨 도는 날이 있다. 그러면 "오늘" 파일엔 질문이 없으니 어제 것을 처리한다.
  let today = getTodayDateKST();
  let state = await getDayState(today);
  if (!Array.isArray(state.question) || state.question.length === 0) {
    const yesterday = getYesterdayDateKST();
    const prev = await getDayState(yesterday);
    if (Array.isArray(prev.question) && prev.question.length > 0 && !prev.processed) {
      console.log(`오늘(${today}) 질문이 없어 어제(${yesterday}) 것을 처리합니다.`);
      today = yesterday;
      state = prev;
    }
  }
  const questions = state.question;
  if (!questions || !Array.isArray(questions) || questions.length === 0) {
    console.error('오늘의 질문을 찾을 수 없습니다.');
    process.exit(1);
  }
  if (state.processed) {
    console.log(`${today} 은 이미 처리했습니다. 건너뜁니다.`);
    return;
  }

  const topic = questions[0].topic;
  console.log(`토픽: ${topic} (${today})`);

  const modelAnswers = await generateModelAnswer(questions, topic);
  const threadTs = state.questionTs ?? null;
  await postModelAnswer({ topic, questions, modelAnswers, threadTs });
  console.log('✅ 모범 답안 발송 완료');

  const userAnswer = state.answer ?? null;
  const feedback = state.feedback ?? null;
  const answerScore = state.answerScore ?? null;

  const content = formatDailyLog({
    date: today,
    topic,
    questions,
    userAnswer,
    feedback,
    modelAnswers,
  });

  await commitDailyLog(today, content);

  await updateStudyProfile({
    date: today,
    topic,
    questions,
    userAnswer,
    feedback,
    modelAnswers,
    answerScore,
  });
  await markProcessed(today);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
