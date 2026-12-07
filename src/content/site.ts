/** A run of the intro: plain text, or a link. `quiet` is the secondary link style. */
export type Part = string | { text: string; href: string; quiet?: boolean };
const link = (text: string, href: string, opts: { quiet?: boolean } = {}): Part => ({ text, href, ...opts });

export const site = {
  name: 'Seth Williams',
  // PLACEHOLDER: /blog/safe-for-showtime doesn't exist yet.
  intro: [
    'Broadcast Engineer at ',
    link('MeyerPro', 'https://meyerproinc.com'),
    ' and Engineer in Charge of XBOX Studio, the XR-focused broadcast and cinema space we run for Microsoft somewhere in the greater Seattle area. I also lead R&D at ',
    link('Belay Lab', 'https://github.com/belaylab'),
    ', where we focus on ',
    link('making AI technology safe for showtime', '/blog/safe-for-showtime', { quiet: true }),
    '.',
  ] as Part[],
  url: 'https://seth.fm',
  // `label` is the icon's accessible name; `icon` is one of ContactIcon's names.
  contacts: [
    // Email stays first.
    { label: 'Email', icon: 'mail', value: 'me@seth.fm', href: 'mailto:me@seth.fm' },
    { label: 'GitHub', icon: 'github', value: 'github.com/sethdotfm', href: 'https://github.com/sethdotfm' },
    { label: 'LinkedIn', icon: 'linkedin', value: 'linkedin.com/in/sethdotfm', href: 'https://www.linkedin.com/in/sethdotfm' },
  ] as { label: string; icon: 'mail' | 'github' | 'linkedin'; value: string; href: string }[],
};
