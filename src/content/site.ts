/** One run of the intro: plain text or a link. `quiet` selects the secondary link style. A link with
    no href looks the same but goes nowhere, because an <a> without href is not a link. */
export type Part = string | { text: string; href?: string; quiet?: boolean };
const link = (text: string, href?: string, opts: { quiet?: boolean } = {}): Part => ({ text, href, ...opts });

export const site = {
  name: 'Seth Williams',
  // PLACEHOLDER: the showtime post does not exist yet, so its link has no href.
  intro: [
    'Broadcast Engineer at ',
    link('MeyerPro', 'https://meyerproinc.com'),
    ' and Engineer in Charge of XBOX Studio, an extended reality broadcast and cinema space we run for Microsoft somewhere in the greater Seattle area. I also lead R&D at ',
    link('Belay Lab', 'https://github.com/belaylab'),
    ', where we are starting to ',
    link('make AI technology safe for showtime', undefined, { quiet: true }),
    '.',
  ] as Part[],
  // PLACEHOLDER: the CV content in cv.ts is not real yet, so `listed` is false: Credits hides its CV links and /cv
  // is noindex. `npm run cv:pdf` writes the PDF; `updated` shows under the links.
  cv: { listed: false, view: '/cv', download: '/seth-williams-cv.pdf', updated: undefined } as {
    listed: boolean;
    view?: string;
    download?: string;
    updated?: string;
  },
  pages: [
    { text: 'Blog', href: '/blog' },
    { text: 'Credits', href: '/credits' },
  ] as { text: string; href: string }[],
  // `label` is the accessible name of the icon.
  contacts: [
    // Keep email first.
    { label: 'Email', icon: 'mail', value: 'me@seth.fm', href: 'mailto:me@seth.fm' },
    { label: 'GitHub', icon: 'github', value: 'github.com/sethdotfm', href: 'https://github.com/sethdotfm' },
    { label: 'LinkedIn', icon: 'linkedin', value: 'linkedin.com/in/sethdotfm', href: 'https://www.linkedin.com/in/sethdotfm' },
  ] as { label: string; icon: 'mail' | 'github' | 'linkedin'; value: string; href: string }[],
};
