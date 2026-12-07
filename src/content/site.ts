// PLACEHOLDER: every string in this file is a stand-in. Replace with Seth's own words and real handles before publishing.
export const site = {
  name: 'Seth Williams',
  // PLACEHOLDER intro.
  intro: 'I make small, careful tools and put this mark on the ones I finish.',
  // PLACEHOLDER title for the paragraph section.
  aboutTitle: 'Small tools, finished',
  // Links are written as <a href="…">…</a>; index.astro splits them out.
  about:
    'I\'m a Seattle-based event technician at <a href="https://meyerproinc.com">MeyerPro</a>, where I\'m Engineer in Charge of XBOX Studio, an XR-capable broadcast and cinema space. You can see <a href="/portfolio#xbox">some of the events we\'ve run there</a>. I also lead MeyerPro\'s R&D at <a href="https://github.com/belaylab">Belay Lab</a>.',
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
