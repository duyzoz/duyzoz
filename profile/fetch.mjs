// Fetch real GitHub data into profile/data/github.json.
// Uses GraphQL when GITHUB_TOKEN is set (contribution calendar included).
// Without a token it prints a message and exits 0, leaving existing data alone.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url)) + '/..';
const config = JSON.parse(await readFile(`${root}/profile/config.json`, 'utf8'));
const token = process.env.GITHUB_TOKEN;

if (!token) {
  console.log('No GITHUB_TOKEN set: skipping fetch, keeping existing profile/data/github.json (sample data will be labelled).');
  process.exit(0);
}

const query = `query($login:String!){
  user(login:$login){
    followers{ totalCount }
    repositories(first:100, ownerAffiliations:OWNER, privacy:PUBLIC){
      totalCount
      nodes{ name stargazerCount isFork languages(first:10){ edges{ size node{ name color } } } }
    }
    contributionsCollection{
      totalCommitContributions
      totalPullRequestContributions
      totalIssueContributions
      contributionCalendar{
        totalContributions
        weeks{ contributionDays{ date contributionCount } }
      }
    }
  }
}`;

const res = await fetch('https://api.github.com/graphql', {
  method: 'POST',
  headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'User-Agent': 'duyzoz-profile-cards' },
  body: JSON.stringify({ query, variables: { login: config.username } }),
});
if (!res.ok) throw new Error(`GitHub GraphQL ${res.status}: ${await res.text()}`);
const json = await res.json();
if (json.errors) throw new Error(JSON.stringify(json.errors));
const u = json.data.user;
const cc = u.contributionsCollection;

const languages = {};
let stars = 0;
for (const repo of u.repositories.nodes) {
  stars += repo.stargazerCount;
  if (repo.isFork) continue; // language mix from own work only
  for (const e of repo.languages.edges) {
    languages[e.node.name] = languages[e.node.name] || { size: 0, color: e.node.color };
    languages[e.node.name].size += e.size;
  }
}

const days = cc.contributionCalendar.weeks.flatMap(w => w.contributionDays);
let longest = 0, run = 0;
for (const d of days) { run = d.contributionCount > 0 ? run + 1 : 0; longest = Math.max(longest, run); }

const data = {
  fetchedAt: new Date().toISOString(),
  source: 'github-graphql',
  sample: false,
  stats: {
    commits: cc.totalCommitContributions,
    pullRequests: cc.totalPullRequestContributions,
    issues: cc.totalIssueContributions,
    stars,
    repos: u.repositories.totalCount,
    followers: u.followers.totalCount,
  },
  languages: Object.entries(languages)
    .map(([name, v]) => ({ name, size: v.size, color: v.color }))
    .sort((a, b) => b.size - a.size),
  calendar: {
    sample: false,
    total: cc.contributionCalendar.totalContributions,
    longestStreak: longest,
    weeks: cc.contributionCalendar.weeks.map(w => w.contributionDays.map(d => d.contributionCount)),
  },
};

await mkdir(`${root}/profile/data`, { recursive: true });
await writeFile(`${root}/profile/data/github.json`, JSON.stringify(data, null, 2));
console.log(`Wrote profile/data/github.json: ${data.stats.commits} commits, ${stars} stars, ${days.length} calendar days.`);
