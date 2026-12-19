# Account, access and therapist setup

The prototype opens directly in the sample practice. To inspect first use, open the sign-in walkthrough in بیشتر or sign out in تنظیمات. Sign-out leaves local demo data in place. The sample account link is intentionally accessible. Never enter real contact or patient information.

## Route inventory and transitions

| Screen | Purpose | Next |
| --- | --- | --- |
| splash | آراما mark and wordmark | Replaced by welcome after 1.8 seconds or tap |
| welcome | Choose the walkthrough or return directly to the sample practice | phone or home |
| phone | Iranian mobile number and sample-fill shortcut | otp |
| otp | Enter a four-digit demo code or edit the number | setup |
| setup | Therapist name, phone and optional professional identifier | specialties |
| specialties | Professional interests, age interval in months or years, treatment categories | hours |
| hours | Workdays and default personal shift | practice |
| practice | Choose active workspace, including independent practice | invite and return, or home |
| settings | Personal and professional preferences, workspaces, notifications, calendar, privacy, subscription, help, offline simulation and sign-out | Detail sheets, profile, specialties, hours, clinics or welcome |
| profile | Update individual details and access professional preferences | Prior screen |

The profile editor reuses the setup form. Professional interests and hours use the same editors in both workflows. The edit mode returns to the caller. The four-step onboarding progress line begins after phone verification. Profile changes take effect after each valid step. A switch in a preference sheet saves immediately.

## Validation and state

- Normalize Persian and Arabic digits before storing phone and OTP. Expect eleven digits beginning with 09. The on-screen sample number is 09000000000. OTP accepts only 1234. Resend uses a 30-second local countdown. No network request or SMS is made.
- Require a trimmed name of at least three characters. Professional identifier is optional, up to 24 characters. No credential lookup occurs.
- Require a specialty and a nonnegative ordered age interval, up to 120 years or 1440 months. Changing units rounds the minimum down and maximum up to preserve coverage. The interval is a professional preference and does not limit registration.
- Require a workday and an end time after the start. Saving global hours replaces day-specific personal hours. Independent practice is available without an invitation. Per-day and per-center hours live in مراکز همکاری من.
- Choosing a workspace updates the default calendar and patient filter. Existing demo clinics remain available for exploration.
- Privacy mode masks patient identifiers in the interface. It is not encryption or an authorization boundary. Notification preferences, biometric sign-in and subscription changes are local simulations. No payment, push delivery, credential verification, external support request or biometric sensor access occurs. Help provides offline guidance.

## Native implementation

Use system autofill for codes and an accessible single field. Keep resend limits, expiry and authentication state on the server. Exchange verified sessions for device-bound credentials and store them in platform secure storage. Verify professional identifiers separately. Reauthenticate before changing an enrolled phone. Protect identity and uploads at rest and clear authenticated caches when the session ends. Prompt for OS permission in context and offer alternatives after denial. Persist notification consent by channel and suppress notifications with identifiable content when privacy mode is active.
