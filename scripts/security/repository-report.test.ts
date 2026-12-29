import assert from "node:assert/strict";
import test from "node:test";
import { createRepositoryReport } from "./repository-report";

function vulnerableReport() {
  return {
    results: [
      {
        packages: [
          {
            package: { name: "example", version: "1.0.0" },
            vulnerabilities: [
              {
                id: "GHSA-test-test-test",
                summary: "Example vulnerability",
                database_specific: { severity: "HIGH" },
                affected: [
                  {
                    package: { name: "example" },
                    ranges: [
                      {
                        type: "SEMVER",
                        events: [{ introduced: "0" }, { fixed: "1.0.1" }],
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      },
    ],
  };
}

test("clean scans and omitted empty OSV results are accepted", () => {
  for (const raw of [{ results: [] }, {}]) {
    assert.equal(createRepositoryReport(raw, 0, "v22.23.4").status, "clean");
  }
});

test("findings use the deployed-app normalization, deduplicate, and retain the full raw report", () => {
  const raw = vulnerableReport();
  raw.results[0].packages.push(raw.results[0].packages[0]);
  const report = createRepositoryReport(raw, 1, "v22.23.4");
  assert.equal(report.status, "findings");
  assert.equal(report.counts.high, 1);
  assert.equal(report.findings.length, 1);
  assert.equal(report.findings[0].fixedVersion, "1.0.1");
  assert.equal(report.rawReport, raw);
});

test("local Node policy findings fail an otherwise clean scan", () => {
  const report = createRepositoryReport({}, 0, "v22.23.3");
  assert.equal(report.status, "findings");
  assert.equal(report.runtime.minimumVersion, "22.23.4");
});

test("scanner failures and malformed results cannot be reported clean", () => {
  for (const [raw, exit] of [
    [{}, 2],
    [null, 0],
    [{ results: "invalid" }, 0],
    [{ results: [{ packages: [{}] }] }, 0],
    [{}, 1],
    [{ results: [] }, 1],
  ] as const) {
    assert.throws(() => createRepositoryReport(raw, exit, "v22.23.4"));
  }
});

test("the local report does not truncate findings at the deployment UI limit", () => {
  const raw = vulnerableReport();
  const entry = raw.results[0].packages[0];
  raw.results[0].packages = Array.from({ length: 105 }, (_, index) => ({
    ...entry,
    package: { ...entry.package, name: `example-${index}` },
  }));
  const report = createRepositoryReport(raw, 1, "v22.23.4");
  assert.equal(report.findings.length, 105);
  assert.equal(report.counts.high, 105);
});
