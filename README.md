# PixelWave

PixelWave is an independent, professional creative studio being built for image editing, digital painting, compositing and creator workflows. It is also designed to integrate into TIKORA while reusing the authenticated TIKORA session and shared platform services.

## Product direction

PixelWave is intended to grow into a serious non-destructive creative workspace: layered documents, precision selections, masks, retouching, vector tools, color grading, RAW development, motion tools, AI-assisted workflows and professional export. The project must implement these capabilities with original PixelWave code and assets; it must not copy proprietary Adobe binaries, plug-ins, source code, UI artwork or undocumented formats.

## Current implementation

The first runnable foundation provides:
- Create a blank canvas with custom dimensions (up to 50 megapixels) or import a local raster image.
- A full-size canvas workspace with five original brush presets, precise hex colour entry, eraser, canvas eyedropper, line, rectangle, ellipse and text tools.
- Multiple raster layers with visibility, opacity, add and delete controls.
- Per-layer undo and redo for drawing operations.
- Brightness, contrast, saturation, hue, warmth and monochrome adjustments.
- Six original creative looks, with the same adjustments applied to PNG export.
- Editable layer names, layer ordering, opacity and blend modes.
- Versioned `.pxw` layered project save/open.
- Zoom controls and PNG, JPEG and WebP export (JPEG exports use a white background).
- A responsive dark studio shell.

This is a foundation, not a claim that every planned professional feature is already implemented. See [the architecture and delivery register](docs/ARCHITECTURE.md) for the current scope and gates.

## Local development

Requires Node.js 24 or later.

```bash
npm install
npm run dev
npm run typecheck
npm run build
# CI also runs a Chromium editor smoke for canvas, layers, exports and project round-trips
```

## TIKORA integration

The integrated TIKORA build mounts PixelWave as a first-party feature module. Integrated mode must use TIKORA's existing Supabase-authenticated session and profile identity. Standalone mode must remain usable without TIKORA credentials. Secrets are never embedded in frontend code.

## Materials and licensing

See [MATERIALS_AND_PROVENANCE.md](docs/MATERIALS_AND_PROVENANCE.md). The separate PixelWave_Materials repository is retained unchanged as a reference archive. Its Adobe-named binaries and proprietary plug-in formats are not copied into this application. Any third-party resource must be individually reviewed for provenance, license and redistribution rights before use.
