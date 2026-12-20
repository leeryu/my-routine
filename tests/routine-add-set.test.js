'use strict';
const assert = require('assert');
const fs = require('fs');
const vm = require('vm');

/* 루틴 종목 세트 추가: 그날 기록에만 저장, 요약·볼륨·주간 세트엔 포함, 증량 판정은 계획 세트만 */
function boot(nowKst) {
  const el = new Proxy(function () {}, {
    get: (t, k) => (k === 'classList' ? { add() {}, remove() {}, toggle() {}, contains() { return false; } } : k === 'style' || k === 'dataset' ? {} : el),
    apply: () => el,
    set: () => true,
  });
  const nodes = {};
  const node = (id) => {
    if (nodes[id]) return nodes[id];
    const cls = new Set();
    nodes[id] = { id, innerHTML: '', value: '', setAttribute() {}, scrollIntoView() {}, focus() {},
      classList: { add: (c) => cls.add(c), remove: (c) => cls.delete(c), contains: (c) => cls.has(c), toggle: (c, f) => { const on = f === undefined ? !cls.has(c) : !!f; on ? cls.add(c) : cls.delete(c); return on; } } };
    return nodes[id];
  };
  const ls = {};
  const localStorage = {
    get length() { return Object.keys(ls).length; },
    key: (i) => Object.keys(ls)[i],
    getItem: (k) => (k in ls ? ls[k] : null),
    setItem: (k, v) => { ls[k] = String(v); },
    removeItem: (k) => { delete ls[k]; },
  };
  const fixed = Date.parse(nowKst + ':00+09:00');
  const ctx = vm.createContext({
    console, localStorage, setTimeout() {}, clearTimeout() {}, setInterval() { return 0; }, clearInterval() {}, confirm: () => true,
    document: {
      getElementById: (id) => (/^ex-/.test(id) ? null : /^(kg|rp|chk|setRow|pain|note)_/.test(id) ? node(id) : el),
      querySelectorAll: () => [], querySelector: () => null, documentElement: el, body: el, addEventListener() {},
    },
    window: { addEventListener() {} },
    navigator: {}, location: { protocol: 'http:' },
  });
  vm.runInContext(`globalThis.Date = class extends Date { constructor(...a) { a.length ? super(...a) : super(${fixed}); } static now() { return ${fixed}; } };`, ctx);
  ['storage-migration', 'completion-sync', 'progression'].forEach((f) => {
    const m = { exports: {} };
    vm.runInContext(`(function(module){${fs.readFileSync(`js/${f}.js`, 'utf8')}\n})`, ctx)(m);
    ctx[{ 'storage-migration': 'StorageMigration', 'completion-sync': 'CompletionSync', progression: 'Progression' }[f]] = m.exports;
  });
  vm.runInContext(fs.readFileSync('js/app.js', 'utf8'), ctx);
  const run = (code) => vm.runInContext(code, ctx);
  run.node = node;
  run.json = (code) => JSON.parse(run(`JSON.stringify(${code})`));
  return run;
}
let n = 0;
function test(name, fn) { fn(); n++; console.log(`ok - ${name}`); }

const TUE = '2026-12-22';
const KEY = `A_0_${TUE}`;
/* 체스트 프레스(A 1번, 계획 4세트) 4세트 40kg×10 완료 상태 */
function doneFourSets(run) {
  run(`setDayMode('A', null, false)`);
  const rec = { exerciseId: 'chest-press', allDone: true, lastRir: '2' };
  for (let s = 0; s < 4; s++) {
    rec['kg_' + s] = 40; rec['reps_' + s] = 10; rec['checked_' + s] = true;
    run.node(`kg_0_${s}`).value = '40';
    run.node(`rp_0_${s}`).value = '10';
    run.node(`chk_0_${s}`).classList.add('checked');
  }
  rec.summary = '40kg×10 / 40kg×10 / 40kg×10 / 40kg×10';
  run(`saveRecord(${JSON.stringify(KEY)}, ${JSON.stringify(rec)})`);
}
const rec = (run) => run.json(`getRecord(${JSON.stringify(KEY)})`);

test('default exercise has only planned sets', () => {
  const run = boot(`${TUE}T19:00`);
  const ex = run.json(`effectiveExercise('A', 0)`);
  assert.equal(ex.sets, 4);
  assert.equal(ex.plannedSets, 4);
  assert.equal(ex.addSets, 0);
});

test('adding a set reopens the exercise, then checking it counts in summary, volume and weekly sets', () => {
  const run = boot(`${TUE}T19:00`);
  doneFourSets(run);
  run('addRoutineSet(0)');
  let r = rec(run);
  assert.equal(r.addSets, 1);
  assert.equal(r.allDone, false);
  assert.equal(run(`isExerciseFinished(getRecord(${JSON.stringify(KEY)}), effectiveExercise('A', 0))`), false);
  assert.equal(run.json(`effectiveExercise('A', 0)`).sets, 5);
  run.node('kg_0_4').value = '40';
  run.node('rp_0_4').value = '8';
  run('toggleSetCheck(0, 4)');
  r = rec(run);
  assert.equal(r.checked_4, true);
  assert.equal(r.allDone, true);
  assert.equal(r.summary, '40kg×10 / 40kg×10 / 40kg×10 / 40kg×10 / 40kg×8');
  assert.equal(run(`computeVolume('A', '${TUE}')`), 40 * 10 * 4 + 40 * 8);
  assert.equal(run.json(`getWeeklyDirectSets(new Set(['${TUE}']))`)['가슴'], 5);
  assert.match(run(`buildDayShareText('${TUE}')`), /체스트 프레스: 40kg×10 \/ 40kg×10 \/ 40kg×10 \/ 40kg×10 \/ 40kg×8/);
});

test('progression only looks at the planned sets (a lighter bonus set never blocks an increase)', () => {
  const run = boot(`${TUE}T19:00`);
  doneFourSets(run);
  const before = rec(run);
  run('stampProgression(0, getRecord(' + JSON.stringify(KEY) + "), effectiveExercise('A', 0))");
  const planned = rec(run).progressionStatus;
  run('addRoutineSet(0)');
  run.node('kg_0_4').value = '30';
  run.node('rp_0_4').value = '6';
  run('toggleSetCheck(0, 4)');
  const r = rec(run);
  assert.equal(r.totalReps, 40, 'totalReps = planned 4 sets only');
  assert.equal(r.progressionStatus, planned);
  assert.ok(before.summary);
});

test('card shows the bonus row, the +N label and the add/remove buttons', () => {
  const run = boot(`${TUE}T19:00`);
  doneFourSets(run);
  let html = run(`exerciseCardHtml('A', 0, '${TUE}', recEntries(), true)`);
  assert.match(html, /＋ 세트 추가/);
  assert.ok(!/추가 세트 빼기/.test(html));
  assert.match(html, /4세트 ·/);
  run('addRoutineSet(0)');
  html = run(`exerciseCardHtml('A', 0, '${TUE}', recEntries(), true)`);
  assert.match(html, /class="set-row bonus" id="setRow_0_4"/);
  assert.match(html, /4세트\+1 ·/);
  assert.match(html, /추가 세트 빼기/);
  assert.match(html, /id="kg_0_4" value="40"/, 'bonus set inherits the previous set weight');
});

test('removing the added set restores the planned state; planned sets cannot be removed', () => {
  const run = boot(`${TUE}T19:00`);
  doneFourSets(run);
  run('addRoutineSet(0)');
  run.node('kg_0_4').value = '40';
  run.node('rp_0_4').value = '8';
  run('toggleSetCheck(0, 4)');
  run('removeRoutineSet(0)');
  let r = rec(run);
  assert.equal(r.addSets, 0);
  assert.equal(r.kg_4, undefined);
  assert.equal(r.checked_4, undefined);
  assert.equal(r.allDone, true);
  assert.equal(r.summary, '40kg×10 / 40kg×10 / 40kg×10 / 40kg×10');
  run('removeRoutineSet(0)');
  r = rec(run);
  assert.equal(r.addSets, 0);
  assert.equal(r.kg_3, 40, 'planned sets stay');
});

test('added sets are capped and stay on that day only', () => {
  const run = boot(`${TUE}T19:00`);
  doneFourSets(run);
  for (let i = 0; i < 9; i++) run('addRoutineSet(0)');
  assert.equal(rec(run).addSets, 6);
  assert.equal(run.json(`effectiveExercise('A', 0)`).sets, 10);
  assert.equal(run.json(`effectiveExercise('A', 0, '2026-12-29')`).sets, 4);
});



test('AI copy totals follow the records even after the completion snapshot was frozen', () => {
  const run = boot(`${TUE}T19:00`);
  doneFourSets(run);
  run(`sls('workout:A:${TUE}', { routineKey: 'A', date: '${TUE}', volumeKg: 1600, totalSets: 4, exercises: [] })`);
  run('addRoutineSet(0)');
  run.node('kg_0_4').value = '40';
  run.node('rp_0_4').value = '8';
  run('toggleSetCheck(0, 4)');
  const text = run(`buildDayShareText('${TUE}')`);
  assert.match(text, /총 볼륨 1920kg \/ 총 5세트/);
});
console.log(`${n} tests passed`);
