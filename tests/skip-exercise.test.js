'use strict';
const assert = require('assert');
const fs = require('fs');
const vm = require('vm');

const source = fs.readFileSync('js/app.js', 'utf8');
const slice = (from, to) => source.slice(source.indexOf(from), source.indexOf(to));
const store = {};
const context = { _cache: store, toasts: [], todayStr: () => '2026-12-15', showToast: (m) => context.toasts.push(m), rerenderCard() {}, openNextExercise() {}, updateProgress() {}, renderRoutine() {}, currentRoutine: 'A' };
context.getRecord = (k) => store['rec:' + k] || {};
context.saveRecord = (k, v) => { store['rec:' + k] = v; };
context.effectiveExercise = () => ({ repMax: 12 });
vm.runInNewContext(slice('function isExerciseFinished', 'function renderRoutine()'), context);
vm.runInNewContext(slice('/* ── 건너뛰기', 'function routineFooterHtml'), context);

// 건너뛴 종목은 끝난 것으로 친다 (RIR 없어도)
assert.equal(context.isExerciseFinished({ skipped: true }, { repMax: 12 }), true);
assert.equal(context.isExerciseFinished({}, { repMax: 12 }), false);

// 건너뛰기 → 기록은 skipped만, 세트 기록 없음
context.skipExercise(5);
assert.deepEqual(store['rec:A_5_2026-12-15'], { exerciseId: undefined, skipped: true });
context.unskipExercise(5);
assert.equal(store['rec:A_5_2026-12-15'].skipped, undefined);

// 세트를 이미 체크했으면 건너뛰기 거부
store['rec:A_6_2026-12-15'] = { checked_0: true, kg_0: 10, reps_0: 10 };
context.skipExercise(6);
assert.ok(!store['rec:A_6_2026-12-15'].skipped);

// 연속 건너뜀 집계: 오늘 제외, 최근 3회
store['rec:A_5_2026-12-08'] = { skipped: true };
store['rec:A_5_2026-12-13'] = { skipped: true };
store['rec:A_5_2026-12-10'] = { summary: '10x3' };
store['rec:A_5_2026-12-01'] = { summary: '10x3' };
const sk = context.skipStreak('A', 5, '2026-12-15');
assert.equal(sk.total, 3);
assert.equal(sk.skipped, 2);
console.log('ok - exercises can be skipped so the workout can complete');
