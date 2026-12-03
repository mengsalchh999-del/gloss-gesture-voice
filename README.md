# PHEASA KAY — Let your hands speak

An experimental webcam-based signing-to-speech website built with Google MediaPipe. It uses a local **trained-example sequence matcher**, not a general American Sign Language translator.

## Features

- Tracks **two hands, facial movement cues, and body landmarks** in the browser.
- Lets you add up to 20 labeled phrases with 3–10 training examples per phrase.
- Records short movement sequences as landmarks, not webcam video.
- Matches test signing to your own recorded examples and lets you **Confirm & speak**.
- Offers an optional **Live Auto-Speak** toggle **beside Start Camera**, disabled until you've saved at least three training examples for one phrase.
- Shows visible **Ready to sign, Listening, Verifying, Speaking, and Cooldown** states beside the camera, including a one-second cooldown countdown.
- Requires you to lower hands between spoken phrases to limit repetition.
- Keeps a browser-local dataset and supports JSON import/export. Data is **not shared automatically** with other visitors.
- Browser text-to-speech output with no paid voice API.

**The five default gesture cards and their phrase-mapping editor have been removed.** This version focuses only on enrolled signing sequences.

## Try it

1. Open the published GitHub Pages URL, or serve the project locally:
   ```bash
   python3 -m http.server 8000
   ```
2. Open `http://localhost:8000` (or your HTTPS website URL). Start the camera and permit access.
3. Scroll to **Sentence Lab**, add a phrase label, and use **Record example** three or more times while signing that phrase. Avoid training on random gestures while labeling them authentic ASL.
4. Test with **Record test signing**. Confirm a correct phrase to speak.
5. To try hands-free speech, enable **Live Auto-Speak** beside Start Camera. Watch the camera-side status panel. The system tries to speak a trained phrase only after repeated close matches, then requires a short hands-down reset and a **minimum 1-second cooldown**.
6. Export samples before clearing browser site data, changing browser, or moving from localhost to GitHub Pages.

## Important limitations

This is **not** a validated sign-language translator. A language model trained on authentic signed sentences has not been integrated. The 3.4-second recordings and dynamic-time-warping landmark matcher only compare user-labeled sequences; they do not understand ASL grammar or translate arbitrary signs. Matching distances are heuristic and **not calibrated confidence scores**. Even live auto-speak can output the wrong phrase. Do not rely on it for emergencies or high-stakes communication.

For data privacy, movement landmarks stay in local browser storage unless you export the JSON yourself. Since movement and face-related data can be sensitive, share with consent and avoid uploading private examples publicly.

For detailed usage and research limitations, see [SENTENCE_LAB_GUIDE.md](SENTENCE_LAB_GUIDE.md).

MediaPipe reference: https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker/web_js
