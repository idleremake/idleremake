const LOGIN = "idleremake";
const MS_PER_DAY = 24 * 60 * 60 * 1000;

export const THEMES = {
  dark: {
    name: "dark",
    canvas: "#0d1117",
    shadow: "#010409",
    window: "#0d1117",
    chrome: "#161b22",
    line: "#21262d",
    border: "#30363d",
    button: "#21262d",
    buttonText: "#e6edf3",
    urlBg: "#010409",
    title: "#8b949e",
    faint: "#6e7681",
    text: "#e6edf3",
    muted: "#8b949e",
    tabIdle: "#8b949e",
    tabActive: "#e6edf3",
    tabFill: "#0d1117",
    card: "#161b22",
    track: "#21262d",
    bar: "#3fb950",
    barSoft: "#238636",
    accent: "#58a6ff",
    onlineBg: "#12261a",
    online: "#3fb950",
  },
  light: {
    name: "light",
    canvas: "#ffffff",
    shadow: "#eaeef2",
    window: "#ffffff",
    chrome: "#f6f8fa",
    line: "#d8dee4",
    border: "#d0d7de",
    button: "#f6f8fa",
    buttonText: "#1f2328",
    urlBg: "#f6f8fa",
    title: "#656d76",
    faint: "#8c959f",
    text: "#1f2328",
    muted: "#656d76",
    tabIdle: "#656d76",
    tabActive: "#1f2328",
    tabFill: "#ffffff",
    card: "#f6f8fa",
    track: "#eaeef2",
    bar: "#1a7f37",
    barSoft: "#2da44e",
    accent: "#0969da",
    onlineBg: "#dafbe1",
    online: "#1a7f37",
  },
};

const LANGUAGE_COLORS = {
  JavaScript: "#f1e05a",
  TypeScript: "#3178c6",
  Python: "#3572A5",
  C: "#555555",
  "C++": "#f34b7d",
  Java: "#b07219",
  Rust: "#dea584",
  Go: "#00ADD8",
  HTML: "#e34c26",
  CSS: "#563d7c",
  Shell: "#89e051",
  Ruby: "#701516",
  PHP: "#4F5D95",
  Swift: "#F05138",
  Kotlin: "#A97BFF",
};

const SANS =
  "-apple-system,BlinkMacSystemFont,'Segoe UI','Noto Sans',Helvetica,Arial,sans-serif";
const MONO =
  "ui-monospace,SFMono-Regular,'SF Mono',Menlo,Consolas,'Liberation Mono',monospace";

export function parseUtcDate(value) {
  if (value instanceof Date) {
    return new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate()));
  }
  const text = String(value);
  const match = text.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) {
    throw new Error(`Invalid date: ${value}`);
  }
  return new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
}

export function formatUtcDate(date) {
  return parseUtcDate(date).toISOString().slice(0, 10);
}

export function addUtcDays(date, days) {
  return new Date(parseUtcDate(date).getTime() + days * MS_PER_DAY);
}

export function addUtcYears(date, years) {
  const start = parseUtcDate(date);
  return new Date(Date.UTC(start.getUTCFullYear() + years, start.getUTCMonth(), start.getUTCDate()));
}

export function toIsoStart(date) {
  return `${formatUtcDate(date)}T00:00:00Z`;
}

export function toIsoEnd(date) {
  return `${formatUtcDate(date)}T23:59:59Z`;
}

export function splitYearWindows(createdAt, now = new Date()) {
  const start = parseUtcDate(createdAt);
  const end = parseUtcDate(now);
  if (end < start) {
    throw new Error("End date is before account creation");
  }

  const windows = [];
  let cursor = start;
  while (cursor <= end) {
    const anniversary = addUtcYears(cursor, 1);
    const windowEnd = new Date(Math.min(end.getTime(), anniversary.getTime() - MS_PER_DAY));
    windows.push({
      from: formatUtcDate(cursor),
      to: formatUtcDate(windowEnd),
      fromIso: toIsoStart(cursor),
      toIso: toIsoEnd(windowEnd),
    });
    cursor = addUtcDays(windowEnd, 1);
  }
  return windows;
}

export function stitchContributionDays(collections) {
  const days = new Map();
  for (const collection of collections) {
    const weeks = collection?.contributionCalendar?.weeks ?? collection?.weeks ?? [];
    for (const week of weeks) {
      for (const day of week.contributionDays ?? []) {
        const date = formatUtcDate(day.date);
        const count = Number(day.contributionCount) || 0;
        days.set(date, Math.max(days.get(date) ?? 0, count));
      }
    }
    for (const day of collection?.days ?? []) {
      const date = formatUtcDate(day.date);
      const count = Number(day.contributionCount ?? day.count) || 0;
      days.set(date, Math.max(days.get(date) ?? 0, count));
    }
  }
  return [...days.entries()]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([date, contributionCount]) => ({ date, contributionCount }));
}

export function computeStreaks(days, today = new Date()) {
  const counts = new Map(
    days.map((day) => [formatUtcDate(day.date), Number(day.contributionCount) || 0]),
  );
  const ordered = [...counts.keys()].sort();

  let longest = 0;
  let run = 0;
  let previous = null;
  for (const date of ordered) {
    if ((counts.get(date) || 0) > 0) {
      if (previous && formatUtcDate(addUtcDays(previous, 1)) === date) {
        run += 1;
      } else {
        run = 1;
      }
      longest = Math.max(longest, run);
      previous = date;
    } else {
      run = 0;
      previous = date;
    }
  }

  const todayKey = formatUtcDate(today);
  let cursor = parseUtcDate(today);
  if ((counts.get(todayKey) || 0) === 0) {
    cursor = addUtcDays(cursor, -1);
  }
  let current = 0;
  while ((counts.get(formatUtcDate(cursor)) || 0) > 0) {
    current += 1;
    cursor = addUtcDays(cursor, -1);
  }

  return { longest, current };
}

export function yearContributionTotals(days, createdAt, now = new Date()) {
  const startYear = parseUtcDate(createdAt).getUTCFullYear();
  const endYear = parseUtcDate(now).getUTCFullYear();
  const totals = [];
  for (let year = startYear; year <= endYear; year += 1) {
    totals.push({ year, contributions: 0 });
  }
  const byYear = new Map(totals.map((row) => [row.year, row]));
  for (const day of days) {
    const year = parseUtcDate(day.date).getUTCFullYear();
    const row = byYear.get(year);
    if (row) {
      row.contributions += Number(day.contributionCount) || 0;
    }
  }
  return totals;
}

export function aggregateLanguages(repositories, limit = 5) {
  const bytes = new Map();
  const colors = new Map();
  for (const repo of repositories ?? []) {
    if (repo?.isFork || repo?.fork) continue;
    const edges = repo?.languages?.edges;
    if (Array.isArray(edges)) {
      for (const edge of edges) {
        const name = edge?.node?.name;
        const size = Number(edge?.size) || 0;
        if (!name || size <= 0) continue;
        bytes.set(name, (bytes.get(name) || 0) + size);
        if (edge.node.color) colors.set(name, edge.node.color);
      }
      continue;
    }
    const languageMap = repo?.languages;
    if (languageMap && typeof languageMap === "object" && !Array.isArray(languageMap)) {
      for (const [name, size] of Object.entries(languageMap)) {
        const amount = Number(size) || 0;
        if (!name || amount <= 0) continue;
        bytes.set(name, (bytes.get(name) || 0) + amount);
      }
    }
  }

  const totalBytes = [...bytes.values()].reduce((sum, value) => sum + value, 0);
  const ranked = [...bytes.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([name, size]) => ({
      name,
      bytes: size,
      percent: totalBytes === 0 ? 0 : (size / totalBytes) * 100,
      color: colors.get(name) || LANGUAGE_COLORS[name] || "#8b949e",
    }));

  return { totalBytes, languages: ranked };
}

export function aggregateRepoStats(repositories) {
  const owned = (repositories ?? []).filter((repo) => !(repo?.isFork || repo?.fork));
  return {
    repos: owned.length,
    stars: owned.reduce((sum, repo) => sum + (Number(repo.stargazerCount ?? repo.stargazers_count) || 0), 0),
  };
}

export function aggregateContributionTotals(collections) {
  const totals = {
    contributions: 0,
    commits: 0,
    pullRequests: 0,
    issues: 0,
    reviews: 0,
    restricted: 0,
  };
  for (const collection of collections) {
    const calendarTotal = Number(collection?.contributionCalendar?.totalContributions) || 0;
    const restricted = Number(collection?.restrictedContributionsCount) || 0;
    totals.contributions += calendarTotal > 0 ? calendarTotal : restricted;
    totals.commits += Number(collection?.totalCommitContributions) || 0;
    totals.pullRequests += Number(collection?.totalPullRequestContributions) || 0;
    totals.issues += Number(collection?.totalIssueContributions) || 0;
    totals.reviews += Number(collection?.totalPullRequestReviewContributions) || 0;
    totals.restricted += restricted;
  }
  return totals;
}

export function buildStats({
  login = LOGIN,
  createdAt,
  followers = 0,
  collections = [],
  repositories = [],
  days,
  now = new Date(),
} = {}) {
  const stitched = days ?? stitchContributionDays(collections);
  const contributionTotals = aggregateContributionTotals(collections);
  const calendarSum = stitched.reduce((sum, day) => sum + day.contributionCount, 0);
  const repoStats = aggregateRepoStats(repositories);
  const languageStats = aggregateLanguages(repositories);
  const streaks = computeStreaks(stitched, now);
  const years = yearContributionTotals(stitched, createdAt, now);

  return {
    login,
    createdAt: formatUtcDate(createdAt),
    createdYear: parseUtcDate(createdAt).getUTCFullYear(),
    updatedAt: formatUtcDate(now),
    followers: Number(followers) || 0,
    contributions: Math.max(contributionTotals.contributions, calendarSum),
    commits: contributionTotals.commits,
    pullRequests: contributionTotals.pullRequests,
    issues: contributionTotals.issues,
    reviews: contributionTotals.reviews,
    restricted: contributionTotals.restricted,
    repos: repoStats.repos,
    stars: repoStats.stars,
    longestStreak: streaks.longest,
    currentStreak: streaks.current,
    years,
    languages: languageStats.languages,
    languageBytes: languageStats.totalBytes,
    days: stitched,
  };
}

export function sampleCollections() {
  return [
    {
      contributionCalendar: {
        totalContributions: 3,
        weeks: [
          {
            contributionDays: [
              { date: "2023-06-09", contributionCount: 1 },
              { date: "2023-06-10", contributionCount: 0 },
              { date: "2023-12-31", contributionCount: 2 },
            ],
          },
        ],
      },
      totalCommitContributions: 1,
      totalPullRequestContributions: 0,
      totalIssueContributions: 0,
      totalPullRequestReviewContributions: 0,
      restrictedContributionsCount: 0,
    },
    {
      contributionCalendar: {
        totalContributions: 4,
        weeks: [
          {
            contributionDays: [
              { date: "2024-01-01", contributionCount: 1 },
              { date: "2024-06-01", contributionCount: 3 },
            ],
          },
        ],
      },
      totalCommitContributions: 2,
      totalPullRequestContributions: 1,
      totalIssueContributions: 1,
      totalPullRequestReviewContributions: 0,
      restrictedContributionsCount: 1,
    },
    {
      contributionCalendar: {
        totalContributions: 8,
        weeks: [
          {
            contributionDays: [
              { date: "2025-03-14", contributionCount: 2 },
              { date: "2025-12-30", contributionCount: 1 },
              { date: "2025-12-31", contributionCount: 5 },
            ],
          },
        ],
      },
      totalCommitContributions: 4,
      totalPullRequestContributions: 2,
      totalIssueContributions: 0,
      totalPullRequestReviewContributions: 0,
      restrictedContributionsCount: 2,
    },
    {
      contributionCalendar: {
        totalContributions: 9,
        weeks: [
          {
            contributionDays: [
              { date: "2026-01-01", contributionCount: 4 },
              { date: "2026-12-25", contributionCount: 1 },
              { date: "2026-12-26", contributionCount: 2 },
              { date: "2026-12-27", contributionCount: 2 },
            ],
          },
        ],
      },
      totalCommitContributions: 6,
      totalPullRequestContributions: 3,
      totalIssueContributions: 1,
      totalPullRequestReviewContributions: 0,
      restrictedContributionsCount: 3,
    },
  ];
}

export function sampleRepositories() {
  return [
    {
      name: "Alice",
      isFork: false,
      stargazerCount: 2,
      languages: {
        edges: [{ size: 174158, node: { name: "JavaScript", color: "#f1e05a" } }],
      },
    },
    {
      name: "mcp-probe",
      isFork: false,
      stargazerCount: 1,
      languages: {
        edges: [
          { size: 112738, node: { name: "TypeScript", color: "#3178c6" } },
          { size: 21694, node: { name: "JavaScript", color: "#f1e05a" } },
        ],
      },
    },
    {
      name: "forked-lib",
      isFork: true,
      stargazerCount: 99,
      languages: {
        edges: [{ size: 999999, node: { name: "Python", color: "#3572A5" } }],
      },
    },
  ];
}

export function sampleStats(now = new Date("2026-12-27T12:00:00Z")) {
  return buildStats({
    login: LOGIN,
    createdAt: "2023-06-09T13:06:06Z",
    followers: 3,
    collections: sampleCollections(),
    repositories: sampleRepositories(),
    now,
  });
}

function escapeXml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

function formatNumber(value) {
  return Number(value || 0).toLocaleString("en-US");
}

function formatPercent(value) {
  return `${value.toFixed(1)}%`;
}

function metricCard(theme, x, y, width, label, value, hint) {
  return `
    <rect x="${x}" y="${y}" width="${width}" height="92" rx="10" fill="${theme.card}" stroke="${theme.border}" stroke-width="1"/>
    <text x="${x + 16}" y="${y + 26}" font-family="${SANS}" font-size="12.5" fill="${theme.muted}">${escapeXml(label)}</text>
    <text x="${x + 16}" y="${y + 60}" font-family="${SANS}" font-size="28" font-weight="600" fill="${theme.text}">${escapeXml(value)}</text>
    <text x="${x + 16}" y="${y + 80}" font-family="${MONO}" font-size="11" fill="${theme.faint}">${escapeXml(hint)}</text>`;
}

function yearBars(theme, years, x, y, width) {
  const max = Math.max(1, ...years.map((row) => row.contributions));
  const rowHeight = 28;
  const labelWidth = 52;
  const countWidth = 64;
  const barWidth = width - labelWidth - countWidth - 16;
  return years
    .map((row, index) => {
      const rowY = y + index * rowHeight;
      const filled = Math.max(row.contributions > 0 ? 6 : 0, (row.contributions / max) * barWidth);
      return `
    <text x="${x}" y="${rowY + 16}" font-family="${MONO}" font-size="13" fill="${theme.muted}">${row.year}</text>
    <rect x="${x + labelWidth}" y="${rowY + 6}" width="${barWidth}" height="12" rx="6" fill="${theme.track}"/>
    <rect x="${x + labelWidth}" y="${rowY + 6}" width="${filled.toFixed(1)}" height="12" rx="6" fill="${theme.bar}"/>
    <text x="${x + width}" y="${rowY + 16}" text-anchor="end" font-family="${MONO}" font-size="13" fill="${theme.text}">${formatNumber(row.contributions)}</text>`;
    })
    .join("");
}

function languageBar(theme, languages, x, y, width) {
  if (!languages.length) {
    return `
    <rect x="${x}" y="${y}" width="${width}" height="14" rx="7" fill="${theme.track}"/>
    <text x="${x}" y="${y + 36}" font-family="${SANS}" font-size="13" fill="${theme.muted}">No language bytes yet</text>`;
  }

  let cursor = x;
  const segments = languages
    .map((language, index) => {
      const remaining = x + width - cursor;
      const raw = (language.percent / 100) * width;
      const segmentWidth = index === languages.length - 1 ? remaining : Math.max(raw, 0);
      const rect = `<rect x="${cursor.toFixed(1)}" y="${y}" width="${Math.max(segmentWidth, 0).toFixed(1)}" height="14" fill="${language.color}"/>`;
      cursor += segmentWidth;
      return rect;
    })
    .join("");

  const legend = languages
    .map((language, index) => {
      const itemY = y + 40 + index * 24;
      return `
    <circle cx="${x + 6}" cy="${itemY - 4}" r="5" fill="${language.color}"/>
    <text x="${x + 18}" y="${itemY}" font-family="${SANS}" font-size="13" fill="${theme.text}">${escapeXml(language.name)}</text>
    <text x="${x + width}" y="${itemY}" text-anchor="end" font-family="${MONO}" font-size="12" fill="${theme.muted}">${formatPercent(language.percent)}</text>`;
    })
    .join("");

  return `
    <rect x="${x}" y="${y}" width="${width}" height="14" rx="7" fill="${theme.track}"/>
    <g clip-path="url(#langbar-${theme.name})">${segments}</g>
    ${legend}`;
}

export function renderStatsSvg(stats, themeName = "dark") {
  const theme = THEMES[themeName];
  if (!theme) {
    throw new Error(`Unknown theme: ${themeName}`);
  }

  const width = 1280;
  const height = 500;
  const windowX = 20;
  const windowY = 16;
  const windowW = 1240;
  const windowH = 468;
  const years = stats.years?.length ? stats.years : [{ year: stats.createdYear, contributions: 0 }];
  const yearBlockHeight = Math.max(years.length, 1) * 28;
  const prsAndIssues = (stats.pullRequests || 0) + (stats.issues || 0);

  const cards = [
    ["All-Time Contributions", formatNumber(stats.contributions), "including private activity"],
    ["Commits", formatNumber(stats.commits), "all-time commit contributions"],
    ["PRs & Issues", formatNumber(prsAndIssues), `${formatNumber(stats.pullRequests)} PRs · ${formatNumber(stats.issues)} issues`],
    ["Longest Streak", `${formatNumber(stats.longestStreak)}d`, `current streak ${formatNumber(stats.currentStreak)}d`],
    ["Active Since", String(stats.createdYear), stats.createdAt],
  ];

  const cardGap = 12;
  const cardX = 56;
  const cardWidth = (1180 - cardGap * 4) / 5;
  const cardMarkup = cards
    .map((card, index) =>
      metricCard(theme, cardX + index * (cardWidth + cardGap), 168, cardWidth, card[0], card[1], card[2]),
    )
    .join("");

  const yearY = 292;
  const languageY = yearY + 28 + yearBlockHeight + 18;

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-labelledby="title desc">
  <title id="title">${escapeXml(stats.login)} all-time GitHub stats</title>
  <desc id="desc">All-time GitHub stats for ${escapeXml(stats.login)} since ${escapeXml(stats.createdAt)}: ${formatNumber(stats.contributions)} contributions, ${formatNumber(stats.commits)} commits, ${formatNumber(stats.longestStreak)} day longest streak, and yearly history from ${stats.createdYear}.</desc>
  <defs>
    <clipPath id="window">
      <rect x="${windowX}" y="${windowY}" width="${windowW}" height="${windowH}" rx="14"/>
    </clipPath>
    <clipPath id="langbar-${theme.name}">
      <rect x="800" y="310" width="436" height="14" rx="7"/>
    </clipPath>
  </defs>

  <rect width="${width}" height="${height}" fill="${theme.canvas}"/>
  <rect x="${windowX}" y="${windowY + 3}" width="${windowW}" height="${windowH}" rx="14" fill="${theme.shadow}" opacity="0.45"/>

  <g clip-path="url(#window)">
    <rect x="${windowX}" y="${windowY}" width="${windowW}" height="${windowH}" fill="${theme.window}"/>
    <rect x="${windowX}" y="${windowY}" width="${windowW}" height="36" fill="${theme.chrome}"/>
    <rect x="${windowX}" y="52" width="${windowW}" height="44" fill="${theme.window}"/>
    <rect x="${windowX}" y="96" width="${windowW}" height="36" fill="${theme.chrome}"/>
    <rect x="${windowX}" y="132" width="${windowW}" height="320" fill="${theme.window}"/>
    <rect x="${windowX}" y="452" width="${windowW}" height="32" fill="${theme.chrome}"/>

    <line x1="${windowX}" y1="52" x2="1260" y2="52" stroke="${theme.line}" stroke-width="1"/>
    <line x1="${windowX}" y1="96" x2="1260" y2="96" stroke="${theme.line}" stroke-width="1"/>
    <line x1="${windowX}" y1="132" x2="40" y2="132" stroke="${theme.line}" stroke-width="1"/>
    <line x1="236" y1="132" x2="1260" y2="132" stroke="${theme.line}" stroke-width="1"/>
    <line x1="${windowX}" y1="452" x2="1260" y2="452" stroke="${theme.line}" stroke-width="1"/>

    <circle cx="44" cy="34" r="5.5" fill="#ff5f57"/>
    <circle cx="64" cy="34" r="5.5" fill="#febc2e"/>
    <circle cx="84" cy="34" r="5.5" fill="#28c840"/>
    <text x="640" y="39" text-anchor="middle" font-family="${SANS}" font-size="12.5" font-weight="600" fill="${theme.title}">${escapeXml(stats.login)}</text>
    <text x="1236" y="39" text-anchor="end" font-family="${MONO}" font-size="11" fill="${theme.faint}">stats</text>

    <rect x="40" y="62" width="28" height="24" rx="5" fill="${theme.button}" stroke="${theme.border}" stroke-width="1"/>
    <text x="54.0" y="78.5" text-anchor="middle" font-family="${MONO}" font-size="12" fill="${theme.buttonText}">&lt;</text>
    <rect x="74" y="62" width="28" height="24" rx="5" fill="${theme.button}" stroke="${theme.border}" stroke-width="1"/>
    <text x="88.0" y="78.5" text-anchor="middle" font-family="${MONO}" font-size="12" fill="${theme.buttonText}">&gt;</text>
    <rect x="110" y="62" width="70" height="24" rx="5" fill="${theme.button}" stroke="${theme.border}" stroke-width="1"/>
    <text x="145.0" y="78.5" text-anchor="middle" font-family="${MONO}" font-size="11" fill="${theme.buttonText}">Reload</text>
    <rect x="1184" y="62" width="60" height="24" rx="5" fill="${theme.button}" stroke="${theme.border}" stroke-width="1"/>
    <text x="1214.0" y="78.5" text-anchor="middle" font-family="${MONO}" font-size="10" fill="${theme.buttonText}">Bookmark</text>

    <rect x="192" y="61" width="980" height="26" rx="13" fill="${theme.urlBg}" stroke="${theme.border}" stroke-width="1"/>
    <rect x="208" y="71.5" width="9" height="7" rx="1.2" fill="none" stroke="${theme.faint}" stroke-width="1.2"/>
    <path d="M210.2 71.5 v-2.3 a2.3 2.3 0 0 1 4.6 0 v2.3" fill="none" stroke="${theme.faint}" stroke-width="1.2"/>
    <text x="226" y="78.5" font-family="${MONO}" font-size="12.5" fill="${theme.text}">https://github.com/${escapeXml(stats.login)}</text>

    <text x="56" y="119" font-family="${SANS}" font-size="12.5" fill="${theme.tabIdle}">Home</text>
    <text x="112" y="119" font-family="${SANS}" font-size="12.5" fill="${theme.tabIdle}">Projects</text>
    <path d="M176 133 V104 Q176 100 180 100 H232 Q236 100 236 104 V133" fill="${theme.tabFill}" stroke="${theme.border}" stroke-width="1"/>
    <rect x="177" y="131" width="58" height="4" fill="${theme.tabFill}"/>
    <text x="206" y="119" text-anchor="middle" font-family="${SANS}" font-size="12.5" font-weight="600" fill="${theme.tabActive}">Stats</text>
    <text x="252" y="119" font-family="${SANS}" font-size="12.5" fill="${theme.tabIdle}">Stack</text>
    <text x="308" y="119" font-family="${SANS}" font-size="12.5" fill="${theme.tabIdle}">Connect</text>
    <text x="1236" y="119" text-anchor="end" font-family="${MONO}" font-size="11" fill="${theme.faint}">github.com/${escapeXml(stats.login)}</text>

    <text x="56" y="156" font-family="${SANS}" font-size="20" font-weight="600" fill="${theme.text}">All-time GitHub stats</text>
    <text x="1236" y="156" text-anchor="end" font-family="${MONO}" font-size="12" fill="${theme.faint}">since ${escapeXml(stats.createdAt)}</text>
    ${cardMarkup}

    <text x="56" y="${yearY}" font-family="${SANS}" font-size="13" font-weight="600" fill="${theme.text}">Year-by-year contributions</text>
    ${yearBars(theme, years, 56, yearY + 12, 700)}

    <text x="800" y="${yearY}" font-family="${SANS}" font-size="13" font-weight="600" fill="${theme.text}">Top languages</text>
    ${languageBar(theme, stats.languages ?? [], 800, yearY + 18, 436)}

    <text x="56" y="473" font-family="${MONO}" font-size="12" fill="${theme.faint}">${formatNumber(stats.repos)} repos · ${formatNumber(stats.stars)} stars · ${formatNumber(stats.followers)} followers</text>
    <text x="1236" y="473" text-anchor="end" font-family="${MONO}" font-size="12" fill="${theme.faint}">updated ${escapeXml(stats.updatedAt)}</text>
  </g>

  <rect x="${windowX}" y="${windowY}" width="${windowW}" height="${windowH}" rx="14" fill="none" stroke="${theme.border}" stroke-width="1"/>
</svg>
`;
}

export function isValidSvgXml(svg) {
  if (typeof svg !== "string" || !svg.includes("<svg") || !svg.includes("</svg>")) {
    return false;
  }
  const stripped = svg
    .replace(/<\?xml[\s\S]*?\?>/, "")
    .replace(/<!--[\s\S]*?-->/g, "");
  const tagPattern = /<\/?([A-Za-z][\w:.-]*)\b[^>]*\/?>/g;
  const stack = [];
  let match;
  while ((match = tagPattern.exec(stripped))) {
    const [full, name] = match;
    if (full.startsWith("</")) {
      if (stack.pop() !== name) return false;
    } else if (!full.endsWith("/>")) {
      stack.push(name);
    }
  }
  return stack.length === 0;
}
