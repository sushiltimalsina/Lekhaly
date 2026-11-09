import { hungarian } from "./hungarian";

describe("hungarian", () => {
  it("finds the global optimum when greedy matching would fail", () => {
    const result = hungarian([
      [1, 100],
      [50, 2]
    ]);
    expect(result.assignments.sort((a, b) => a[0] - b[0])).toEqual([[0, 0], [1, 1]]);
    expect(result.totalCost).toBe(3);
  });

  it("supports rectangular matrices", () => {
    const result = hungarian([
      [1, 5, 9],
      [4, 2, 7]
    ]);
    expect(result.assignments).toHaveLength(2);
  });

  it("handles an empty matrix", () => {
    expect(hungarian([])).toEqual({ assignments: [], totalCost: 0 });
  });
});
