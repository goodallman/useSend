import { readFileSync } from "node:fs";

export const nodePolicy = JSON.parse(
  readFileSync(new URL("./node-security-policy.json", import.meta.url), "utf8"),
);

export function parseNodeVersion(value) {
  const match = /^v?(\d+)\.(\d+)\.(\d+)$/.exec(value ?? "");
  if (!match)
    throw new Error(
      "Cannot verify a stable Node.js version against the security minimum.",
    );
  return match.slice(1).map(Number);
}

export function minimumNodeVersion(value) {
  const installed = parseNodeVersion(value);
  const major = installed[0];
  // Retired odd-numbered lines move to the next supported line. Future release
  // lines stay unchanged; updating this policy is a reviewed builder release.
  const minimum =
    nodePolicy.minimums[major] ??
    (major < 22
      ? nodePolicy.migrationVersion
      : major === 23
        ? nodePolicy.minimums[24]
        : major === 25
          ? nodePolicy.minimums[26]
          : null);
  if (!minimum) return installed.join(".");
  const required = parseNodeVersion(minimum);
  for (let index = 0; index < 3; index++) {
    if (installed[index] !== required[index])
      return installed[index] > required[index] ? installed.join(".") : minimum;
  }
  return installed.join(".");
}

export function nodeVersionAllowed(value) {
  return minimumNodeVersion(value) === parseNodeVersion(value).join(".");
}
