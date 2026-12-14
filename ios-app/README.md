# Hot Springs for iOS

A Capacitor app that opens the live site (https://thehotspringproject.github.io/) in a full-screen iOS web view, like the Android app does through a Trusted Web Activity. Site updates reach the app without a new App Store review.

- The site is an App-Bound Domain (`WKAppBoundDomains` in `ios/App/App/Info.plist`), which lets its service worker run, so offline areas, saved and visited springs work as they do on the web. Links to other sites open in Safari.
- `www/offline.html` shows if the very first launch has no signal.
- Info.plist asks for location (springs near you), camera and photo library (posting photos).
- Bundle ID: `io.github.thehotspringproject.app`, the same as the Android app.

## Building

There's no need for a Mac: `.github/workflows/ios.yml` builds on GitHub's Macs.

- Every push touching `ios-app/` builds for the iPhone Simulator and attaches `HotSprings-simulator.zip` to the run.
- To send a build to TestFlight: Actions → iOS app → Run workflow → tick "Upload to TestFlight". This needs the four secrets listed at the top of the workflow, and the app record created in App Store Connect with the bundle ID above.

On a Mac with Xcode, `npm ci && npx cap sync ios && npx cap open ios` opens the project. The Capacitor CLI needs Node 24 or later.
