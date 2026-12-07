export interface FuzzyHit {
  score: number;
  /** Indexes into the haystack of each matched character. */
  hits: number[];
}

/** Each space-separated word of `query` must appear in `hay` as an in-order subsequence. Runs of
    adjacent letters and matches at word starts score higher, as in fzf. Ties are left to the caller's stable sort. `query` is lowercase. */
export function fuzzy(query: string, hay: string): FuzzyHit | null {
  const text = hay.toLowerCase();
  let score = 0;
  const hits: number[] = [];
  for (const word of query.split(/\s+/).filter(Boolean)) {
    const m = best(word, text);
    if (!m) return null;
    score += m.score;
    hits.push(...m.hits);
  }
  return { score, hits };
}

// Tries every start position of the first letter and keeps the best greedy run from there.
function best(word: string, text: string): FuzzyHit | null {
  let top: FuzzyHit | null = null;
  for (let s = text.indexOf(word[0]); s !== -1; s = text.indexOf(word[0], s + 1)) {
    let score = 0;
    let prev = -2;
    let wi = 0;
    const hits: number[] = [];
    for (let i = s; i < text.length && wi < word.length; i++) {
      if (text[i] !== word[wi]) continue;
      score += 1;
      if (i === prev + 1) score += 3;
      if (i === 0 || /[\s\-_/·]/.test(text[i - 1])) score += 2;
      hits.push(i);
      prev = i;
      wi++;
    }
    if (wi === word.length && (!top || score > top.score)) top = { score, hits };
  }
  return top;
}

export interface Quote {
  text: string;
  /** Indexes into `text` of each matched character. */
  hits: number[];
}

/** The sentence where every query word of two or more letters appears literally, trimmed to about
    `max` characters around the first match. Literal, not fuzzy: scattered letters in a long body
    would match almost anything. Matches at word starts win ties; earlier sentences win after. */
export function quote(query: string, lines: string[], max = 120): Quote | null {
  const words = query.split(/\s+/).filter((w) => w.length > 1);
  if (!words.length) return null;
  let top: { line: string; hits: number[]; score: number } | null = null;
  for (const line of lines) {
    const low = line.toLowerCase();
    const hits: number[] = [];
    let score = 0;
    for (const w of words) {
      const at = low.indexOf(w);
      if (at === -1) {
        score = -1;
        break;
      }
      if (at === 0 || /\W/.test(low[at - 1])) score += 1;
      for (let i = 0; i < w.length; i++) hits.push(at + i);
    }
    if (score >= 0 && (!top || score > top.score)) top = { line, hits, score };
  }
  if (!top) return null;
  const { line, hits } = top;
  if (line.length <= max) return { text: line, hits };
  const first = Math.min(...hits);
  let start = Math.max(0, first - Math.round(max / 3));
  if (start > 0) start = line.indexOf(' ', start) + 1 || start;
  let end = Math.min(line.length, start + max);
  if (end < line.length) end = line.lastIndexOf(' ', end) > first ? line.lastIndexOf(' ', end) : end;
  const lead = start > 0 ? '…' : '';
  return {
    text: lead + line.slice(start, end) + (end < line.length ? '…' : ''),
    hits: hits.filter((i) => i >= start && i < end).map((i) => i - start + lead.length),
  };
}
