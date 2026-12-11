import test from 'node:test';
import assert from 'node:assert/strict';
import { renderGitHubProfile } from '../lib/studyProfile.js';

const base = {
  totalXP: 25, streak: 3, lastStudyDate: '2026-12-07', questsCompleted: 0,
  skills: {}, badges: ['📅 3일 연속'], recentLogs: [],
};

test('막대는 ▰▱ 로 그리고 점무늬 글자(░)를 쓰지 않는다', () => {
  const md = renderGitHubProfile(base, '2026-12-08');
  assert.ok(md.includes('▰'.repeat(5) + '▱'.repeat(15)));
  assert.ok(!md.includes('░'));
});

test('마지막 학습일이 어제면 연속 일수를 그대로 보인다', () => {
  assert.ok(renderGitHubProfile(base, '2026-12-08').includes('| **연속 학습** | 3일 🔥 |'));
});

test('마지막 학습일이 어제보다 오래됐으면 연속 0일로 보인다', () => {
  assert.ok(renderGitHubProfile(base, '2026-12-11').includes('| **연속 학습** | 0일  |'));
});

test('갱신하지 않는 누적 학습일 줄은 내보내지 않는다', () => {
  assert.ok(!renderGitHubProfile(base, '2026-12-11').includes('누적 학습일'));
});
