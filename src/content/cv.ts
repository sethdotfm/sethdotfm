// PLACEHOLDER: the CV content is not real yet. Only the facts already in site.ts (roles, employers, email,
// LinkedIn, the Seattle area) are Seth's; every other value below is a stand-in to replace by hand.
import { site } from './site';

export type Role = { title: string; company: string; location: string; start: string; end: string; bullets: string[] };
export type School = { degree: string; school: string; location: string; start: string; end: string };
export type Project = { name: string; href?: string; description: string };

const email = site.contacts.find((c) => c.label === 'Email')!;
const linkedin = site.contacts.find((c) => c.label === 'LinkedIn')!;

export const cv = {
  name: site.name,
  headline: 'Broadcast Engineer',
  // Dates use "Mon YYYY" everywhere, with "Present" for a current role.
  contact: {
    email: email.value,
    emailHref: email.href,
    // No phone number: the repo and the site are public, so bots would scrape it. Application
    // copies with a phone come from a separate private tool.
    location: 'Greater Seattle area',
    linkedin: linkedin.value,
    linkedinHref: linkedin.href,
  },
  // PLACEHOLDER: Seth's own summary.
  summary:
    'PLACEHOLDER: Two or three sentences on what Seth does, how long, and what he is looking for next.',
  experience: [
    {
      title: 'Broadcast Engineer',
      company: 'MeyerPro',
      location: 'Greater Seattle area',
      // PLACEHOLDER dates and bullets.
      start: 'Mon YYYY',
      end: 'Present',
      bullets: ['PLACEHOLDER: An achievement with a result.', 'PLACEHOLDER: Another achievement with a result.'],
    },
    {
      title: 'Engineer in Charge, XBOX Studio',
      company: 'MeyerPro, for Microsoft',
      location: 'Greater Seattle area',
      start: 'Mon YYYY',
      end: 'Present',
      bullets: [
        'PLACEHOLDER: Runs an extended reality broadcast and cinema space for Microsoft.',
        'PLACEHOLDER: An achievement with a result.',
      ],
    },
    {
      title: 'R&D Lead',
      company: 'Belay Lab',
      location: 'PLACEHOLDER',
      start: 'Mon YYYY',
      end: 'Present',
      bullets: ['PLACEHOLDER: An achievement with a result.'],
    },
  ] as Role[],
  // PLACEHOLDER: group names and skills.
  skills: [
    { group: 'PLACEHOLDER Broadcast', items: ['PLACEHOLDER skill', 'PLACEHOLDER skill'] },
    { group: 'PLACEHOLDER Software', items: ['PLACEHOLDER skill', 'PLACEHOLDER skill'] },
  ],
  // PLACEHOLDER: invented entry.
  education: [
    { degree: 'PLACEHOLDER Degree', school: 'PLACEHOLDER University', location: 'PLACEHOLDER', start: 'YYYY', end: 'YYYY' },
  ] as School[],
  // Leave empty to omit the section.
  certifications: [] as string[],
  projects: [
    { name: 'PLACEHOLDER Project', href: undefined, description: 'PLACEHOLDER: One line on the project and its result.' },
  ] as Project[],
};
