export type HungarianResult = { assignments: Array<[number, number]>; totalCost: number };

/** O(n^3) rectangular Hungarian algorithm (minimum cost). */
export function hungarian(cost: number[][]): HungarianResult {
  if (!cost.length) return { assignments: [], totalCost: 0 };
  const rows = cost.length;
  const cols = cost[0]?.length || 0;
  if (!cols) return { assignments: [], totalCost: 0 };
  if (cost.some(row => row.length !== cols)) throw new Error("Hungarian matrix must be rectangular");

  const padded = rows <= cols ? cost : cost.map(row => row);
  const n = Math.max(rows, cols);
  const matrix = Array.from({ length: n }, (_, r) =>
    Array.from({ length: n }, (_, c) => {
      if (r < rows && c < cols) return padded[r][c];
      return 100;
    })
  );

  const u = Array(n + 1).fill(0);
  const v = Array(n + 1).fill(0);
  const p = Array(n + 1).fill(0);
  const way = Array(n + 1).fill(0);

  for (let i = 1; i <= n; i++) {
    p[0] = i;
    let j0 = 0;
    const minv = Array(n + 1).fill(Infinity);
    const used = Array(n + 1).fill(false);
    do {
      used[j0] = true;
      const i0 = p[j0];
      let delta = Infinity;
      let j1 = 0;
      for (let j = 1; j <= n; j++) {
        if (!used[j]) {
          const cur = matrix[i0 - 1][j - 1] - u[i0] - v[j];
          if (cur < minv[j]) { minv[j] = cur; way[j] = j0; }
          if (minv[j] < delta) { delta = minv[j]; j1 = j; }
        }
      }
      for (let j = 0; j <= n; j++) {
        if (used[j]) { u[p[j]] += delta; v[j] -= delta; }
        else minv[j] -= delta;
      }
      j0 = j1;
    } while (p[j0] !== 0);
    do {
      const j1 = way[j0];
      p[j0] = p[j1];
      j0 = j1;
    } while (j0 !== 0);
  }

  const assignments: Array<[number, number]> = [];
  let totalCost = 0;
  for (let c = 1; c <= n; c++) {
    const r = p[c] - 1;
    if (r >= 0 && r < rows && c - 1 < cols) {
      if (r < rows && c - 1 < cols) {
        const assignmentCost = cost[r]?.[c - 1];
        if (assignmentCost !== undefined) {
          assignments.push([r, c - 1]);
          totalCost += assignmentCost;
        }
      }
    }
  }
  return { assignments, totalCost };
}
