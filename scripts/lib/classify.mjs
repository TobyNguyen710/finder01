// Shared helpers used by both the fetch script and the page.

const MONTHS = {
  january: 1, jan: 1, february: 2, feb: 2, march: 3, mar: 3, april: 4, apr: 4,
  may: 5, june: 6, jun: 6, july: 7, jul: 7, august: 8, aug: 8,
  september: 9, sep: 9, sept: 9, october: 10, oct: 10, november: 11, nov: 11,
  december: 12, dec: 12,
};
const MONTH_NAMES = Object.keys(MONTHS).join('|');
const MONTH_RE = new RegExp(`\\b(${MONTH_NAMES})\\.?,?\\s+(20\\d\\d)\\b`, 'i');
const SEASON_RE = /\b(spring|summer|fall|autumn|winter)\s+(20\d\d)\b/i;
const START_HINT_RE = /(start(?:ing|s)?|begin(?:ning|s)?|commenc\w*|available)/i;

// Keep junior / entry-level / intern developer roles (full stack, web, game, general software).
const LEVEL_RE = /\b(junior|jr\.?|entry[- ]level|new[- ]?grad(uate)?s?|graduate|early career|associate|apprentice|trainee|co-?op|intern(ship)?s?|student|work term)\b|\b(developer|engineer|programmer|sde|swe)\s*(i|1)\b/i;
const DEV_RE = /\b(developer|engineer|programmer|software|full[- ]?stack|front[- ]?end|back[- ]?end|web|game|gameplay|qa|sdet|devops|swe|sde)\b/i;
const SENIOR_RE = /\b(senior|sr\.?|staff|principal|lead|manager|director|head of|architect|vp)\b/i;
export function isEarlyCareer(title = '') {
  return LEVEL_RE.test(title) && DEV_RE.test(title) && !SENIOR_RE.test(title);
}

// "bc" is the old field name; it now means Alberta (Calgary, Edmonton and so on).
export function isBC(location = '') {
  return /\bAB\b/.test(location) || /\b(Alberta|Calgary|Edmonton|Red Deer|Lethbridge|Medicine Hat|Airdrie|Fort McMurray)\b/i.test(location);
}

export function mentionsSolidWorks(text = '') {
  return /solid\s?works/i.test(text);
}

function firstDate(chunk) {
  const m = chunk.match(MONTH_RE);
  const s = chunk.match(SEASON_RE);
  const mi = m ? m.index : Infinity;
  const si = s ? s.index : Infinity;
  if (mi === Infinity && si === Infinity) return null;
  if (mi <= si) {
    const month = MONTHS[m[1].toLowerCase()];
    return { label: `${cap(m[1])} ${m[2]}`, month, year: +m[2], season: null };
  }
  return { label: `${cap(s[1])} ${s[2]}`, month: null, year: +s[2], season: s[1].toLowerCase() };
}
const cap = (w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();

// Look for a start date, preferring text close to words like "starting in".
export function detectStart(text = '') {
  const plain = text.replace(/\s+/g, ' ');
  const hint = plain.match(START_HINT_RE);
  if (hint) {
    const near = firstDate(plain.slice(hint.index, hint.index + 120));
    if (near) return near;
  }
  return firstDate(plain);
}

// No start-date rule: every job is treated as a possible fit.
export function fitsMay2027(start) {
  return null;
}

const KEYWORDS = [
  [/full[- ]?stack/i, 4],
  [/\bgames?\b|gameplay|unity|unreal|godot/i, 4],
  [/typescript|react|node\.?js|next\.?js|astro/i, 3],
  [/python|postgres|sql|\bapi\b|socket/i, 2],
  [/front[- ]?end|back[- ]?end|web developer/i, 2],
  [/junior|entry[- ]level|new grad/i, 2],
];

export function relevanceScore(text = '') {
  return KEYWORDS.reduce((sum, [re, w]) => sum + (re.test(text) ? w : 0), 0);
}

export function stripHtml(html = '') {
  return html
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'").replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Adds the computed fields every card needs.
export function enrich(job) {
  const text = `${job.title} ${job.description || ''}`;
  // Titles often carry the term, e.g. "Hardware R&D Intern (May 2027)".
  const start = detectStart(`${job.title}. ${job.description || ''}`);
  return {
    ...job,
    bc: isBC(job.location),
    solidworks: mentionsSolidWorks(text),
    startLabel: start ? start.label : null,
    fitsMay: fitsMay2027(start),
    score: relevanceScore(text),
  };
}
