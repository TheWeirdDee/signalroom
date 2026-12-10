// Compare the spec's draw (random overlap, >=1 shared) with an "exactly one shared" draw.
const bit = (m, i) => (m >> i) & 1, cols = [0, 1, 2, 3];
function deals(variant) {
  const out = [];
  for (let a = 0; a < 16; a++) for (let b = 0; b < 16; b++) for (let c = 0; c < 4; c++) {
    if (variant === "exact" && b > 0) continue; // B is fully determined by A and c
    let fb = 0;
    for (const i of cols) fb |= (variant === "exact" ? (i === c ? bit(a, i) : 1 - bit(a, i)) : (i === c ? bit(a, i) : bit(b, i))) << i;
    out.push({ a, b: fb });
  }
  return out;
}
const ok = (d, ca, cb) => ca === cb && bit(d.a, ca) === bit(d.b, ca);
const play = (d, la, lb) => (ok(d, la[0], lb[0]) ? 2 : ok(d, la[1], lb[1]) ? 1 : 0);
const S = {
  "no clues, both try column 1 then 2": (d) => play(d, [0, 1], [0, 1]),
  "A: my row in col 1; B: left = col 1 matches; then col 1/2 or 2/3": (d) => {
    const m0 = bit(d.a, 0) === bit(d.b, 0); // B learns this from A's clue and says it
    return m0 ? play(d, [0, 1], [0, 1]) : play(d, [1, 2], [1, 2]);
  },
  "A: parity of cols 1-2; B: the half; try lower then upper column of it": (d) => {
    // B learns whether the shared column is in cols 1-2 only in the exact variant; in the random variant
    // B uses the parity as a guess. Here we model B saying the half of the lowest column it believes shared.
    const pa = bit(d.a, 0) ^ bit(d.a, 1), pb = bit(d.b, 0) ^ bit(d.b, 1);
    const H = (pa === pb) === (globalThis.V === "exact") ? 1 : 0; // exact: odd differences in cols 1-2 means the shared column is there
    const h = H === 0 ? [0, 1] : [2, 3];
    return play(d, h, h);
  },
  "careless (random own frequency)": null,
};
for (const v of ["spec", "exact"]) {
  globalThis.V = v;
  const D = deals(v);
  console.log(`\n== ${v === "spec" ? "SPEC draw: other columns random (mean 2.5 shared)" : "EXACTLY ONE shared frequency"} (${D.length} equally likely deals)`);
  console.log("strategy | 1st attempt | within 2 | expected rating /6");
  for (const [name, f] of Object.entries(S)) {
    let p1 = 0, p12 = 0, pts = 0;
    for (const d of D) {
      if (f) { const p = f(d); pts += p; p1 += p === 2; p12 += p >= 1; continue; }
      for (const a1 of cols) for (const b1 of cols) {
        if (ok(d, a1, b1)) { p1 += 1 / 16; p12 += 1 / 16; pts += 2 / 16; continue; }
        for (const a2 of cols) for (const b2 of cols) if (a2 !== a1 && b2 !== b1 && ok(d, a2, b2)) { p12 += 1 / 144; pts += 1 / 144; }
      }
    }
    const n = D.length;
    console.log(`${name} | ${(100 * p1 / n).toFixed(1)}% | ${(100 * p12 / n).toFixed(1)}% | ${(3 * pts / n).toFixed(2)}`);
  }
}
