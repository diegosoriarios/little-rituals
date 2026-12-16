const { withAppBuildGradle } = require('expo/config-plugins');

const MARKER = '// little-rituals-release-signing';

module.exports = function withAndroidReleaseSigning(config) {
  return withAppBuildGradle(config, (config) => {
    if (config.modResults.language !== 'groovy') {
      throw new Error('withAndroidReleaseSigning requires a Groovy app/build.gradle.');
    }

    if (config.modResults.contents.includes(MARKER)) {
      return config;
    }

    config.modResults.contents += `
${MARKER}
def lrKeystorePath = System.getenv("ANDROID_KEYSTORE_PATH")
def lrKeystorePassword = System.getenv("ANDROID_KEYSTORE_PASSWORD")
def lrKeyAlias = System.getenv("ANDROID_KEY_ALIAS")
def lrSigningValues = [lrKeystorePath, lrKeystorePassword, lrKeyAlias]
def lrHasValue = { value -> value != null && !value.trim().isEmpty() }
def lrSigningRequested = lrSigningValues.any(lrHasValue)
if (lrSigningRequested && !lrSigningValues.every(lrHasValue)) {
    throw new GradleException("Set ANDROID_KEYSTORE_PATH, ANDROID_KEYSTORE_PASSWORD, and ANDROID_KEY_ALIAS together.")
}
android {
    if (lrSigningRequested) {
        signingConfigs {
            release {
                storeFile file(lrKeystorePath)
                storePassword lrKeystorePassword
                keyAlias lrKeyAlias
                keyPassword lrKeystorePassword
            }
        }
        buildTypes {
            release {
                signingConfig signingConfigs.release
            }
        }
    }
}
`;
    return config;
  });
};
