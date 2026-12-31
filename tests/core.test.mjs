// Made by Farbod Yekta.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import * as E from '../web/engine.js';
const require = createRequire(import.meta.url);
const License = require('../web/license-core.js');

test('uniform shear building periods match closed form', () => {
  const p = { ...E.DEFAULT_BUILDING };
  const m = E.modalAnalysis(E.buildModel(p));
  for (let j = 1; j <= 3; j++) {
    const w = 2 * Math.sqrt(p.storyStiffness / p.floorMass) * Math.sin((2 * j - 1) * Math.PI / (2 * (2 * p.stories + 1)));
    assert.ok(Math.abs(m.period[j - 1] - 2 * Math.PI / w) < 1e-6);
  }
});
test('floor displacements increase toward the roof under El Centro', () => {
  const p = { ...E.DEFAULT_BUILDING };
  const r = E.simulate(E.buildModel(p), E.makeRecord(E.RECORDS[0]), p.storyHeight);
  for (let i = 1; i < p.stories; i++) assert.ok(r.peakDisp[i] > r.peakDisp[i - 1]);
});
test('TMD reduces roof displacement', () => {
  const p = { ...E.DEFAULT_BUILDING };
  const gm = E.makeRecord(E.RECORDS[0]);
  const bare = E.simulate(E.buildModel(p), gm, p.storyHeight).peakRoof;
  const tmd = E.simulate(E.buildModel({ ...p, tmdEnabled: true }), gm, p.storyHeight).peakRoof;
  assert.ok(tmd < bare);
});
test('records scaled to PGA', () => {
  for (const s of E.RECORDS) { const g = E.makeRecord(s); let pk = 0; for (const a of g.acc) pk = Math.max(pk, Math.abs(a)); assert.ok(Math.abs(pk / E.G - s.pga) < 1e-9); }
});
test('license keys', () => {
  const k = License.buildKey('SRL', 'ABCDEFGH');
  assert.ok(License.validate(k, 'seismic-resonance-lab').ok);
  assert.ok(License.validate(License.buildKey('ALL', 'ABCDEFGH'), 'seismic-resonance-lab').ok);
  assert.equal(License.validate(License.buildKey('HCS', 'ABCDEFGH'), 'seismic-resonance-lab').ok, false);
});
