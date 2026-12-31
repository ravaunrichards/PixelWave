# PixelWave architecture and delivery register

## Product surfaces

- Standalone PixelWave: independently deployable Vite/React application.
- TIKORA PixelWave: mounted as a TIKORA module and launched from the existing navigation.
- Shared services: when integrated, use the host TIKORA Supabase client/session, profile identity, permissions and storage policies. Standalone mode must not require TIKORA credentials.

## Current technical baseline

- React 19 + TypeScript 7 + Vite 8.
- Canvas 2D raster renderer for the first editing surface.
- Layer canvases are maintained separately and composited for preview/export.
- Image processing is client-side in this initial foundation.
- No secrets, server credentials or provider keys belong in the browser bundle.

## Current feature register

| Area | Current state |
|---|---|
| New blank canvas with dimension safety bounds | Implemented |
| Open raster image | Implemented |
| Layer creation, rename, reorder, visibility, opacity, delete, blend modes | Implemented |
| Brush and eraser | Implemented with five original presets: Hard Round, Soft Airbrush, Ink Pen, Pencil and Dry Media |
| Canvas eyedropper and hex colour entry | Implemented |
| Line, rectangle and ellipse tools | Implemented |
| Text overlay | Implemented |
| Per-layer undo/redo | Implemented with bounded in-memory history |
| Brightness, contrast, saturation, hue, warmth and monochrome | Implemented for preview and PNG export |
| Original creative looks | Implemented (six built-in looks) |
| Zoom and PNG, JPEG and WebP export | Implemented (JPEG uses a white matte; browser encoders determine output support) |
| Layered .pxw project save/open | Implemented (version 1; local file, 100-layer and 50-megapixel canvas bounds) |
| Autosave, crash recovery and cloud project persistence | Not yet implemented |
| Selection tools, masks, clipping paths | Not yet implemented |
| Non-destructive adjustment layers and blend modes | Not yet implemented |
| Healing, clone, retouch and liquify | Not yet implemented |
| Vector pen and editable paths | Not yet implemented |
| RAW pipeline, ICC colour management, 16/32-bit pipeline | Not yet implemented |
| PSD/PSB import/export | Not yet implemented |
| Animation and video timeline | Not yet implemented |
| AI-assisted generation and restoration | Not yet implemented; requires provider and safety design |
| Collaboration and comments | Not yet implemented |
| TIKORA authenticated launch and shared profile identity | Implemented in the host integration; projects remain local-only |
| Production hosting and domain | Requires owner-approved hosting configuration |

## Architecture recommendations

1. Keep the editor document model non-destructive. Store ordered layer nodes, transforms, masks, blend modes, filters and source references separately from the rendered preview.
2. Move expensive image operations to Web Workers and WASM; use WebGL2 initially and WebGPU where supported. Keep a CPU fallback.
3. Use tiled rendering and bounded caches for large canvases. Avoid allocating full-resolution duplicate buffers for every UI interaction.
4. Define a versioned PixelWave project format with migration support, autosave, recovery and deterministic export.
5. Keep storage and AI integrations behind server-side adapters. In TIKORA mode, obtain identity from the host session and enforce all storage access with Supabase RLS.
6. Add capability detection and accessible keyboard shortcuts. Do not silently downgrade colour depth or unsupported formats.

## Acceptance and release gates

A feature is complete only when its user workflow, data handling, accessibility, error path and tests are verified. PixelWave CI runs TypeScript/build validation and a Chromium smoke for blank-canvas creation, drawing, layers, creative looks, JPEG/WebP export and `.pxw` save/open. The initial repository scaffold is not a production release. Before production enablement, add browser end-to-end tests, security review, storage/RLS tests, large-image performance checks, mobile-device validation, deployment health checks and an owner-approved domain/provider configuration.
