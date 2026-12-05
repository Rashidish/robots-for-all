# Models served from our own domain

Used by the on-device face check on the hand-in screen (submissions spec §3.2, SUB-1c1). Nothing
here is precached: the service worker keeps each file the first time a learner adds a photo.
Each folder's name carries its version, so a cached copy is always the right one.

| Folder | What | Source | Licence |
|---|---|---|---|
| `blazeface-back-1/` | BlazeFace "back" face detector (MediaPipe's back-camera model, 256 × 256), as a TensorFlow.js graph model | Google MediaPipe; converted to TensorFlow.js by Vladimir Mandic, npm `@vladmandic/human-models@3.0.4`, `models/blazeface-back.{json,bin}` (`model.json` renamed) | Apache-2.0 (model); MIT (conversion) |
| `tfjs-wasm-4.22.0/` | TensorFlow.js WebAssembly backend (plain and SIMD) | npm `@tensorflow/tfjs-backend-wasm@4.22.0`, `dist/` (a unit test checks they match the installed package) | Apache-2.0 |

SHA-256:

```
dc9a97fdc50bc43216554bdd69aa3e7b9361a519ee7bdd996a2f69a98a6f9b72  blazeface-back-1/blazeface-back.bin
a765f7b2a6c1d841ecc0b0686e5f51b141b39b7bcdf2888542dc9d9fc4384a87  blazeface-back-1/model.json
```

To update TensorFlow.js: install the new version, copy the two `.wasm` files into a new
`tfjs-wasm-<version>/` folder, delete the old folder and change `WASM_DIR` in
`apps/web/src/submit/faces.ts`.
