import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createRepositoryReport } from "./repository-report";

const root = fileURLToPath(new URL("../../", import.meta.url));
const output = join(root, "output", "security", "repository-scan.json");

async function main() {
  if (process.argv.slice(2).some((arg) => arg !== "--help"))
    throw new Error("Unknown argument. Use pnpm security:scan --help.");
  if (process.argv.includes("--help")) {
    console.log(
      "Usage: pnpm security:scan\nRequires OSV-Scanner v2 on PATH and internet access.\nQueries live OSV dependency advisories on every run; no offline fallback.\nScans pnpm-lock.yaml, packages/python-sdk/poetry.lock and the local Node security policy.\nReport: output/security/repository-scan.json\nExit codes: 0 clean, 1 findings, 2 incomplete/error.",
    );
    return;
  }
  // Clear a previous success before starting, so a failed run cannot leave a stale clean report.
  await mkdir(join(root, "output", "security"), { recursive: true });
  await writeFile(
    output,
    JSON.stringify(
      { status: "incomplete", startedAt: new Date().toISOString() },
      null,
      2,
    ) + "\n",
  );
  const version = spawnSync("osv-scanner", ["--version"], {
    cwd: root,
    encoding: "utf8",
    timeout: 10_000,
    windowsHide: true,
  });
  if (version.error || version.status !== 0) {
    throw new Error(
      "OSV-Scanner is unavailable. Install OSV-Scanner v2 and ensure osv-scanner is on PATH: https://google.github.io/osv-scanner/installation/",
    );
  }
  if (!/osv-scanner version: 2\./.test(version.stdout))
    throw new Error("This command requires OSV-Scanner v2.");
  console.log(
    "Scanning repository dependencies with " + version.stdout.split(/\r?\n/)[0],
  );
  console.log(
    "Querying live OSV advisories (online mode; no offline database fallback).",
  );
  const temporary = await mkdtemp(join(tmpdir(), "noyra-security-"));
  try {
    const rawPath = join(temporary, "osv.json");
    const result = spawnSync(
      "osv-scanner",
      [
        "scan",
        "source",
        "--lockfile",
        "pnpm-lock.yaml",
        "--lockfile",
        "packages/python-sdk/poetry.lock",
        "--config",
        "scripts/security/osv-scanner.toml",
        "--offline=false",
        "--offline-vulnerabilities=false",
        "--no-call-analysis=go",
        "--format",
        "json",
        "--output-file",
        rawPath,
      ],
      {
        cwd: root,
        encoding: "utf8",
        timeout: 180_000,
        windowsHide: true,
        maxBuffer: 16 * 1024 * 1024,
      },
    );
    if (result.stderr) process.stderr.write(result.stderr);
    if (result.error)
      throw new Error(
        `OSV-Scanner could not complete: ${result.error.message}`,
      );
    if (result.status !== 0 && result.status !== 1)
      throw new Error(
        `OSV-Scanner failed (exit ${result.status ?? result.signal}).`,
      );
    const rawReport: unknown = JSON.parse(await readFile(rawPath, "utf8"));
    const report = {
      ...createRepositoryReport(rawReport, result.status, process.version),
      scanner: version.stdout.trim(),
    };
    await writeFile(output, JSON.stringify(report, null, 2) + "\n");
    console.log(`\n${report.scope}\n`);
    console.log(
      `Dependencies: ${Object.entries(report.counts)
        .map(([severity, count]) => `${count} ${severity}`)
        .join(", ")}`,
    );
    console.log(
      `Local Node ${report.runtime.installedVersion}: ${report.runtime.status}${report.runtime.status === "findings" ? `; update to ${report.runtime.minimumVersion}` : ""}`,
    );
    if (report.findings.length)
      console.table(
        report.findings.map((finding) => ({
          severity: finding.severity,
          package: finding.packageName,
          installed: finding.installedVersion,
          fix: finding.fixedVersion ?? "No known fix",
          advisory: finding.url,
        })),
      );
    console.log(`Report: ${output}`);
    process.exitCode = report.status === "clean" ? 0 : 1;
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
}

main().catch(async (error: unknown) => {
  const message =
    error instanceof Error ? error.message : "Unknown scan failure.";
  console.error(`Security scan incomplete: ${message}`);
  await writeFile(
    output,
    JSON.stringify(
      {
        status: "incomplete",
        finishedAt: new Date().toISOString(),
        error: message,
      },
      null,
      2,
    ) + "\n",
  ).catch(() => undefined);
  process.exitCode = 2;
});
