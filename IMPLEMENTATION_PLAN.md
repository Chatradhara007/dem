# Anchor Android implementation plan

Use one Expo React Native app with two test targets. Expo Go covers the screens, typed diary flows, and supported Firebase JS integrations. Expo EAS cloud builds compile the Kotlin module into an Android APK for testing Gemini Nano, offline speech, App Check, and reminders on the actual handset. The workflow uses Node and npm on Windows and a physical phone. Android Studio and an emulator are optional.

This plan follows Anchor v2 for shared writes and ownership. The repository started empty. Paths and commands below describe work to perform once implementation begins.

## Firebase services

| Service | What Anchor uses it for |
| --- | --- |
| Firebase Authentication | Email/password sign-in for the diarist and contributor. Its ID token identifies the user to FastAPI. |
| Cloud Firestore | Real-time reads for circle membership, shared memories, preferences, proposals, tasks, and occurrences. FastAPI writes shared records with the Admin SDK. Firestore rules allow authorized reads and deny direct client writes. |
| Firebase App Check | Attests the app making a request. Use the Android debug provider for controlled development and agree on the provider and distribution path for the signed judge APK. FastAPI verifies the token and separately checks the user’s circle membership and role. |
| Firebase AI Logic | The Android Kotlin SDK accesses Gemini Nano via AICore for private diary extraction and recall with `ONLY_ON_DEVICE`. Cloud Gemini through the Gemini Developer API is available for explicitly approved family-message import where required by the web workflow. |
| Firebase Hosting | Serves the web caregiver workspace under Role 1. The Android APK is distributed through EAS. |

Private diary text, transcripts, source records, and private recall queries stay in app-private storage on the handset. Shared API payloads contain only data explicitly approved for sharing. The core reminder workflow uses local Android notifications, so Firebase Cloud Messaging is outside scope. See [Firebase Android hybrid inference](https://firebase.google.com/docs/ai-logic/hybrid/android/get-started), [Firebase App Check](https://firebase.google.com/docs/app-check), and [Expo Firebase integration](https://docs.expo.dev/guides/using-firebase/).

## 1. Finalize prerequisites and contracts

- **Role 1** confirms the Firebase project, Android application ID with Role 5, matching `google-services.json`, Web client config for Expo Go, email/password Auth, fictional diarist and contributor accounts, seeded circle, Firestore rules, and AI Logic setup. Agree on Android App Check development and signed-APK credentials and which Firebase registration each build profile uses.
- **Role 1** provides the phone-reachable FastAPI base URL and shared read/write contracts. Include `Authorization: Bearer <ID token>` and `X-Firebase-AppCheck`, success payloads, `403` for unauthorized access, `409` for stale revisions, and responses for replayed operations. Use the same contract for visit acceptance, memory approval, preferences, and occurrence updates.
- **Role 2** provides shared TypeScript types and fixtures, the account-scoped SQLite repository, deterministic recall and alias resolution, and the durable offline queue. Freeze the save/search interface, citation fields, event-time precedence, ambiguous-alias behavior, and queue handoff with `operationId`, `taskId`, `occurrenceId`, and `baseRevision`.
- **Roles 4 and 5** agree on the Expo project owner and physical demo handset. Check the exact model and OS, update AICore, and confirm that the required Gemini Nano version is available. If the variant is Preview, enable AICore Developer Preview and download it over Wi-Fi. Run a sample prompt before relying on the handset for the demo. [Google’s supported devices](https://developers.google.com/ml-kit/genai/#device_support) · [AICore preview setup](https://developers.google.com/ml-kit/genai/aicore-dev-preview)

**Exit check** — The team can name the Firebase and Expo owners, the application ID, the handset and model variant, and the versions of the shared contracts. Role 4 can work with fictional fixtures while live services are being set up.

## 2. Scaffold the two test targets

1. Create a TypeScript Expo app under `android/` per V2. Keep UI in `android/src/screens/`, integrations in `android/src/services/`, and the local Kotlin Expo module in `android/modules/anchor-native/`. Allow Expo to generate the native Android project under the Expo app directory and keep native configuration reproducible through app config and config plugins.
2. Pin the Expo SDK and lockfile. Match it to the installed Expo Go client. Add `expo-sqlite` and the Firebase JS SDK through Expo’s installer. Keep native module imports behind a capability adapter so a missing module yields an explicit unavailable state in Expo Go.
3. In Expo Go, use the Firebase Web registration for email/password Auth and approved development Firestore reads. Configure React Native Auth persistence and test sign-in after a restart. Use fixtures when App Check enforcement makes a live service unavailable in Expo Go. Keep Firestore enforcement intact. Use SQLite for durable local state.
4. For native builds, use Android Firebase SDKs for Auth, authorized Firestore listeners, App Check, and AI Logic. Keep Firebase initialization and user/token state consistent within each target. Map the same service interfaces to each implementation so screens use a single source of session state.

**Exit check** — `npx expo start --go` opens the foundation on the test phone. Typed SQLite data survives restart and app capability states are visible. [Expo Firebase guide](https://docs.expo.dev/guides/using-firebase/) · [Local Expo modules](https://docs.expo.dev/modules/get-started/)

## 3. Build and test the native foundation on EAS

1. From the Expo app directory, run `npx expo install expo-dev-client`, `npx eas-cli@latest login`, and `npx eas-cli@latest build:configure`. Link the team-owned Expo project. Set `android.package` to the ID agreed with Role 1 and configure the matching Google services file for the build. Supply any private build inputs through the team’s environment and credential setup.
2. Define a `development` profile with `developmentClient: true` and `distribution: internal`. Define a separate internal `preview` profile with `android.buildType: apk` for a signed, standalone tester APK. Keep signing keys, App Check debug tokens, and service-account credentials out of Git. Verify App Check on the signed APK with the intended distribution method before promising judge access.
3. Add `firebase-ai`, `firebase-ai-ondevice`, and the applicable App Check libraries to the Kotlin build. Pin compatible versions and check the minimum Android API requirement. Expose model availability, download progress, structured generation, and the actual SDK-reported `inferenceSource` through the local Expo module. Restrict private diary calls to `ONLY_ON_DEVICE` and expose manual search when the model is unavailable.
4. Run `npx eas-cli@latest build --platform android --profile development`. Install the APK from its EAS link and run `npx expo start --dev-client` from the app directory. Rebuild the APK after changing Kotlin, native dependencies, or native config. Use the standalone preview APK for cold-start offline acceptance because it bundles the JavaScript and starts independently of Metro.

**Exit check** — A native build on the exact handset completes a fresh private prompt in airplane mode and reports `ON_DEVICE`. Independently verify offline Android speech recognition and an installed offline TTS voice. [EAS build profiles](https://docs.expo.dev/build/eas-json/) · [Installable APKs](https://docs.expo.dev/build-reference/apk/)

## 4. Build the companion screens with Role 4

1. Build the five-action home screen with **Save a memory**, **Find a memory**, **My day**, **Call family**, and **Help me**.
2. Implement typed save and recall against Role 2’s interface first. Add user-initiated voice capture and an editable transcript review before saving. Recall shows the exact source quote, author, and time, with correction and Hear again actions. Keep typing available when microphone access or offline recognition is unavailable.
3. Add daily orientation, the next accepted plan, occurrence actions, and the approved photo-contact dialer. Help me opens the trusted-person contact flow with clear wording about who is being contacted.
4. Verify TalkBack labels and focus order, large text, contrast, touch targets, permission-denied states, and keyboard behavior. Use fictional fixtures for UI and demo data.

**Exit check** — The same UI supports typed offline flows in Expo Go and voice review, source-backed recall, and offline playback in the APK.

## 5. Implement reminders and shared sync with Roles 4 and 5

1. Role 5 connects `AlarmManager`, `NotificationManager`, and `PendingIntent` routing. Keep lock-screen copy generic. Cover quiet hours, pause, Not now, snooze, notification permissions, and unavailable exact-alarm access. Reconcile stable reminder IDs across restarts, reboot, and preference or schedule changes. Leave an unanswered reminder in its planned state.
2. Connect Role 1’s FastAPI for shared writes and authorized Firestore listeners for updates. On offline acceptance, show a queued state and persist Role 2’s stable IDs. On confirmed acceptance, schedule one alarm for the committed occurrence. Replay reconciles with existing state. A stale revision refreshes the record and prompts review.
3. Wire Done, Undo, and Snooze to the affected occurrence. Verify updates reach the caregiver web view. Cache approved shared memories with provenance, surface conflicts for review, and remove revoked copies on reconnect.

**Exit check** — A visit proposed from web and accepted offline on Android produces one task, one occurrence, and one alarm after reconnect, even after replay. Done and Undo update web, and locked-phone prompts route correctly without exposing diary details.

## 6. Build the tester APK and record acceptance

1. Run `npx eas-cli@latest build --platform android --profile preview`. Install the signed APK from its build link on a clean device session. Record the Git commit, EAS build ID, handset, OS, Nano variant, permissions, and network conditions.
2. Verify sign-in, membership rules, App Check, denial for unrelated accounts, and private-data isolation across account switches. Confirm private diary content stays out of Firestore, FastAPI requests, and logs.
3. With Metro stopped, cold-start in airplane mode. Test typed and voice capture, editable review, grounded recall, Hear again, unavailable-Nano fallback, locked-screen delivery, and alarm deduplication. Reconnect and test queue replay, stale revisions, Done/Undo propagation, and revocation cleanup.
4. Record pass counts with denominators, failed checks, and capabilities that could not be verified. Share the APK and fictional test-account access with Role 6 for the demo once the gates pass.
