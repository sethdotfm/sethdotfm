export const site = {
  name: 'Seth Williams',
  // Links in `intro` are written as <a href="…">…</a>; index.astro splits them out.
  // class="quiet" makes a secondary link. PLACEHOLDER: /blog/safe-for-showtime doesn't exist yet.
  intro:
    'Broadcast Engineer at <a href="https://meyerproinc.com">MeyerPro</a> and Engineer in Charge of XBOX Studio, the XR-focused broadcast and cinema space we run for Microsoft somewhere in the greater Seattle area. I also lead R&D at <a href="https://github.com/belaylab">Belay Lab</a>, where we focus on <a class="quiet" href="/blog/safe-for-showtime">making AI technology safe for showtime</a>.',
  url: 'https://seth.fm',
  // `label` is the icon's accessible name; `icon` is one of ContactIcon's names.
  contacts: [
    // Email stays first.
    { label: 'Email', icon: 'mail', value: 'me@seth.fm', href: 'mailto:me@seth.fm' },
    { label: 'GitHub', icon: 'github', value: 'github.com/sethdotfm', href: 'https://github.com/sethdotfm' },
    { label: 'LinkedIn', icon: 'linkedin', value: 'linkedin.com/in/sethdotfm', href: 'https://www.linkedin.com/in/sethdotfm' },
  ] as { label: string; icon: 'mail' | 'github' | 'linkedin'; value: string; href: string }[],
};
