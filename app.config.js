const fs = require('fs');

// Extends app.json. google-services.json (Firebase, for Android push) holds an
// API key, so it stays out of git: EAS builds get it from the GOOGLE_SERVICES_JSON
// file variable, local builds from the gitignored file. Without it the app still
// builds, just with no push on Android.
module.exports = ({ config }) => {
  const googleServicesFile =
    process.env.GOOGLE_SERVICES_JSON ||
    (fs.existsSync('./google-services.json') ? './google-services.json' : undefined);

  if (googleServicesFile) {
    config.android = { ...config.android, googleServicesFile };
  }
  return config;
};
