# Galaxy Match

A space-themed match-3 puzzle game for Android: swap planets, make rockets, supernovas and black holes, and discover a new world with every level.

- `www/` – the game (HTML5 canvas), wrapped as an Android app with Capacitor
- `www/ads.js` – Google AdMob (rewarded video for +5 moves, an interstitial every 3rd level from level 4). Uses Google's **test** IDs until release.
- `docs/` – GitHub Pages site with the privacy policy
- `.github/workflows/android-aab.yml` – builds a signed release AAB (for Google Play) and a test APK on every push

## Signing
The release AAB is signed from four repository secrets: `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`. The keystore itself is never committed.

## Before release
1. Create the app in AdMob and put the real App ID in `android/app/src/main/res/values/strings.xml` (`admob_app_id`).
2. Put the real ad unit IDs in `www/ads.js` and set `TESTING = false`.

Font: Montserrat (SIL Open Font License, see `www/fonts/OFL.txt`).
