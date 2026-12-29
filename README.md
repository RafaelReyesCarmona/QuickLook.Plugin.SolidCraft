# QuickLook.Plugin.SolidCraft (v1.1.1)

> **High-Performance 3D CAD, SolidWorks, SolidCraft, Mesh & G-code Inspection Studio directly inside Windows Explorer.**  
> Built for [QuickLook](https://github.com/QL-Win/QuickLook): select any supported CAD, mesh or G-code file (`.step`, `.stp`, `.p21`, `.iges`, `.igs`, `.brep`, `.sldprt`, `.sldasm`, `.sc`, `.stl`, `.3mf`, `.obj`, `.ply`, `.glb`, `.gltf`, `.gcode`, `.gco`, `.g`) and press **Spacebar** for instant local-first inspection.

[![Version: 1.1.1](https://img.shields.io/badge/Version-1.1.1-EA580C.svg?style=flat-square&logo=github)](https://github.com/RafaelReyesCarmona/QuickLook.Plugin.SolidCraft/releases/latest)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg?style=flat-square)](LICENSE)
[![QuickLook Plugin](https://img.shields.io/badge/QuickLook-Plugin-2ea44f?style=flat-square&logo=windows)](https://github.com/QL-Win/QuickLook)
[![Formats: 13 Families (18 Extensions)](https://img.shields.io/badge/Formats-13%20Families%20(18%20Ext)-0EA5E9.svg?style=flat-square)](#supported-formats-13-families-18-extensions)
[![Core: .NET 4.8 | Three.js 0.187.0 ESM](https://img.shields.io/badge/Core-.NET%204.8%20%7C%20Three.js%200.187.0%20ESM-512BD4.svg?style=flat-square&logo=dotnet)](https://dotnet.microsoft.com/)
[![Fork](https://img.shields.io/badge/Fork-QuickLook.Plugin.StepViewer-6C5CE7.svg?style=flat-square&logo=github)](https://github.com/Mostafa214/QuickLook.Plugin.StepViewer)

---

> **Fork of [QuickLook.Plugin.StepViewer](https://github.com/Mostafa214/QuickLook.Plugin.StepViewer) by [Mostafa Azimi](https://github.com/Mostafa214).**  
> This fork adds native **SolidCraft Design (`.sc`)** file support and is maintained independently at [RafaelReyesCarmona/QuickLook.Plugin.SolidCraft](https://github.com/RafaelReyesCarmona/QuickLook.Plugin.SolidCraft).

---

## What's New in Version 1.1.1

* **SolidCraft `.sc` in interactive 3D:** every body with its name and colour. See [SolidCraft Design Support](#solidcraft-design-sc-support).
* **Auto-updater fixes:** errors are shown with their cause and logged to `%TEMP%\QuickLook_SolidCraft_update.log`.

> If the update button in 1.0.0 or 1.1.0 does nothing, install 1.1.1 once by hand (see [Installation](#installation)).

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

[SolidCraft](https://github.com/tangency-labs/solidcraft) is an open-source parametric CAD. A `.sc` file is a ZIP archive, and the plugin shows its saved display mesh in full interactive 3D, with all the CAD tools (measure, section, exploded view, model tree).

| Interactive 3D view | Section cut (`S`) |
| :---: | :---: |
| [![SolidCraft Sample.sc part in the interactive 3D viewer](docs/images/solidcraft_sc_viewer.png)](docs/images/solidcraft_sc_viewer.png) | [![Section cut through the SolidCraft Sample.sc part](docs/images/solidcraft_sc_section.png)](docs/images/solidcraft_sc_section.png) |

*The part is [`SolidCraft_data/Sample.sc`](SolidCraft_data/Sample.sc).*

| Entry | Content | Used |
|-------|---------|------|
| `cache/preview.json` | `solidcraft-preview/1` or `/2`: body names, colours, slices | Yes |
| `cache/preview.bin` | One slice per body: `SCMESH01`, `SCMESH02` or `SCCOPY01` (placed copy) | Yes |
| `cache/thumbnail.png` | Rendered picture | Fallback |
| `cache/bodies.bin` | Exact B-Rep (needs the SolidCraft kernel) | No |
| `document.json` | Parametric history | No |

**Limits, set by SolidCraft itself:**
- The mesh is saved by *Save* and *Save As* in the SolidCraft window. Scripted saves may omit it.
- SolidCraft leaves it out above 100,000 triangles, 8 MiB or 1,024 bodies, and while a feature has errors. Those files show the thumbnail.
- It is a display mesh: measurements are approximate on curved surfaces.

---

## G-code Toolpath Viewer

G-code files are toolpaths, not meshes, so they have their own viewer in `Assets/gcode/` (plain JavaScript and WebGL2, no extra dependencies or build step). The CAD tools and keyboard shortcuts below do not apply to it.

| Full print, colored by feature | Layer slider at 23 of 109, showing the infill |
| :---: | :---: |
| [![G-code toolpath colored by feature, with print statistics](docs/images/gcode_toolpath_viewer.png)](docs/images/gcode_toolpath_viewer.png) | [![G-code cut at layer 23, showing the sparse infill](docs/images/gcode_layer_infill.png)](docs/images/gcode_layer_infill.png) |

*The same `Sample.sc` part, sliced with PrusaSlicer.*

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
| **SolidCraft Design** | `.sc` | `scWorker.js` + `fflate` | Interactive 3D from the saved display mesh, per-body colours, `thumbnail.png` fallback |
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

### Build from source and install
1. Clone repository: `git clone http:\\`
2. Enter directory:
```powershell
cd ......
node scripts/build-web.mjs 
powershell -ExecutionPolicy Bypass -File .\pack-plugin.ps1 -Install -RestartQuickLook
```

## Fix Windows Blocks

To unlock the QuickLook.Plugin.SolidCraft.dll file, you must remove the Windows security lock from the file properties or using PowerShell.

When you download an add-on from the Internet (such as from GitHub), Windows adds a Mark of the Web that prevents QuickLook from loading it.


### Option 1: From File Properties (Easier)

1. Go to the folder where you saved the plugin (usually `%AppData%\pooi.moe\QuickLook\QuickLook.Plugin\QuickLook.Plugin.SolidCraft` or the *QuickLook.Plugin* folder in your installation).
2. Right-click on the `QuickLook.Plugin.SolidCraft.dll` file and select *Properties*.
3. On the General tab, look at the bottom right (in the Security section).
4. Check the Unlock box and click Apply and then OK.
5. Restart QuickLook completely (close it from the system tray icon next to the watch and open it again).


### Option 2: Unlock the entire folder with PowerShell (If multiple files are locked)

If the plugin includes more .dll files and you want to unlock them all at once:
1. Open the plugin folder in File Explorer.
2. Click the address bar (where the folder path appears), type powershell, and press Enter.
3. In the blue window that opens, paste the following command and press Enter: (Use the code with caution.)
```powershell
Get-ChildItem -Recurse | Unblock-File
```

4. Restart QuickLook to recognize the plugin.

>[!NOTE]
If the "Unlock" box does not appear in the properties, the file may be being blocked by Windows Defender or your antivirus; In that case, you will need to add the QuickLook folder to the security exclusions.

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
    └── PluginUpdateService.cs  (HTTPS + SHA-256 + Atomic Staging Deployer)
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
│ ├── scMeshParser.js     │
│ │ SCMESH01/02, SCCOPY01 │
│ │ bodies + colours      │
│ │                       │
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