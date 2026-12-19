# Developer handoff

Run `pnpm build` to produce the therapist PWA under `dist/arama/` and the patient PWA under `dist/patient/`. Run the [walkthrough](USER_FLOWS.md) before changing the implementation. All appointments, therapy content, report history and people are fictional. This package is a local UX prototype. Clinical use requires a different storage and service environment.

## Ownership in the source tree

| Layer | Responsibility |
| --- | --- |
| [Patient app](../apps/patient/) | Home exercises, modes, caregiver reporting and shared messages |
| [Animations](../packages/animations/) | Narrated exercise player and SVG scenes |
| [Shared theme](../packages/theme/) | Tokens, exercise art and PWA icons |
| [Shared UI](../packages/ui/) | Media attachments |
| [main.tsx](../apps/therapist/src/main.tsx) | App context, persisted mutations, screen stack, loading state, confirmation host, notices and feedback |
| [navigation](../apps/therapist/src/navigation/) | Route-to-screen registry, bottom navigation, central action sheet |
| [components](../apps/therapist/src/components/) | Reusable form controls, rows, surfaces, avatar, sheets, feedback states and Jalali picker |
| [screens](../apps/therapist/src/screens/) | Home and More plus account, patients, care plans, scheduling, follow-ups and feature-specific CSS |
| [services](../packages/services/src/) | Fixture factories, schedule checks, recurrence staging, report generation, local state and file storage |
| [types](../packages/types/) and [utils](../packages/utils/) | Models, route parameters, numeral conversion, calendar dates and formatting |
| [theme](../apps/therapist/src/theme/) | Token application, layout, motion, themes for controls and mobile shell |
| [design](../design/) | SVG component specimens, standalone icons, font subsets and third-party notices |
| [tests](../tests/) | Browser scenarios, mobile-width assertions, screenshot production and fixture snapshot |

### Persistence and navigation

The state provider replaces changed top-level collections with a shallow merge. Persisted state is plain JSON under `arama-v1`. Seed date ranges are calculated when no saved DB exists. Previously saved records hold their original dates. User-selected file data is stored separately in IndexedDB. A local save failure produces an in-app warning. A browser may restrict storage when opening HTML directly from a file, particularly in a private window. Local storage does not provide production access control or encryption.

Use `go` to push, `replace` for completed forms and `reset` for top-level changes. The active context controls which overlays can mount. Shared sheets use a React portal into the mobile container so user scrolling cannot displace their controls. Screen names and field IDs are documented in [SCREENS.md](SCREENS.md). Small form errors stay in the local component. Domain checks that span multiple appointments or plan rows live in services.

### Version 2

Read [UX changes](UX_AUDIT.md) before changing interactions. The data format remains compatible with version 1. Only primary roots are cached across tab changes. Parameterized resets replace the destination. Leaving the primary flow through sign-out clears the cache. Workspace and view preferences participate in screen identity. Keep modal portals outside hidden screens and release inert state on unmount.

### Rebuild and extend

Run `pnpm install --frozen-lockfile`, `pnpm build` and `pnpm test`. Run `pnpm export:assets` to regenerate icon files, the font and license copies and the component SVG. Review captures in `test-results/therapist/` before copying approved images to `screenshots/` and running `node scripts/gallery.mjs`. Source files are formatted with `pnpm format`. To add an exercise fixture, use a unique ID, place an identically named SVG in `packages/theme/assets/exercises` and extend `packages/services/data/exercises.json`. To extend a route family, register it in the route map and its owning screen switch, describe parameters and add a real navigation test. Introduce schema migration before changing the persisted DB shape. Keep sample and production environments isolated.

### React Native and Expo migration

1. Preserve domain types, Persian formatting tests and pure validation. Replace browser Date assumptions with a timezone-aware clock. Separate each therapeutic goal and prescribed occurrence into stable versioned records.
2. Port primitives to native text, view, press, input, accessible switch and scroll components. Use the platform safe-area and keyboard insets. Keep Saturday-first indexing and explicit direction on time/phone fields. Map tab stacks, confirmation and form guards to native navigation, including Android Back and restoration.
3. Bundle licensed fonts, vectors and icon equivalents. Test Persian joining, screen-reader labels, numeric speech, reduced motion and font scaling. Re-evaluate the seven-column picker at larger type sizes.
4. Replace client-only identity, plain storage, unsigned local uploads and downloads with reviewed session, encrypted storage, policy, file and sharing services. Guard private fields at the service boundary. See [API_SPEC.md](API_SPEC.md).
5. Implement idempotent queues, revision-aware retries and atomic scheduling. Give conflicts a recovery UI. Preserve history on treatment changes. Use explicit consent and verify caregiver relationships before messaging. Define the necessary retention, consent, audit and data protection controls with legal, clinical and security reviewers before receiving any real information.

### Simulation boundaries

This build has no working server, cross-device synchronization, native notifications, biometric verification, telecom integration, payment, reception processing or live clinic/patient messaging. The feedback photo and clip are illustrated examples. Uploaded media depends on browser support. Permissions and offline behavior demonstrate interface states. The CSV and locally entered records are functional. The package does not deploy an app, install a native build, or deliver a Figma cloud file.
