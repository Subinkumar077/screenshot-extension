# Snapshot 1.1

Capture a selection directly from the current tab or preview the full page. The ZIP contains a ready-to-load Manifest V3 extension for desktop Edge, Chrome and Brave.

## Install or update

1. Extract the ZIP into a folder you plan to keep. The folder should contain `manifest.json`.
2. Open `edge://extensions` in Edge, `chrome://extensions` in Chrome or `brave://extensions` in Brave.
3. Turn on **Developer mode**. If an old copy is installed from a different folder, disable it to avoid duplicate toolbar icons.
4. Choose **Load unpacked** and select the extracted folder. Pin **Snapshot** to your toolbar.
5. Refresh the website you want to capture.

If you replaced the files in your existing unpacked folder, click **Reload** on the extension card instead of adding it again. No build step or package installation is required.

## Capture an area

Click **Snapshot → Capture area**. Drag a rectangle. Move it by dragging inside it, resize it using the handles, or draw a new box outside it.

| Action | Result |
| --- | --- |
| **Copy**, Enter or Ctrl+C | Puts the selected PNG image on your clipboard and closes the selection. |
| **Save** or Ctrl+S | Downloads the selected PNG and closes the selection. |
| Esc or right-click | Dismisses the selection. |
| Tab and Shift+Tab | Move between the buttons. Enter or Space activates the focused button. |
| P | Opens the optional preview tab with the original visual search feature. |

Use Command in place of Ctrl on macOS. Copy and Save work on the page without opening a preview tab. A failed action keeps your selection available for another try. If a site blocks clipboard access, choose Save or press P to copy from the extension preview.

The size label shows the estimated image dimensions in pixels. The overlay follows the visible viewport and compensates for browser zoom. Zooming can cause the site to rearrange its content underneath the selection. Check the box before copying or saving.

## Capture a full page

Click **Snapshot → Capture full page**. Keep the tab visible while the extension scrolls and stitches the page. Use **Cancel** in the popup to stop. The full-page result opens in a preview tab.

- Choose **Fit width** to read a long page or **Fit page** to see the whole image.
- Use the zoom menu, the plus and minus controls or the + and − keys to change magnification. At 100%, one image pixel occupies one CSS pixel. Click the image to zoom around that point.
- Copy and Save PNG always use the captured image at its original output size. Preview zoom has no effect on the file.
- **Close** or Esc closes the preview and removes its temporary record.

Standard browser zoom works in both capture modes. With trackpad pinch zoom, use Capture area or reset the pinch before starting a full page. Avoid resizing or changing zoom during a full-page capture. If the view changes during stitching, start again.

## Limitations and troubleshooting

- Browser settings, extension stores and some built-in viewers restrict screenshot extensions. Test on a regular HTTPS page. For local file URLs, enable **Allow access to file URLs** in the extension details.
- Save uses your browser's downloads folder and settings. Filenames include the capture type, site and local time.
- Area capture selects the visible part of the page. Full-page capture stitches vertically at the current window width. Pages with nested scrolling, infinite feeds, sticky elements or animations can produce incomplete or changing results.
- Large full-page images can be scaled down to fit the canvas. A note appears in the preview when this happens.

## Permissions and data

The extension uses the original four permissions. **activeTab** gives temporary access to the chosen tab. **scripting** runs the selector or scrolling helper on demand. **downloads** saves PNGs. **clipboardWrite** copies images. Snapshot does not request access to every website.

Direct area captures are processed in memory. Full-page results and explicitly requested previews use the extension's local IndexedDB. New previews trigger cleanup of older records, keeping at most five and pruning records older than six hours. Use the preview's Close button to remove its record immediately.

**Visual search** sends the screenshot to Google Lens only when you request a search. You can review the confirmation and choose whether to remember consent. If the upload does not work, paste the copied image into Lens.

## Developer checks

The extension itself has no runtime dependencies. For the included checks, use Node.js 22.12 or later in this folder.

```sh
node tests/geometry.test.mjs
node tests/area-actions.test.mjs
```

The first suite checks crop coordinates, zoom, stitching, limits, filenames and error handling. The second uses simulated browser APIs to exercise the worker's direct action routing. The optional icon generator in `tools` uses Sharp. The rendered icons are already included.
