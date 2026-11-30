# GLOSS Level 3 — Sentence Lab experimental prototype

**Important:** This is a research/prototyping step toward sentence-level sign-language recognition, **NOT a general ASL or Khmer Sign Language translator**. It cannot automatically understand unrestricted signed conversation. It compares short, user-labeled signing sequences with examples that the user has recorded.

## What's new

- Adds optional Google MediaPipe **Pose Landmarker** alongside existing hand and face tracking. Pose model load is nonfatal; the app still works with hands if pose cannot load.
- **Sentence Lab mode** stores short **temporal** sequences of 2-hand landmarks, selected face blendshapes, and selected arm/shoulder landmarks.
- Lets you add up to 20 English phrase labels and record 3–10 examples per phrase (about 3.4 seconds each).
- Matches a test clip against enrolled examples using normalized coordinates + dynamic time warping (DTW). Unknown/ambiguous matches are deliberately rejected. Distances are **not probabilities**.
- Requires **user confirmation before speech**. Incorrect guesses should be rejected.
- Saves landmark arrays in browser localStorage. Can export/import JSON. Does **not** record actual camera video.
- Keeps original five-gesture mode available and separate.

## How to preview this development branch

This branch **does not change GitHub Pages** until merged.

1. Open the branch in GitHub and download ZIP from Code → Download ZIP, or check out `feature/level3-sentence-lab`.
2. Start a local server in its folder:

   ```bash
   python3 -m http.server 8000
   ```

3. Visit http://localhost:8000 and click **Start camera**. Allow webcam access and wait for models to load.
4. Scroll to **Capture signing over time**.
5. Change **Recognition mode** to **Sentence Lab**.
6. Enter an English phrase label (for example, "Can you help me?") and click **Add phrase**.
7. Click **Record example** under that label. Perform an appropriate *authentic* sign-language phrase for the full capture period, with upper body and both hands in view.
8. Repeat with **at least three varied examples**. Add another distinct phrase and train it too for meaningful comparisons.
9. Click **Record test signing**, repeat one of the enrolled sequences, and review the predicted phrase. Click **Confirm & speak** only if correct.
10. Export a JSON backup of your landmark sequences using **Export samples**. Import explicitly replaces the current dataset.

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
