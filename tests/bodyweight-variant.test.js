'use strict';
const assert = require('assert');
const fs = require('fs');
const vm = require('vm');

const source = fs.readFileSync('js/app.js', 'utf8');
const slice = (from, to) => source.slice(source.indexOf(from), source.indexOf(to));
const context = { records: {}, todayStr: () => '2026-12-15' };
context.getRecord = (key) => context.records[key] || {};
vm.runInNewContext(slice('const ROUTINES =', 'const CLINICAL_PROFILE').replace('const ROUTINES =', 'globalThis.ROUTINES ='), context);
vm.runInNewContext(slice('function baseExercise', 'function getIncrement'), context);

const { ROUTINES, effectiveExercise } = context;
['A', 'B'].forEach((rk) => {
  const chest = ROUTINES[rk].exercises.findIndex((ex) => ex.id === 'chest-press');
  assert.ok(chest >= 0, `${rk} has chest press`);
  assert.equal(effectiveExercise(rk, chest).bodyweight, undefined, 'base chest press is weighted');

  context.records[`${rk}_${chest}_2026-12-15`] = { exerciseId: 'push-up' };
  const push = effectiveExercise(rk, chest);
  assert.equal(push.id, 'push-up');
  assert.equal(push.bodyweight, true);
  assert.equal(push.repMin, 10);
  assert.equal(push.repMax, 30);
  assert.equal(push.sets, ROUTINES[rk].exercises[chest].sets, 'push-up keeps the slot set count');
  assert.equal(push.baseId, 'chest-press');
  assert.equal(push.isVariant, true);
});
console.log('ok - chest press slot can be logged as bodyweight push-ups');
