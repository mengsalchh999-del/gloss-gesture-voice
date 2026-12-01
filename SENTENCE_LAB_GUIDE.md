# PHEASA KAY — Sentence Lab experimental prototype

*Let your hands speak.*

**Important:** This is a research/prototyping step toward sentence-level sign-language recognition, **NOT a general ASL or Khmer Sign Language translator**. It cannot automatically understand unrestricted signed conversation. It compares short, user-labeled signing sequences with examples that the user has recorded.

## Current interface — sentence-focused

The original five-gesture playground and its custom word mappings have been removed from this **development branch**. The app now starts directly in **Sentence Lab** and uses MediaPipe **Hand Landmarker** (plus face/pose models) to collect and match your enrolled signed sequences. This is **not** an unrestricted ASL translation model.

The **Live Auto-Speak** checkbox is beside the **Start Camera** button, not at the bottom of Sentence Lab. The new camera-side status panel displays **Training required**, **Camera off**, **Ready to sign**, **Listening**, **Verifying**, **Speaking**, and **Cooldown**, plus a visible countdown and progress bar. Live Auto-Speak is OFF by default, and becomes available after at least three saved examples of a phrase.

## What's new

- Adds optional Google MediaPipe **Pose Landmarker** alongside existing hand and face tracking. Pose model load is nonfatal; the app still works with hands if pose cannot load.
- **Sentence Lab mode** stores short **temporal** sequences of 2-hand landmarks, selected face blendshapes, and selected arm/shoulder landmarks.
- Lets you add up to 20 English phrase labels and record 3–10 examples per phrase (about 3.4 seconds each).
- Matches a test clip against enrolled examples using normalized coordinates + dynamic time warping (DTW). Unknown/ambiguous matches are deliberately rejected. Distances are **not probabilities**.
- Requires **user confirmation before speech**. Incorrect guesses should be rejected.
- Saves landmark arrays in browser localStorage. Can export/import JSON. Does **not** record actual camera video.
- Removes the old five-gesture mode and mapping editor; Sentence Lab is the only recognition mode.

## How to preview this development branch

This branch **does not change GitHub Pages** until merged.

1. Open the branch in GitHub and download ZIP from Code → Download ZIP, or check out `feature/level3-sentence-lab`.
2. Start a local server in its folder:

   ```bash
   python3 -m http.server 8000
   ```

3. Visit http://localhost:8000 and click **Start camera**. Allow webcam access and wait for models to load.
4. Scroll to **Capture signing over time**. Sentence Lab is the only mode.
5. Add an English phrase label and record at least three examples.
6. Enter an English phrase label (for example, "Can you help me?") and click **Add phrase**.
7. Click **Record example** under that label. Perform an appropriate *authentic* sign-language phrase for the full capture period, with upper body and both hands in view.
8. Repeat with **at least three varied examples**. Add another distinct phrase and train it too for meaningful comparisons.
9. Click **Record test signing**, repeat one of the enrolled sequences, and review the predicted phrase. Click **Confirm & speak** only if correct.
10. Export a JSON backup of your landmark sequences using **Export samples**. Import explicitly replaces the current dataset.

### Optional continuous live auto-speak

1. Start the camera and enter **Sentence Lab** mode.
2. Record at least **three** examples for a phrase. Ideally add two or more distinct phrases and test whether the matcher rejects unfamiliar movements.
3. Enable **Live Auto-Speak** beside **Start Camera**. Check the status panel directly beneath the camera controls. This is **OFF by default**.
4. Sign a trained phrase naturally while the camera runs. The application uses a sliding ~3.4-second window and requires **two consecutive sufficiently close sequence matches** before speaking automatically.
5. After an automatic utterance, **lower both hands** long enough to reset and allow at least **1 second** before another automatic utterance. The app will not repeatedly say the same phrase while the hands stay raised.
6. Disable the checkbox to return to manual recording and confirm-before-speaking. If an auto-spoken phrase is incorrect, add more varied examples, including other phrases, and keep auto-speak off for any important conversation.

**Warning:** Distances are heuristic, not calibrated confidence. Even tight matching can produce mistakes, especially if only one phrase is trained. The live option is intended for supervised demonstrations, **not reliable sign-language translation or communication in emergencies**.

### Known limitations

- The recognition is a **nearest-example sequence matcher**, not a trained neural translation model or linguistically evaluated ASL system.
- Short 3.4-second recordings with simple landmark features cannot reliably translate open-ended conversations, continuous coarticulation, all grammatical facial cues, unseen signs, or arbitrary signers.
- A lack of adequate samples, missing landmarks, left/right variation, unclear clip boundaries, camera angle, lighting, and signer variability can lead to wrong predictions. The similarity distance gate is heuristic, not calibrated confidence.
- Examples are labeled by users, so their correctness as ASL is not verified.
- MediaPipe models load from external CDNs; connection and a modern browser are required.
- Saved landmark vectors are still potentially sensitive biometric/behavioral data. Share exports thoughtfully and obtain signers' consent.
- All browser-local storage is tied to your current browser/device and may disappear if site data is cleared.
- Pose and face models run on the CPU, so low-powered devices can struggle with performance.
- GitHub Pages can host the demo, but **real** continuous sign-language translation requires curated sentence-level video/landmark corpora, validation by native signers, trained temporal/translation models, signer-independent tests, and an honest uncertainty state.

## Future research direction

Evaluate **How2Sign** (https://how2sign.github.io/) and other licensed sentence-level ASL datasets for a separate offline training pipeline. Confirm the research/noncommercial license before use. Prototype model training on segmented videos first, then compare against a held-out **signer-independent** test set. Do not interpret an LLM's fluent rewriting as proof of correct sign-language recognition.

## Development status

This branch is code-complete as an **experimental implementation**, but live webcam/model loading and recognition quality **have not been verified on a physical camera in this environment**. Test locally before merging into the published website.
