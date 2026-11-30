# GLOSS Public Example Library — Owner Publishing Guide

## What this is

GLOSS now supports a **read-only, project-maintainer-curated public library** of user-enrolled signing examples. When a visitor opens the website, the app fetches `shared-signing-library.json` from the same site and lets them choose whether to use the shared examples for matching. This is **not** a continuously trained shared model, an online database, or automatically shared user recordings.

**Current library status: EMPTY. No user's personal samples have been published.**

## How to contribute your own samples safely

1. In GLOSS Sentence Lab, train a phrase with at least three recordings.
2. Click **Export samples (.json)**. This downloads a JSON file to *your computer*; nothing is uploaded by the website.
3. Review the file and decide whether you want to make the movements public. Face/hand/body landmarks can potentially reveal identifying behavior or biometric signals. Never contribute other people's recordings without their explicit informed permission.
4. Check that the phrase uses authentic sign language and is correctly labeled if you intend to describe it as a real ASL or KSL expression. Otherwise label it as a personal gesture example.
5. Submit the file to the project maintainer for review. **This release does not provide an automatic public upload button.** Publishing is an explicit maintainer action.
6. The maintainer merges approved examples into the `phrases` array in `shared-signing-library.json`, keeping the metadata schema unchanged and a unique `id` for each row. The whole public file must have a maximum of 20 phrase entries and each entry must have at least three valid landmark sample sequences.
7. Commit the updated file to the **same branch GitHub Pages publishes**. GitHub Pages will serve the file publicly. All visitors can then load and opt out of the shared library.

## File schema

```json
{
  "format": "gloss-sentence-lab-v1",
  "language": "user-labeled; unverified",
  "featureSize": 71,
  "frames": 24,
  "phrases": [
    {
      "id": "unique-reviewed-id",
      "label": "Example phrase",
      "samples": ["24 frames of 71-number vectors per sample (actual data required)"]
    }
  ]
}
```

The string in the `samples` example above is **illustrative only**, and not valid import data. For a working file use the actual nested numeric arrays from GLOSS's export. For datasets with many contributions, a dedicated managed backend and a separate validation/training pipeline will be needed.

## Important limitations

- The website does **not** upload local samples or merge them into the public library automatically.
- Public example matching only compares landmark sequences; it is **not a sign-language translation model** and has not been evaluated for accuracy across signers.
- Browser localStorage is device- and origin-specific. Local, imported, and shared data are kept distinct.
- The public library is explicitly marked **unverified**. Do not imply that an arbitrary English label certifies authentic ASL or Khmer Sign Language.
- A public file may be accessible to anyone on the internet. Publishing cannot be treated as private or readily reversible once copied.
- Changing the published JSON file takes effect for new page loads; visitors can opt out of shared example recognition.

## Next phase

For a scalable community learning platform, implement a consent screen, accounts and contributor permissions, authenticated uploads, moderation, retention/deletion policy, provenance, and periodic signer-independent training/validation of a properly trained sequence model.
