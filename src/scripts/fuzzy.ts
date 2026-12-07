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
