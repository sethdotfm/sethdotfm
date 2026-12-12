// The goal as a diff against the buffer, in the editor's diff styling: − is in the buffer and not the
// goal, + is in the goal and not the buffer. Paired lines mark the part that differs.

type Op = { kind: ' ' | '-' | '+'; line: string };

/** Line diff by longest common subsequence; passages are a few dozen lines. */
function lineOps(a: string[], b: string[]): Op[] {
  const n = a.length;
  const m = b.length;
  const lcs = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--) lcs[i][j] = a[i] === b[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
  const ops: Op[] = [];
  let i = 0;
  let j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && a[i] === b[j]) ops.push({ kind: ' ', line: a[i++] }), j++;
    // On a tie the removal goes first, as git prints it.
    else if (i < n && (j === m || lcs[i + 1][j] >= lcs[i][j + 1])) ops.push({ kind: '-', line: a[i++] });
    else ops.push({ kind: '+', line: b[j++] });
  }
  return ops;
}

const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** `line` with its differing middle, against `other`, wrapped in <mark>. */
function marked(line: string, other: string) {
  let pre = 0;
  while (pre < line.length && pre < other.length && line[pre] === other[pre]) pre++;
  let post = 0;
  while (post < line.length - pre && post < other.length - pre && line[line.length - 1 - post] === other[other.length - 1 - post]) post++;
  const mid = line.slice(pre, line.length - post);
  return escapeHtml(line.slice(0, pre)) + (mid ? `<mark>${escapeHtml(mid)}</mark>` : '') + escapeHtml(line.slice(line.length - post));
}

/** HTML for a <pre class="ed-diff">: changed lines with one line of context, gaps as an ellipsis. */
export function diffHtml(buffer: string, goal: string): string {
  const ops = lineOps(buffer.split('\n'), goal.split('\n'));
  const keep = ops.map((o, k) => o.kind !== ' ' || ops[k - 1]?.kind.trim() || ops[k + 1]?.kind.trim());
  // A run of removals followed by as many additions reads as lines changed in place.
  const partner: (number | undefined)[] = [];
  for (let s = 0; s < ops.length; ) {
    let e = s;
    while (e < ops.length && ops[e].kind === '-') e++;
    let a = e;
    while (a < ops.length && ops[a].kind === '+') a++;
    if (e > s && a - e === e - s) for (let i = 0; i < e - s; i++) (partner[s + i] = e + i), (partner[e + i] = s + i);
    s = Math.max(a, s + 1);
  }
  const out: string[] = [];
  for (let k = 0; k < ops.length; k++) {
    if (!keep[k]) {
      if (out.length && keep[k - 1]) out.push('<span class="hunk">…</span>');
      continue;
    }
    const o = ops[k];
    const p = partner[k];
    const html = p === undefined ? escapeHtml(o.line) : marked(o.line, ops[p].line);
    const cls = o.kind === '-' ? 'del' : o.kind === '+' ? 'add' : '';
    out.push(`<span class="${cls}">${o.kind === ' ' ? ' ' : o.kind} ${html || ' '}</span>`);
  }
  return out.join('');
}
