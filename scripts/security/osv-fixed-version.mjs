/** @param {unknown} value */
function record(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? /** @type {Record<string, unknown>} */ (value)
    : undefined;
}

/** @param {unknown} value */
function version(value) {
  if (typeof value !== "string") return undefined;
  const match =
    /^v?(\d+)\.(\d+)\.(\d+)(?:-([\da-zA-Z.-]+))?(?:\+[\da-zA-Z.-]+)?$/.exec(
      value,
    );
  return match
    ? {
        numbers: match.slice(1, 4).map(Number),
        prerelease: match[4]?.split(".") ?? [],
      }
    : undefined;
}

/** @param {NonNullable<ReturnType<typeof version>>} left @param {NonNullable<ReturnType<typeof version>>} right */
function compare(left, right) {
  for (let i = 0; i < 3; i++)
    if (left.numbers[i] !== right.numbers[i])
      return left.numbers[i] - right.numbers[i];
  if (!left.prerelease.length || !right.prerelease.length)
    return Number(!left.prerelease.length) - Number(!right.prerelease.length);
  for (
    let i = 0;
    i < Math.max(left.prerelease.length, right.prerelease.length);
    i++
  ) {
    const a = left.prerelease[i],
      b = right.prerelease[i];
    if (a === undefined || b === undefined)
      return Number(a !== undefined) - Number(b !== undefined);
    if (a === b) continue;
    const an = /^\d+$/.test(a),
      bn = /^\d+$/.test(b);
    return an && bn
      ? Number(a) - Number(b)
      : an !== bn
        ? Number(bn) - Number(an)
        : a < b
          ? -1
          : 1;
  }
  return 0;
}

/**
 * Select a fix from an OSV interval that actually contains the installed version.
 * Never recommend an older release or a fix for another affected package/branch.
 * Unknown version schemes remain without a recommendation rather than guessing.
 * @param {unknown} vulnerability
 * @param {string} packageName
 * @param {string | undefined} installedVersion
 * @returns {string | undefined}
 */
export function osvFixedVersion(vulnerability, packageName, installedVersion) {
  const installed = version(installedVersion);
  const affected = record(vulnerability)?.affected;
  if (!installed || !Array.isArray(affected)) return undefined;
  /** @type {Array<{ text: string, parsed: NonNullable<ReturnType<typeof version>> }>} */
  const fixes = [];
  for (const rawAffected of affected) {
    const entry = record(rawAffected);
    const name = record(entry?.package)?.name;
    if (
      !entry ||
      (typeof name === "string" && name !== packageName) ||
      !Array.isArray(entry.ranges)
    )
      continue;
    for (const rawRange of entry.ranges) {
      const range = record(rawRange);
      if (!range || range.type === "GIT" || !Array.isArray(range.events))
        continue;
      let introduced;
      for (const rawEvent of range.events) {
        const event = record(rawEvent);
        if (!event) continue;
        if (typeof event.introduced === "string")
          introduced =
            event.introduced === "0"
              ? version("0.0.0")
              : version(event.introduced);
        if (typeof event.fixed === "string") {
          const fixed = version(event.fixed);
          if (
            introduced &&
            fixed &&
            compare(installed, introduced) >= 0 &&
            compare(installed, fixed) < 0
          )
            fixes.push({ text: event.fixed, parsed: fixed });
          introduced = undefined;
        }
        if (event.last_affected !== undefined || event.limit !== undefined)
          introduced = undefined;
      }
    }
  }
  fixes.sort(
    (a, b) =>
      Number(a.parsed.numbers[0] !== installed.numbers[0]) -
        Number(b.parsed.numbers[0] !== installed.numbers[0]) ||
      compare(a.parsed, b.parsed),
  );
  return fixes[0]?.text;
}
