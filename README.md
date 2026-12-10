# Daily Study Bot

이력서에 쓴 경험을 면접에서 말로 설명할 수 있게 만드는 **Slack 학습 봇**. 매일 아침 내 이력서 맥락으로 질문 하나가 오고, 채널에 답을 쓰면 채점하고 이어서 대화하며, 밤에 모범 답안과 XP 로 마감한다.

모델 호출은 전부 `claude -p`(Claude Code CLI, 구독 과금)다. API 키는 없다.

## 하루

| 시각 (KST) | 어디서 | 무엇 |
|---|---|---|
| 07:37 | GitHub Actions `morning.yml` | 오늘 주제(이력서 커리큘럼 순서)로 질문 1개 생성 → Slack |
| 아무 때나 | Slack → Vercel → Actions `reply.yml` | 채널에 쓴 글을 봇이 받아 답한다. 첫 글은 채점 + 꼬리 질문, 그 뒤는 대화(힌트·되묻기·다시 답하기). 답은 1~2분 뒤에 온다 |
| 23:07 | Actions `close.yml` | 모범 답안 → Slack, 마지막 점수로 XP, 학습 기록 커밋(`logs/`), `daily-study` README 와 GitHub 프로필 갱신 |

GitHub 의 예약 실행은 몇 시간씩 밀릴 수 있다. 마감이 자정을 넘겨 돌면 어제 것을 처리하고, 처리한 날은 `processed` 표시로 두 번 적립되지 않는다.

## Slack 에서

| 쓰는 말 | 봇이 하는 것 |
|---|---|
| (그냥 글) | 오늘 질문에 대한 답으로 보고 채점·대화 |
| `!학습 오늘 배운 내용` | 주제를 골라 요약해 주고, 내일 아침 그 주제 질문 |
| `!상태` | 레벨 · XP · 스트릭 · 뱃지 (이건 Vercel 이 바로 답한다) |

## 구조

```
Slack 채널 ──이벤트──▶ Vercel api/slack.js (서명 확인 → bot-state 에 글 저장 → repository_dispatch)
                                                     │
GitHub Actions ◀─────────────────────────────────────┘
  morning.js  reply.js  close.js   ── 모두 lib/ai.js 의 ask() = `claude -p` 호출
                     │
          bot-state 브랜치 state/YYYY-MM-DD.json  (question · conversation · answer · answerScore · processed)
          daily-study 레포 profile.json · README · daily-log/   /   kimdonghuyn/kimdonghuyn README
```

- `lib/ai.js` — `claude -p --output-format text --tools ""` 래퍼와 프롬프트 다섯 개(질문, 대화/채점, 모범 답안, 주제 고르기, 학습 요약)
- `lib/store.js` — 하루치 상태를 이 레포 `bot-state` 브랜치에 JSON 으로. 외부 DB 없음
- `lib/topics.js` — 이력서 기반 커리큘럼 38개 주제와, 질문을 내 경험에 붙이기 위한 맥락 문장
- `lib/studyProfile.js` — XP · 레벨 · 스트릭 · 뱃지, `daily-study` README 와 GitHub 프로필 README 렌더링
- `lib/slack.js`, `lib/github.js` — 발송과 로그 커밋

## 비밀값

| 이름 | 어디에 | 용도 |
|---|---|---|
| `CLAUDE_CODE_OAUTH_TOKEN` | GitHub Secrets | `claude -p` 로그인. 맥에서 `claude setup-token` 으로 만든다(구독 계정) |
| `STUDY_GITHUB_TOKEN` | GitHub Secrets, Vercel | bot-state · daily-study · 프로필 README 읽고 쓰기, dispatch (classic PAT, `repo`) |
| `SLACK_BOT_TOKEN`, `SLACK_CHANNEL_ID` | GitHub Secrets, Vercel | 발송 |
| `SLACK_SIGNING_SECRET` | Vercel | 이벤트 서명 확인 |

Vercel 은 GitHub 과 연결돼 있지 않다. `api/slack.js` 나 `lib/store.js` 를 고치면 `npx vercel --prod` 로 직접 올린다.

## 로컬에서 돌려 보기

```bash
node --env-file=.env scripts/morning.js      # 질문 생성·발송 (실제로 Slack 에 올라간다)
node --env-file=.env scripts/reply.js        # 답하지 않은 글이 있으면 답한다
node --env-file=.env scripts/close.js        # 마감
node --env-file=.env scripts/reset-profile.js   # 전체 초기화 (확인 질문 있음)
```

맥에 Claude Code 가 로그인돼 있으면 `claude -p` 가 그대로 돈다.

## 지난 문제들

- 2026-12-10: 답변 피드백이 안 오던 원인은 Vercel 이 183일 전 배포(Upstash 시절)에 머물러 있던 것. 상태 저장을 bot-state 로 바꾼 뒤 재배포하지 않았다 → 이 README 의 "Vercel 은 GitHub 과 연결돼 있지 않다".
- 2026-12-08/09: 13:00 마감이 GitHub 지연으로 자정 뒤에 돌아 "오늘 질문 없음"으로 실패 → 어제 폴백과 `processed`.
- 2026-11: Upstash 무료 DB 가 사라져 전체 정지 → 외부 저장소 제거.
- 그 전 기록은 `troubleshooting/`.
