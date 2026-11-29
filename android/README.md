# Anchor Android

Run the Home + Book preview with the SDK 58-compatible Android Expo Go client.

```powershell
cd android
npm ci
npx expo start --go
```

Open the QR code from a phone on the same network. `npm run typecheck` and `npm run lint` check the source. `npx expo export --platform android` verifies the Android bundle and assets.

### Dictate a searchable memory

In a rebuilt Android APK, open **Capture a memory → Dictate into text**, allow the microphone, and speak. Review the text, correct it if necessary, then use **Review memory → Confirm and save**. Find searches the confirmed text. **Attach a voice note** is a separate action for retaining audio. The native dictation module uses Android’s on-device recognizer and requires a compatible phone and recognition language. In Expo Go, **Dictate into text** focuses the text field and explains the optional keyboard microphone. Keyboard dictation follows the keyboard provider’s processing settings.

## Phone walkthrough

1. Save a mixed memory with typed text, a gallery image and a voice recording. Review it, remove and re-add an attachment, then confirm. Try a photo-only and a voice-only entry as well.
2. Browse the diary with Previous, Next and the date index. Try the page sound, reduced motion and large system fonts. Restart and verify the local entries and attachments. For cold-start airplane-mode testing, use an installed preview APK with the JavaScript bundled.
3. Search for one word from a saved memory. Open its source, hear it read aloud and correct the entry. Verify a missing query offers local browse.
4. Set a trusted contact and confirm that the button opens the dialer. Return to the app without placing a test call. Try My Day, local check-in preferences, and the fictional shared approvals preview.
5. In Anchor commands, enter `Hey Anchor, remember: glasses in the case` and verify it opens an editable draft. Enter `find glasses` after saving and verify it opens local search.

## Integration handoff

The Expo Go build uses one local diary profile and literal keyword search with a built-in glasses/spectacles synonym. Replace the local data interfaces with Role 2’s account-scoped storage, media contract, temporal engine and durable queue when those contracts land. Shared approvals are explicitly marked as a preview and use fictional data. Role 1 supplies Firebase registrations, Auth/App Check configuration and the FastAPI read/write contracts for live integration. Role 5 supplies native speech, Gemini Nano, alarm scheduling and the optional `AnchorVoice` module interface in `src/services/voice.ts`. Voice recording and playback are available through Expo Audio on a device with permission. Wake-phrase activation, dictation, device TTS availability and native notification delivery require device verification.

Before an EAS build, link the team Expo project and set `ANCHOR_ANDROID_PACKAGE` to the agreed Android ID. For the live Firebase build, set `GOOGLE_SERVICES_JSON` to the path of the matching file in the build environment. The EAS development profile loads Metro and the preview profile produces a standalone APK. Keep credentials outside version control.
