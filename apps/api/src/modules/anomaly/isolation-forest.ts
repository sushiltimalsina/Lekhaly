export type IsolationPoint = number[];

export class IsolationForest {
  private trees: Array<IsolationNode | null> = [];

  constructor(
    private estimators = 200,
    private maxSamples = 256,
    private seed = 42,
    private contamination = 0.05
  ) {}

  private random(seed: number) {
    let state = seed >>> 0;
    return () => {
      state = (1664525 * state + 1013904223) >>> 0;
      return state / 0x100000000;
    };
  }

  fit(points: IsolationPoint[]) {
    if (!points.length) throw new Error("Training data is empty");
    const sampleSize = Math.min(this.maxSamples, points.length);
    const random = this.random(this.seed);
    this.trees = [];
    for (let i = 0; i < this.estimators; i++) {
      const sample: IsolationPoint[] = [];
      const used = new Set<number>();
      while (sample.length < sampleSize) {
        const index = Math.floor(random() * points.length);
        if (!used.has(index)) { used.add(index); sample.push(points[index]); }
      }
      this.trees.push(this.build(sample, 0));
    }
  }

  private build(points: IsolationPoint[], depth: number): IsolationNode | null {
    if (points.length <= 1 || depth >= 64) return null;
    const dimension = points[0].length;
    const featureValues = Array.from({ length: dimension }, (_, feature) => points.map(p => p[feature]));
    let splitFeature = 0;
    let range = -Infinity;
    for (let feature = 0; feature < dimension; feature++) {
      const min = Math.min(...featureValues[feature]);
      const max = Math.max(...featureValues[feature]);
      if (max - min > range) { range = max - min; splitFeature = feature; }
    }
    if (!Number.isFinite(range) || range <= 0) return null;
    const values = featureValues[splitFeature];
    const random = this.random(this.seed + depth * 1009 + splitFeature);
    const split = Math.min(...values) + random() * (Math.max(...values) - Math.min(...values));
    const left = points.filter(p => p[splitFeature] < split);
    const right = points.filter(p => p[splitFeature] >= split);
    if (!left.length || !right.length) return null;
    return { feature: splitFeature, split, left: this.build(left, depth + 1), right: this.build(right, depth + 1), size: points.length };
  }

  private path(point: IsolationPoint, node: IsolationNode | null, depth: number): number {
    if (!node) return depth;
    return this.path(point, point[node.feature] < node.split ? node.left : node.right, depth + 1);
  }

  private c(n: number) {
    if (n <= 1) return 0;
    if (n === 2) return 1;
    return 2 * (Math.log(n - 1) + 0.5772156649) - (2 * (n - 1) / n);
  }

  score(point: IsolationPoint): number {
    if (!this.trees.length) throw new Error("Isolation Forest has not been fitted");
    const total = this.trees.reduce((sum, tree) => sum + this.path(point, tree, 0), 0);
    const average = total / this.trees.length;
    return Math.pow(2, -average / this.c(Math.min(this.maxSamples, 256)));
  }

  threshold(): number {
    return 0.5 + this.contamination * 0.25;
  }

  exportArtifact() {
    return {
      estimators: this.estimators,
      maxSamples: this.maxSamples,
      seed: this.seed,
      contamination: this.contamination,
      trees: this.trees
    };
  }

  loadArtifact(artifact: { estimators: number; maxSamples: number; seed: number; contamination: number; trees: Array<IsolationNode | null> }) {
    this.estimators = artifact.estimators;
    this.maxSamples = artifact.maxSamples;
    this.seed = artifact.seed;
    this.contamination = artifact.contamination;
    this.trees = artifact.trees;
  }
}

export type IsolationNode = {
  feature: number;
  split: number;
  left: IsolationNode | null;
  right: IsolationNode | null;
  size: number;
};
