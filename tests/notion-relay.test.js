'use strict';
const assert = require('assert');
const fs = require('fs');
const vm = require('vm');
const ctx = {};
vm.runInNewContext(fs.readFileSync('integrations/notion-webhook.gs', 'utf8'), ctx);
const CS = require('../js/completion-sync.js');
const workout = {
  id: 'A:2026-12-15', date: '2026-12-15', routineLabel: '헬스 A', volumeKg: 5310, totalSets: 16,
  readiness: { sleep: 4, fatigue: 2, pain: 1, score: 82 },
  exercises: [
    { name: '푸쉬업', summary: '20회 / 15회', lastRir: '2', pain: 'muscle' },
    { name: '덤벨 로우', summary: '20kg×10', lastRir: '1', pain: 'joint' },
    { name: '이두 컬', summary: '', skipped: true },
  ],
};
const event = { eventId: workout.id, notion: { markdown: '# x' }, workout };
const page = ctx.buildWorkoutPage_(event, 'ds-1');
assert.equal(page.parent.data_source_id, 'ds-1');
assert.equal(page.properties['종류'].select.name, '헬스A');
assert.equal(page.properties['날짜'].date.start, '2026-12-15');
assert.equal(page.properties['통증구분'].select.name, '관절통증'); // 가장 심한 통증
assert.equal(page.properties['회복상태'].select.name, '좋음');
assert.ok(page.properties['요약'].title[0].text.content.startsWith('헬스 A 2/3종목 16세트 총볼륨 5,310kg'));
assert.ok(page.properties['세부내용'].rich_text[0].text.content.includes('이두 컬 건너뜀'));
// 컨디션 미입력이면 회복상태를 지어내지 않는다
const p2 = ctx.buildWorkoutPage_({ ...event, workout: { ...workout, readiness: {}, exercises: [] } }, 'ds-1');
assert.equal(p2.properties['회복상태'], undefined);
assert.equal(p2.properties['통증구분'].select.name, '없음');
assert.equal(typeof CS.buildNotionEvent, 'function');
console.log('ok - relay maps a workout completion to one 운동로그 row');
