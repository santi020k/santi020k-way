---
name: mac-app-build
description: Build and exercise a macOS app with separate test profiles and safe hardware boundaries.
---

# Mac app build

Check the repository Xcode selector, scheme and architectures. Set DEVELOPER_DIR for the command if needed. Build a debug app into isolated output. Use an explicit test home or the project's fake service and verify the bundle and launch path before opening it.

Check the changed interaction and clean shutdown. Keep hardware writes, real profiles, signing, notarization and distribution separate. Report what remains device-only.
