import { buildMerkle, leafHash, merkleProof, verifyMerkleProof, constantTimeHexEqual } from "./merkle";

describe("Merkle integrity", () => {
  it("builds a reproducible root and verifies a proof", () => {
    const leaves = ["one", "two", "three"].map(value => leafHash({ value }));
    const tree = buildMerkle(leaves);
    expect(tree.root).toHaveLength(64);
    const proof = merkleProof(leaves, 1);
    expect(constantTimeHexEqual(verifyMerkleProof(leaves[1], proof), tree.root!)).toBe(true);
  });

  it("detects canonical content tampering", () => {
    const original = leafHash({ voucherNumber: "JV-1", amount: "100.00" });
    const tampered = leafHash({ voucherNumber: "JV-1", amount: "999.00" });
    expect(constantTimeHexEqual(original, tampered)).toBe(false);
  });

  it("handles odd leaf counts deterministically", () => {
    const leaves = ["a", "b", "c"].map(value => leafHash(value));
    expect(buildMerkle(leaves).root).toBe(buildMerkle(leaves).root);
  });
});
