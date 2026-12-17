import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

import {
  generateFractal,
  computeStats,
  parseAggregateText,
  exportPos,
  exportCsv,
  computeStructureFactor,
  computeMicrograph2D,
} from '../src/physics.js';

test('generateFractal validates parameters', () => {
  assert.throws(() => generateFractal({ df: 0.9, kf: 1.2, n: 10, seed: 1 }), RangeError);
  assert.throws(() => generateFractal({ df: 3.1, kf: 1.2, n: 10, seed: 1 }), RangeError);
  assert.throws(() => generateFractal({ df: 1.8, kf: 0, n: 10, seed: 1 }), RangeError);
  assert.throws(() => generateFractal({ df: 1.8, kf: 1.2, n: 0, seed: 1 }), RangeError);
  assert.throws(() => generateFractal({ df: 1.8, kf: 1.2, n: 10.5, seed: 1 }), RangeError);
  assert.throws(() => generateFractal({ df: 1.8, kf: 1.2, n: 10, radius: -1, seed: 1 }), RangeError);
});

test('generateFractal is deterministic for a given seed and distinct across seeds', () => {
  const a = generateFractal({ df: 1.82, kf: 1.19, n: 40, seed: 12345 });
  const b = generateFractal({ df: 1.82, kf: 1.19, n: 40, seed: 12345 });
  const c = generateFractal({ df: 1.82, kf: 1.19, n: 40, seed: 99999 });

  assert.deepEqual(a.monomers, b.monomers);
  assert.deepEqual(a.params, { df: 1.82, kf: 1.19, n: 40, seed: 12345, radius: 1.0 });
  assert.notDeepEqual(a.monomers, c.monomers);
});

test('generateFractal handles N=1 and N=2 edge cases', () => {
  const one = generateFractal({ df: 1.82, kf: 1.19, n: 1, seed: 7 });
  assert.equal(one.monomers.length, 1);
  assert.deepEqual(one.monomers[0], { x: 0, y: 0, z: 0, r: 1 });
  assert.equal(one.stats.rg, 0);

  const two = generateFractal({ df: 1.82, kf: 1.19, n: 2, seed: 7, radius: 1.5 });
  assert.equal(two.monomers.length, 2);
  assert.ok(Math.abs(two.stats.rg - 1.5) < 1e-9);
});

test('generateFractal enforces non-overlapping point-contact geometry and scaling law', () => {
  for (const { df, kf, n, radius } of [
    { df: 1.45, kf: 1.15, n: 80, radius: 1.0 },
    { df: 1.82, kf: 1.19, n: 150, radius: 1.0 },
    { df: 2.35, kf: 1.3, n: 120, radius: 0.75 },
  ]) {
    const { monomers, stats } = generateFractal({ df, kf, n, seed: 42, radius });
    assert.equal(monomers.length, n);

    const minAllowed = 1.99 * radius - 1e-9;
    const contactDist = 2.0 * radius;

    for (let i = 0; i < n; i++) {
      let hasContact = i === 0;
      for (let j = 0; j < n; j++) {
        if (i === j) continue;
        const d = Math.hypot(
          monomers[i].x - monomers[j].x,
          monomers[i].y - monomers[j].y,
          monomers[i].z - monomers[j].z
        );
        assert.ok(d >= minAllowed, `Overlap detected: d=${d} < ${minAllowed}`);
        if (j < i && Math.abs(d - contactDist) < 1e-7) {
          hasContact = true;
        }
      }
      assert.ok(hasContact, `Monomer ${i} is disconnected from earlier monomers`);
    }

    const relErr = Math.abs(stats.rg - stats.expectedRg) / stats.expectedRg;
    assert.ok(relErr < 0.02, `Rg=${stats.rg} deviated from expectedRg=${stats.expectedRg}`);
  }
});

test('computeStats computes exact volume-weighted COM, Rg, and bounding geometry', () => {
  const empty = computeStats([]);
  assert.equal(empty.count, 0);
  assert.equal(empty.expectedRg, null);

  // Two unequal spheres: r1=1 at x=0 (w=1), r2=2 at x=9 (w=8) -> COM x = 8
  const polydisperse = [
    { x: 0, y: 0, z: 0, r: 1 },
    { x: 9, y: 0, z: 0, r: 2 },
  ];
  const pStats = computeStats(polydisperse);
  assert.equal(pStats.count, 2);
  assert.ok(Math.abs(pStats.com.x - 8.0) < 1e-12);
  // Weighted Rg = sqrt((1 * 64 + 8 * 1) / 9) = sqrt(8)
  assert.ok(Math.abs(pStats.rg - Math.sqrt(8)) < 1e-12);
  assert.equal(pStats.minRadius, 1);
  assert.equal(pStats.maxRadius, 2);
  assert.equal(pStats.meanRadius, 1.5);
  assert.ok(Math.abs(pStats.boundingRadius - 9.0) < 1e-12);
});

test('parseAggregateText, exportPos, and exportCsv parse and round-trip formats', () => {
  const sample = [
    { x: 0, y: 0, z: 0, r: 1 },
    { x: 2, y: 0, z: 0, r: 1 },
    { x: 2, y: 2, z: 0, r: 1 },
  ];

  const posText = exportPos(sample);
  const parsedPos = parseAggregateText(posText, 'sample.pos');
  assert.equal(parsedPos.ok, true);
  assert.equal(parsedPos.format, 'pos');
  assert.equal(parsedPos.monomers.length, 3);
  assert.deepEqual(parsedPos.monomers[1], { x: 2, y: 0, z: 0, r: 1 });

  const csvText = exportCsv(sample);
  const parsedCsv = parseAggregateText(`# comment\n\n${csvText}`, 'sample.csv');
  assert.equal(parsedCsv.ok, true);
  assert.equal(parsedCsv.format, 'csv');
  assert.equal(parsedCsv.monomers.length, 3);
  assert.deepEqual(parsedCsv.monomers[2], { x: 2, y: 2, z: 0, r: 1 });

  const xyzParsed = parseAggregateText('0 0 0\n1.5 -2.5 3.5\n');
  assert.equal(xyzParsed.ok, true);
  assert.equal(xyzParsed.format, 'xyz');
  assert.deepEqual(xyzParsed.monomers[1], { x: 1.5, y: -2.5, z: 3.5, r: 1 });

  assert.equal(parseAggregateText('').ok, false);
  assert.equal(parseAggregateText('x,y,z\n0,0,0').ok, false);
  assert.equal(parseAggregateText('1,2,').ok, false);
  assert.equal(parseAggregateText('0,0,0\n1 0 0 0').ok, false);
  assert.equal(parseAggregateText('-1 0 0 0').ok, false);
});

test('computeStructureFactor recovers Guinier plateau and fractal-regime Df', () => {
  const emptySf = computeStructureFactor([]);
  assert.equal(emptySf.points.length, 0);

  const singleSf = computeStructureFactor([{ x: 0, y: 0, z: 0, r: 1 }], { numQ: 20 });
  assert.equal(singleSf.points.length, 20);
  assert.ok(singleSf.points.every((p) => p.sq === 1));

  const dlca = generateFractal({ df: 1.82, kf: 1.19, n: 250, seed: 42 });
  const sfDlca = computeStructureFactor(dlca.monomers, { numQ: 80 });
  assert.equal(sfDlca.points.length, 80);
  assert.ok(sfDlca.points[0].sq > 0.99, `Guinier limit expected near 1, got ${sfDlca.points[0].sq}`);
  assert.ok(
    Math.abs(sfDlca.fit.dfEstimate - 1.82) < 0.25,
    `Expected dfEstimate near 1.82, got ${sfDlca.fit.dfEstimate}`
  );
  assert.ok(sfDlca.fit.rSquared > 0.97, `Expected R^2 > 0.97, got ${sfDlca.fit.rSquared}`);
  assert.ok(sfDlca.fit.slope < 0);

  const chain = generateFractal({ df: 1.35, kf: 1.2, n: 150, seed: 42 });
  const sfChain = computeStructureFactor(chain.monomers, { numQ: 80 });
  assert.ok(
    sfChain.fit.dfEstimate < sfDlca.fit.dfEstimate,
    `Filamentous dfEstimate (${sfChain.fit.dfEstimate}) should be < DLCA (${sfDlca.fit.dfEstimate})`
  );
});

test('computeMicrograph2D projects aggregates and computes 2D morphology + box-counting Df', () => {
  const emptyMg = computeMicrograph2D([], { right: [1, 0, 0], up: [0, 1, 0] }, { resolution: 64 });
  assert.equal(emptyMg.width, 64);
  assert.equal(emptyMg.height, 64);
  assert.ok(emptyMg.grid instanceof Uint8Array);
  assert.equal(emptyMg.areaPx, 0);

  const single = [{ x: 0, y: 0, z: 0, r: 1 }];
  const singleMg = computeMicrograph2D(single, { right: [1, 0, 0], up: [0, 1, 0] }, { resolution: 128 });
  assert.ok(singleMg.areaPx > 0);
  assert.ok(singleMg.perimeterPx > 0);
  assert.ok(Math.abs(singleMg.nProj - 1.0) < 0.05, `Expected nProj ~ 1, got ${singleMg.nProj}`);
  assert.equal(singleMg.overlapRatio, 0);
  assert.ok(Math.abs(singleMg.lMax - 2.0) < 0.15, `Expected lMax ~ 2.0, got ${singleMg.lMax}`);

  // 5-monomer straight line along Z: side view vs end-on view
  const line = Array.from({ length: 5 }, (_, i) => ({ x: 0, y: 0, z: i * 2, r: 1 }));
  const side = computeMicrograph2D(line, { right: [0, 0, 1], up: [0, 1, 0] });
  const endOn = computeMicrograph2D(line, { right: [1, 0, 0], up: [0, 1, 0] });
  assert.ok(side.lMax > endOn.lMax * 3.0);
  assert.ok(endOn.overlapRatio > 0.7 && side.overlapRatio < 0.15);

  // DLCA aggregate box-counting Df
  const dlca = generateFractal({ df: 1.82, kf: 1.19, n: 200, seed: 42 });
  const mg = computeMicrograph2D(dlca.monomers, { right: [1, 0, 0], up: [0, 1, 0] });
  assert.ok(mg.boxCount.df > 1.1 && mg.boxCount.df < 2.0, `Unexpected 2D Df: ${mg.boxCount.df}`);
  assert.ok(mg.boxCount.rSquared > 0.95, `Expected boxCount R^2 > 0.95, got ${mg.boxCount.rSquared}`);
  assert.ok(mg.boxCount.points.length >= 4);
  assert.ok(mg.rg2d > 0 && mg.rg2d <= dlca.stats.rg * 1.1);
});

test('generated presets.json and mstm_scattering.json match required schemas and physics', () => {
  const presetsUrl = new URL('../data/presets.json', import.meta.url);
  const presetsJson = JSON.parse(fs.readFileSync(presetsUrl, 'utf8'));
  assert.ok(Array.isArray(presetsJson.presets));
  assert.equal(presetsJson.presets.length, 4);

  const expectedCounts = new Map([
    ['thesis-100', 100],
    ['thesis-300', 300],
    ['thesis-500', 500],
    ['mstm-cube27', 27],
  ]);

  for (const preset of presetsJson.presets) {
    assert.equal(preset.n, expectedCounts.get(preset.id));
    assert.equal(preset.monomers.length, preset.n);
    assert.ok(typeof preset.name === 'string' && preset.name.length > 0);
    assert.ok(typeof preset.category === 'string' && preset.category.length > 0);
    assert.ok(typeof preset.description === 'string' && preset.description.length > 0);
    assert.ok(typeof preset.source === 'string' && preset.source.length > 0);
    assert.ok(Number.isFinite(preset.df) && Number.isFinite(preset.kf));
    for (const tuple of preset.monomers) {
      assert.equal(tuple.length, 4);
      assert.ok(tuple.every(Number.isFinite));
      assert.ok(tuple[3] > 0);
    }
    const stats = computeStats(preset.monomers, { df: preset.df, kf: preset.kf });
    assert.equal(stats.count, preset.n);
    assert.ok(stats.rg > 0);
  }

  // Verify cube27 exact geometry
  const cube = presetsJson.presets.find((p) => p.id === 'mstm-cube27');
  const cubeStats = computeStats(cube.monomers);
  assert.ok(Math.abs(cubeStats.rg - Math.sqrt(8)) < 1e-4);

  const mstmUrl = new URL('../data/mstm_scattering.json', import.meta.url);
  const mstmJson = JSON.parse(fs.readFileSync(mstmUrl, 'utf8'));
  assert.ok(typeof mstmJson.wavelengthNote === 'string' && mstmJson.wavelengthNote.length > 0);
  assert.ok(mstmJson.refractiveIndex.n > 1.0 && mstmJson.refractiveIndex.k > 0);
  assert.ok(mstmJson.monomerSizeParam > 0);
  assert.equal(mstmJson.runs.length, 3);

  for (const run of mstmJson.runs) {
    assert.equal(run.anglesDeg.length, 181);
    assert.equal(run.s11.length, 181);
    assert.equal(run.anglesDeg[0], 0);
    assert.equal(run.anglesDeg[180], 180);
    assert.ok(run.qExt > 0 && run.qAbs > 0 && run.qSca > 0);
    assert.ok(Math.abs(run.qExt - (run.qAbs + run.qSca)) < 1e-3);
    assert.ok(run.ssa > 0 && run.ssa < 1);
    assert.ok(run.asymmetryG > 0 && run.asymmetryG < 1);
    assert.ok(run.s11.every((v) => Number.isFinite(v) && v > 0));
    assert.ok(run.s11[0] > run.s11[90], 'Expected forward scattering peak > 90 deg');
  }

  const fil = mstmJson.runs.find((r) => r.id === 'filamentous');
  const comp = mstmJson.runs.find((r) => r.id === 'compact');
  assert.ok(comp.ssa > fil.ssa, 'Compact cluster should exhibit higher SSA than filamentous chain');
});
