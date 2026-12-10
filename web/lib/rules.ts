// The Signal Room rules as plain code. Shared by the UI, the receipt and the checker.
// Frequency number f = 2 * column + row. Column 0..3 (shown as 1..4), row 0 = upper, 1 = lower.
// A mask holds one row bit per column: bit i is the row of the active frequency in column i.

export const COLUMNS = [0, 1, 2, 3] as const;
export const bit = (mask: number, col: number) => (mask >> col) & 1;
export const freqOf = (col: number, row: number) => 2 * col + row;
export const colOf = (f: number) => f >> 1;
export const rowOf = (f: number) => f & 1;
export const activeFreqs = (mask: number) => COLUMNS.map((c) => freqOf(c, bit(mask, c)));
export const isActive = (mask: number, f: number) => bit(mask, colOf(f)) === rowOf(f);
export const sharedFreqs = (a: number, b: number) => COLUMNS.filter((c) => bit(a, c) === bit(b, c)).map((c) => freqOf(c, bit(a, c)));
export const connects = (a: number, b: number, fa: number, fb: number) => (fa & 7) === (fb & 7) && isActive(a, fa & 7) && isActive(b, fb & 7);
export const ghostPick = (a: number, b: number) => sharedFreqs(a, b)[0];
export const ghostHalf = (a: number, b: number) => colOf(ghostPick(a, b)) >> 1;
export const pointsFor = (results: number[]) => (results[0] === 1 ? 2 : results[1] === 1 ? 1 : 0);

export const ROW_NAME = ["Upper", "Lower"] as const;
export const freqLabel = (f: number) => `${colOf(f) + 1}${rowOf(f) === 0 ? "U" : "L"}`;
export const freqLong = (f: number) => `Column ${colOf(f) + 1}, ${ROW_NAME[rowOf(f)].toLowerCase()}`;
export const clueText = (seat: 0 | 1, clue: number) =>
  clue === 0 ? "" : seat === 0 ? (clue === 1 ? "Upper row" : "Lower row") : clue === 1 ? "Left half" : "Right half";

export enum Phase { None, Waiting, Clues, Choosing, Resolving, Revealing, Finished, Expired }
export const PHASE_NAME: Record<Phase, string> = {
  [Phase.None]: "No such room", [Phase.Waiting]: "Waiting for partner", [Phase.Clues]: "Clues",
  [Phase.Choosing]: "Choosing", [Phase.Resolving]: "Checking the connection", [Phase.Revealing]: "Opening the challenge",
  [Phase.Finished]: "Match complete", [Phase.Expired]: "Expired",
};
