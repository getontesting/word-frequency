import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

// Top-10 word frequency counter, tuned for speed.
//
// Pipeline per input file:
//  1. read the file as raw bytes
//  2. one byte scan: classify every byte through a 256-entry table and count
//     words and letters (so the buffers can be sized exactly, no growth)
//  3. pack each word into a byte arena (0-terminated), recording start/length,
//     and hash it in the same pass (FNV-1a, seeded randomly per run)
//  4. insert into an open-addressing Int32Array table at ~1/4 load; a hash match
//     is only a candidate, the full bytes are compared before counting, so a
//     shared 32-bit hash never merges two words
//  5. keep the top 10 in a tiny sorted array instead of sorting all distinct
//     words; ties are ordered by bytes (byte order == UTF-16 order for ASCII)
//
// Only the fact that a byte is a letter matters, so classification is a table
// lookup; the inner loops are plain index arithmetic over typed arrays.

const inDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';

// Random per run: crafted inputs cannot precompute colliding words.
const seed = (Math.random() * 0x100000000) >>> 0;
const FNV_OFFSET = (0x811c9dc5 ^ seed) >>> 0;
const FNV_PRIME = 0x01000193;

const TOP = 10;

// 1 for a-z, 0 otherwise
const IS_LETTER = new Uint8Array(256);
for (let c = 97; c <= 122; c++) IS_LETTER[c] = 1;

// Rank of a before b: count descending, then word ascending by bytes.
// ASCII byte order is the same as UTF-16 order, so comparing bytes is exact.
function ranksBefore(
  arena: Uint8Array, wordStart: Int32Array, wordLen: Uint32Array,
  a: number, ca: number, b: number, cb: number,
): boolean {
  if (ca !== cb) return ca > cb;
  const sa = wordStart[a], sb = wordStart[b];
  const la = wordLen[a], lb = wordLen[b];
  const lim = la < lb ? la : lb;
  for (let j = 0; j < lim; j++) {
    const x = arena[sa + j], y = arena[sb + j];
    if (x !== y) return x < y;
  }
  return la < lb;
}

function processFile(buf: Uint8Array): string {
  const n = buf.length;
  const isLetter = IS_LETTER;

  // ---- scan: count words and total letters ----
  let wordCount = 0;
  let totalLetters = 0;
  {
    let run = 0;
    for (let i = 0; i < n; i++) {
      if (isLetter[buf[i]]) {
        run++;
      } else if (run !== 0) {
        wordCount++;
        totalLetters += run;
        run = 0;
      }
    }
    if (run !== 0) {
      wordCount++;
      totalLetters += run;
    }
  }

  // ---- pack + hash: one arena of 0-terminated words ----
  const arena = new Uint8Array(totalLetters + wordCount);
  const wordStart = new Int32Array(wordCount);
  const wordLen = new Uint32Array(wordCount);
  const wordHash = new Uint32Array(wordCount);

  let w = 0;
  let pos = 0;
  {
    let i = 0;
    while (i < n) {
      let b = buf[i];
      if (isLetter[b]) {
        const s = pos;
        let len = 0;
        let h = FNV_OFFSET;
        do {
          arena[pos++] = b;
          h = Math.imul(h ^ b, FNV_PRIME);
          len++;
          i++;
          if (i >= n) break;
          b = buf[i];
        } while (isLetter[b]);
        arena[pos++] = 0;
        wordStart[w] = s;
        wordLen[w] = len;
        // Drop the sign bit and force bit 0: always a non-negative int32,
        // never 0 (0 marks an empty slot), so a stored hash and a computed
        // hash compare exactly as int32 values.
        wordHash[w] = (h >>> 1) | 1;
        w++;
      } else {
        i++;
      }
    }
  }

  // ---- hash table: open addressing, linear probing ----
  // ~1/2 load: short probe chains and a table that stays small enough for
  // cache. Small inputs stay small.
  let cap = 16;
  while (cap < wordCount * 2) cap <<= 1;
  const mask = cap - 1;
  const table = new Int32Array(cap);    // distinct id + 1, 0 = empty
  const slotHash = new Int32Array(cap); // hash per slot, 0 = empty
  const distinctIdx = new Int32Array(wordCount); // distinct id -> first word index
  const counts = new Int32Array(wordCount);      // distinct id -> count
  let distinct = 0;

  for (let k = 0; k < wordCount; k++) {
    const h = wordHash[k];
    let slot = h & mask;
    for (;;) {
      const sh = slotHash[slot];
      if (sh === 0) {
        slotHash[slot] = h;
        table[slot] = distinct + 1;
        distinctIdx[distinct] = k;
        counts[distinct] = 1;
        distinct++;
        break;
      }
      if (sh === h) {
        // candidate: compare full bytes, a hash is never a word's identity
        const d = table[slot] - 1;
        const other = distinctIdx[d];
        const len = wordLen[k];
        const os = wordStart[other];
        if (wordLen[other] === len) {
          const s = wordStart[k];
          let j = 0;
          while (j < len && arena[os + j] === arena[s + j]) j++;
          if (j === len) {
            counts[d]++;
            break;
          }
        }
      }
      slot = (slot + 1) & mask;
    }
  }

  // ---- top 10: insertion into a sorted array of at most 10 ----
  const topIdx = new Int32Array(TOP);
  const topCount = new Int32Array(TOP);
  let topN = 0;
  for (let d = 0; d < distinct; d++) {
    const c = counts[d];
    const wid = distinctIdx[d];
    if (topN === TOP && !ranksBefore(arena, wordStart, wordLen, wid, c, topIdx[TOP - 1], topCount[TOP - 1])) {
      continue;
    }
    let p = topN < TOP ? topN : TOP - 1;
    while (p > 0 && ranksBefore(arena, wordStart, wordLen, wid, c, topIdx[p - 1], topCount[p - 1])) {
      topIdx[p] = topIdx[p - 1];
      topCount[p] = topCount[p - 1];
      p--;
    }
    topIdx[p] = wid;
    topCount[p] = c;
    if (topN < TOP) topN++;
  }

  // ---- format ----
  const parts: (string | number)[] = [];
  for (let t = 0; t < topN; t++) {
    const wid = topIdx[t];
    const s = wordStart[wid];
    const len = wordLen[wid];
    let word = '';
    for (let j = 0; j < len; j++) word += String.fromCharCode(arena[s + j]);
    parts.push(word, ' ', topCount[t], '\n');
  }
  return parts.join('');
}

function main(): void {
  const names = readdirSync(inDir);
  for (const name of names) {
    if (!name.endsWith('.in')) continue;
    const buf = readFileSync(join(inDir, name));
    const out = processFile(buf);
    writeFileSync(join(outDir, name.slice(0, -3) + '.out'), out);
  }
}

main();
