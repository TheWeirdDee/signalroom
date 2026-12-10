// Signal Room balance test (section 5), exhaustive over every deal of the shipped draw:
// maskA (16 values) x forced column (4). B = A mirrored except the forced column, so exactly one frequency is shared.
// Run: node balance/balance.mjs   (variants.mjs compares this with the original spec draw)
const bit = (m, i) => (m >> i) & 1, cols = [0, 1, 2, 3];
const deals = [];
for (let a = 0; a < 16; a++) for (let c = 0; c < 4; c++) {
  let b = 0; for (const i of cols) b |= (i === c ? bit(a, i) : 1 - bit(a, i)) << i;
  deals.push({ a, b, c });
}
const shared = (d) => cols.filter((i) => bit(d.a, i) === bit(d.b, i));
const ok = (d, ca, cb) => ca === cb && bit(d.a, ca) === bit(d.b, ca);
const play = (d, la, lb) => (ok(d, la[0], lb[0]) ? 2 : ok(d, la[1], lb[1]) ? 1 : 0);

for (const d of deals) if (shared(d).length !== 1) throw new Error("a deal without exactly one shared frequency");
const perCol = cols.map((i) => deals.filter((d) => d.c === i).length);
console.log(`deals ${deals.length}; every deal shares exactly one frequency; shared column counts ${perCol.join("/")}`);

const strategies = {
  "Careless (random own frequency, then another)": null,
  "No clues, both try column 1 then column 2": (d) => play(d, [0, 1], [0, 1]),
  "A: my row in column 1. B: left = column 1 matches, right = it does not": (d) =>
    bit(d.a, 0) === bit(d.b, 0) ? play(d, [0, 1], [0, 1]) : play(d, [1, 2], [1, 2]),
  "A: 'upper' if columns 1-2 have the same row. B deduces and names the half": (d) => {
    const h = (bit(d.a, 0) ^ bit(d.a, 1)) === (bit(d.b, 0) ^ bit(d.b, 1)) ? [2, 3] : [0, 1];
    return play(d, h, h);
  },
  "Solo vs Ghost: lower column of Ghost's half, then the other": (d) => {
    const g = shared(d)[0], h = g < 2 ? [0, 1] : [2, 3];
    return h[0] === g ? 2 : 1;
  },
};
const rows = [];
for (const [name, f] of Object.entries(strategies)) {
  let p1 = 0, p12 = 0, pts = 0;
  for (const d of deals) {
    if (f) { const p = f(d); pts += p; p1 += p === 2; p12 += p >= 1; continue; }
    for (const a1 of cols) for (const b1 of cols) {
      if (ok(d, a1, b1)) { p1 += 1 / 16; p12 += 1 / 16; pts += 2 / 16; continue; }
      for (const a2 of cols) for (const b2 of cols) if (a2 !== a1 && b2 !== b1 && ok(d, a2, b2)) { p12 += 1 / 144; pts += 1 / 144; }
    }
  }
  const n = deals.length;
  rows.push({ name, first: p1 / n, within2: p12 / n, rating: (3 * pts) / n });
}
console.log("\nstrategy | connect 1st attempt | within 2 | expected rating /6");
for (const r of rows) console.log(`${r.name} | ${(100 * r.first).toFixed(1)}% | ${(100 * r.within2).toFixed(1)}% | ${r.rating.toFixed(2)}`);

// Kill triggers (section 5)
const [careless, noClue, simple, best] = rows;
if (!(best.within2 > 0.5 && simple.within2 > 0.5)) throw new Error("KILL: good pairs do not connect more than half the time within two attempts");
if (!(careless.within2 < 0.5)) throw new Error("KILL: careless pairs connect too easily");
if (!(best.rating > noClue.rating + 1)) throw new Error("KILL: clues do not matter");
if (best.first > 0.5 + 1e-9) throw new Error("unexpected: first-attempt rate above the 50% information bound");
console.log("\nBALANCE OK: using the clues well beats ignoring them by more than 2 points; careless pairs rarely connect;");
console.log("no strategy connects on the first attempt more than 50% (A learns at most one bit), so 6/6 stays rare.");
