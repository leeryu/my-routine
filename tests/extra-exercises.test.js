'use strict';
const assert = require('assert');
const fs = require('fs');
const vm = require('vm');

/* 추가 종목(extraLogs): 요일·루틴과 상관없이 기록 → AI 복사·부족 부위·Notion 지난 기록 폴백 검증.
   now: Asia/Seoul 'YYYY-MM-DDTHH:mm' */
function boot(nowKst, store) {
  const el = new Proxy(function () {}, {
    get: (t, k) => (k === 'classList' ? { add() {}, remove() {}, toggle() {} } : k === 'style' || k === 'dataset' ? {} : el),
    apply: () => el,
    set: () => true,
  });
  const captured = {};
  const node = (id) => (captured[id] ||= { id, innerHTML: '', value: '', classList: { add() {}, remove() {}, toggle() {} }, focus() {}, scrollIntoView() {} });
  const ls = { ...store };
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
      getElementById: (id) => (/^(extraBox|extraPickList|extraSearch|x(kg|rp)_.+|xc_.+)$/.test(id) ? node(id) : el),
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
  run.captured = captured;
  run.node = node;
  run.json = (code) => JSON.parse(run(`JSON.stringify(${code})`));
  Object.entries(store || {}).forEach(([k, v]) => run(`_cache[${JSON.stringify(k.replace(/^routine:/, ''))}] = ${v}`));
  return run;
}
let n = 0;
function test(name, fn) { fn(); n++; console.log(`ok - ${name}`); }
const log = (run, date) => run.json(`getExtraLog(${JSON.stringify(date)})`);

/* 2026-12-21 월 … 2026-12-27 일. 일요일은 수영일이라 헬스 루틴 칸이 없다 */
const SUN = '2026-12-27';

test('Sunday (no gym routine): any exercise can be added and the box renders', () => {
  const run = boot(`${SUN}T11:00`, {});
  run('renderExtraBox()');
  assert.match(run.captured.extraBox.innerHTML, /EXTRA SETS/);
  assert.match(run.captured.extraBox.innerHTML, /내가 하는 종목/);
  run("addExtra('seated-dumbbell-shoulder-press')");
  run("addExtra('triceps-pushdown')");
  const list = log(run, SUN);
  assert.deepEqual(list.map((e) => e.exerciseId), ['seated-dumbbell-shoulder-press', 'triceps-pushdown']);
  assert.equal(list[0].name, '덤벨 숄더프레스(등받이)');
  assert.equal(list[0].group, '어깨');
});

test('Notion last sets fill the "previous" line and the set count when the device has no history', () => {
  const run = boot(`${SUN}T11:00`, {});
  const prev = run.json(`lastExerciseRecord('triceps-pushdown', '${SUN}')`);
  assert.equal(prev.src, 'notion');
  assert.equal(prev.date, '2026-11-10');
  assert.equal(prev.summary, '35kg×11 / 35kg×10');
  run("addExtra('triceps-pushdown')");
  assert.equal(log(run, SUN)[0].sets.length, 2);
  run('renderExtraBox()');
  assert.match(run.captured.extraBox.innerHTML, /지난번\(Notion\) /);
  assert.match(run.captured.extraBox.innerHTML, /value="35"/);
});

test('device records beat the Notion seed', () => {
  const store = { 'routine:extraLogs': JSON.stringify({ '2026-12-24': [{ uid: 'a', exerciseId: 'triceps-pushdown', name: '삼두 푸쉬다운', group: '팔', sets: [{ kg: 40, reps: 12, done: true }] }] }) };
  const run = boot(`${SUN}T11:00`, store);
  const prev = run.json(`lastExerciseRecord('triceps-pushdown', '${SUN}')`);
  assert.equal(prev.src, undefined);
  assert.equal(prev.summary, '40kg×12');
});

test('Notion seed dated today is not shown as "previous" for today', () => {
  const run = boot('2026-12-20T11:00', {});
  assert.equal(run.json("lastExerciseRecord('seated-dumbbell-shoulder-press', '2026-12-20')"), null);
});

test('set values → summary, check starts rest, empty reps cannot be checked', () => {
  const run = boot(`${SUN}T11:00`, {});
  run("addExtra('triceps-pushdown')");
  const uid = log(run, SUN)[0].uid;
  run.node(`xkg_${uid}_0`).value = '';
  run.node(`xrp_${uid}_0`).value = '';
  run(`toggleExtraSet('${uid}', 0)`);
  assert.equal(log(run, SUN)[0].sets[0].done, undefined);
  run.node(`xkg_${uid}_0`).value = '35';
  run.node(`xrp_${uid}_0`).value = '12';
  run(`toggleExtraSet('${uid}', 0)`);
  run.node(`xkg_${uid}_1`).value = '35';
  run.node(`xrp_${uid}_1`).value = '10';
  run(`saveExtraRow('${uid}', 1)`);
  const e = log(run, SUN)[0];
  assert.equal(e.sets[0].done, true);
  assert.equal(run(`extraSummary(getExtraLog('${SUN}')[0])`), '35kg×12 / 35kg×10');
  assert.equal(run(`extraVolume(getExtraLog('${SUN}')[0])`), 35 * 22);
  run(`extraAdj('${uid}', 1, 'kg', 1)`);
  assert.equal(log(run, SUN)[0].sets[1].kg, 37.5);
});

test('duplicate add is ignored; custom names become their own exercise and join the catalog', () => {
  const run = boot(`${SUN}T11:00`, {});
  run("addExtra('lateral-raise')");
  run("addExtra('lateral-raise')");
  assert.equal(log(run, SUN).length, 1);
  run("extraQuery = '  케이블   크런치 '; addCustomExtra()");
  const custom = log(run, SUN)[1];
  assert.deepEqual([custom.exerciseId, custom.name, custom.group], ['custom:케이블 크런치', '케이블 크런치', '기타']);
  assert.ok(run.json('extraCatalog().map((x) => x.id)').includes('custom:케이블 크런치'));
  run("extraQuery = '사이드레터럴레이즈'; addCustomExtra()");
  assert.equal(log(run, SUN).length, 2, 'a typed name matching a catalog exercise maps to it');
});

test('AI copy on a Sunday with extras only: shareable and includes the extra section', () => {
  const run = boot(`${SUN}T11:00`, {});
  assert.equal(run(`hasShareableRecord('${SUN}')`), false);
  run("addExtra('triceps-pushdown')");
  assert.equal(run(`hasShareableRecord('${SUN}')`), false, 'empty sets are not a record');
  const uid = log(run, SUN)[0].uid;
  run.node(`xkg_${uid}_0`).value = '35';
  run.node(`xrp_${uid}_0`).value = '12';
  run(`toggleExtraSet('${uid}', 0)`);
  run(`setExtraNote('${uid}', '팔꿈치 OK')`);
  assert.equal(run(`hasShareableRecord('${SUN}')`), true);
  const text = run(`buildDayShareText('${SUN}')`);
  assert.match(text, /## 추가 종목 \(루틴 외\)/);
  assert.match(text, /삼두 푸쉬다운/);
  assert.match(text, /35kg×12/);
  assert.match(text, /팔꿈치 OK/);
  assert.match(text, /추가 종목을 다음에도 할 때/);
});

test('weekly muscle gaps: Sunday with nothing done lists shortfalls; extras close them', () => {
  const run = boot(`${SUN}T11:00`, {});
  const gaps = run.json('weeklyMuscleGaps()');
  assert.deepEqual(gaps.map((g) => g.muscle).sort(), ['가슴', '등/광배', '삼두', '이두', '측면삼각근', '후면삼각근'].sort());
  assert.equal(gaps.find((g) => g.muscle === '삼두').need, 2);
  run("addExtra('triceps-pushdown')");
  const uid = log(run, SUN)[0].uid;
  [0, 1].forEach((i) => { run.node(`xkg_${uid}_${i}`).value = '35'; run.node(`xrp_${uid}_${i}`).value = '10'; run(`saveExtraRow('${uid}', ${i})`); });
  assert.ok(!run.json('weeklyMuscleGaps()').some((g) => g.muscle === '삼두'));
  run('renderExtraBox()');
  assert.match(run.captured.extraBox.innerHTML, /이번 주 채울 부위/);
});

test('weekly muscle gaps: Monday counts the remaining A/B schedule, so nothing is short yet', () => {
  const run = boot('2026-12-21T09:00', {});
  const left = run.json('plannedDirectSetsLeft()');
  assert.equal(left['가슴'], 4 + 3);
  assert.equal(left['삼두'], 2);
  assert.deepEqual(run.json('weeklyMuscleGaps()'), []);
});

test('"my exercises" order: Notion seed first, then real device counts take over', () => {
  const run = boot(`${SUN}T11:00`, {});
  assert.equal(run.json('myTopExercises(3).map((x) => x.id)')[0], 'lat-pulldown');
  const day = (d) => ({ [d]: [{ uid: d, exerciseId: 'pallof-press', name: '팔로프 프레스', group: '코어', sets: [{ kg: 10, reps: 12 }] }] });
  const run2 = boot(`${SUN}T11:00`, { 'routine:extraLogs': JSON.stringify({ ...day('2026-12-22'), ...day('2026-12-24') }) });
  const top = run2.json('myTopExercises(3)');
  assert.equal(top[0].id, 'pallof-press');
  assert.equal(top[0].count, 2);
});

test('extraLogs is treated as identity data on import', () => {
  const m = { exports: {} };
  new Function('module', fs.readFileSync('js/storage-migration.js', 'utf8'))(m);
  assert.equal(m.exports.isIdentityDataKey('extraLogs'), true);
});

console.log(`${n} extra exercise tests passed`);
