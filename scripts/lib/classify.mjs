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

// Keep junior / entry-level tech roles for a computer science graduate: developer, QA and testing, IT and help desk
// support, data, DevOps, security, and similar. Internships are allowed but are not the focus.
const LEVEL_RE = /\b(junior|jr\.?|entry[- ]level|new[- ]?grad(uate)?s?|graduate|early[- ]career|associate|apprentice|trainee|co-?op|intern(ship)?s?|student|work term|level 1|tier 1|l1)\b|\b(developer|engineer|programmer|analyst|specialist|technician|administrator|tester|sde|swe)\s*,?\s*(i|1)\b/i;
// Titles that are entry-level by nature, even without a level word.
const ENTRY_TITLE_RE = /\b(help ?desk|service ?desk|desktop support|it support|it technician|it analyst|technical support|tech support|support technician|application support|qa (tester|analyst|engineer|specialist)|quality assurance (tester|analyst|engineer)|software tester|test analyst|game tester|qa tester|sdet|data analyst)\b/i;
const TECH_RE = /\b(developer|programmer|software|full[- ]?stack|front[- ]?end|back[- ]?end|web|game|gameplay|qa|sdet|devops|swe|sde|help ?desk|service ?desk|tester|testing|test|data|systems?|network|security|cyber|cloud|sre|application|database|technology|technical|automation|platform|infrastructure|mobile|ios|android|python|java|react|node|machine learning|ai|computer)\b/i;
const IT_RE = /\bIT\b/;
const NOT_TECH_RE = /\b(mechanical|electrical|civil|hardware|manufacturing|industrialization|field quality|sales|account executive|accounting|finance|marketing|recruit\w*|human resources|\bHR\b|legal|nurse|pharmac\w*|warehouse|driver|barista|cashier|retail|art|artist|design intern|producer|high school)\b/i;
const SENIOR_RE = /\b(senior|sr\.?|staff|principal|lead|manager|director|head of|architect|vp|ii|iii|iv|level [2-9])\b/i;
const DEGREE_RE = /\b(ph\.?d|doctoral|master'?s|msc)\b/i;
export function isEarlyCareer(title = '') {
  if (SENIOR_RE.test(title) || DEGREE_RE.test(title) || NOT_TECH_RE.test(title)) return false;
  if (ENTRY_TITLE_RE.test(title)) return true;
  return LEVEL_RE.test(title) && (TECH_RE.test(title) || IT_RE.test(title));
}

// For job sites that label seniority themselves: a tech title is enough when the site says entry level.
export function isTechTitle(title = '') {
  if (SENIOR_RE.test(title) || DEGREE_RE.test(title) || NOT_TECH_RE.test(title)) return false;
  return TECH_RE.test(title) || IT_RE.test(title);
}

// Remote jobs listed on aggregator sites often say who may apply. Keep worldwide, North America or Canada.
export function remoteOkForCanada(region = '') {
  const r = Array.isArray(region) ? region.join(', ') : String(region || '');
  if (!r.trim()) return true;
  return /canada|worldwide|anywhere|global|north america|americas|international/i.test(r);
}

// Keep jobs in Canada, remote or hybrid, or with no location given. Drops on-site jobs in other countries.
export function wantedLocation(location = '') {
  const l = String(location);
  if (!l.trim() || /^\d+ locations?$/i.test(l.trim())) return true;
  const canada = /\bcanada\b|, ON\b|, BC\b|, AB\b|, QC\b|, MB\b|, SK\b|, NS\b|, NB\b|\b(Alberta|British Columbia|Ontario|Quebec|Qu\u00e9bec|Manitoba|Saskatchewan|Nova Scotia|New Brunswick|Calgary|Edmonton|Vancouver|Toronto|Ottawa|Montreal|Montr\u00e9al|Waterloo|Mississauga|Burnaby|Victoria|Winnipeg|Halifax|Kitchener|Surrey|Kelowna|Longueuil)\b/i.test(l);
  if (canada) return true;
  // "Remote - India" and similar are for people in that country.
  if (/\b(India|Japan|Singapore|Australia|Germany|France|Spain|Poland|Romania|Ireland|Brazil|Mexico|Philippines|Kingdom|UK|EMEA|APAC|Israel|Taiwan|Argentina|Colombia|Netherlands|Portugal|Italy|Sweden)\b/.test(l)) return false;
  // On-site or hybrid in a named US place cannot be done from Canada.
  const us = /\b(AL|AK|AZ|AR|CA|CO|CT|DE|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY|DC)\b/.test(l) ||
    /\b(California|New York|Washington|Texas|Seattle|San Francisco|San Mateo|Mountain View|Austin|Boston|Chicago|Los Angeles|Bellevue|Irvine|Cary)\b/i.test(l);
  if (us && !/remote/i.test(l)) return false;
  return /remote|hybrid|anywhere|work from home/i.test(l);
}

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
  [/software|developer|front[- ]?end|back[- ]?end|web developer/i, 2],
  [/\bqa\b|tester|testing|sdet|quality assurance/i, 1],
  [/help ?desk|it support|technical support|service desk/i, 1],
  [/junior|entry[- ]level|new grad|early career/i, 2],
];

export function relevanceScore(text = '') {
  // Internships are fine but not the focus, so they rank a little lower.
  const base = /\b(intern(ship)?|co-?op|student)\b/i.test(text.slice(0, 200)) ? -2 : 0;
  return base + KEYWORDS.reduce((sum, [re, w]) => sum + (re.test(text) ? w : 0), 0);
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
