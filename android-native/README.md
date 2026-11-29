# Native Android apps (جدولي + مدرستي) v3

Pure Java native apps (no WebView). Same Supabase backend as the site.
v3: full web-look UI (aura background, gold gradients/glow, official logos, icon tabbar,
bottom-sheet editor) + offline-first cache with change-based sync (version/entries/teachers
updated_at markers — data reloads only when something actually changed).

## Build (headless, no Android Studio)
Requires: JDK 17, Android platform android-35 (android.jar), build-tools 34 (aapt2/d8/zipalign/apksigner).
Layout: ~/android/jdk17, ~/android/sdk/{build-tools-34,android-35}, ~/android/keystore/school.keystore (+ pass.txt),
sources at ~/android/apps/{jadwali,madrasty,shared} (copy from this dir).
Then: `~/android/build.sh jadwali` and `~/android/build.sh madrasty`.
NOTE: the release keystore is NOT in this repo; without it rebuilds get a new signature (users must reinstall).
