# Hot Springs for iOS

A Capacitor app that opens the live site (https://thehotspringproject.github.io/) in a full-screen iOS web view, like the Android app does through a Trusted Web Activity. Site updates reach the app without a new App Store review.

- The site is an App-Bound Domain (`WKAppBoundDomains` in `ios/App/App/Info.plist`), which lets its service worker run, so offline areas, saved and visited springs work as they do on the web. Links to other sites open in Safari.
- `www/offline.html` shows if the very first launch has no signal.
- Info.plist asks for location (springs near you), camera and photo library (posting photos).
- Bundle ID: `io.github.thehotspringproject.app`, the same as the Android app.

## Building

There's no need for a Mac: Codemagic builds it from `codemagic.yaml` at the repo root (free plan: 500 Mac minutes a month).

- **iOS simulator build** runs on every push to main that changes `ios-app/`. Download `HotSprings-simulator.zip` from the build page.
- **iOS TestFlight upload**: start it by hand in Codemagic. It needs an App Store Connect API key (Admin role) added in Codemagic under Team settings > Integrations > Developer Portal with the name `HotSpringsASC`, and the app created in App Store Connect with the bundle ID above. Codemagic creates the signing certificate and profile, and the build number counts up from the last upload.
- `.github/workflows/ios.yml` does the same on GitHub's Macs, but only runs by hand, since GitHub hasn't been assigning Mac runners to this account.

On a Mac with Xcode, `npm ci && npx cap sync ios && npx cap open ios` opens the project. The Capacitor CLI needs Node 24 or later.
