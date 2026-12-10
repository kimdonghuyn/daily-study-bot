import { WebClient } from '@slack/web-api';

const slack = new WebClient(process.env.SLACK_BOT_TOKEN);
const CHANNEL = process.env.SLACK_CHANNEL_ID;

function splitTextBlocks(text, limit = 2900) {
  const blocks = [];
  let remaining = text;
  while (remaining.length > limit) {
    const cutAt = remaining.lastIndexOf('\n', limit);
    const splitAt = cutAt > 0 ? cutAt : limit;
    blocks.push({ type: 'section', text: { type: 'mrkdwn', text: remaining.slice(0, splitAt) } });
    remaining = remaining.slice(splitAt).trimStart();
  }
  if (remaining.length > 0) {
    blocks.push({ type: 'section', text: { type: 'mrkdwn', text: remaining } });
  }
  return blocks;
}

export async function postQuestions(questions, recap = null) {
  const topic = questions[0].topic;
  const q = questions[0];

  // 어제 학습 복습 요약 (있을 때만)
  if (recap) {
    await slack.chat.postMessage({
      channel: CHANNEL,
      blocks: [
        { type: 'header', text: { type: 'plain_text', text: '📝 어제 학습 복습' } },
        { type: 'section', text: { type: 'mrkdwn', text: recap } },
      ],
      text: '어제 학습 복습',
    });
  }

  // 질문을 단일 메시지로 — 이 ts로 쓰레드를 묶음
  const res = await slack.chat.postMessage({
    channel: CHANNEL,
    blocks: [
      { type: 'header', text: { type: 'plain_text', text: '🌅 오늘의 백엔드 학습 질문' } },
      { type: 'section', text: { type: 'mrkdwn', text: `*${topic}*  ·  ${q.typeLabel}` } },
      { type: 'divider' },
      ...splitTextBlocks(q.question),
      { type: 'context', elements: [{ type: 'mrkdwn', text: '💬 이 채널에 바로 답을 쓰면 채점하고 이어서 대화해요. 힌트나 되묻기도 됩니다. 모범 답안은 밤 11시에 올라와요.' }] },
    ],
    text: `[${topic}] ${q.question.slice(0, 100)}`,
  });

  return res.ts;
}

// 대화 답은 전부 이걸로 올린다. threadTs 가 있으면 그 쓰레드의 댓글로, 없으면 채널 글로
export async function postText(text, threadTs) {
  await slack.chat.postMessage({ channel: CHANNEL, thread_ts: threadTs, blocks: splitTextBlocks(text), text: text.slice(0, 200) });
}

export async function postModelAnswer({ topic, questions, modelAnswers, answered, score }) {
  const q = questions[0];
  const tail = answered
    ? `오늘 답변 정확도 ${score ?? '-'}점. 내일 아침에 다음 질문이 올라와요.`
    : '오늘은 답이 없었어요. 내일 같은 주제가 한 번 더 나옵니다.';
  await slack.chat.postMessage({
    channel: CHANNEL,
    blocks: [
      { type: 'header', text: { type: 'plain_text', text: '📚 오늘의 마감 — 모범 답안' } },
      { type: 'section', text: { type: 'mrkdwn', text: `*${topic}*  ·  ${q.typeLabel}` } },
      { type: 'divider' },
      ...splitTextBlocks(modelAnswers[0]),
      { type: 'context', elements: [{ type: 'mrkdwn', text: tail }] },
    ],
    text: `모범 답안: ${topic}`,
  });
}
