const { parseReleaseTag } = require('./scripts/release-version.cjs');

module.exports = ({ config }) => {
  const tag = process.env.RELEASE_TAG;
  if (!tag) {
    return config;
  }

  const { versionName, versionCode } = parseReleaseTag(tag);

  return {
    ...config,
    version: versionName,
    android: {
      ...config.android,
      versionCode,
    },
  };
};
