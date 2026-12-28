---
name: check-the-app
description: Launch a local app or website, inspect it in a browser or simulator and verify a user flow or bug fix.
---

# Check the running app

Look for `.agents/launch.json` or `.claude/launch.json` in the task checkout. Read the selected profile and package script first. Run its executable and argument array from the project root. Check the port before starting, then verify the served route, identifying content and actual port. An occupied port or a server that picked another port needs investigation before testing.

Use local fixture data. Exercise the requested flow plus refresh, back navigation and a failure or empty state. Inspect browser requests and console errors. Check narrow and desktop layouts, keyboard access, supported themes and locales. Verify the changed behavior with an assertion or screenshot. A build alone cannot show interaction behavior.

For native apps select an owned simulator, confirm the bundle identifier and use an isolated test profile. Preserve any existing device data. Report the target, interaction, observed result and limitations. Stop only processes started for this check.
