# GhostFrame Studio — complete static PWA

This is the updated version of the original GhostFrame project, with the original icon and reference overlay idea preserved. It is a standalone static web app, not a native iOS camera application. No npm install, app store, Snapchat account, API key, subscription, Mac, server-side code or image upload is required.

## What's new

- Skin smoothing with a face-only mask, under-eye brightening, adjustable lip tint and blush, brightness and glow. Natural, Glam and Strong presets; adjustable intensity and colors; before/after preview.
- Actual face landmarks from the bundled Apache-2.0 MediaPipe Face Mesh model. The live preview and captured JPEG use the same beauty renderer. Effects track one face. They are cosmetic simulations, not Snapchat Lenses or filters from the native Camera app.
- 3:4, 4:3, 6:9, 9:16, 16:9, 1:1, and full camera frame. Ratios are width:height. The preview and JPEG crop match. The shutter does not include references, controls, grids, or countdown.
- Enumerates accessible video cameras; reports active browser camera label and zoom settings. Separate rear ultra-wide, main and tele buttons when available. Device zoom and digital crop are distinct. Front-camera mirror control.
- Reference overlay with opacity, scale, drag, two-finger pinch/rotation, mirror, grid, hide/show, reset and clear. Face alignment compares coordinates after the actual camera crop, mirror and reference transformations.
- Local reference library: save, use, rename, delete, search, sort, create/rename/delete folders, move photos, backup export and import. Deleting a folder moves its images to Unfiled, not the trash. Originals saved in localStorage by the old version are imported once into IndexedDB, without deleting the old key.

## 1. Update your existing hosted project (recommended)

1. Back up your current GhostFrame directory and your original website. Do not clear Safari's site data.
2. Extract this ZIP using Windows' Extract All. Open the inner **GhostFrame** folder.
3. Copy all files from this folder into the same location where your old index.html, icon.jpg, manifest.json, and sw.js are hosted. Replace those files when asked. Include styles.css, core.js, app.js, library.js, the entire nested vendor/face_mesh directory and all its files, and .nojekyll. The tests and README are optional on your hosted site.
4. Deploy to the **same HTTPS origin**, ideally the same URL, to preserve the old saved-reference storage. A different website, browser profile, or Safari vs separate installed PWA may have a different storage container.
5. Open the deployed URL in Safari. Reload after the update; if the previous service worker serves the older version, close every GhostFrame tab/window, reopen the URL and reload again. Do not clear data before verifying that references are migrated or backed up.
6. Open Library once. Older references stored in the previous localStorage key are migrated on that open when the storage container is the same. Export a backup.

## 2. If you need free hosting from scratch

GitHub Pages is one simple option (a public repo is sufficient on GitHub Free). The source files are public; do not upload private photo references, backup JSON, credentials, or personal data to the repo. Your images stored within the app are not uploaded to GitHub.

1. Create a free GitHub account and a public repository called GhostFrame (or use your existing one).
2. Upload the **contents** of the inner GhostFrame folder into the repository's root. Keep folder paths exactly intact, including vendor/face_mesh. You may use GitHub Desktop on Windows for easier folder uploads: clone repository, copy files into local clone, commit, push. The folder must contain index.html at the root. Do not upload only the zip file.
3. Navigate to Settings → Pages → Build and deployment. Choose Deploy from a branch → main → / (root) → Save.
4. Wait for the deployment to succeed; use the published HTTPS URL shown in Settings → Pages. It often looks like https://YOUR-NAME.github.io/GhostFrame/ (replace YOUR-NAME).
5. If using your own hosting, serve .wasm files as application/wasm and do not rewrite the vendor asset URLs to index.html.

Official instructions: https://docs.github.com/en/pages/getting-started-with-github-pages/creating-a-github-pages-site

## 3. Install on both iPhones

1. Open the published HTTPS URL directly in Safari (not an in-app social-media browser).
2. Tap Start camera → Allow. Check Flip, Camera, and available cameras. Test 0.5× and zoom if enabled.
3. Tap Safari's Share menu → Add to Home Screen → turn on Open as Web App if shown → Add. If hidden, scroll down or use Edit Actions.
4. Open GhostFrame from the Home Screen and allow camera access again if prompted.
5. Choose Beauty → Natural or Strong, then adjust individual effect sliders. First model initialization can take a few seconds and downloads the locally hosted model files (not from Snapchat/CDN). Wait for "Face detected".
6. Choose Camera → image ratio; select lens and/or zoom. Set a reference from + Ref or Library.
7. Take a photo. Tap Save / Share photo → Save Image if the iOS share sheet offers it. Otherwise Download JPG and save from Files. References remain separate from your captured photo.

Apple instructions: https://support.apple.com/en-in/guide/iphone/iph42ab2f3a7/ios/27 (or search Apple Support for Add to Home Screen).

## 4. What you can expect from iPhone 13 Pro Max and iPhone 15

Both phones physically have 0.5× ultra-wide rear cameras. The 13 Pro Max has 1× wide and a dedicated 3× telephoto; the regular iPhone 15 has a main camera with a sensor-based 2× option rather than a dedicated 2× lens.

Safari/WebKit determines which camera streams, labels and zoom controls a web app may access. GhostFrame cannot force the same lens set as Apple's Camera app, and browser zoom might be optical, digital, or a browser-managed virtual camera. It does not make a fake 0.5× by shrinking a 1× picture. If 0.5× stays disabled after starting and flipping to rear, the browser did not expose the necessary camera/zoom. Try the available-camera dropdown and iOS updates; there is no guaranteed HTML-only fix. The Tele button only uses a separate exposed telephoto-labelled camera. On the iPhone 15 the 2× camera option may instead be accessible through the camera zoom slider. If using a generic or virtual device, the badge reports the browser label rather than claiming an exact physical lens.

Native Portrait depth, Apple's Camera app photo stack (Smart HDR, ProRAW, Night mode, full 48MP stills), and Snapchat's proprietary Lenses are not provided by this static implementation. Captures are JPEGs from the live video stream, center-cropped to the chosen aspect, optionally digitally zoomed, capped at 2560 pixels on the longer edge (usually a browser stream supplies fewer pixels). A native iOS app would be the route to more direct camera control, but it requires a different build process and still cannot run inside Snapchat or Apple's Camera app.

## 5. Troubleshooting / preservation

- No camera: use HTTPS (or localhost on your Windows PC), allow Safari camera access, and close another camera app. Tap Restart camera.
- Face detection unavailable: allow the first model download, check that the entire vendor directory is deployed, reload, and try good lighting and one face in frame. Facial effects skip frames with no detected face; brightness/glow still work. Makeup/facial retouch are approximations and can be less accurate with occlusions, side profiles, multiple faces, poor lighting and fast motion.
- Poor performance: switch Strong to Natural, hide or clear references when not needed, and close other camera apps/tabs. The renderer uses a 720px maximum preview, 480px maximum model input, throttled inference and a single reusable model. Capture processes a fresh still frame; it can take longer than the preview.
- Storage: references are JPEG-compressed up to 1800px long edge, stored on-device in IndexedDB, not synced automatically between phones. Browser storage can be cleared or evicted. Export a backup before upgrades/clearing site data. Importing a backup adds copies; it does not replace existing references. Import limit: 100MB per backup. Web-app files themselves do not contain any saved private images.
- Offline: after the app shell and model assets have been fetched under the active service worker, they can be served from device cache. Initial use requires internet, and the OS can evict the cache. No third-party CDN is contacted at runtime.
- Old build: verify hosting contains the new files, close/reopen installed app and Safari, then reload. Avoid deleting browser data without a backup.

## Windows local development

If Python is already installed, open Command Prompt in this project directory:

```
py -m http.server 8000
```

Open http://localhost:8000 in your Windows browser. A plain local network HTTP URL such as http://192.168.x.x:8000 opened on an iPhone usually cannot access the camera; use your HTTPS-hosted site instead. No npm installation or Vite build is needed.

## Source layout

- index.html: camera view, controls, reference and comparison dialogs
- styles.css: mobile layout, safe-area padding, accessible control states
- app.js: camera discovery/switching, overlay gestures, Face Mesh, beauty controls, shutter and library UI
- core.js: crop/coordinate geometry and the actual canvas beauty pipeline
- library.js: IndexedDB, old-library migration, backups
- sw.js: service worker and cache handling
- manifest.json and icon.jpg: PWA configuration and original icon
- vendor/face_mesh/: pinned published MediaPipe package, including license and models
- tests/: optional developer checks

MediaPipe Face Mesh 0.4.1633559619 is bundled unmodified from the official npm package. Its Apache-2.0 license is in vendor/face_mesh/LICENSE. All reference and beauty processing occurs on the device.

## Basic developer test

```
node tests/core.test.cjs
```

See TEST-RESULTS.md for test scope and phone-specific acceptance steps.
