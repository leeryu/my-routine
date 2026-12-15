'use strict';
const assert = require('assert');
const fs = require('fs');
const vm = require('vm');

const source = fs.readFileSync('js/app.js', 'utf8');
const slice = (from, to) => source.slice(source.indexOf(from), source.indexOf(to));
const cache = {};
const context = { _cache: cache };
context.sls = (k, v) => { cache[k] = v; };
context.dls = (k) => { delete cache[k]; };
vm.runInNewContext(slice('function migrateLegPressSlot', 'async function initStorage'), context);
vm.runInNewContext(slice('const ROUTINES =', 'const CLINICAL_PROFILE').replace('const ROUTINES =', 'globalThis.ROUTINES ='), { ...context, globalThis: context });

// 루틴 A: 레그 익스텐션 없음, 레그 프레스가 마지막(8번째) 칸. B는 그대로.
const idsA = context.ROUTINES.A.exercises.map((e) => e.id);
assert.equal(idsA.length, 8);
assert.ok(!idsA.includes('leg-extension'));
assert.equal(idsA[7], 'leg-press');
assert.ok(context.ROUTINES.B.exercises.some((e) => e.id === 'leg-extension'));

// 옛 칸(A_8)의 레그 프레스 기록이 새 칸(A_7)으로 이동
cache['rec:A_8_2026-12-15'] = { exerciseId: 'leg-press', kg_0: 55, reps_0: 10, checked_0: true };
cache['rec:A_7_2026-12-15'] = { exerciseId: 'leg-extension' }; // 비어 있는 옛 레그익스텐션 흔적
let r = context.migrateLegPressSlot();
assert.deepEqual(JSON.parse(JSON.stringify(r)), { moved: 1, skipped: 0 });
assert.equal(cache['rec:A_8_2026-12-15'], undefined);
assert.equal(cache['rec:A_7_2026-12-15'].kg_0, 55);

// 같은 날 A_7에 실제 레그 익스텐션 기록이 있으면 덮어쓰지 않는다
cache['rec:A_8_2026-12-22'] = { exerciseId: 'leg-press', kg_0: 60 };
cache['rec:A_7_2026-12-22'] = { exerciseId: 'leg-extension', summary: '10kg×12' };
r = context.migrateLegPressSlot();
assert.deepEqual(JSON.parse(JSON.stringify(r)), { moved: 0, skipped: 1 });
assert.equal(cache['rec:A_7_2026-12-22'].summary, '10kg×12');

// 두 번 돌려도 안전(멱등)
cache['rec:A_8_2026-12-29'] = { exerciseId: 'leg-press', kg_0: 57.5 };
context.migrateLegPressSlot();
r = context.migrateLegPressSlot();
assert.equal(cache['rec:A_7_2026-12-29'].kg_0, 57.5);
console.log('ok - leg extension slot removed from A and leg press records migrated safely');
