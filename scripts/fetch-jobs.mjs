// Pulls jobs from public job-board APIs (Greenhouse, Lever, Workable, Workday, SmartRecruiters) and writes data/jobs.json.
// Only official public job-board endpoints are used (no scraping).
import { readFile, writeFile } from 'node:fs/promises';
import { isEarlyCareer, stripHtml, enrich } from './lib/classify.mjs';

const UA = { 'User-Agent': 'coop-finder (personal student project)' };

async function getJson(url) {
  const res = await fetch(url, { headers: UA });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

// Each fetcher returns plain objects: { id, title, location, url, posted, description }
const fetchers = {
  async greenhouse(board) {
    const data = await getJson(`https://boards-api.greenhouse.io/v1/boards/${board}/jobs?content=true`);
    return (data.jobs || []).map((j) => ({
      id: `gh-${board}-${j.id}`,
      title: j.title,
      location: j.location?.name || '',
      url: j.absolute_url,
      posted: j.first_published ? j.first_published.slice(0, 10) : null,
      description: stripHtml(j.content || ''),
    }));
  },

  async lever(board) {
    const data = await getJson(`https://api.lever.co/v0/postings/${board}?mode=json`);
    return (Array.isArray(data) ? data : []).map((j) => {
      const extra = (j.lists || []).map((l) => `${l.text} ${stripHtml(l.content || '')}`).join(' ');
      return {
        id: `lv-${board}-${j.id}`,
        title: j.text,
        location: j.categories?.location || (j.categories?.allLocations || []).join(', '),
        url: j.hostedUrl,
        posted: j.createdAt ? new Date(j.createdAt).toISOString().slice(0, 10) : null,
        description: `${j.descriptionPlain || ''} ${extra} ${j.additionalPlain || ''}`.replace(/\s+/g, ' ').trim(),
      };
    });
  },

  // Workable's public widget feed (apply.workable.com/<account>)
  async workable(account) {
    const data = await getJson(`https://apply.workable.com/api/v1/widget/accounts/${account}?details=true`);
    return (data.jobs || []).map((j) => ({
      id: `wk-${account}-${j.shortcode}`,
      title: j.title,
      location: [j.city, j.state, j.country].filter(Boolean).join(', '),
      url: j.url || j.shortlink,
      posted: j.published_on || (j.created_at ? String(j.created_at).slice(0, 10) : null),
      description: stripHtml(j.description || ''),
    }));
  },
  // SmartRecruiters public postings API. board = company identifier (jobs.smartrecruiters.com/<id>)
  async smartrecruiters(id) {
    const seen = new Map();
    for (const q of ['co-op', 'coop', 'intern', 'student']) {
      const data = await getJson(`https://api.smartrecruiters.com/v1/companies/${id}/postings?limit=100&q=${encodeURIComponent(q)}`);
      for (const j of data.content || []) {
        if (seen.has(j.id)) continue;
        seen.set(j.id, {
          id: `sr-${id}-${j.id}`,
          title: j.name,
          location: [j.location?.city, j.location?.region, j.location?.country?.toUpperCase()].filter(Boolean).join(', '),
          url: `https://jobs.smartrecruiters.com/${id}/${j.id}`,
          posted: j.releasedDate ? String(j.releasedDate).slice(0, 10) : null,
          description: '',
        });
      }
    }
    return [...seen.values()];
  },

  // Workday career sites. board = "<tenant>.<wdN>/<site>", e.g. "qualcomm.wd12/External"
  async workday(board) {
    const [host, site] = board.split('/');
    const tenant = host.split('.')[0];
    const base = `https://${host}.myworkdayjobs.com`;
    const seen = new Map();
    for (const q of ['co-op', 'coop', 'intern', 'student']) {
      const res = await fetch(`${base}/wday/cxs/${tenant}/${site}/jobs`, {
        method: 'POST',
        headers: { ...UA, 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ appliedFacets: {}, limit: 20, offset: 0, searchText: q }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      for (const j of data.jobPostings || []) {
        if (!j.externalPath || seen.has(j.externalPath)) continue;
        const m = /Posted (Today|Yesterday|(\d+) Days? Ago)/i.exec(j.postedOn || '');
        let posted = null;
        if (m) {
          const back = /today/i.test(m[1]) ? 0 : /yesterday/i.test(m[1]) ? 1 : Number(m[2]);
          posted = new Date(Date.now() - back * 864e5).toISOString().slice(0, 10);
        }
        seen.set(j.externalPath, {
          id: `wd-${tenant}-${j.externalPath.split('_').pop()}`,
          title: j.title,
          location: j.locationsText || '',
          url: `${base}/en-US/${site}${j.externalPath}`,
          posted,
          description: '',
        });
      }
    }
    return [...seen.values()];
  },

  // Oracle Recruiting Cloud (HCM) career sites. board = "<host>/<siteNumber>", e.g. "ebfr.fa.us2.oraclecloud.com/CX_3001" (Oceaneering)
  async oraclehcm(board) {
    const [host, site] = board.split('/');
    const base = `https://${host}/hcmRestApi/resources/latest`;
    const short = host.split('.')[0];
    const seen = new Map();
    for (const q of ['co-op', 'coop', 'intern', 'student']) {
      for (let offset = 0; offset < 150; offset += 50) {
        const data = await getJson(`${base}/recruitingCEJobRequisitions?onlyData=true&expand=requisitionList.secondaryLocations&finder=findReqs;siteNumber=${site},limit=50,offset=${offset},keyword=%22${encodeURIComponent(q)}%22,sortBy=POSTING_DATES_DESC`);
        const list = data.items?.[0]?.requisitionList || [];
        for (const r of list) {
          if (seen.has(r.Id)) continue;
          seen.set(r.Id, {
            id: `oc-${short}-${r.Id}`,
            title: r.Title,
            location: r.PrimaryLocation || '',
            url: `https://${host}/hcmUI/CandidateExperience/en/sites/${site}/job/${r.Id}`,
            posted: r.PostedDate || null,
            description: '',
          });
        }
        if (list.length < 50) break;
      }
    }
    // Descriptions need one extra call per job, so only fetch them for early-career titles.
    for (const [rid, j] of seen) {
      if (!isEarlyCareer(j.title)) continue;
      try {
        const d = await getJson(`${base}/recruitingCEJobRequisitionDetails?expand=all&onlyData=true&finder=ById;Id=%22${rid}%22,siteNumber=${site}`);
        const x = d.items?.[0] || {};
        j.description = stripHtml([x.ExternalDescriptionStr, x.ExternalResponsibilitiesStr, x.ExternalQualificationsStr].filter(Boolean).join('\n'));
      } catch (e) {
        // keep the job without a description
      }
    }
    return [...seen.values()];
  },

  // Tesla careers (tesla.com/cua-api). Internship listings for one country.
  async tesla(country) {
    // Tesla's careers page loads its whole job list from one public JSON file. board = country code, e.g. "CA".
    const headers = { 'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36', Accept: 'application/json' };
    const get = async (url) => {
      const res = await fetch(url, { headers });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    };
    const state = await get('https://www.tesla.com/cua-api/apps/careers/state');
    // Each listing points at a location id; the geo tree says which country that location is in.
    const countryOf = {};
    for (const region of state.geo || []) {
      for (const s of region.sites || []) {
        const groups = Array.isArray(s.states) ? s.states.map((st) => st.cities || {}) : [s.cities || {}];
        for (const cities of groups) for (const ids of Object.values(cities)) for (const id of ids) countryOf[id] = s.id;
      }
    }
    const jobs = [];
    for (const x of state.listings || []) {
      if (x.y !== 3 || countryOf[x.l] !== country) continue; // type 3 = intern
      let description = '';
      try {
        const d = await get(`https://www.tesla.com/cua-api/careers/job/${x.id}`);
        description = stripHtml([d.jobDescription, d.jobResponsibilities, d.jobRequirements].filter(Boolean).join('\n'));
      } catch (e) {
        // keep the job without a description
      }
      jobs.push({
        id: `tesla-${x.id}`,
        title: x.t.trim(),
        location: [state.lookup?.locations?.[x.l], country].filter(Boolean).join(', '),
        url: `https://www.tesla.com/careers/search/job/${x.id}`,
        posted: null,
        description,
      });
    }
    return jobs;
  },
};

const watchlist = JSON.parse(await readFile(new URL('../data/watchlist.json', import.meta.url), 'utf8'));
const feeds = watchlist.filter((c) => c.feed && fetchers[c.feed.type]);

const out = [];
const problems = [];

for (const company of feeds) {
  try {
    const jobs = await fetchers[company.feed.type](company.feed.board);
    let kept = 0;
    for (const j of jobs) {
      if (!isEarlyCareer(j.title)) continue;
      out.push(
        enrich({
          ...j,
          title: j.title.trim(),
          company: company.name,
          source: 'auto',
          description: j.description.slice(0, 4000),
        }),
      );
      kept++;
    }
    console.log(`${company.name}: ${kept} early-career jobs (of ${jobs.length})`);
  } catch (err) {
    problems.push(`${company.name}: ${err.message}`);
    console.warn(`! ${company.name} failed (${err.message})`);
  }
}

// ---- JSearch (Google for Jobs: Indeed, LinkedIn, Glassdoor ...) ----
// Needs the JSEARCH_API_KEY secret. Settings live in data/jsearch.json. To save the small free quota it only
// refreshes every "everyDays" days (or when the workflow is started by hand); other runs keep the earlier results.
async function jsearchRun(cfg, key) {
  const hosts = [
    { url: 'https://api.openwebninja.com/jsearch/search', headers: { 'x-api-key': key } },
    { url: 'https://jsearch.p.rapidapi.com/search', headers: { 'X-RapidAPI-Key': key, 'X-RapidAPI-Host': 'jsearch.p.rapidapi.com' } },
  ];
  let host = 0;
  const seen = new Map();
  // "queries" entries are plain strings (run for every country in "countries") or { query, country } for one country.
  const plan = [];
  for (const country of cfg.countries) for (const q of cfg.queries) if (typeof q === 'string') plan.push({ query: q, country });
  for (const q of cfg.queries) if (typeof q !== 'string') plan.push({ query: q.query, country: q.country || 'ca' });
  {
    for (const { query, country } of plan) {
      const qs = new URLSearchParams({ query, country, employment_types: 'INTERN', date_posted: cfg.datePosted || 'all', num_pages: String(cfg.pages || 1) });
      let res = await fetch(`${hosts[host].url}?${qs}`, { headers: { ...UA, ...hosts[host].headers } });
      if ((res.status === 401 || res.status === 403) && host === 0) {
        host = 1;
        res = await fetch(`${hosts[host].url}?${qs}`, { headers: { ...UA, ...hosts[host].headers } });
      }
      if (!res.ok) throw new Error(`JSearch HTTP ${res.status}`);
      const data = await res.json();
      for (const j of data.data || []) {
        if (seen.has(j.job_id)) continue;
        const types = (j.job_employment_types || [j.job_employment_type]).join(' ');
        if (!isEarlyCareer(j.job_title) && !/INTERN/i.test(types)) continue;
        // Many postings have no date at all (kept); drop ones that clearly are old.
        if (j.job_posted_at_datetime_utc && Date.now() - Date.parse(j.job_posted_at_datetime_utc) > 120 * 864e5) continue;
        seen.set(j.job_id, enrich({
          id: `js-${j.job_id}`.slice(0, 120),
          title: String(j.job_title || '').trim(),
          location: [j.job_city, j.job_state, j.job_country].filter(Boolean).join(', ') + (j.job_is_remote ? ' (remote)' : ''),
          url: j.job_apply_link || j.job_google_link,
          posted: j.job_posted_at_datetime_utc ? String(j.job_posted_at_datetime_utc).slice(0, 10) : null,
          company: j.employer_name || 'Unknown',
          source: 'auto',
          via: j.job_publisher || 'JSearch',
          description: String(j.job_description || '').replace(/\s+/g, ' ').slice(0, 4000),
        }));
      }
    }
  }
  return [...seen.values()];
}

let polledNow = false;
let pollNowId = null;
{
  let previous = [];
  try { previous = JSON.parse(await readFile(new URL('../data/jobs.json', import.meta.url), 'utf8')); } catch {}
  const old = previous.filter((j) => String(j.id).startsWith('js-'));
  let cfg = null;
  try { cfg = JSON.parse(await readFile(new URL('../data/jsearch.json', import.meta.url), 'utf8')); } catch {}
  const key = process.env.JSEARCH_API_KEY;
  if (cfg && key) {
    const now = new Date();
    // Poll when "everyDays" days have passed since the last poll recorded in data/status.json (the scheduled
    // runs land at varying hours, so a fixed hour-of-day check never matched). 2 h of slack so a 6-hour cycle never slips a day.
    let lastPolled = 0;
    try { lastPolled = Date.parse(JSON.parse(await readFile(new URL('../data/status.json', import.meta.url), 'utf8')).polled) || 0; } catch {}
    const everyMs = (cfg.everyDays || 3) * 864e5 - 2 * 36e5;
    // "pollNow" in data/jsearch.json: change its value to force one extra poll on the next run (done once per value).
    let pollNowDone = null;
    try { pollNowDone = JSON.parse(await readFile(new URL('../data/status.json', import.meta.url), 'utf8')).pollNowDone || null; } catch {}
    const forced = !!cfg.pollNow && cfg.pollNow !== pollNowDone;
    if (forced) pollNowId = cfg.pollNow;
    const due = forced || process.env.GITHUB_EVENT_NAME === 'workflow_dispatch' || old.length === 0 ||
      !lastPolled || now.getTime() - lastPolled >= everyMs;
    if (due) {
      try {
        const found = await jsearchRun(cfg, key);
        // Search results vary from run to run, so keep earlier postings that this poll did not return for 30 days
        // (the "seen" date is when a posting was last returned by a search).
        const today = now.toISOString().slice(0, 10);
        const norm = (x) => String(x || '').toLowerCase().replace(/\s+/g, ' ').trim();
        const keyOf = (j) => [j.company, j.title, j.location].map(norm).join('|');
        for (const j of found) j.seen = today;
        // Permanent id registry (data/idmap.json): the first id a posting (company + title + location) ever got is reused
        // every time it comes back, so shortlist / applied / skip marks and stars stay attached for good.
        let reg = {};
        try { reg = JSON.parse(await readFile(new URL('../data/idmap.json', import.meta.url), 'utf8')) || {}; } catch {}
        for (const j of old) { const k = keyOf(j); if (!reg[k]) reg[k] = { id: j.id, first: j.firstSeen || j.seen || today, last: j.seen || today }; }
        const oldById = new Map(old.map((j) => [j.id, j]));
        for (const j of found) {
          const k = keyOf(j), e = reg[k];
          if (e) {
            const prev = oldById.get(e.id);
            j.id = e.id;
            j.firstSeen = e.first;
            // Back after being dropped from the site: flag it so the page can say "seen before".
            if (!prev || prev.repost) j.repost = true;
            e.last = today;
          } else {
            reg[k] = { id: j.id, first: today, last: today };
            j.firstSeen = today;
          }
        }
        // Forget registry entries not seen for a year (and, in the page, marks older than a year are cleared).
        for (const k of Object.keys(reg)) if (Date.now() - Date.parse(reg[k].last || today) > 365 * 864e5) delete reg[k];
        await writeFile(new URL('../data/idmap.json', import.meta.url), JSON.stringify(reg, null, 1) + '\n');
        const have = new Set(found.map(keyOf));
        let carried = 0;
        for (const j of old) {
          if (have.has(keyOf(j))) continue;
          const seenAt = j.seen || today;
          if (Date.now() - Date.parse(seenAt) > 30 * 864e5) continue;
          out.push({ ...j, seen: seenAt });
          carried++;
        }
        out.push(...found);
        console.log(`JSearch: carried over ${carried} earlier jobs not returned this time`);
        polledNow = true;
        console.log(`JSearch: ${found.length} early-career jobs`);
      } catch (err) {
        console.warn(`! JSearch failed (${err.message})`);
        out.push(...old);
      }
    } else {
      out.push(...old);
      console.log(`JSearch: not due, kept ${old.length} earlier jobs`);
    }
  } else {
    out.push(...old);
    if (cfg) console.log('JSearch: no JSEARCH_API_KEY secret, skipped');
  }
}

// One-off diagnostic (data/jsearch-debug.json): runs a few JSearch test queries once per "id" and stores a short summary in status.json.
let debugResult = null;
{
  let dbg = null, st0 = {};
  try { dbg = JSON.parse(await readFile(new URL('../data/jsearch-debug.json', import.meta.url), 'utf8')); } catch {}
  try { st0 = JSON.parse(await readFile(new URL('../data/status.json', import.meta.url), 'utf8')); } catch {}
  const key = process.env.JSEARCH_API_KEY;
  if (dbg && key && (!st0.debug || st0.debug.id !== dbg.id)) {
    const results = [];
    for (const t of dbg.tests) {
      try {
        const qs = new URLSearchParams({ query: t.query, country: t.country || 'ca', date_posted: t.date_posted || 'all', num_pages: '1' });
        if (t.employment_types) qs.set('employment_types', t.employment_types);
        let res = await fetch(`https://api.openwebninja.com/jsearch/search?${qs}`, { headers: { ...UA, 'x-api-key': key } });
        if (res.status === 401 || res.status === 403) res = await fetch(`https://jsearch.p.rapidapi.com/search?${qs}`, { headers: { ...UA, 'X-RapidAPI-Key': key, 'X-RapidAPI-Host': 'jsearch.p.rapidapi.com' } });
        if (!res.ok) { results.push({ test: t, error: 'HTTP ' + res.status }); continue; }
        const data = (await res.json()).data || [];
        const re = new RegExp(dbg.match, 'i');
        results.push({
          test: t, count: data.length,
          matches: data.filter((j) => re.test(j.employer_name || '') || re.test(j.job_title || '')).map((j) => ({ title: j.job_title, employer: j.employer_name, posted: j.job_posted_at_datetime_utc, types: j.job_employment_types, city: j.job_city, via: j.job_publisher })),
          top: data.slice(0, 10).map((j) => `${j.employer_name} | ${j.job_title} | ${String(j.job_posted_at_datetime_utc || '').slice(0, 10)}`),
        });
      } catch (err) { results.push({ test: t, error: String(err.message) }); }
    }
    debugResult = { id: dbg.id, results };
  }
}

// If every feed failed, keep the previous file instead of wiping the site.
if (feeds.length && problems.length === feeds.length) {
  console.error('All feeds failed; leaving data/jobs.json unchanged.');
  process.exit(0);
}

// A single failing feed should not erase that employer's earlier jobs: carry them over.
if (problems.length) {
  let previous = [];
  try {
    previous = JSON.parse(await readFile(new URL('../data/jobs.json', import.meta.url), 'utf8'));
  } catch {}
  const failed = new Set(
    feeds.filter((c) => problems.some((p) => p.startsWith(c.name + ':'))).map((c) => c.name),
  );
  out.push(...previous.filter((j) => failed.has(j.company)));
}

// Stable order so the file only changes when jobs actually change.
out.sort((a, b) => a.id.localeCompare(b.id));
// The same posting can come back from different searches with different ids; keep one per company + title + location.
{
  const norm = (x) => String(x || '').toLowerCase().replace(/\s+/g, ' ').trim();
  const seenKey = new Set();
  const kept = [];
  for (const j of out) {
    const k = [j.company, j.title, j.location].map(norm).join('|');
    if (seenKey.has(k)) continue;
    seenKey.add(k);
    kept.push(j);
  }
  out.length = 0;
  out.push(...kept);
}
// Permanent job numbers (data/jobnums.json): each job id gets a short number (#1001, #1002, ...) the first time it appears.
// Numbers are never reused and never cleaned up, so a number always points to the same posting id.
{
  let nums = { next: 1001, ids: {} };
  try { nums = { ...nums, ...JSON.parse(await readFile(new URL('../data/jobnums.json', import.meta.url), 'utf8')) }; }
  catch (e) { if (e.code !== 'ENOENT') throw e; }
  let changed = false;
  for (const j of out) {
    if (!nums.ids[j.id]) { nums.ids[j.id] = nums.next++; changed = true; }
    j.num = nums.ids[j.id];
  }
  if (changed) await writeFile(new URL('../data/jobnums.json', import.meta.url), JSON.stringify(nums, null, 1) + '\n');
}
const jobsText = JSON.stringify(out, null, 2) + '\n';
let oldText = '';
try { oldText = await readFile(new URL('../data/jobs.json', import.meta.url), 'utf8'); } catch {}
await writeFile(new URL('../data/jobs.json', import.meta.url), jobsText);

// data/status.json: when the job list last changed, and when JSearch (Indeed and others) was last polled.
{
  let st = { updated: null, polled: null };
  try { st = { ...st, ...JSON.parse(await readFile(new URL('../data/status.json', import.meta.url), 'utf8')) }; } catch {}
  const nowIso = new Date().toISOString();
  const next = { ...st };
  if (jobsText !== oldText || !st.updated) next.updated = nowIso;
  if (polledNow) { next.polled = nowIso; if (pollNowId) next.pollNowDone = pollNowId; }
  if (debugResult) next.debug = debugResult;
  if (JSON.stringify(next) !== JSON.stringify(st)) {
    await writeFile(new URL('../data/status.json', import.meta.url), JSON.stringify(next, null, 2) + '\n');
  }
}
console.log(`Wrote ${out.length} jobs.${problems.length ? ' Problems: ' + problems.join('; ') : ''}`);
