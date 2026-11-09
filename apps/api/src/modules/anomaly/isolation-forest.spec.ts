import { IsolationForest } from "./isolation-forest";

describe("IsolationForest", () => {
  it("ranks an obvious outlier above normal points", () => {
    const normal = Array.from({ length: 100 }, (_, i) => [i / 100, i % 7, i % 24]);
    const outlier = [1000, 6, 23];
    const forest = new IsolationForest(100, 100, 42, 0.05);
    forest.fit(normal);
    expect(forest.score(outlier)).toBeGreaterThan(forest.score(normal[50]));
  });

  it("is reproducible with the same seed", () => {
    const points = [[1], [1], [2], [2], [3], [100]];
    const first = new IsolationForest(20, 6, 42, 0.05);
    const second = new IsolationForest(20, 6, 42, 0.05);
    first.fit(points);
    second.fit(points);
    expect(first.score([100])).toBe(second.score([100]));
  });
});
