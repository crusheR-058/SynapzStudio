// Builds the Android app as one file that people can install: Synapz-Music.apk
//
//   ANDROID_KEYSTORE_FILE=… ANDROID_KEYSTORE_PASSWORD=… npm run apk
//
// Android only installs an update over an app signed with the same key. Lose that file
// or its password, and everyone has to remove the app before they can have a new one.

import { execSync } from 'node:child_process'
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'

const { ANDROID_KEYSTORE_FILE: file, ANDROID_KEYSTORE_PASSWORD: password } = process.env
if (!file || !password) throw new Error('set ANDROID_KEYSTORE_FILE and ANDROID_KEYSTORE_PASSWORD')
// Windows allows 260 characters in a path, and the C++ parts add 200 to this one. Without
// this check the build stops a quarter of an hour in, over something that says nothing of it.
if (process.platform === 'win32' && process.cwd().length > 50)
  throw new Error('this folder is too deep for Windows, build from a shorter one like C:\\synapz')

const run = (command, cwd) =>
  execSync(command, { stdio: 'inherit', cwd, env: { ...process.env, NODE_ENV: 'production' } })

// The android folder is made from app.json each time, so it is never edited or committed.
run('npx expo prebuild --platform android --clean --no-install')

const android = path.resolve('android')
const properties = path.join(android, 'gradle.properties')
const before = readFileSync(properties, 'utf8')
const settings = {
  // What phones have. The others are for emulators, and double the size.
  reactNativeArchitectures: process.env.ANDROID_ABIS || 'arm64-v8a,armeabi-v7a',
  'android.injected.signing.store.file': path.resolve(file),
  'android.injected.signing.store.password': password,
  'android.injected.signing.key.alias': 'synapz',
  'android.injected.signing.key.password': password,
}
const lines = Object.entries(settings).map(([k, v]) => `${k}=${v.replaceAll('\\', '\\\\')}`)
try {
  writeFileSync(properties, [before, ...lines, ''].join('\n'))
  // Without a daemon: one left running keeps the folder from being cleared next time.
  run(`"${path.join(android, 'gradlew')}" assembleRelease --no-daemon`, android)
} finally {
  writeFileSync(properties, before) // the password doesn't stay behind
}
copyFileSync(path.join(android, 'app/build/outputs/apk/release/app-release.apk'), 'Synapz-Music.apk')
console.log('✓ Synapz-Music.apk')
