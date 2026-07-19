// Squarified treemap layout (Bruls, Huizing, van Wijk). Produces rectangles
// whose aspect ratios stay close to 1, so labels stay readable. Pure function,
// no dependencies — CSP-safe for the sandboxed webview.

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Placed<T> extends Rect {
  item: T;
}

interface Sized<T> {
  value: number; // area in px² after scaling
  item: T;
}

/** Lays `data` (each with a positive `value`) into `rect`. */
export function squarify<T>(
  data: { value: number; item: T }[],
  rect: Rect,
): Placed<T>[] {
  const total = data.reduce((s, d) => s + d.value, 0);
  if (total <= 0 || rect.w <= 0 || rect.h <= 0) return [];

  const scale = (rect.w * rect.h) / total;
  const items: Sized<T>[] = data
    .filter((d) => d.value > 0)
    .map((d) => ({ value: d.value * scale, item: d.item }));

  const out: Placed<T>[] = [];
  let { x, y, w, h } = rect;
  let row: Sized<T>[] = [];

  const layoutRow = () => {
    const rowSum = row.reduce((s, r) => s + r.value, 0);
    if (rowSum <= 0) return;
    if (w >= h) {
      // Lay the row as a vertical column of width `rowW`.
      const rowW = rowSum / h;
      let yy = y;
      for (const r of row) {
        const rh = r.value / rowW;
        out.push({ item: r.item, x, y: yy, w: rowW, h: rh });
        yy += rh;
      }
      x += rowW;
      w -= rowW;
    } else {
      const rowH = rowSum / w;
      let xx = x;
      for (const r of row) {
        const rw = r.value / rowH;
        out.push({ item: r.item, x: xx, y, w: rw, h: rowH });
        xx += rw;
      }
      y += rowH;
      h -= rowH;
    }
  };

  const worst = (candidate: Sized<T>[]): number => {
    const len = Math.min(w, h);
    if (len <= 0) return Infinity;
    const sum = candidate.reduce((s, r) => s + r.value, 0);
    let max = -Infinity;
    let min = Infinity;
    for (const r of candidate) {
      if (r.value > max) max = r.value;
      if (r.value < min) min = r.value;
    }
    const len2 = len * len;
    const sum2 = sum * sum;
    return Math.max((len2 * max) / sum2, sum2 / (len2 * min));
  };

  for (const it of items) {
    if (row.length === 0 || worst([...row, it]) <= worst(row)) {
      row.push(it);
    } else {
      layoutRow();
      row = [it];
    }
  }
  layoutRow();

  return out;
}
