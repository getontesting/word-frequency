import { readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

// Counts words without allocating a string per occurrence: the text is scanned
// as bytes, and an open-addressing table stores (start, length) into the buffer.
// Each distinct word becomes a string once, at the end.
//
// The seed is random per run so a crafted input cannot precompute colliding
// words; the answer never depends on it, only the probe cost does.

const inputDir = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
mkdirSync(outputDir, { recursive: true });

const SEED = (Date.now() ^ (Math.random() * 0x7fffffff)) | 0;

const grow = (a: Int32Array, used: number): Int32Array => {
  const b = new Int32Array(used * 2);
  b.set(a);
  return b;
};

const hashWord = (buf: Uint8Array, s: number, e: number): number => {
  let h = (SEED ^ (e - s)) | 0;
  for (let k = s; k < e; k++) h = (Math.imul(h, 16777619) ^ buf[k]) | 0;
  return h;
};

for (const name of readdirSync(inputDir)) {
  if (!name.endsWith('.in')) continue;
  const buf = readFileSync(join(inputDir, name));
  const n = buf.length;

  let cap = 1 << 14;
  let slot = new Int32Array(cap).fill(-1);
  let starts = new Int32Array(1 << 14);
  let lens = new Int32Array(1 << 14);
  let cnts = new Int32Array(1 << 14);
  let used = 0;

  let s = -1;
  for (let i = 0; i <= n; i++) {
    // A sentinel separator past the end closes a word that ends the text.
    const c = i < n ? buf[i] : 32;
    if (c >= 97 && c <= 122) {
      if (s < 0) s = i;
      continue;
    }
    if (s < 0) continue;

    const len = i - s;
    let p = hashWord(buf, s, i) & (cap - 1);
    for (;;) {
      const e = slot[p];
      if (e < 0) {
        if (used === starts.length) {
          starts = grow(starts, used);
          lens = grow(lens, used);
          cnts = grow(cnts, used);
        }
        starts[used] = s;
        lens[used] = len;
        cnts[used] = 1;
        slot[p] = used++;
        if (used * 10 > cap * 7) {
          cap <<= 1;
          const nslot = new Int32Array(cap).fill(-1);
          for (let u = 0; u < used; u++) {
            let pp = hashWord(buf, starts[u], starts[u] + lens[u]) & (cap - 1);
            while (nslot[pp] >= 0) pp = (pp + 1) & (cap - 1);
            nslot[pp] = u;
          }
          slot = nslot;
        }
        break;
      }
      // Equal hashes still need a byte comparison: a hash match is not a word match.
      if (lens[e] === len) {
        const es = starts[e];
        let k = 0;
        while (k < len && buf[es + k] === buf[s + k]) k++;
        if (k === len) {
          cnts[e]++;
          break;
        }
      }
      p = (p + 1) & (cap - 1);
    }
    s = -1;
  }

  const words: [string, number][] = new Array(used);
  for (let u = 0; u < used; u++) words[u] = [buf.toString('latin1', starts[u], starts[u] + lens[u]), cnts[u]];
  // latin1 maps one byte to one char, so string order is byte order.
  words.sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  writeFileSync(
    join(outputDir, name.slice(0, -3) + '.out'),
    words.slice(0, 10).map(([w, c]) => `${w} ${c}\n`).join(''),
  );
}
