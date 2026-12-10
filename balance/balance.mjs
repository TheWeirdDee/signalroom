// Signal Room balance test (section 5). Exhaustive over every maskA (16) x maskB (16) x forced column (4).
// Run: node balance/balance.mjs
const bit = (m, i) => (m >> i) & 1;
const cols = [0, 1, 2, 3];
const deals = [];
for (let a = 0; a < 16; a++) for (let b = 0; b < 16; b++) for (let c = 0; c < 4; c++) {
  let fb = 0; for (const i of cols) fb |= (i === c ? bit(a, i) : bit(b, i)) << i;
  deals.push({ a, b: fb });
}
const shared = (a, b) => cols.filter((i) => bit(a, i) === bit(b, i));
// a choice is a column (row is fixed by your own mask); success = same column AND it is shared
const ok = (d, ca, cb) => ca === cb && bit(d.a, ca) === bit(d.b, ca);

// 1. guarantee and distribution ------------------------------------------------------------
const hist = [0, 0, 0, 0, 0];
for (const d of deals) hist[shared(d.a, d.b).length]++;
if (hist[0] !== 0) throw new Error("a deal with no shared frequency exists");
const mean = hist.reduce((s, n, k) => s + n * k, 0) / deals.length;
console.log(`deals: ${deals.length}, zero-overlap deals: ${hist[0]}`);
console.log(`shared-count distribution 1..4: ${hist.slice(1).map((n) => (100 * n / deals.length).toFixed(1) + "%").join(" / ")}, mean ${mean.toFixed(3)}`);

// 2. strategies ----------------------------------------------------------------------------
// Each returns the expected points (0..2) for a deal, averaging over any random choices.
const halfCols = (h) => (h === 0 ? [0, 1] : [2, 3]);
const order = (h) => [...halfCols(h), ...halfCols(1 - h)];

function sensible(d, rowRule) {
  // A: says a row R. B: says the half holding B's lowest column whose row is R (else the half with any).
  const R = rowRule(d.a);
  const kb = cols.filter((i) => bit(d.b, i) === R);
  const H = kb.length ? (kb[0] < 2 ? 0 : 1) : 0;
  // Both rank columns: inside H first, matching R first, then the rest. Second attempt = next in list.
  const rank = (m) => {
    const o = order(H);
    return [...o.filter((i) => bit(m, i) === R), ...o.filter((i) => bit(m, i) !== R)];
  };
  const la = rank(d.a), lb = rank(d.b);
  if (ok(d, la[0], lb[0])) return 2;
  // after a failure both drop their first pick
  if (ok(d, la[1], lb[1])) return 1;
  return 0;
}
const majority = (m) => (cols.filter((i) => bit(m, i) === 1).length > 2 ? 1 : 0);

function careless(d) {
  // both pick uniformly among their own four, then uniformly among the other three
  let pts = 0;
  for (const a1 of cols) for (const b1 of cols) {
    if (ok(d, a1, b1)) { pts += 2 * 9; continue; }
    for (const a2 of cols) for (const b2 of cols) {
      if (a2 === a1 || b2 === b1) continue;
      if (ok(d, a2, b2)) pts += 1;
    }
  }
  return pts / (16 * 9);
}

function cluesIgnoredSameDefault(d) {
  // no clue use; both default to the leftmost column then the next
  if (ok(d, 0, 0)) return 2; if (ok(d, 1, 1)) return 1; return 0;
}

function ghostHuman(d) {
  // Ghost (B) picks lowest shared column; its clue is that column's half. Human tries lower column of the half first.
  const g = shared(d.a, d.b)[0];
  const H = g < 2 ? 0 : 1;
  const [c1, c2] = halfCols(H);
  if (c1 === g) return 2; if (c2 === g) return 1; return 0;
}

function report(name, f) {
  let first = 0, within2 = 0, pts = 0;
  for (const d of deals) {
    const p = f(d);
    pts += p;
    // for averaged strategies p may be fractional; treat via expectation of components
    first += p >= 2 ? 1 : 0; within2 += p >= 1 ? 1 : 0;
  }
  return { name, first, within2, pts };
}

const rows = [];
const det = (name, f) => {
  let first = 0, within2 = 0, pts = 0;
  for (const d of deals) { const p = f(d); pts += p; if (p === 2) first++; if (p >= 1) within2++; }
  rows.push([name, first / deals.length, within2 / deals.length, (3 * pts) / deals.length]);
};
det("Sensible pair (A: majority row, B: half of first match)", (d) => sensible(d, majority));
det("Sensible pair (A always says 'upper')", (d) => sensible(d, () => 0));
det("Ignores clues, both default to column 1 then 2", cluesIgnoredSameDefault);
det("Solo vs Ghost (lower column of Ghost's half first)", ghostHuman);
// careless: compute exact probabilities
{
  let p1 = 0, p2 = 0;
  for (const d of deals) {
    for (const a1 of cols) for (const b1 of cols) {
      if (ok(d, a1, b1)) { p1 += 1 / 16; continue; }
      for (const a2 of cols) for (const b2 of cols) { if (a2 !== a1 && b2 !== b1 && ok(d, a2, b2)) p2 += 1 / 16 / 9; }
    }
  }
  p1 /= deals.length; p2 /= deals.length;
  rows.push(["Careless pair (random own frequency each attempt)", p1, p1 + p2, 3 * (2 * p1 + p2)]);
}
console.log("\nstrategy | connect on 1st attempt | connect within 2 | expected rating /6");
for (const [n, a, b, c] of rows) console.log(`${n} | ${(100 * a).toFixed(1)}% | ${(100 * b).toFixed(1)}% | ${c.toFixed(2)}`);

// 3. leak check: what does a failed first attempt reveal to a player? -----------------------
// It reveals only the bit "same column AND shared" was false. Choices stay sealed (contract test covers this).
const sens = rows[0][2], care = rows[4][2];
if (!(sens > 0.5)) throw new Error("kill trigger: sensible pairs connect within two attempts no more than half the time");
if (!(care < 0.5)) throw new Error("kill trigger: careless pairs connect too easily");
if (sens > 0.97) throw new Error("kill trigger: trivial for sensible pairs");
console.log("\nBALANCE OK: sensible pairs > 50% within two attempts, careless pairs < 50%, not trivial.");
