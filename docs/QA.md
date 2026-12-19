# Verification report

The final TypeScript check, Vite single-file production build and both Playwright scenarios passed. Tests opened the local production HTML with headless Google Chrome, touch emulation, Persian locale and reduced motion. Clean, isolated contexts kept test fixtures separate from any user browser data.

| Scenario | Viewports in CSS pixels | Result |
| --- | --- | --- |
| [Core product sweep](../tests/demo.mjs) | 320 × 650, 390 × 844, 430 × 844 | Passed at all widths |
| [Patient-to-progress workflow](../tests/workflow.mjs) | 320 × 640, 390 × 844, 430 × 932 | Passed at all widths |

The sweep checked route changes, a clinic change request, new personal visit, calendar filters and periods, directory search, every profile tab, note entry, favorites, report download, workspace and invitation views, privacy, offline mode, validation, OTP, professional setup, saved visits after reload, notification details, feedback review, sample media playback, local reply and a new reminder. The workflow checked incomplete intake validation, a new patient with caregiver, a two-exercise weekly plan, confirmation, result recording, reload and retrieval from the directory.

Each run checked for uncaught page errors and horizontal overflow of the active screen at sampled states. Scrolling chip lists are intentional. A regression check confirms the last shift's time selector stays within the viewport after scrolling. The application clears transient notices on the next tap. The capture scripts suppress transient notices in reference images. The exported CSV was checked for content and absence of the selected sample surname. A subset of captures was visually inspected, including the compact home and directory, date and time sheets, activity reports, calendar and all four plan steps.

### Limits

The tests use browser viewport emulation. Physical phones, Safari and WebView variations, assistive technology, high text scaling, real permissions, every validation branch and the full attachment codec matrix remain unverified. A formal accessibility audit, usability study, independent Persian copy review and clinical review are outside these tests. The supplied exercises, age bands and plans are sample data.

### Version 2 regression checks

The updated sweep also checks the Home privacy action, the two-item pending group, appointment linkage in a new note, canceling an unsaved exit, the weekly overview and individual drill-down, monthly bar filtering, direct start and finish, free-time selection, month-to-day navigation, retained agenda scope and directory search, and Escape focus restoration in the section list. The workflow verifies copying a recorded goal and restoring selected weekdays after a daily toggle.

At sampled states both scripts assert dimensions of at least 44 × 44 CSS pixels for rendered buttons, inputs, selects, text areas and summary controls outside inert regions. Measurements use rounded layout dimensions. They cannot detect every possible overlap, occlusion, magnification issue or physical-device behavior. The [gallery](../screenshots/index.html) contains 66 standard reference states and seven compact captures. The 430-pixel runs are checks without saved screenshots.

## Mobile web package

This build uses the UI and business logic in Arama-v2.zip from mehdinemat/hesab at main. Source ZIP Git blob 827882eb817bec9bc430c2958f391727d4d04ceb.

The TypeScript build and both original Playwright suites completed in Chromium against the hosted package path at widths 320, 390 and 430 CSS pixels. The package smoke test also verified the install manifest, active service worker, and navigation across a simulated offline reload. Physical iOS and Android installation was not exercised.

## Workspace tests

Run `pnpm test` from the repository root. It builds both apps, serves them on a local port and runs the therapist workflow, installation, motion, patient and demo suites. Set `PW_EXECUTABLE_PATH` to use a system Chromium. Test captures and fixture snapshots go to `test-results/`.

The [patient workflow](../tests/patient.mjs) checks reports and replies across tabs, voice attachments with simulated audio input, role changes and offline use. The [motion tests](../tests/motion.mjs) exercise pause, repeat, playback speed, stage selection, switching between animations and offline reloads.
