# Native Android apps (جدولي + مدرستي)

Pure Java native apps (no WebView). Same Supabase backend as the site.

## Build (headless, no Android Studio)
Requires: JDK 17, Android platform android-35 (android.jar), build-tools 34 (aapt2/d8/zipalign/apksigner).

Layout expected by build.sh:
  ~/android/jdk17, ~/android/sdk/{build-tools-34,android-35}, ~/android/keystore/school.keystore (+ pass.txt),
  sources at ~/android/apps/{jadwali,madrasty,shared}

Then: `~/android/build.sh jadwali` and `~/android/build.sh madrasty`.
Output: apps/<app>/<app>.apk signed with the release keystore.

NOTE: the release keystore is NOT in this repo. Without it, rebuilds produce a
different signature and users must uninstall before installing.
