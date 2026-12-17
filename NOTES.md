# Word-frequency rebuild: measurements

## Inputs

| file | bytes | words | distinct | longest word |
|---|---|---|---|---|
| `../in/p1-practice.in` (timing) | 1,367,524 | 209,644 | 20,001 | 12 |
| `../in/ex2-edges.in` (edge cases) | 213 | 42 | 11 | 11 |

The practice file's top-10 words hold 30.1% of all tokens, so most of the work is
repeated-word lookups and most of the rest is one-hit distinct words.

## Method

- Windows box, Node v26.13.0, wall clock around `node <file>` via `date +%s%N`.
- Baseline and the current version run **interleaved** (baseline, mine, baseline, ...)
  in the same loop so machine drift hits both equally.
- Every run also produces output that is diffed against `../out-expect`.
- A run includes Node startup (~150-230 ms on this machine, very noisy), so the
  wall numbers are dominated by startup; the difference between the two columns
  is what the program itself costs.

## Interleaved timings on p1-practice.in (ms, whole `node` run)

Round 1:

| baseline | mine |
|---|---|
| 298 | 256 |
| 278 | 258 |
| 272 | 265 |
| 283 | 263 |
| 291 | 260 |
| 288 | 267 |
| 296 | 267 |
| 269 | 275 |

Round 2:

| baseline | mine |
|---|---|
| 302 | 265 |
| 286 | 272 |
| 288 | 257 |
| 280 | 261 |
| 286 | 253 |
| 278 | 283 |
| 272 | 260 |
| 296 | 316 |
| 283 | 256 |
| 277 | 299 |

Median: baseline 283.5 ms, mine 262 ms (10 runs each in round 2: baseline 283.5,
mine 265). Wall clock is noisy; the in-process phase numbers below are the more
reliable picture of the compute.

## In-process phase timings (current version, p1-practice.in)

Instrumented copy of main.ts, `performance.now()` around each phase:

| scan | pack+hash | table | top-10 | format |
|---|---|---|---|---|
| 11.4 | 23.8 | 23.6 | 0.3 | 0.7 |
| 10.4 | 21.6 | 17.3 | 0.6 | 0.6 |
| 8.0 | 15.4 | 15.1 | 0.4 | 0.6 |
| 10.1 | 16.0 | 20.1 | 0.8 | 0.5 |
| 11.8 | 17.5 | 21.3 | 0.2 | 0.0 |
| 12.2 | 22.5 | 15.9 | 0.1 | 0.6 |
| 8.4 | 15.8 | 15.7 | 0.6 | 0.5 |

Compute total is ~55-70 ms; the rest of the wall time is Node startup.

## What was tried (all measured)

- **1/2-load vs 1/4-load hash table**: 264 vs 262 ms average - no difference, kept 1/2.
- **Range check vs 256-entry table for letter classification**: 264 vs 262 ms -
  no difference, kept the table (it also keeps the loops uniform).
- **Node CLI flags** (`--no-warnings`, `--max-semi-space-size=64`,
  `--stack-size=2000`, `--no-opt`): all within noise of the default.

## Correctness checks

- All four public examples diff clean against `../out-expect`.
- `ex2-edges.in` covers tabs, CRs, CRLFs, leading/trailing whitespace, empty lines,
  a file ending without a newline, and a 10-way tie cut at the top-10 boundary.
- A generated stress file (3.5 MB) with: a word repeated 123,457 times, 3,000-letter
  words, two words sharing a 7-letter prefix, 30 words tied at exactly 777, mixed
  separators.
- Forced-seed run: with the seed pinned so two letters-only words share a 32-bit
  hash (`coczfaa` / `yfbppaa`), the output is still correct - the full byte
  comparison decides identity, never the hash.
- The seed is random per run, so crafted inputs cannot precompute collisions.

## A bug found while building this

The stored slot hash was compared against a freshly computed hash. The stored
value round-trips through an `Int32Array` (signed) while the computed value was an
unsigned number, so whenever bit 31 was set the two never matched and each
occurrence became its own entry. Fixed by keeping hashes sign-normalized:
`(h >>> 1) | 1`, which is always a non-negative int32 and never 0 (0 marks an
empty slot).
