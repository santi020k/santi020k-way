---
name: ios-simulator-check
description: Verify an iOS or watchOS change using an isolated simulator and the project scheme.
---

# Ios simulator check

Prefer the project build and test scripts. Check `xcrun simctl list devices available`, select an idle device by UDID and use an isolated DerivedData path. Build for the simulator with signing disabled when supported. Use the project's debug preview flags and synthetic data.

Verify launch, permission refusal, background recovery and the changed interaction. Keep a screenshot with device and locale details. Do not erase a shared simulator or replace an installed device build. Distinguish simulated behavior from hardware, account and purchase coverage.
