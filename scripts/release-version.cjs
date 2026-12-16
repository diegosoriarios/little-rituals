const TAG_PATTERN = /^v(0|[1-9]\d{0,2})\.(0|[1-9]\d{0,2})\.(0|[1-9]\d{0,2})$/;

function parseReleaseTag(tag) {
  if (typeof tag !== 'string') {
    throw new Error('Release tag is required, for example v0.0.1.');
  }

  const match = TAG_PATTERN.exec(tag);
  if (!match) {
    throw new Error(`Invalid release tag "${tag}". Use vMAJOR.MINOR.PATCH, for example v0.0.1.`);
  }

  const major = Number(match[1]);
  const minor = Number(match[2]);
  const patch = Number(match[3]);
  const versionCode = major * 1000000 + minor * 1000 + patch;

  if (versionCode < 1) {
    throw new Error('Android versionCode must be at least 1; 0.0.0 is not a valid release.');
  }

  return {
    versionName: `${major}.${minor}.${patch}`,
    versionCode,
  };
}

module.exports = { parseReleaseTag };
