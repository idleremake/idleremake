import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  aggregateLanguages,
  buildStats,
  computeStreaks,
  isValidSvgXml,
  renderStatsSvg,
  sampleCollections,
  sampleRepositories,
  sampleStats,
  splitYearWindows,
  stitchContributionDays,
  yearContributionTotals,
} from "../scripts/stats-lib.mjs";

describe("multi-year window splitting", () => {
  it("covers account creation through today in windows of at most one year", () => {
    const windows = splitYearWindows("2023-06-09T13:06:06Z", "2026-12-27T08:00:00Z");
    assert.equal(windows[0].from, "2023-06-09");
    assert.equal(windows.at(-1).to, "2026-12-27");
    assert.ok(windows.length >= 4);

    for (const window of windows) {
      const from = Date.parse(`${window.from}T00:00:00Z`);
      const to = Date.parse(`${window.to}T00:00:00Z`);
      const days = (to - from) / 86_400_000 + 1;
      assert.ok(days <= 366, `${window.from}..${window.to} spans ${days} days`);
    }

    for (let i = 1; i < windows.length; i += 1) {
      const previousEnd = Date.parse(`${windows[i - 1].to}T00:00:00Z`);
      const nextStart = Date.parse(`${windows[i].from}T00:00:00Z`);
      assert.equal(nextStart - previousEnd, 86_400_000);
    }
  });
});

describe("calendar stitching and streaks", () => {
  it("stitches multi-year contribution days without dropping ancient history", () => {
    const days = stitchContributionDays(sampleCollections());
    assert.equal(days[0].date, "2023-06-09");
    assert.equal(days.at(-1).date, "2026-12-27");
    assert.equal(
      days.reduce((sum, day) => sum + day.contributionCount, 0),
      24,
    );
  });

  it("computes longest and current streaks across year boundaries", () => {
    const days = [
      { date: "2023-12-30", contributionCount: 1 },
      { date: "2023-12-31", contributionCount: 2 },
      { date: "2024-01-01", contributionCount: 1 },
      { date: "2024-01-02", contributionCount: 0 },
      { date: "2026-12-25", contributionCount: 1 },
      { date: "2026-12-26", contributionCount: 4 },
      { date: "2026-12-27", contributionCount: 2 },
    ];
    const streaks = computeStreaks(days, "2026-12-27");
    assert.equal(streaks.longest, 3);
    assert.equal(streaks.current, 3);
  });

  it("keeps the current streak alive when today is still empty", () => {
    const days = [
      { date: "2026-12-25", contributionCount: 1 },
      { date: "2026-12-26", contributionCount: 1 },
      { date: "2026-12-27", contributionCount: 0 },
    ];
    const streaks = computeStreaks(days, "2026-12-27");
    assert.equal(streaks.current, 2);
    assert.equal(streaks.longest, 2);
  });

  it("builds year-by-year totals from 2023 through the current year", () => {
    const years = yearContributionTotals(
      stitchContributionDays(sampleCollections()),
      "2023-06-09",
      "2026-12-27",
    );
    assert.deepEqual(
      years.map((row) => row.year),
      [2023, 2024, 2025, 2026],
    );
    assert.deepEqual(
      years.map((row) => row.contributions),
      [3, 4, 8, 9],
    );
  });
});

describe("language aggregation", () => {
  it("sums bytes across owned non-fork repositories", () => {
    const { languages, totalBytes } = aggregateLanguages(sampleRepositories());
    assert.equal(totalBytes, 174158 + 112738 + 21694);
    assert.equal(languages[0].name, "JavaScript");
    assert.equal(languages[0].bytes, 174158 + 21694);
    assert.equal(languages[1].name, "TypeScript");
    assert.ok(Math.abs(languages[0].percent + languages[1].percent - 100) < 0.001);
    assert.equal(
      languages.some((language) => language.name === "Python"),
      false,
    );
  });
});

describe("SVG rendering", () => {
  it("renders valid light and dark SVG cards with all-time history", () => {
    const stats = sampleStats(new Date("2026-12-27T12:00:00Z"));
    const dark = renderStatsSvg(stats, "dark");
    const light = renderStatsSvg(stats, "light");

    for (const svg of [dark, light]) {
      assert.equal(isValidSvgXml(svg), true);
      assert.match(svg, /<svg[\s\S]*<\/svg>/);
      assert.match(svg, /All-time GitHub stats/);
      assert.match(svg, /2023/);
      assert.match(svg, /2024/);
      assert.match(svg, /2025/);
      assert.match(svg, /2026/);
      assert.match(svg, /JavaScript/);
      assert.match(svg, /TypeScript/);
      assert.match(svg, /#0d1117|#ffffff/);
    }

    assert.match(dark, /#0d1117/);
    assert.match(light, /#ffffff/);
    assert.equal(stats.contributions, 24);
    assert.equal(stats.repos, 2);
    assert.equal(stats.stars, 3);
  });

  it("aggregates all-time contribution totals from every yearly collection", () => {
    const stats = buildStats({
      createdAt: "2023-06-09",
      collections: sampleCollections(),
      repositories: sampleRepositories(),
      now: new Date("2026-12-27T00:00:00Z"),
    });
    assert.equal(stats.commits, 13);
    assert.equal(stats.pullRequests, 6);
    assert.equal(stats.issues, 2);
    assert.equal(stats.restricted, 6);
    assert.equal(stats.createdYear, 2023);
  });
});
