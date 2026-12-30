#!/usr/bin/env node
// Refreshes the "Latest Activity" section of the profile README from
// the GitHub API. Runs daily via .github/workflows/update-profile.yml
// (and on demand). Zero dependencies; reads GITHUB_TOKEN or GH_TOKEN.
//
// Only the text between the LATEST-ACTIVITY markers is touched, so the
// hand-written rest of the README is never disturbed.

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const OWNER = process.env.OWNER || 'Harshit-3114';
const README_PATH = join(dirname(dirname(fileURLToPath(import.meta.url))), 'README.md');
const START = '<!-- LATEST-ACTIVITY:START -->';
const END = '<!-- LATEST-ACTIVITY:END -->';
const MAX_ITEMS = 6;

function trim(text, max) {
  const t = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max - 1);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > 40 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`;
}

function relativeTime(iso, now = new Date()) {
  const diffMs = now.getTime() - new Date(iso).getTime();
  const minutes = Math.floor(diffMs / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  const months = Math.floor(days / 30);
  return months < 12 ? `${months}mo ago` : `${Math.floor(months / 12)}y ago`;
}

async function fetchRepos() {
  const headers = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'profile-updater',
  };
  const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN || '';
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`https://api.github.com/users/${OWNER}/repos?per_page=100&type=owner&sort=pushed`, { headers });
  if (!res.ok) throw new Error(`GET repos -> ${res.status} ${(await res.text()).slice(0, 200)}`);
  return res.json();
}

const repos = await fetchRepos();
const now = new Date();
const active = repos
  .filter((r) => r.name !== OWNER && !r.archived)
  .sort((a, b) => new Date(b.pushed_at) - new Date(a.pushed_at));
const top = active.slice(0, MAX_ITEMS);

const lines = [
  `_Newest pushes across ${active.length} public repos · refreshed ${now.toISOString().slice(0, 10)} by automation._`,
  '',
  ...top.map((r) => {
    const stars = r.stargazers_count > 0 ? ` · ★ ${r.stargazers_count}` : '';
    return `- **[${r.name}](${r.html_url})** — ${trim(r.description, 110)} · updated ${relativeTime(r.pushed_at, now)}${stars}`;
  }),
];

const readme = readFileSync(README_PATH, 'utf8');
const startIdx = readme.indexOf(START);
const endIdx = readme.indexOf(END);
if (startIdx === -1 || endIdx === -1 || endIdx < startIdx) {
  console.error('LATEST-ACTIVITY markers not found in README.md — refusing to guess where the section goes.');
  process.exit(1);
}

const next = `${readme.slice(0, startIdx + START.length)}\n${lines.join('\n')}\n${readme.slice(endIdx)}`;
writeFileSync(README_PATH, next, 'utf8');
console.log(`updated Latest Activity with ${top.length} repos`);
