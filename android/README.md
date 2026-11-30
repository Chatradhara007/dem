# Anchor Android

Run the Home + Book preview with the SDK 58-compatible Android Expo Go client.

```powershell
cd android
npm ci
npx expo start --go
```

Open the QR code from a phone on the same network. `npm run typecheck` and `npm run lint` check the source. `npx expo export --platform android` verifies the Android bundle and assets.

### Dictate a searchable memory

In a rebuilt Android APK, open **Save a memory → Say your memory**, allow the microphone, and speak. Review the text, correct it if necessary, then use **Save memory**. Find searches the confirmed text. **Add a photo or recording → Record audio** is a separate action for retaining audio. Dictation uses Android’s on-device recognizer when available. If it cannot start or returns an error, the Android app tries the bundled English model. Both options process audio on the phone. In Expo Go, use the text field or your keyboard’s microphone. Keyboard dictation follows the keyboard provider’s processing settings.

## Phone walkthrough

1. Save a mixed memory with typed text, a gallery image and a voice recording. Review it, remove and re-add an attachment, then confirm. Try a photo-only and a voice-only entry as well.
2. Browse the diary with Previous, Next and the date index. Try the page sound, reduced motion and large system fonts. Restart and verify the local entries and attachments. For cold-start airplane-mode testing, use an installed preview APK with the JavaScript bundled.
3. Search for one word from a saved memory. Open its source, hear it read aloud and correct the entry. Verify a missing query offers local browse.
4. Set a trusted contact and confirm that the button opens the dialer. Return to the app without placing a test call. Try My Day, local check-in preferences, and the fictional shared approvals preview.
5. In Anchor commands, enter `Hey Anchor, remember: glasses in the case` and verify it opens an editable draft. Enter `find glasses` after saving and verify it opens local search.

## Integration handoff

The Expo Go build uses one local diary profile and literal keyword search with a built-in glasses/spectacles synonym. Replace the local data interfaces with Role 2’s account-scoped storage, media contract, temporal engine and durable queue when those contracts land. Shared approvals are explicitly marked as a preview and use fictional data. Role 1 supplies Firebase registrations, Auth/App Check configuration and the FastAPI read/write contracts for live integration. Role 5 supplies native speech, Gemini Nano, alarm scheduling and the optional `AnchorVoice` module interface in `src/services/voice.ts`. Voice recording and playback are available through Expo Audio on a device with permission. Wake-phrase activation, dictation, device TTS availability and native notification delivery require device verification.

Before an EAS build, link the team Expo project and set `ANCHOR_ANDROID_PACKAGE` to the agreed Android ID. For the live Firebase build, set `GOOGLE_SERVICES_JSON` to the path of the matching file in the build environment. The EAS development profile loads Metro and the preview profile produces a standalone APK. Keep credentials outside version control.

## Role 5 handset checks

Use the installed standalone APK for these checks. Add one fictional diary note, such as “I put my glasses in the handbag.”

1. With Wi-Fi enabled, open **More options → Settings → Offline AI setup → Prepare offline AI**. Check the model name. If Android selects an earlier Nano model, try **Nano 4 Preview Fast** after enrolling the handset in AICore Developer Preview. Allow the download to finish.
2. Switch to airplane mode, reopen the APK, and ask a new question about the saved item. Open **Search details** to see the model name and the SDK inference source if supplied. The native code uses device-only inference and rejects earlier Nano model versions. If Nano is unavailable or gives an invalid result, the screen uses local keyword search.
3. In **Anchor commands**, tap **Speak a command** and say “remember: glasses in the handbag” or “find glasses.” Review and run the command. In a capture review, try **Listen**, then **More ways to review → Save by voice** and say “save memory.” Test offline dictation and read-aloud separately because the phone supplies those services and may need a language or voice download.
4. In **Check-in settings**, tap **Test lock-screen notification**, then lock the phone. Once it appears, tap it and unlock. It should open Anchor’s check-in screen. The alarm is inexact and Android can delay it. Save a real local schedule and then pause it to check cancellation.

This handset flow uses the preview SQLite diary. Live shared visits require the team’s Firestore read, FastAPI write, and offline-queue integration.

The native visit reminder bridge, `replaceConfirmedVisitReminders`, accepts a complete snapshot of active, server-confirmed `{ occurrenceId, scheduledAt }` records serialized as JSON. The signed-in integration should reconcile after persisted queue changes and occurrence updates, pass an empty snapshot on sign-out, and omit done or otherwise inactive occurrences. Pass the snoozed time when the server confirms a snooze. The bridge keeps one pending alarm per occurrence, restores pending alarms on reboot, and opens My Day with the occurrence ID when tapped.

Use `openSharedAndroidSession` from `src/services/visit-reminder-sync.ts` after Firebase sign-in to open Role 2's diary and acceptance queue and subscribe the reminder bridge. Supply the configured API base URL, a current Firebase credential getter, and an authenticated occurrence source. The occurrence source must retain its last authorized snapshot when temporarily offline and report deletions only when confirmed. Await `stopVisitReminders` on sign-out or before opening a different account. An acceptance must be persisted as confirmed before it can create an alarm. An authoritative occurrence update removes an acknowledged or done reminder and uses its confirmed snooze time if snoozed.

## Android shared-demo build

Set `ANCHOR_ANDROID_PACKAGE`, `GOOGLE_SERVICES_JSON`, `EXPO_PUBLIC_ANCHOR_API_URL`, and `EXPO_PUBLIC_ANCHOR_CIRCLE_ID` for the intended environment. For an internal sideloaded test build, set `ANCHOR_DEMO_APP_CHECK=1` before Expo prebuild. The shared sign-in screen accepts a registered Android App Check debug token privately at runtime. Keep the token and demo password out of build inputs, source control, and screen recordings. Without the demo flag the app uses Play Integrity.

Open **More options → Settings → Sign in for shared visits** and sign in with the test diarist. **My plans → Review shared visits** shows incoming visits and shared memories. Shared visit acceptance stays queued until confirmed by FastAPI, including across restarts. With Anchor open, the queue retries after a return to the app and periodically while connected. The visit reminder is scheduled after the confirmed occurrence is present.

Open **Anchor commands → Enable Hey Anchor**, then say “Hey Anchor” and wait for the command prompt. This starts one foreground listening session for up to a minute. Anchor releases the wake listener before starting Android on-device command recognition. The app includes the Vosk small English model under Apache-2.0. The Gradle model task verifies the upstream archive, or a local copy supplied with `ANCHOR_WAKE_MODEL_ZIP`.
