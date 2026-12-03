'use strict';

// PO-001 Slice 6: pro-rata proposal for distributing one contractor variation claim across the
// allocation lines of a variation group (design addendum §8, S27).
//
// Pure and deterministic. A proposal is only advice: it becomes an allocation only when the QS
// deliberately accepts or amends it, which freezes these weights and this provenance.
//
// - Basis: each line's approved QS forecast (forecast status 'assessed'). A proposal exists only
//   when every line has a positive, known forecast. A zero, signed (negative) or unknown (pending)
//   forecast produces no proposal and the QS allocates manually.
// - Arithmetic: integer pence throughout (BigInt, no floating point). Each line receives the
//   truncated share claim x weight / total weight; the residual pence are then distributed one at a
//   time by largest remainder, ties broken by line order. A credit (negative) claim is distributed
//   on its magnitude and signed back, so the result is symmetric.

const METHOD = 'largest_remainder_pence_v1';

function toPence(value) {
  if (value == null || String(value).trim() === '') return null;
  const number = Number(value);
  if (!Number.isFinite(number)) return null;
  return Math.round(number * 100);
}

const fromPence = (pence) => Number((pence / 100).toFixed(2));

// lines: [{ ref, line, forecast, forecastStatus }] in line order. claim: signed amount.
function proposeProRata({ claim, lines = [] } = {}) {
  const claimPence = toPence(claim);
  if (claimPence == null) return { available: false, reason: 'Enter the contractor claim before a pro-rata proposal can be made.' };
  if (!lines.length) return { available: false, reason: 'The variation has no allocation lines.' };
  const ordered = [...lines].sort((a, b) => Number(a.line) - Number(b.line));
  const weights = [];
  for (const line of ordered) {
    const pence = line.forecastStatus === 'pending' ? null : toPence(line.forecast);
    if (pence == null) return { available: false, reason: `Line ${line.line} has no assessed QS forecast. Allocate the claim manually.` };
    if (pence === 0) return { available: false, reason: `Line ${line.line} has a zero QS forecast. Allocate the claim manually.` };
    if (pence < 0) return { available: false, reason: `Line ${line.line} has a signed (negative) QS forecast. Allocate the claim manually.` };
    weights.push({ ref: line.ref, line: Number(line.line), weightPence: pence });
  }
  const total = weights.reduce((sum, entry) => sum + BigInt(entry.weightPence), 0n);
  const magnitude = BigInt(Math.abs(claimPence));
  const sign = claimPence < 0 ? -1 : 1;
  const shares = weights.map((entry, index) => {
    const numerator = magnitude * BigInt(entry.weightPence);
    return { ...entry, index, base: numerator / total, remainder: numerator % total };
  });
  let residual = magnitude - shares.reduce((sum, share) => sum + share.base, 0n);
  const byRemainder = [...shares].sort((a, b) => (a.remainder === b.remainder ? a.index - b.index : (b.remainder > a.remainder ? 1 : -1)));
  const extra = new Map();
  for (const share of byRemainder) {
    if (residual <= 0n) break;
    extra.set(share.index, 1n);
    residual -= 1n;
  }
  const allocations = shares.map((share) => {
    const pence = Number(share.base + (extra.get(share.index) || 0n)) * sign;
    return { ref: share.ref, line: share.line, weightPence: share.weightPence, allocatedPence: pence, allocated: fromPence(pence) };
  });
  const totalWeight = Number(total);
  return {
    available: true,
    method: METHOD,
    claimPence,
    totalWeightPence: totalWeight,
    allocations: allocations.map((entry) => ({ ...entry, weight: entry.weightPence / totalWeight })),
  };
}

// Stable fingerprint of the facts a proposal was made from: claim, each line's weight and ref.
function proposalFingerprint(proposal) {
  if (!proposal?.available) return null;
  const crypto = require('crypto');
  const canonical = JSON.stringify({ method: proposal.method, claimPence: proposal.claimPence, weights: proposal.allocations.map((entry) => [String(entry.ref), entry.line, entry.weightPence]) });
  return crypto.createHash('sha256').update(canonical).digest('hex');
}

module.exports = { METHOD, proposeProRata, proposalFingerprint, toPence, fromPence };
