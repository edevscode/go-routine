const fs = require('fs');
const path = require('path');

/**
 * Dynamic Expo config wrapper around app.json.
 * Automatically wires `android.googleServicesFile` for FCM v1 when either:
 *   1. `GOOGLE_SERVICES_JSON` env var is provided (recommended for EAS File Secrets), or
 *   2. `./google-services.json` exists locally in the project root.
 *
 * Keeps `expo start` and `expo-doctor` working cleanly before Firebase is configured.
 */
module.exports = ({ config }) => {
  const localGoogleServices = path.join(__dirname, 'google-services.json');
  const googleServicesFile =
    process.env.GOOGLE_SERVICES_JSON ||
    (fs.existsSync(localGoogleServices) ? './google-services.json' : undefined);

  return {
    ...config,
    android: {
      ...config.android,
      ...(googleServicesFile ? { googleServicesFile } : {}),
    },
  };
};
