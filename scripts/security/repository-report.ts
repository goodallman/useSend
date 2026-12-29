import { z } from "zod";
import {
  sourceFindings,
  severities as securitySeverities,
} from "./source-findings.mjs";
import {
  minimumNodeVersion,
  nodeVersionAllowed,
  nodePolicy,
} from "../runtime/node-security-policy.mjs";

// Require a real scanner result; empty/truncated output must never count as clean.
const osvReportSchema = z
  .object({
    results: z
      .array(
        z
          .object({
            packages: z.array(
              z
                .object({
                  package: z
                    .object({
                      name: z.string(),
                      version: z.string().optional(),
                    })
                    .passthrough(),
                  vulnerabilities: z
                    .array(z.object({ id: z.string() }).passthrough())
                    .optional(),
                })
                .passthrough(),
            ),
          })
          .passthrough(),
      )
      .optional(),
  })
  .passthrough();

export function createRepositoryReport(
  rawReport: unknown,
  scannerExit: number,
  nodeVersion: string,
) {
  if (scannerExit !== 0 && scannerExit !== 1) {
    throw new Error(
      `OSV-Scanner failed (exit ${scannerExit}). The scan is incomplete.`,
    );
  }
  const parsed = osvReportSchema.parse(rawReport);
  // OSV can omit results when clean, but a findings exit must include findings.
  if (!parsed.results && scannerExit !== 0)
    throw new Error("OSV-Scanner returned no results for a findings exit.");
  const source = sourceFindings(parsed);
  const unique = new Map<string, (typeof source)[number]>();
  for (const finding of source) {
    unique.set(
      [finding.id, finding.packageName, finding.installedVersion].join("\0"),
      finding,
    );
  }
  const findings = [...unique.values()].sort(
    (a, b) =>
      securitySeverities.indexOf(a.severity) -
        securitySeverities.indexOf(b.severity) ||
      a.packageName.localeCompare(b.packageName) ||
      a.id.localeCompare(b.id),
  );
  if (scannerExit === 1 && findings.length === 0)
    throw new Error(
      "OSV-Scanner returned a findings exit without vulnerabilities.",
    );
  const runtime = {
    installedVersion: nodeVersion,
    minimumVersion: minimumNodeVersion(nodeVersion),
    status: nodeVersionAllowed(nodeVersion) ? "clean" : "findings",
    advisory: String(nodePolicy.advisory),
  };
  return {
    schemaVersion: 1,
    finishedAt: new Date().toISOString(),
    advisorySource: {
      service: "OSV.dev API",
      mode: "online",
      offlineFallback: false,
    },
    status:
      findings.length || runtime.status === "findings" ? "findings" : "clean",
    scope:
      "pnpm and Python SDK Poetry lockfiles (production and development dependencies) and local Node security policy. Container OS packages and application code are not scanned.",
    counts: Object.fromEntries(
      securitySeverities.map((severity) => [
        severity,
        findings.filter((finding) => finding.severity === severity).length,
      ]),
    ),
    runtime,
    findings,
    rawReport,
  };
}
