# Platform builds

| Target | Output | Notes |
| --- | --- | --- |
| Windows x64 | SoundscapeLab-Pro-Windows.zip | Bundled Python and Kokoro, WebView2 required |
| Android | Debug APK, unsigned release APK and AAB | Capacitor app, device speech availability varies |
| iOS | Xcode source | Requires macOS/Xcode 27 for Capacitor 9 |
| macOS Intel / Apple silicon | Separate app ZIPs | Unsigned browser hosts, device voices |
| Linux x64 / ARM64 | Separate ZIPs | Browser hosts, device voices |
| Web | Static PWA ZIP | HTTPS or localhost for installation |

## Windows

Extract the whole archive and run SoundscapeLab.exe. Keep runtime and models beside it. The build is unsigned and requires Edge WebView2 Runtime. Logs are in LOCALAPPDATA\SoundscapeLab\desktop.log.

## Android

Install Node.js 22+, JDK 21, Android SDK Platform 37 and build tools 36. Run from the repository root.

    cd mobile
    npm ci
    npm run build
    npx cap sync android
    cd android
    ./gradlew assembleDebug

On Windows use gradlew.bat. The APK is under app/build/outputs/apk/debug. A debug APK is intended for testing. Configure your own release signing key for distribution.

## iOS

On macOS with Xcode 27 and command-line tools:

    cd mobile
    npm ci
    npm run build
    npx cap sync ios
    npx cap open ios

Select a signing team and device in Xcode. A simulator build can use xcodebuild with the App scheme and iphonesimulator SDK. Device distribution needs signing and provisioning. The Windows host cannot build or test iOS.

## macOS and Linux browser hosts

Extract the appropriate architecture ZIP. Open Soundscape Lab.app on macOS or run ./SoundscapeLab on Linux. The host opens the system browser. Use Quit desktop host in the sidebar to stop the local server. macOS builds are unsigned and unnotarized. Linux requires xdg-open or a manually opened URL. The binaries are cross-compiled and require testing on their target systems.

To rebuild these hosts with Go installed, run python desktop/build-portable-hosts.py. Outputs are in dist/portable-hosts.

## Local Kokoro on macOS and Linux

Use Python 3.11, install an appropriate PyTorch build and eSpeak NG if needed. Follow the Python setup in README.md, then run python desktop/launch.py for a desktop window or python desktop/launch.py --browser for a browser. Linux needs a supported pywebview GTK or Qt backend for the window.

## Mobile limitations

Android renders installed offline system voices through its native speech engine. iOS uses WebView speech where available. Neither mobile app bundles Kokoro. Mobile exports use Filesystem and Share to present the system share sheet, with a 100 MB export limit. Test microphone permissions, speech and exports on real devices. Browser storage recovery is subject to quota and eviction.

## GitHub Actions

The Device builds workflow is manually triggered. It produces test artifacts for Android, iOS Simulator and macOS/Linux hosts. The macOS runner must have Xcode 27 for Capacitor 9. The workflow does not sign, publish or submit apps to stores.
