import { execFile } from 'node:child_process';

/** Git for the editor, scoped to one file at a time: its Markdown and its own recording or picture
    files. Only read commands, `add` and `commit` of those paths, `restore` of a post's recording
    into the working tree, and the Sync popup's fetch, fast-forward pull and plain push of the
    current branch to its upstream. Nothing here force-pushes, resets or checks out branches. */
export function postGit(root) {
  const run = (args, { okCodes = [0] } = {}) =>
    new Promise((resolve, reject) => {
      execFile('git', args, { cwd: root, maxBuffer: 16 << 20 }, (err, stdout, stderr) => {
        const code = err ? (typeof err.code === 'number' ? err.code : -1) : 0;
        if (okCodes.includes(code)) resolve(stdout);
        else reject(new Error((stderr || err?.message || 'git failed').trim()));
      });
    });

  return {
    /** Map of post path to a status: 'new' (untracked or added), 'modified', 'deleted' or 'clean'. */
    async status(dir) {
      const out = await run(['status', '--porcelain=v1', '-z', '--untracked-files=all', '--', dir]);
      const map = {};
      for (const entry of out.split('\0').filter(Boolean)) {
        const code = entry.slice(0, 2);
        const path = entry.slice(3);
        map[path] = code === '??' || code.includes('A') ? 'new' : code.includes('D') ? 'deleted' : 'modified';
      }
      return map;
    },
    async tracked(path) {
      return (await run(['ls-files', '--', path])).trim() !== '';
    },
    /** The saved file against the last commit. */
    async diff(path) {
      if (await this.tracked(path)) return run(['diff', '--no-color', 'HEAD', '--', path]);
      return run(['diff', '--no-color', '--no-index', '--', '/dev/null', path], { okCodes: [0, 1] });
    },
    /** Commits that touched any of these paths, newest first, each with the paths it changed. */
    async log(paths) {
      const out = await run(['log', '--no-color', '--name-only', '--format=%x1e%H%x1f%h%x1f%an%x1f%aI%x1f%s', '--', ...paths]);
      return out
        .split('\x1e')
        .filter((block) => block.trim())
        .map((block) => {
          const [head, ...files] = block.split('\n');
          const [hash, short, author, date, subject] = head.split('\x1f');
          return { hash, short, author, date, subject, files: files.filter(Boolean) };
        });
    },
    /** A file's size in bytes at a revision, or null where it doesn't exist. */
    async size(rev, path) {
      const out = await run(['cat-file', '-s', `${rev}:${path}`], { okCodes: [0, 128] });
      return out.trim() ? Number(out) : null;
    },
    /** A text file at a revision, or null where it doesn't exist. */
    async text(rev, path) {
      const out = await run(['show', `${rev}:${path}`], { okCodes: [0, 128] });
      return out || null;
    },
    /** Puts these files back as they were at a revision, in the working tree only. */
    restore(rev, paths) {
      return run(['restore', `--source=${rev}`, '--worktree', '--', ...paths]);
    },
    /** The file as it was at a commit. */
    show(hash, path) {
      return run(['show', `${hash}:${path}`]);
    },
    /** That commit's change to this file. */
    commitDiff(hash, path) {
      return run(['show', '--no-color', '--format=', hash, '--', path]);
    },
    /** The current branch and its upstream ("origin/main"), or null upstream when it has none. */
    async tracking() {
      const branch = (await run(['rev-parse', '--abbrev-ref', 'HEAD'])).trim();
      const upstream = (await run(['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{u}'], { okCodes: [0, 128] })).trim() || null;
      // Read from config rather than split "origin/x" at a slash, which remote names may contain.
      const remote = upstream && (await run(['config', `branch.${branch}.remote`], { okCodes: [0, 1] })).trim();
      const merge = upstream && (await run(['config', `branch.${branch}.merge`], { okCodes: [0, 1] })).trim();
      return { branch, upstream, remote, merge };
    },
    fetch(remote) {
      return run(['fetch', '--quiet', remote]);
    },
    /** Commits in a range ("@{u}..HEAD"), newest first, each with the files it changed. */
    async range(spec) {
      const out = await run(['log', '--no-color', '--name-only', '--format=%x1e%H%x1f%h%x1f%an%x1f%aI%x1f%s', spec]);
      return out
        .split('\x1e')
        .filter((block) => block.trim())
        .map((block) => {
          const [head, ...files] = block.split('\n');
          const [hash, short, author, date, subject] = head.split('\x1f');
          return { hash, short, author, date, subject, files: files.filter(Boolean) };
        });
    },
    /** HEAD onto the upstream's branch; git refuses anything but a fast-forward. */
    push(remote, merge) {
      return run(['push', remote, `HEAD:${merge}`]);
    },
    pull() {
      return run(['pull', '--ff-only']);
    },
    /** Commits these paths only; anything else already staged stays staged and uncommitted. */
    async commit(paths, message) {
      await run(['add', '--', ...paths]);
      await run(['commit', '--only', '-m', message, '--', ...paths]);
      return (await run(['rev-parse', '--short', 'HEAD'])).trim();
    },
  };
}
