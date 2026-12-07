// PLACEHOLDER: every string in this file is a stand-in. Replace with Seth's own words and real handles before publishing.
export const site = {
  name: 'Seth Williams',
  // Links in `intro` and `about` are written as <a href="…">…</a>; index.astro splits them out.
  // class="quiet" makes a secondary link. PLACEHOLDER: /portfolio and /blog/safe-for-showtime don't exist yet.
  intro:
    'Broadcast Engineer at <a href="https://meyerproinc.com">MeyerPro</a> and Engineer in Charge of XBOX Studio, the XR-focused broadcast and cinema space we run for Microsoft somewhere in the greater Seattle area. I also lead R&D at <a href="https://github.com/belaylab">Belay Lab</a>, where we focus on <a class="quiet" href="/blog/safe-for-showtime">making AI technology safe for showtime</a>.',
  // PLACEHOLDER title for the paragraph section.
  aboutTitle: 'Small tools, finished',
  // PLACEHOLDER paragraph.
  about:
    'Most of what I build is for my own hands first: small utilities, scripts and objects that do one job well. When something earns a place in daily use, it gets the S. I would rather finish one useful thing than start five clever ones, and I keep the ones that last. The mark on this page is the same one drawn on those tools, set at whatever weight you like. A portfolio and a few notes on how these things get made are on the way.',
  // PLACEHOLDER: the domain is assumed from the project folder name.
  url: 'https://seth.fm',
  // `label` is the icon's accessible name; `icon` is one of ContactIcon's names.
  contacts: [
    // PLACEHOLDER: fake address. The first entry is the primary action.
    { label: 'Email', icon: 'mail', value: 'hello@example.com', href: 'mailto:hello@example.com' },
    // PLACEHOLDER handle.
    { label: 'GitHub', icon: 'github', value: 'github.com/your-handle', href: 'https://github.com/your-handle' },
    // PLACEHOLDER handle.
    { label: 'LinkedIn', icon: 'linkedin', value: 'linkedin.com/in/your-handle', href: 'https://www.linkedin.com/in/your-handle' },
  ] as { label: string; icon: 'mail' | 'github' | 'linkedin'; value: string; href: string }[],
};
