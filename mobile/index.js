// App entry.
//
// Hermes has no global crypto, and core makes its room codes and playlist ids
// with it. It has to be in place before the router loads anything from core.
//
// This file previously registered a
// react-native-track-player playback service, which had to run before the
// router evaluated — that library is gone (it does not compile against RN 0.86),
// and expo-audio's media session is managed by its own native foreground
// service, so there is nothing to register from JS.
globalThis.crypto ??= { getRandomValues: require('expo-crypto').getRandomValues }

require('expo-router/entry')
