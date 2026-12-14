"use client";
import { COLUMNS, bit, freqOf, freqLabel, freqLong, isActive } from "@/lib/rules";

type Props = {
  /** Your four active frequencies. undefined = covered / unknown. */
  mask?: number;
  /** The other operator's mask, only for disclosed transcripts. */
  otherMask?: number;
  selected?: number | null;
  onSelect?: (f: number) => void;
  disabled?: boolean;
  /** Frequencies chosen in a disclosed transcript, for markers. */
  picks?: { label: string; freq: number }[];
  size?: "lg" | "sm";
  caption?: string;
};

/**
 * Eight frequencies in four columns, an upper and a lower in each.
 * Active frequencies are shown with colour, a text label AND a pattern (stripes for upper, dots for lower),
 * so the state never depends on colour alone.
 */
export function FrequencyGrid({ mask, otherMask, selected, onSelect, disabled, picks, size = "lg", caption }: Props) {
  const known = mask !== undefined;
  return (
    <div className={`grid grid-${size}`} role="group" aria-label={caption ?? "Frequencies"}>
      {[0, 1].map((row) => (
        <div className="grid-row" key={row}>
          <span className="row-label" aria-hidden>{row === 0 ? "UPPER" : "LOWER"}</span>
          {COLUMNS.map((col) => {
            const f = freqOf(col, row);
            const mine = known && bit(mask!, col) === row;
            const theirs = otherMask !== undefined && bit(otherMask, col) === row;
            const shared = mine && theirs;
            const sel = selected === f;
            const pickHere = picks?.filter((p) => p.freq === f) ?? [];
            const canPick = !!onSelect && !disabled && known && isActive(mask!, f);
            const state = shared ? "shared" : mine ? "active" : theirs ? "theirs" : "idle";
            const desc = `${freqLong(f)}: ${!known ? "covered" : shared ? "active for both players" : mine ? "active for Player A" : theirs ? "active for Player B" : "not active"}${sel ? ", selected" : ""}${pickHere.length ? `, picked by ${pickHere.map((p) => p.label).join(" and ")}` : ""}`;
            return (
              <button
                key={f}
                type="button"
                className={`freq ${known ? state : "covered"} row${row} ${sel ? "selected" : ""}`}
                aria-pressed={onSelect ? sel : undefined}
                aria-label={desc}
                title={desc}
                disabled={!canPick}
                onClick={() => canPick && onSelect!(f)}
              >
                <span className="freq-id">{freqLabel(f)}</span>
                <span className="freq-state">{!known ? "··" : shared ? "BOTH" : mine ? "ON" : theirs ? "THEIRS" : "off"}</span>
                {pickHere.length > 0 && <span className="freq-picks">{pickHere.map((p) => p.label).join(" ")}</span>}
              </button>
            );
          })}
        </div>
      ))}
      <div className="grid-cols" aria-hidden>
        <span />
        {COLUMNS.map((c) => <span key={c} className={c < 2 ? "half-left" : "half-right"}>{c + 1}</span>)}
      </div>
      <div className="grid-halves" aria-hidden><span /><span>left half</span><span>right half</span></div>
      {caption && <p className="grid-caption">{caption}</p>}
    </div>
  );
}
