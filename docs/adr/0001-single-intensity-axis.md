# ADR-001 — Single intensity axis

**Status:** Accepted

## Context

The spec called the four levels funny, cute, sexy, very sexy "intensity levels" but also referred to tasks "inside a category both people opted into" without ever defining a category taxonomy. Reroll, you-pick, generation, and free/paid gating all depend on this ontology.

## Decision

- There is exactly one shared ordering: `IntensityTier = funny(1) < cute(2) < sexy(3) < verySexy(4)`.
- The word "category" is retired from code and docs.
- Each member sets a maximum tier. `effectiveCap = min(maxA, maxB)`; `allowedIntensities = 1..effectiveCap ∩ planTiers`.
- A maximum is a ceiling, not a target: choosing `sexy` permits funny, cute, and sexy, and selection draws across all allowed tiers. The cap never auto-promotes content.
- Free plan intersects with `{funny, cute}`; paid adds `{sexy, verySexy}` only up to the effective cap.
- Theme packs are orthogonal content collections, never an intensity or consent unlock.

## Consequences

- No per-category opt-in matrix exists.
- You-pick chooses a tier within `allowedIntensities` for the partner's task.
- Generation/reroll prompts operate inside allowed tiers plus effective no-list.
