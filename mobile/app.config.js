// app.json holds the settings. This adds the version, which the phone app shares with
// the desktop app: Android only installs an update whose versionCode is higher.
const { version } = require('../package.json')

const [major, minor, patch] = version.split('.').map(Number)

module.exports = ({ config }) => ({
  ...config,
  version,
  android: { ...config.android, versionCode: major * 10000 + minor * 100 + patch },
})
