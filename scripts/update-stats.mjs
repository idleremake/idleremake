#!/usr/bin/env node

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  buildStats,
  renderStatsSvg,
  sampleStats,
  splitYearWindows,
} from "./stats-lib.mjs";

const LOGIN = "idleremake";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const GRAPHQL_URL = "https://api.github.com/graphql";
const REST_URL = "https://api.github.com";

const PROFILE_QUERY = `
  query Profile($login: String!, $cursor: String) {
    user(login: $login) {
      createdAt
      followers { totalCount }
      repositories(
        first: 100
        after: $cursor
        ownerAffiliations: OWNER
        orderBy: { field: UPDATED_AT, direction: DESC }
      ) {
        totalCount
        pageInfo { hasNextPage endCursor }
        nodes {
          name
          isFork
          stargazerCount
          languages(first: 20, orderBy: { field: SIZE, direction: DESC }) {
            edges { size node { name color } }
          }
        }
      }
    }
  }
`;

const CONTRIBUTIONS_QUERY = `
  query Contributions($login: String!, $from: DateTime!, $to: DateTime!) {
    user(login: $login) {
      contributionsCollection(from: $from, to: $to) {
        contributionCalendar {
          totalContributions
          weeks { contributionDays { date contributionCount } }
        }
        totalCommitContributions
        totalIssueContributions
        totalPullRequestContributions
        totalPullRequestReviewContributions
        totalRepositoryContributions
        restrictedContributionsCount
      }
    }
  }
`;

function githubToken() {
  return process.env.GITHUB_TOKEN || process.env.GH_TOKEN || "";
}

function headers(extra = {}) {
  const token = githubToken();
  return {
    Accept: "application/vnd.github+json",
    "User-Agent": "idleremake-stats",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...extra,
  };
}

async function githubFetch(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: headers(options.headers),
  });
  if (!response.ok) {
    const body = await response.text();
    throw new Error(`GitHub request failed (${response.status}) ${url}: ${body.slice(0, 300)}`);
  }
  return response;
}

async function graphql(query, variables) {
  const response = await githubFetch(GRAPHQL_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query, variables }),
  });
  const payload = await response.json();
  if (payload.errors?.length) {
    throw new Error(payload.errors.map((error) => error.message).join("; "));
  }
  return payload.data;
}

async function fetchGraphqlProfile() {
  const repositories = [];
  let cursor = null;
  let createdAt = null;
  let followers = 0;

  do {
    const data = await graphql(PROFILE_QUERY, { login: LOGIN, cursor });
    const user = data?.user;
    if (!user) {
      throw new Error(`GitHub user ${LOGIN} was not found`);
    }
    createdAt = user.createdAt;
    followers = user.followers?.totalCount ?? 0;
    repositories.push(...(user.repositories?.nodes ?? []));
    cursor = user.repositories?.pageInfo?.hasNextPage ? user.repositories.pageInfo.endCursor : null;
  } while (cursor);

  return { createdAt, followers, repositories };
}

async function fetchGraphqlCollections(createdAt, now) {
  const windows = splitYearWindows(createdAt, now);
  const collections = [];
  for (const window of windows) {
    const data = await graphql(CONTRIBUTIONS_QUERY, {
      login: LOGIN,
      from: window.fromIso,
      to: window.toIso,
    });
    collections.push(data.user.contributionsCollection);
  }
  return collections;
}

async function fetchRestJson(url) {
  const response = await githubFetch(url);
  return response.json();
}

async function fetchRestProfile() {
  const user = await fetchRestJson(`${REST_URL}/users/${LOGIN}`);
  const repositories = [];
  for (let page = 1; page <= 10; page += 1) {
    const batch = await fetchRestJson(
      `${REST_URL}/users/${LOGIN}/repos?per_page=100&page=${page}&type=owner&sort=updated`,
    );
    if (!Array.isArray(batch) || batch.length === 0) break;
    repositories.push(...batch);
    if (batch.length < 100) break;
  }

  const detailed = [];
  for (const repo of repositories) {
    let languages = {};
    try {
      languages = await fetchRestJson(`${REST_URL}/repos/${LOGIN}/${repo.name}/languages`);
    } catch {
      languages = {};
    }
    detailed.push({
      name: repo.name,
      isFork: Boolean(repo.fork),
      stargazerCount: repo.stargazers_count ?? 0,
      languages,
    });
  }

  return {
    createdAt: user.created_at,
    followers: user.followers ?? 0,
    repositories: detailed,
  };
}

function parseContributionHtml(html) {
  const days = [];
  const cellPattern =
    /data-date="(\d{4}-\d{2}-\d{2})"[^>]*id="(contribution-day-component-[^"]+)"[\s\S]*?<tool-tip[^>]*for="\2"[^>]*>([^<]*)<\/tool-tip>/g;
  let match;
  while ((match = cellPattern.exec(html))) {
    const [, date, , tooltip] = match;
    const countMatch = tooltip.match(/^(\d+)\s+contribution/);
    days.push({
      date,
      contributionCount: countMatch ? Number(countMatch[1]) : 0,
    });
  }
  return days;
}

async function fetchHtmlCollections(createdAt, now) {
  const startYear = new Date(createdAt).getUTCFullYear();
  const endYear = now.getUTCFullYear();
  const collections = [];
  for (let year = startYear; year <= endYear; year += 1) {
    const from = year === startYear ? createdAt.slice(0, 10) : `${year}-01-01`;
    const to = year === endYear ? now.toISOString().slice(0, 10) : `${year}-12-31`;
    const url = `https://github.com/users/${LOGIN}/contributions?from=${from}&to=${to}`;
    const response = await fetch(url, { headers: { "User-Agent": "idleremake-stats" } });
    if (!response.ok) {
      throw new Error(`Contribution calendar request failed (${response.status}) for ${year}`);
    }
    const days = parseContributionHtml(await response.text());
    const total = days.reduce((sum, day) => sum + day.contributionCount, 0);
    collections.push({
      contributionCalendar: {
        totalContributions: total,
        weeks: [{ contributionDays: days }],
      },
      totalCommitContributions: 0,
      totalIssueContributions: 0,
      totalPullRequestContributions: 0,
      totalPullRequestReviewContributions: 0,
      restrictedContributionsCount: 0,
    });
  }
  return collections;
}

async function loadLiveStats(now = new Date()) {
  if (githubToken()) {
    try {
      const profile = await fetchGraphqlProfile();
      const collections = await fetchGraphqlCollections(profile.createdAt, now);
      return buildStats({
        login: LOGIN,
        createdAt: profile.createdAt,
        followers: profile.followers,
        collections,
        repositories: profile.repositories,
        now,
      });
    } catch (error) {
      console.warn(`GraphQL stats fetch failed, falling back to public REST data: ${error.message}`);
    }
  }

  const profile = await fetchRestProfile();
  let collections = [];
  try {
    collections = await fetchHtmlCollections(profile.createdAt, now);
  } catch (error) {
    console.warn(`Public contribution calendar fallback failed: ${error.message}`);
  }
  return buildStats({
    login: LOGIN,
    createdAt: profile.createdAt,
    followers: profile.followers,
    collections,
    repositories: profile.repositories,
    now,
  });
}

async function writeStats(stats) {
  await mkdir(path.join(ROOT, "assets"), { recursive: true });
  const darkPath = path.join(ROOT, "assets", "stats-dark.svg");
  const lightPath = path.join(ROOT, "assets", "stats-light.svg");
  await writeFile(darkPath, renderStatsSvg(stats, "dark"));
  await writeFile(lightPath, renderStatsSvg(stats, "light"));
  return { darkPath, lightPath };
}

export async function main(argv = process.argv.slice(2)) {
  const sample = argv.includes("--sample");
  const now = new Date();
  const stats = sample ? sampleStats(now) : await loadLiveStats(now);
  const written = await writeStats(stats);
  console.log(
    JSON.stringify(
      {
        mode: sample ? "sample" : "live",
        contributions: stats.contributions,
        commits: stats.commits,
        pullRequests: stats.pullRequests,
        issues: stats.issues,
        repos: stats.repos,
        stars: stats.stars,
        longestStreak: stats.longestStreak,
        currentStreak: stats.currentStreak,
        years: stats.years,
        languages: stats.languages,
        files: written,
      },
      null,
      2,
    ),
  );
}

const invokedDirectly =
  process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;

if (invokedDirectly) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
