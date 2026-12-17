# Top-10 Word Frequency

Finds the ten most frequent words of a text in Node.js 22, entered in the
[make.fun](https://make.fun) bounty
[u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636).

[![make.fun · u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636.svg)](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636)
[![rank](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/getontesting/word-frequency/rank.svg)](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/leaderboard)
[![reward](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/getontesting/word-frequency/reward.svg)](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636)

## How it works

The file is read once as bytes and scanned without allocating a string per
occurrence:

- Words are runs of `a`-`z`; any other byte closes a word, and a sentinel past
  the end closes one that ends the text.
- An open-addressing table (FNV-1a over the bytes, linear probing) stores each
  distinct word as `(start, length)` into the buffer plus a count. A hash match
  is always confirmed by a byte comparison, so colliding words never merge.
- The seed is random per run so a crafted input cannot precompute collisions;
  the answer never depends on it, only the probe cost does.
- At the end each distinct word becomes one string, and the list is sorted by
  count descending, then by word, and cut to ten.

## Run

The grader runs `node main.ts`; the program reads `/input/<id>.in` and writes
`/output/<id>.out` (or the directories in `MAKEFUN_INPUT_DIR` /
`MAKEFUN_OUTPUT_DIR` when run locally).

## License

MIT
