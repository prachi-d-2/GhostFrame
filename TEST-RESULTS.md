# Verification report

Test environment: Linux Chromium 131, mobile-sized 390 × 844 viewport, WebGL SwiftShader, a 480 × 640 simulated video camera made from a real portrait, and a local HTTP server on localhost (secure context). The actual bundled MediaPipe model was used; the face geometry was not mocked. The sample portrait and simulated camera file are test inputs, not included in the deliverable. The test fixture is a publicly available MediaPipe sample at https://storage.googleapis.com/mediapipe-assets/portrait.jpg (downloaded separately for testing).

## Passed

- Syntax checks for app.js, core.js, library.js, sw.js.
- Node assertions for aspect-ratio math, crop, mirrored geometry, reference transforms, digital zoom, camera-label classification and presets.
- Start camera and visible preview with browser's simulated camera device. 0.5× correctly disabled when the fake device exposes no ultra-wide camera / corresponding zoom.
- Actual JPEG captures at all requested aspect ratios. Results from the simulated 480 × 640 stream:
  - 1:1 = 480 × 480
  - 6:9 = 427 × 640 (integer-pixel rounding)
  - 4:3 = 480 × 360
  - 9:16 = 360 × 640
  - 16:9 = 480 × 270
  - Full = 480 × 640
  - 3:4 = 480 × 640 (filtered capture)
- Bundled Face Mesh initialized and produced 468 real landmarks on the test portrait and live simulated camera.
- Strong preset became visible and a JPEG with locally processed beauty effects was produced. No face-local effects were skipped on that frame.
- Standalone pixel-level test used the actual tracked face and a 240 × 300 target. Each control altered pixels; the four face-local controls had zero changed border pixels above a 3-level RGB difference. Brightness and glow intentionally affect the full image.
- Library folder creation, saving a reference, filtering, search, moving to Unfiled, deletion, export/import of JSON, reload persistence, and migration of a legacy localStorage reference without removing the original key.
- Actual A–Z sorting of multiple images, folder rename, reference rename, folder deletion preserving both images in Unfiled, and offline app-shell navigation with local IndexedDB library intact.
- Service worker activation.

## Important test limitations

- No physical iPhone 13 Pro Max / iPhone 15 or real iOS Safari hardware was available for this test. Chromium's responsive viewport is not Safari. Real lens enumeration, ultra-wide availability, platform zoom, permission behavior, share-to-Photos, and physical camera FPS are device-specific and not verified on the two phones.
- The filters are original, adjustable cosmetic image effects. They are not Apple's Portrait mode, not Snapchat Lenses, not medical correction, and not equivalent to professional retouching. Face tracking is for one face.
- No benchmark claim is made for real-device latency. Performance is optimized by lazy loading one local model, throttling detection / preview, avoiding per-frame pixel reads in the app renderer, reusing canvases, and pausing in background or dialogs.

## Phone acceptance checklist

On EACH iPhone, open the deployed HTTPS site in Safari, not a local file:
1. Start camera, allow access; verify front camera and Flip to rear.
2. Camera → Available cameras; choose each exposed camera. Verify the lens badge and the actual field of view. If an Ultra Wide camera or zoom down to 0.5 is exposed, use 0.5×; otherwise it should stay disabled.
3. Try 3:4, 6:9, 4:3, 1:1, 9:16. Take a photo and verify the JPEG dimensions and crop.
4. With a face in the frame, try Natural, Strong, each slider, lip/blush colors and Before / after. Verify the same effect is present in saved photo without the reference.
5. Choose a reference, drag, pinch, rotate, mirror, change opacity, toggle grid, timer, take photos. Try clearing the reference.
6. Library → new folder, save, rename, move, sort, search, delete; close/reopen app. Export a backup. Import on a test browser to verify.
7. Install via Add to Home Screen and repeat tests. Verify the iOS share sheet and Save Image option or fallback download.

## Reproducing developer tests (optional)

No dependencies are needed to run the core test besides Node.js:
```
node tests/core.test.cjs
```

Browser tests require Python Playwright and Chromium; these are optional developer tools, not runtime dependencies. On Windows install with `py -m pip install playwright`, then `py -m playwright install chromium`. Use a test fixture folder named testing with a portrait.jpg containing a single visible face, and generate a portrait 480 × 640 Y4M file (requires FFmpeg):
```
ffmpeg -y -loop 1 -i testing/portrait.jpg -vf "scale=480:640:force_original_aspect_ratio=decrease,pad=480:640:(ow-iw)/2:(oh-ih)/2" -t 1 -r 15 -pix_fmt yuv420p testing/face.y4m
```
Start `py -m http.server 8765` from the GhostFrame directory in another terminal. Run `py tests/browser_test.py`, `py tests/effect_test.py` and `py tests/library_test.py`. Optional variables: GHOSTFRAME_TEST_URL, GHOSTFRAME_TEST_FIXTURES, GHOSTFRAME_BROWSER (a custom Chromium executable). These run in isolated browser contexts; do not point test automation at your real reference library.
