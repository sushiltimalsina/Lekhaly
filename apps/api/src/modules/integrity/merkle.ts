import { createHash, timingSafeEqual } from "crypto";

export const LEAF_DOMAIN = "lekhaly:merkle:leaf:v1";
export const NODE_DOMAIN = "lekhaly:merkle:node:v1";

export function canonicalValue(value: unknown): unknown {
  if (value === null || value === undefined) return null;
  if (Array.isArray(value)) return value.map(canonicalValue);
  if (typeof value === "object") {
    const record = value as Record<string, unknown>;
    return Object.keys(record).sort().reduce<Record<string, unknown>>((out, key) => {
      out[key] = canonicalValue(record[key]);
      return out;
    }, {});
  }
  return value;
}

export function leafHash(canonicalJson: unknown): string {
  const canonical = JSON.stringify(canonicalValue(canonicalJson));
  return createHash("sha256").update(`${LEAF_DOMAIN}\0${canonical}`).digest("hex");
}

export function nodeHash(left: string, right: string): string {
  return createHash("sha256").update(`${NODE_DOMAIN}\0${left}\0${right}`).digest("hex");
}

export function buildMerkle(leaves: string[]) {
  if (!leaves.length) return { root: null as string | null, levels: [] as string[][] };
  let level = [...leaves];
  const levels = [level];
  while (level.length > 1) {
    const next: string[] = [];
    for (let i = 0; i < level.length; i += 2) {
      next.push(nodeHash(level[i], i + 1 < level.length ? level[i + 1] : level[i]));
    }
    level = next;
    levels.push(level);
  }
  return { root: level[0], levels };
}

export type MerkleProofStep = { sibling: string; side: "left" | "right" };
export function merkleProof(leaves: string[], position: number): MerkleProofStep[] {
  if (position < 0 || position >= leaves.length) throw new Error("Leaf position outside batch");
  let level = [...leaves];
  let index = position;
  const proof: MerkleProofStep[] = [];
  while (level.length > 1) {
    const siblingIndex = index % 2 === 0 ? index + 1 : index - 1;
    if (siblingIndex >= level.length) {
      proof.push({ sibling: level[index], side: index % 2 === 0 ? "right" : "left" });
    } else {
      proof.push({ sibling: level[siblingIndex], side: siblingIndex < index ? "left" : "right" });
    }
    const next: string[] = [];
    for (let i = 0; i < level.length; i += 2) next.push(nodeHash(level[i], i + 1 < level.length ? level[i + 1] : level[i]));
    level = next;
    index = Math.floor(index / 2);
  }
  return proof;
}

export function verifyMerkleProof(leaf: string, proof: MerkleProofStep[]): string {
  let hash = leaf;
  for (const step of proof) hash = step.side === "left" ? nodeHash(step.sibling, hash) : nodeHash(hash, step.sibling);
  return hash;
}

export function constantTimeHexEqual(a: string, b: string): boolean {
  const left = Buffer.from(a, "hex");
  const right = Buffer.from(b, "hex");
  return left.length === right.length && timingSafeEqual(left, right);
}
