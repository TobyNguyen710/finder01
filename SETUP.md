# Set up your own copy of Co-op Finder

This guide is for anyone who wants their own copy of the job board (for example Toby). You end up with your own website, your own login passcode, and your own storage. Nothing from the original family site is shared: no logins, no saved marks, no passcodes, no API keys.

There are two parts:

1. **The website** (this repo, hosted free on GitHub Pages). It also fetches new jobs by itself every 6 hours.
2. **The Worker** (a tiny free Cloudflare service, code in `worker/worker.js`). It remembers which jobs you marked (Selected, Applied, Skip), hand-added postings, and it powers the optional AI cover letter.

The website works without the Worker for browsing, but marking jobs, adding postings and the login need it.

## Accounts you need (all free to start)

- GitHub: https://github.com
- Cloudflare: https://dash.cloudflare.com/sign-up
- Optional, for extra job sources: a JSearch key from RapidAPI (the free plan has a small monthly limit)
- Optional, for the "Write with AI" cover letter button: an Anthropic API key (this one costs a little money per letter)

Never paste any key or passcode into a file in the repo. Keys go only into GitHub "Secrets" or Cloudflare "Secrets", as described below.

## Part 1: the website

1. On the repo page, press **Fork** (top right) and make your own copy. Keep the name `finder01` or pick your own.
2. In your fork: **Settings > Pages > Build and deployment > Source: GitHub Actions**.
3. (Optional) **Settings > Secrets and variables > Actions > New repository secret**. Name: `JSEARCH_API_KEY`, value: your RapidAPI JSearch key. Without it, the site still fetches jobs from company career pages, just not from the wider JSearch search.
4. **Actions** tab > **Update jobs and deploy** > **Run workflow**. Wait about 2 minutes. Your site is then live at `https://<your-github-name>.github.io/<repo-name>/`.

## Part 2: the Worker on Cloudflare

1. In Cloudflare: **Workers & Pages > Create > Create Worker**. Name it, for example, `finder-marks`. Press **Deploy** (the sample code is fine for now).
2. Press **Edit code**. Delete everything and paste in the full contents of `worker/worker.js` from this repo. Press **Deploy**.
3. Create the storage: **Storage & Databases > KV > Create a namespace**. Name it `marks`.
4. Connect it: open your Worker > **Settings > Bindings > Add > KV namespace**. Variable name must be exactly `MARKS` (capital letters). Pick the `marks` namespace. Save.
5. Add the settings: Worker > **Settings > Variables and Secrets > Add**.

| Name | Type | What to put |
| --- | --- | --- |
| `USERS` | Secret | Logins as `Name:passcode`, separated by commas, for example `Toby:pick-a-long-passcode`. At least 8 characters per passcode. No commas or colons inside a passcode. Each person gets their own. |
| `ALLOWED_ORIGIN` | Text | Your site address with no path and no slash at the end, for example `https://yourname.github.io` |
| `ANTHROPIC_API_KEY` | Secret (optional) | Turns on the AI cover letter and the "Fill it in" box in Add posting. |
| `LETTER_MODEL` | Text (optional) | A model name. Leave it out to use the default in the code. |
| `PRIVATE_INFO` | Secret (optional) | Your email and phone for the Prepare application window, as JSON: `{"email":"you@example.com","phone":"+1 555 555 5555"}`. Only shown to someone logged in. |

Skip `GITHUB_TOKEN`, `GITHUB_REPO`, `RESEND_API_KEY` and `FEEDBACK_TO` unless you want the resume-upload and feedback-email features. They are optional and need their own setup.

6. Copy your Worker address from the Worker page. It looks like `https://finder-marks.<your-subdomain>.workers.dev`.
7. In your fork, edit `data/config.json` and replace the address:

```json
{
  "api": "https://finder-marks.<your-subdomain>.workers.dev"
}
```

8. Commit. The site rebuilds in about 2 minutes. Open it and log in with your passcode.

## Make it yours

These files are tuned for Benny (a UBC mechanical engineering co-op student). Change them for your own search:

- `data/profile.json`: your name, about text, skills, projects and cover letter style example. Benny's details are in there now, so replace all of them.
- `public/Resume_Minh_Le.pdf`: replace with your own resume (keep it only if you are happy for it to be public). The page links to this file name, so either keep the name or search `src/pages/index.astro` for `Resume_Minh` and update it.
- `data/watchlist.json`: the employers to watch. Entries with a `feed` are fetched automatically. Delete the ones you don't want and add your own. Supported feeds: Greenhouse, Lever, Workable, SmartRecruiters, Workday, Oracle Recruiting.
- `data/jsearch.json`: the search phrases used with JSearch. Replace them with job titles that fit you.
- `scripts/lib/classify.mjs`: the rules that decide what counts as a job to keep. Right now it keeps only titles with co-op, intern or student, and it checks start dates against May 2027. If you are looking for a full-time or new graduate role, this is the main thing to change (the `isEarlyCareer` rule and the start date check).
- `data/jobs.json`, `data/idmap.json`, `data/jobnums.json`: these are written by the fetch script. You can leave them. To start your job numbers fresh, set `data/jobnums.json` to `{"next": 1, "ids": {}}` and `data/idmap.json` to `{}`.
- `worker/worker.js`: the cover letter prompt near the top (`SYSTEM_PROMPT`) is written for Benny, and the resume-upload part checks for the names benny, dung and han. Update those to your own name if you use those features.

## Keeping things private

- The repo is public. Never commit passcodes, API keys, your email or phone number. Contact details belong in the `PRIVATE_INFO` secret, not in a file.
- Your marks and postings live in your own Cloudflare storage. Nobody else sees them unless you give them a passcode in `USERS`.
- To share the board with someone, add them to `USERS` with their own passcode. Don't share your Cloudflare login.
- If a passcode or key leaks, change it in Cloudflare (or GitHub Secrets) and the old one stops working immediately.

## If something doesn't work

- **Login says the passcode is wrong:** check `USERS` is spelled exactly like that and the passcode is at least 8 characters.
- **Browser console shows a CORS error:** `ALLOWED_ORIGIN` must match your site address exactly: `https://` plus your GitHub name plus `.github.io`, with no path and no slash at the end.
- **"Logins are not set up yet":** the `USERS` secret is missing.
- **Marks don't save:** check the KV binding is named exactly `MARKS`.
- **No new jobs appear:** open the Actions tab and look at the last "Update jobs and deploy" run for errors.
