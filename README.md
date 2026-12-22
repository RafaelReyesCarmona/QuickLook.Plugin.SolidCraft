# QuickLook.Plugin.SolidCraft (v1.1.0)

> **High-Performance 3D CAD, SolidWorks, SolidCraft, Mesh & G-code Inspection Studio directly inside Windows Explorer.**  
> Built for [QuickLook](https://github.com/QL-Win/QuickLook): select any supported CAD, mesh or G-code file (`.step`, `.stp`, `.p21`, `.iges`, `.igs`, `.brep`, `.sldprt`, `.sldasm`, `.sc`, `.stl`, `.3mf`, `.obj`, `.ply`, `.glb`, `.gltf`, `.gcode`, `.gco`, `.g`) and press **Spacebar** for instant local-first inspection.

[![Version: 1.1.0](https://img.shields.io/badge/Version-1.1.0-EA580C.svg?style=flat-square&logo=github)](https://github.com/RafaelReyesCarmona/QuickLook.Plugin.SolidCraft/releases/latest)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg?style=flat-square)](LICENSE)
[![QuickLook Plugin](https://img.shields.io/badge/QuickLook-Plugin-2ea44f?style=flat-square&logo=windows)](https://github.com/QL-Win/QuickLook)
[![Formats: 13 Families (18 Extensions)](https://img.shields.io/badge/Formats-13%20Families%20(18%20Ext)-0EA5E9.svg?style=flat-square)](#supported-formats-13-families-18-extensions)
[![Core: .NET 4.8 | Three.js 0.187.0 ESM](https://img.shields.io/badge/Core-.NET%204.8%20%7C%20Three.js%200.187.0%20ESM-512BD4.svg?style=flat-square&logo=dotnet)](https://dotnet.microsoft.com/)
[![Fork](https://img.shields.io/badge/Fork-QuickLook.Plugin.StepViewer-6C5CE7.svg?style=flat-square&logo=github)](https://github.com/Mostafa214/QuickLook.Plugin.StepViewer)

---

> **Fork of [QuickLook.Plugin.StepViewer](https://github.com/Mostafa214/QuickLook.Plugin.StepViewer) by [Mostafa Azimi](https://github.com/Mostafa214).**  
> This fork adds native **SolidCraft Design (`.sc`)** file support and is maintained independently at [RafaelReyesCarmona/QuickLook.Plugin.SolidCraft](https://github.com/RafaelReyesCarmona/QuickLook.Plugin.SolidCraft).

---

## What's New in Version 1.1.0

* **G-code Toolpath Viewer:** `.gcode`, `.gco` and `.g` files now open in a dedicated WebGL2 viewer. See [G-code Toolpath Viewer](#g-code-toolpath-viewer).

---

## What's New in Version 1.0.0 (Fork Baseline: v4.5.1)

* **Native SolidCraft Design (`.sc`) Support:** New `scWorker.js` Web Worker parses SolidCraft ZIP containers, reads `cache/preview.bin` (SCMESH02 format: positions f64 + normals f64) for future 3D rendering, and falls back to `cache/thumbnail.png` for instant 2D preview.
* **Rebranded & Re-homed:** All references, auto-update URLs, plugin namespace, and deployment paths updated to `QuickLook.Plugin.SolidCraft`.

### Inherited from v4.5.1 (Upstream StepViewer)
* **Zero-Overlap ISO 7200 / ISO 128-30 / ASME Y14.3 Capture Sheets**, True ISO-E / ASME-A 4-Up Sheets, Synchronized Turntable Video HUD.
* **Free CAD Trackball Orbit, RealView Studio v3, 2D Blueprint Studio, Capture Studio Pro, SolidWorks Intelligence.**

---

## SolidCraft Design (`.sc`) Support

### Overview

SolidCraft is an open-source parametric CAD application by [Tangency Labs](https://github.com/tangency-labs/solidcraft). Its native `.sc` format is a **deflate ZIP archive** containing multiple representations of 3D geometry at different fidelity levels.

### Container Structure

| Entry | Format Tag | Content |
|-------|-----------|---------|
| `container.json` | `solidcraft-container/1` | Container version marker |
| `document.json` | `solidcraft/N` | Parametric feature history (NOT geometry) |
| `cache/model.json` | `solidcraft-model-cache/10` | Body index, byte slices into `bodies.bin`, SHA-256 hashes |
| `cache/bodies.bin` | `SCBREP05` | Exact B-Rep (analytic + NURBS surfaces) — **not parseable** without the `solidcore` kernel |
| `cache/preview.json` | `solidcraft-preview/2` | Preview mesh metadata (names, offsets, lengths) |
| `cache/preview.bin` | `SCMESH02` | Display mesh: positions (f64) + normals (f64). **No triangle indices in current format.** |
| `cache/thumbnail.png` | PNG | Rendered isometric preview (240×180 or 512×384) |

### Current Implementation (Tier 1: Thumbnail Preview)

Since `SCMESH02` does **not** serialize triangle indices (only positions and normals), interactive 3D rendering is not yet possible. The plugin displays the embedded `thumbnail.png` as a static 2D preview with an informative badge.

**How it works:**
1. `scWorker.js` validates ZIP magic (`PK\x03\x04`)
2. Decompresses with `fflate`
3. Attempts `cache/preview.bin` → `parseSCMESH()`:
   - Parses SCMESH02 header (magic, vertex_count, triangle_count, index_count)
   - Parses positions (f64 → Float32Array)
   - Parses normals (f64 → Float32Array)
   - Searches for u32 indices after normals
   - **If indices found** → returns renderable 3D mesh (future-proof)
   - **If no indices** (current SCMESH02) → returns `null` → fallback
4. Falls back to `cache/thumbnail.png` → data URL → displayed in the preview viewport

### Future (Tier 2: Interactive 3D)

The parser is **already prepared** for when SolidCraft adds triangle indices to the preview format (SCMESH03 or SCMESH02+indices). No code changes will be needed — the parser validates the first 9 u32 values after normals and automatically renders if they are valid vertex indices.

**Upstream request:** [File an issue at tangency-labs/solidcraft](https://github.com/tangency-labs/solidcraft) requesting u32 triangle indices in `preview.bin`.

### For Interactive 3D (Workaround)

Export your SolidCraft design to `.stl`, `.step`, `.obj`, or `.glb` from SolidCraft (`File → Export`) and open that file with the plugin for full interactive 3D inspection.

---

## G-code Toolpath Viewer

G-code files are toolpaths, not meshes, so they have their own viewer in `Assets/gcode/` (plain JavaScript and WebGL2, no extra dependencies or build step). The CAD tools and keyboard shortcuts below do not apply to it.

| Feature | Details |
|---------|---------|
| **Layers** | Lowest / highest visible layer sliders |
| **Playback** | Move-by-move replay of the top visible layer, with nozzle marker |
| **Color modes** | Feature, speed, volumetric flow, layer height, filament |
| **Visibility** | Per-feature legend, travel moves, retractions |
| **Statistics** | Size, print time, filament, weight, layers, tool changes, slicer |
| **CNC / laser** | Files that never extrude: `G1/G2/G3` are cuts, `G0` rapids; shows cut length and cutting time |

**Mouse:** drag to orbit, right-drag or `Shift`+drag to pan, wheel to zoom, double-click for the isometric view. The panel also has Iso, Top, Front and Side buttons.

**Slicer data:** feature types, layer breaks, line width and height, print time and filament use are read from slicer comments (PrusaSlicer / OrcaSlicer / Bambu Studio / Cura styles). When they are missing the values are estimated: the time ignores acceleration, and the weight assumes PLA.

**Not supported:** binary `.bgcode`, `.gcode.3mf`, and the CNC extensions `.nc`, `.ngc`, `.tap`.

---

## Architecture & Highlights (Inherited from v4.0.0 - v4.5.1)

### 1. Three.js 0.187.0 ESM Architecture, AgX + MSAA SSAO & Persistent WebView2
* **Modular ES2022 + `esbuild` Pipeline (`src/web/`):** JSDoc-checked ES modules (`core/`, `loaders/`, `render/`, `tools/`, `ui/`, `workers/`, and `main.js`) bundled into `Assets/dist/app.bundle.js` with dynamic lazy export chunks and 7 dedicated IIFE Web Workers (`Assets/dist/workers/`).
* **AgX Studio Rendering & Bilateral SSAO:** Three.js `0.187.0`, `three-mesh-bvh@0.10.0`, `fflate@0.8.3`, `THREE.ColorManagement.enabled = true`, native `THREE.AgXToneMapping`, `THREE.SRGBColorSpace`, MSAA + bilateral SSAO.
* **Persistent WebView2 Profile & `ModelCache_v8`:** Uses `%LOCALAPPDATA%\QuickLook.Plugin.SolidCraft\WebView2_Profile` to retain OpenCASCADE WASM bytecode, split-store IndexedDB geometry, and preferences across QuickLook restarts.

---

### 2. Native SolidWorks Support (`.SLDPRT` & `.SLDASM`) & Grounded Exploded Assemblies
* **Zero-Install SolidWorks Parsing:** Clean-room parser (`solidworksWorker.js`) decodes modern containers and OLE2/`__ZLB` streams.
* **Assembly Hierarchy & Sandboxed Sibling Streaming:** Reads `COMPINSTANCETREE` and `swTransform` matrices.
* **BOM CSV Export & Copy.**
* **Grounded, Collision-Free Exploded View (`X`).**

---

### 3. Capture-Phase Dual-Plane Quarter-Cut Section (`S`)
* Direct whole-plane dragging, disjoint stencil bitmasks, 15° tilt snapping.

---

### 4. Smart Measure v2 & 3D Inspection Overhaul (`M`)
* Single-click precision snapping, live rubberband, ΔX/ΔY/ΔZ triad, wall thickness, min clearance, 3-pt angle, arc R.

---

### 5. Draft Analysis, Printability & 2D Blueprint Studio (`D`)
* Draft angle heatmap, BVH mesh collision, volumetric CoM, overhang heatmap, 3D print estimator, 2D Blueprint Studio with Vector PDF / SVG / DXF export.

---

### 6. Capture Studio Pro, 4-Up ISO 7200 Sheets (`K`) & `Ctrl+K` Command Palette
* 3 export modes, ISO-E/ASME-A 4-up sheets, turntable video, shot packs, 3D format conversion.

---

## Supported Formats (13 Families, 18 Extensions)

| Format Family | Extensions | Worker / Parser Pipeline | Capabilities |
| :--- | :--- | :--- | :--- |
| **STEP** | `.step`, `.stp`, `.p21` | `stepWorker.js` + `occt-import-js.wasm` | AP203/AP214/AP242 B-Rep solids, per-face colors, assembly tree, HLR crease edges |
| **IGES** | `.iges`, `.igs` | `stepWorker.js` + `occt-import-js.wasm` | Surface & solid CAD assemblies, multi-body color extraction |
| **OpenCASCADE B-Rep** | `.brep` | `stepWorker.js` + `occt-import-js.wasm` | Native `DBRep_DrawableShape` / `CASCADE Topology` shapes |
| **SolidWorks Part** | `.sldprt` | `solidworksWorker.js` | `DisplayLists` tessellation, per-face `COLORREF` colors, `PreviewPNG` fallback |
| **SolidWorks Assembly** | `.sldasm` | `solidworksWorker.js` + `cad-sibling` | `COMPINSTANCETREE` transforms, virtual & sibling `.SLDPRT` resolution |
| **SolidCraft Design** | `.sc` | `scWorker.js` + `fflate` | ZIP container, SCMESH02 preview (positions + normals), `thumbnail.png` fallback. 3D rendering ready for future index support. |
| **STL** | `.stl` | `stlWorker.js` + `stlLoader.js` | Binary, padded binary, ASCII, VisCAM/Materialise color |
| **3D Manufacturing Format** | `.3mf` | `meshWorker.js` + `fflate` | Compressed OPC package mesh & multi-part colors |
| **Wavefront OBJ** | `.obj` (+ `.mtl`) | `meshWorker.js` | Polygon meshes, groups, sibling material colors |
| **Stanford PLY** | `.ply` | `meshWorker.js` | ASCII and Binary Little-Endian vertex/face meshes |
| **glTF Binary** | `.glb` | `meshWorker.js` | Embedded PBR materials and binary buffers |
| **glTF JSON** | `.gltf` | `meshWorker.js` | Embedded data URI buffers and PBR materials |
| **G-code Toolpath** | `.gcode`, `.gco`, `.g` | `gcode/gcodeWorker.js` + `gcode/gcodeViewer.js` | Layer-by-layer toolpath view, FDM and CNC / laser |

---

## Keyboard Shortcuts & Controls

| Shortcut | Action | Description |
| :---: | :--- | :--- |
| **`Spacebar`** | **Preview / Close** | Instant QuickLook preview toggle in Windows Explorer |
| **`Ctrl+K`** | **Command Palette** | Fuzzy search for tools, display modes, views, and units |
| **`1` - `4`** | **Standard Views** | Isometric (`1`), Top/Bottom (`2`), Front/Back (`3`), Right/Left (`4`) |
| **`F` / `R`** | **Fit / Reset View** | Auto-fit model or reset to default isometric view |
| **`O` / `U`** | **Projection / Units** | Toggle Orthographic / Perspective or Unit selector |
| **`E` / `W`** | **Edges / Wireframe** | Toggle crease edges or wireframe mesh |
| **`B`** | **Bounding Box** | Toggle 3D bounding envelope and axis dimensions |
| **`M`** | **Smart Measure v2** | Snapping, rubberband, hole diameter, wall thickness, clearance, angle, arc R |
| **`S`** | **Section Cut** | Interactive Dual-Plane Quarter-Cut |
| **`X`** | **Exploded View** | Grounded Radial & Axial assembly explosion |
| **`T`** | **Model Tree** | Assembly hierarchy, BOM CSV export, Isolate, Ghost |
| **`P` / `A` / `K`** | **Mass / Analysis / Capture** | Physical Properties, Draft/Overhang/Blueprint, Capture Studio |
| **`Esc`** | **Hierarchical Close** | Closes Context Menu → Popover → Modal → Palette → Drawer → Tool → Preview |
| **`?`** | **Shortcuts Overlay** | Toggle categorized keyboard shortcuts reference |

---

## Installation

> [!TIP]
> No build tools are required for end users. Download the `.qlplugin` package and open it with QuickLook.

### Method 1: QuickLook One-Click Install (Recommended)
1. **[Download QuickLook.Plugin.SolidCraft.qlplugin](https://github.com/RafaelReyesCarmona/QuickLook.Plugin.SolidCraft/releases/latest/download/QuickLook.Plugin.SolidCraft.qlplugin)** (and optionally [`QuickLook.Plugin.SolidCraft.qlplugin.sha256`](https://github.com/RafaelReyesCarmona/QuickLook.Plugin.SolidCraft/releases/latest/download/QuickLook.Plugin.SolidCraft.qlplugin.sha256) to verify integrity).
2. Select `QuickLook.Plugin.SolidCraft.qlplugin` in Windows Explorer and press **Spacebar**.
3. Click **Install**, then restart QuickLook from the system tray icon (**Restart**).
4. Highlight any supported CAD, mesh or G-code file and press **Spacebar**.

### Method 2: In-App 1-Click Auto-Updater
When a newer release is published on GitHub:
1. An update pill appears in the bottom-right HUD.
2. Click the info button to inspect release highlights.
3. Click the update button to download, verify SHA-256, and apply with an atomic QuickLook restart.

### Method 3: Manual Installation
1. Download `QuickLook.Plugin.SolidCraft.qlplugin` and rename `.qlplugin` to `.zip`.
2. Extract its contents into a folder named `QuickLook.Plugin.SolidCraft` inside your QuickLook plugin directory:
   * **Installer / Portable:** `%APPDATA%\pooi.moe\QuickLook\QuickLook.Plugin\QuickLook.Plugin.SolidCraft\`
   * **Microsoft Store:** `%LOCALAPPDATA%\Packages\21090PaddyXu.QuickLook_egxr34yet59cg\LocalCache\Roaming\pooi.moe\QuickLook\QuickLook.Plugin\QuickLook.Plugin.SolidCraft\`
3. Restart QuickLook.

---

## Architecture & Build from Source

```text
                        Windows Explorer (Spacebar)
                                 │
                                 ▼
                       QuickLook Host Process
                                 │
                                 ▼
    QuickLook.Plugin.SolidCraft (C# .NET Framework 4.8 / WPF)
    ├── StepMetadataParser.cs   (Header & Validation across 18 extensions)
    ├── WebViewEnvironmentManager.cs (Persistent Profile + CSP + cad-stream.local)
    ├── SnapshotExportService.cs (SaveFileDialog Topmost Guard + Win32 Clipboard)
    └── PluginUpdateService.cs  (TLS 1.2/1.3 + SHA-256 + Atomic Staging Deployer)
                                 │
     ┌───────────────────────────┼───────────────────────────┐
     │ WebView2 (Chromium Embedded, strict CSP, offline local-first)
     │                           │                                 │   
[STL / 3MF / OBJ / PLY / GLB] [SLDPRT / SLDASM] [STEP / IGES / BREP]
              │                     │                    │
              ▼                     ▼                    ▼
┌─────────────────────┐ ┌─────────────────────────┐ ┌─────────────────────────┐
│ stlWorker.js &      │ │ solidworksWorker.js     │ │ stepWorker.js           │
│ meshWorker.js       │ │ ├── DisplayLists        │ │ ├── occt-import-js.wasm │
│ ├── Zero-Copy       │ │ ├── COMPINSTANCETREE    │ │ ├── B-Rep Face Colors   │
│ └── Feature Detect  │ │ └── PreviewPNG Fallback │ │ └── Crease HLR Edges    │
└────────┬────────────┘ └────────────┬────────────┘ └────────────┬────────────┘
         │                           │                           │
         │ ┌─────────────────────────┘                           │
         │ │                                                     │
         ▼ ▼                                                     ▼
┌─────────────────────────┐
│ scWorker.js             │
│ ├── fflate (ZIP)        │
│ ├── SCMESH02 parser     │
│ │ (positions + norm)    │
│ ├── Index detection     │
│ │ (future-proof)        │
│ └── thumbnail.png       │
│ fallback                │
└────────────┬────────────┘
             │
             ▼
┌─────────────────────────────────────────────────────────────────────────────────┐
│ Three.js 0.187.0 ESM + esbuild Studio (Assets/dist/app.bundle.js + chunks)      │
│ ├── cadStore.js & modelCache.js (Split-store ModelCache_v8 IndexedDB)           │
│ ├── rendererCore.js & ssaoPipeline.js (AgX Tone Mapping, Bilateral MSAA SSAO)   │
│ ├── sectionEngine.js (Capture-phase Dual-Plane Drag + Stencil Caps)             │
│ ├── explodedView.js (Grounded Anchor + AABB Collision Separation)               │
│ ├── measureEngine.js (3D Snaps, Rubberband, ΔX/ΔY/ΔZ, Pin Badges)               │
│ ├── cadAnalysisEngine.js (MeshBVH Collision, CoM, Draft/Overhang)               │
│ ├── blueprintSvgEngine.js (BVH HLR + 300 DPI PNG / PDF / SVG)                   │
│ └── captureStudioEngine.js & cadInteractionsEngine.js (Export, BOM CSV)         │
└─────────────────────────────────────────────────────────────────────────────────┘
```

G-code files skip this pipeline: `main.js` hands them to `Assets/gcode/gcodeViewer.js`, which parses them in `gcodeWorker.js` and draws them with its own WebGL2 renderer.

### Build & Test Commands
```powershell
npm ci
node scripts/build-web.mjs --prod    # esbuild bundle + lazy chunks + 7 IIFE workers
dotnet build -c Release              # C# .NET Framework 4.8
powershell -ExecutionPolicy Bypass -File .\pack-plugin.ps1 -Install -RestartQuickLook   
```
### Security & Verification
* **100% Offline & Local-First**: All CAD and G-code parsing, geometry tessellation, HLR projection, QR generation, and snapshot rendering execute locally. No CAD file bytes or telemetry leave your machine (GitHub API queried only for version update checks).
* **Strict CSP, Shell Guardrails & Sibling Sandboxing**: `script-src` locked to *'self'* https://step-viewer.local; Windows shell commands allow only validated targets; sibling streaming confined to active directory.
* **SolidCraft ZIP Validation**: `scWorker.js` validates ZIP magic before decompression; `StepMetadataParser.IsScFile()` confirms `cache/` entries exist before dispatching to the worker.

### License & Attribution
Open-source under the MIT License.

* Original project: [QuickLook.Plugin.](https://github.com/Mostafa214/QuickLook.Plugin.StepViewer)StepViewer by [Mostafa Azimi.](https://github.com/Mostafa214)
* This fork: QuickLook.Plugin.SolidCraft — adds SolidCraft .sc support and a G-code toolpath viewer.
* SolidCraft format reference: [tangency-labs/solidcraft](https://github.com/tangency-labs/solidcraft) (format documented as open; SCBREP05 decoder in `solidcore/crates/solidcore-record/src/native.rs`).

### Research & Documentation
* RESEARCH_SOLIDCRAFT_FORMAT.md — Deep technical research on the SolidCraft `.sc` container, SCMESH02, SCBREP05, and implementation architecture.
* RESEARCH_SOLIDWORKS_FORMAT.md — Deep technical research on SolidWorks `.SLDPRT` / `.SLDASM` native formats.