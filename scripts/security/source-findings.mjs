import { osvFixedVersion } from "./osv-fixed-version.mjs";

export const severities = ["critical", "high", "medium", "low", "unknown"];
function severity(value) {
  const normalized =
    typeof value === "string" ? value.toLowerCase() : "unknown";
  if (normalized === "moderate") return "medium";
  return severities.includes(normalized) ? normalized : "unknown";
}

function normalizedScore(value) {
  const score = Number(value);
  return Number.isFinite(score) && score >= 0 && score <= 10
    ? score
    : undefined;
}

function osvScore(vulnerability) {
  return normalizedScore(
    vulnerability?.database_specific?.cvss?.score ??
      vulnerability?.databaseSpecific?.cvss?.score,
  );
}

function osvSeverity(vulnerability) {
  const explicit =
    vulnerability?.database_specific?.severity ??
    vulnerability?.databaseSpecific?.severity;
  if (explicit) return severity(explicit);

  const numericScore = osvScore(vulnerability);
  if (numericScore === undefined) return "unknown";
  if (numericScore >= 9) return "critical";
  if (numericScore >= 7) return "high";
  if (numericScore >= 4) return "medium";
  return numericScore > 0 ? "low" : "unknown";
}

function advisoryUrl(id, originalUrl) {
  if (/^CVE-\d{4}-\d+$/i.test(id)) {
    return `https://nvd.nist.gov/vuln/detail/${encodeURIComponent(id.toUpperCase())}`;
  }
  if (/^GHSA-[0-9a-z-]+$/i.test(id)) {
    return `https://github.com/advisories/${encodeURIComponent(id.toUpperCase())}`;
  }
  return (
    originalUrl || `https://osv.dev/vulnerability/${encodeURIComponent(id)}`
  );
}

export function sourceFindings(report) {
  const findings = [];
  for (const result of report?.results ?? []) {
    for (const entry of result?.packages ?? []) {
      const packageInfo = entry?.package ?? {};
      for (const vulnerability of entry?.vulnerabilities ?? []) {
        if (!vulnerability?.id || !packageInfo?.name) continue;
        findings.push({
          category: "application",
          cvssScore: osvScore(vulnerability),
          fixedVersion: osvFixedVersion(
            vulnerability,
            String(packageInfo.name),
            packageInfo.version ? String(packageInfo.version) : undefined,
          ),
          id: String(vulnerability.id),
          installedVersion: packageInfo.version
            ? String(packageInfo.version)
            : undefined,
          packageName: String(packageInfo.name),
          severity: osvSeverity(vulnerability),
          target: "source",
          title: vulnerability.summary
            ? String(vulnerability.summary)
            : undefined,
          url: advisoryUrl(String(vulnerability.id)),
        });
      }
    }
  }
  return findings;
}
