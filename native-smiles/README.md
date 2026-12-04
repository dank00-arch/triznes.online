# TRIZNES Smiles — iOS

This Xcode project bundles the same connected SMILES interface as `../smiles`.
It does not embed a screenshot prototype or a remotely hosted login shell.
App ID: `online.triznes.smiles`. API: existing TRIZNES Supabase project.

On a Mac with Xcode and Node 22+:

```sh
npm ci
npm run ios:sync
npm run ios:open
```

Select your Apple Developer Team, confirm the bundle identifier, test on an iPhone,
then Archive and distribute through App Store Connect/TestFlight. No signed IPA,
App Store submission, Apple Developer membership, or device test is included.
Passwords are not persisted; the platform session is stored in the WebView's local storage.
For the store release, migrate native sessions to Keychain, complete privacy declarations,
test account deletion and onboarding, and review store purchase rules for digital services.
The connected browser/PWA build is the current pilot. Voice, AI avatar generation,
automatic editing and XR are explicitly marked unavailable.
