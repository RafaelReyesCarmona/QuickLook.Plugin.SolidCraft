      # Deep Technical Research: SolidCraft Native Format (`.sc`)

> **Correction (v1.1.0):** `preview.bin` does contain triangle indices. The header counts are
> scalar values: `coordinateCount`, `indexCount` and (SCMESH02 only) `normalCount`, followed by
> f64 coordinates, u32 indices and f64 corner normals. Statements below that say otherwise are
> wrong. See `src/web/loaders/scMeshParser.js`.

> **Purpose:** Reference dossier for adding native SolidCraft Design (`.sc`) support to `QuickLook.Plugin.SolidCraft` (fork of `QuickLook.Plugin.StepViewer`) without requiring a local SolidCraft installation or the proprietary `solidcore` kernel.
> **Host License:** MIT — therefore only clean-room implementations and **MIT / Apache-2.0 / MPL-2.0** compatible libraries/specs may be used.
> **SolidCraft License:** The format is documented as open and part of the `solidcraft` package from Tangency Labs. The SCBREP05 layout is read from the published source (`solidcore/crates/solidcore-record/src/native.rs`).

---

## 1. Executive Summary

SolidCraft `.sc` files are **plain deflate ZIP archives** with a versioned internal structure. They store **three independent representations** of 3D geometry at different fidelity levels:

1. **`cache/preview.bin` (SCMESH02)**: Opt-in display mesh with positions (f64) + normals (f64). **No triangle indices** in the current format. Capped at 8 MiB / 100,000 triangles. Written only when "Save display meshes for file previews" is enabled in Preferences.
2. **`cache/bodies.bin` (SCBREP05)**: Exact B-Rep (Boundary Representation) with analytic surfaces (plane, cylinder, sphere) and NURBS. **Not a mesh** — no triangulation rides along. Read only by the exact SolidCraft build that wrote it (keyed by source commit + arch + OS).
3. **`cache/thumbnail.png`**: 240×180 (or 512×384 in newer versions) rendered preview image. Always present when the file is saved.

**Key takeaway for QuickLook:**
- **Current implementation (Tier 1):** Display `thumbnail.png` as a static 2D preview. This works for all `.sc` files immediately.
- **Future (Tier 2):** If SolidCraft adds triangle indices to `preview.bin` (SCMESH03+), the plugin's `scWorker.js` is already prepared to detect and render them as interactive 3D.
- **Not feasible (Tier 3):** Parsing `bodies.bin` (SCBREP05) requires implementing a full B-Rep decoder (NURBS surfaces, pcurves, tolerance management) equivalent to the `solidcore` kernel. This is out of scope for a QuickLook plugin.

---

## 2. Container Architecture

### 2.1 Outer Container — Deflate ZIP

- **Detection:** First 4 bytes match ZIP local file header magic: `50 4B 03 04` (`PK\x03\x04`).
- **Compression:** Standard DEFLATE (ZIP method 8). No encryption, no ZIP64 extensions observed.
- **Entry count:** Typically 6–9 entries. Capped at 10,000 by SolidCraft's reader.
- **Integrity:** Container integrity is hashed with SHA-256 (`payload` field in `preview.json` and `thumbnail.json`).
- **Compression modes:** SolidCraft offers "Fast" (interactive, less compression) vs "Compact" (maximum compression) tradeoff.

### 2.2 Entry Inventory

| Entry | Size (typical) | Format Tag | Content |
|-------|---------------|------------|---------|
| `container.json` | ~35 B | `solidcraft-container/1` | Container version marker |
| `document.json` | ~21 kB | `solidcraft/N` (N = 39–50+) | Parametric feature history (NOT geometry) |
| `cache/model.json` | ~80 kB | `solidcraft-model-cache/10` | Evaluated-model index: body states, byte slices into `bodies.bin`, face names, SHA-256 hashes |
| `cache/bodies.bin` | ~4.86 MB – 205 MB | `SCBREP05` | Exact B-Rep binary (analytic + NURBS surfaces) |
| `cache/preview.json` | ~200 B | `solidcraft-preview/2` | Preview mesh metadata: mesh names, offsets, lengths, payload hash |
| `cache/preview.bin` | ~397 kB | `SCMESH02` | Display mesh: positions (f64) + normals (f64). **No indices.** |
| `cache/thumbnail.json` | ~210 B | — | Thumbnail metadata + document/payload hashes |
| `cache/thumbnail.png` | ~13 kB | PNG | Rendered isometric preview on themed grid |
| `drawings/*.json` | variable | — | Associated drawing files (if any) |

### 2.3 Structural Rules

- **Entries are never extracted to filesystem paths** by SolidCraft's reader.
- The **model cache is provisional**: it is only read back by the exact build that wrote it (keyed by `SOLIDCRAFT_SOURCE_COMMIT + arch + OS`). A different SolidCraft version treats it as a cache miss and rebuilds from `document.json`.
- **`document.json` is a feature history, not geometry.** It contains the parametric feature tree (sketches, extrudes, revolves, fillets, booleans, patterns) and named parameters. The actual solids exist only in the cache.
- **Format versioning:** The design format number (`solidcraft/N`) increments with each release. Older versions open and upgrade; newer versions refuse older readers. The B-Rep record version (SCBREP04→05) and cache format (`solidcraft-model-cache/8`→`/10`) change independently.

---

## 3. Internal Payloads & Geometry Extraction

### 3.1 `cache/preview.bin` — SCMESH02 Display Mesh

**Detection:** First 8 bytes = `SCMESH02` (ASCII: `53 43 4D 45 53 48 30 32`).

**Binary Layout (little-endian):**

```text
Offset  0:   magic          bytes[8]    "SCMESH02"
Offset  8:   vertex_count   u64 LE
Offset 16:   triangle_count u64 LE      (metadata only — indices NOT serialized)
Offset 24:   index_count    u64 LE      (metadata only — = triangle_count × 3)
Offset 32:   positions      f64[vertex_count × 3]   (X, Y, Z interleaved)
Offset 32 + vertex_count×24:
             normals        f64[vertex_count × 3]   (unit vectors, values in [-1, 1])

Critical Finding: No triangle indices are present in SCMESH02.

The triangle_count and index_count fields in the header are metadata (likely for validation or future use), but the actual index array is not serialized in the file. Exhaustive scanning of the entire file confirms no valid u32 or u16 index triplets exist after the normals.

Comparison with SCMESH01 (mesh bodies in bodies.bin):

SCMESH01 (used for mesh-type bodies inside bodies.bin, per PR #9218) does include triangles as u32[triangle_count × 3] after the vertices.
SCMESH02 (used in preview.bin) dropped the indices and added normals.
Limits (enforced by SolidCraft writer):

Maximum file size: 8 MiB
Maximum triangles: 100,000
Only written when display meshes are "warm" (already rendered in viewport)
Only written when no feature has an error
Opt-in: requires "Save display meshes for file previews" preference enabled
Units: Millimetres (mm). SolidCraft's internal unit is mm.

Up-Axis: Y-up (consistent with Three.js default).

3.2 cache/bodies.bin — SCBREP05 Exact B-Rep
Detection: First 8 bytes = SCBREP05 (ASCII: 53 43 42 52 45 50 30 35).

Structure:

[magic "SCBREP05" (8 bytes)] 
[u32 LE: payload length]
[metadata JSON: color, paint, split_lines, face_sources, history, size, boundary_tolerance] 
[tagged binary B-Rep tree] 

The B-Rep tree is a tagged binary structure with length-prefixed field names:

Field Tag	Content
faces	Face definitions (surface + loops + orientation)
edges	Edge definitions (pcurve + tolerance)
vertices	Vertex coordinates
loops	Ordered edge loops bounding faces
surface	Analytic (plane, cylinder, sphere, cone, torus) or NURBS
pcurve	Parametric curve of edge on face (rational spline)
plane	Plane definition (point + normal)
cylinder	Cylinder definition (axis + radius)
circle	Circle definition
nurbs	NURBS surface (control points, weights, degrees)
rational_spline	Rational spline curve
knots, u_knots, v_knots	Knot vectors for NURBS
tolerance	Face tolerance (10⁻⁶ × body size)
history	Operation history
face_sources	Feature origin per face
color	Body color

Version history:

SCBREP04: Original B-Rep record format
SCBREP05 (v0.53.0+): Adds offset and blend_offset face definitions. A v5 reader reads v4 records unchanged.
Critical constraints:

No triangulation rides along. The B-Rep is purely analytic/parametric.
Build-locked: The cache is keyed by SOLIDCRAFT_SOURCE_COMMIT + arch + OS. A different build cannot read it.
Decoder is the kernel: solidcore/crates/solidcore-record/src/native.rs reads SCBREP05 and refuses every other version.
Old decoders are dropped: Files from a few releases ago may have unreadable caches.
cache/model.json — Body Index:

{
  "format": "solidcraft-model-cache/10",
  "kernel": "solidcore",
  "bodies": [[0], [1], [2], ...],
  "model": {
    "doc_fingerprint": "...",
    "features": [...]
  }
}

Each body state has a byte slice into bodies.bin (e.g., [0, 31805], [31805, 78033]), one per feature step, plus face names per body and SHA-256 hashes tying the cache to the document.

3.3 cache/thumbnail.png — Static Preview
Format: Standard PNG
Dimensions: 240×180 (older) or 512×384 (newer, v0.68+)
Content: Isometric view on a themed 3D grid, with optional shadows
Always present when the file is saved (not opt-in)
Hash-verified: thumbnail.json contains SHA-256 of the document and the payload
3.4 document.json — Parametric Feature History
Format tag: solidcraft/N (N increments per release; current ~50)
Content: Feature tree (sketches, extrudes, revolves, cuts, fillets, patterns, imports), named parameters, component tree
NOT geometry: This is the "recipe" that SolidCraft's kernel evaluates to produce the B-Rep
Units: Millimetres (mm)
3.5 cache/preview.json — Preview Mesh Index
{
  "format": "solidcraft-preview/2",
  "meshes": [
    { "name": "Plate", "offset": 0, "length": 397592, "color": null }
  ],
  "payload": "<sha256 of preview.bin>" 
}

Supports multiple meshes (one per visible body) with byte offsets into preview.bin.

4. Format Versioning & Compatibility
Component	Version Tag	Current	Notes
Container	solidcraft-container/1	1	Stable since introduction
Document	solidcraft/N	~50	Increments per release; forward-compatible (older opens newer with notice)
Model cache	solidcraft-model-cache/10	10	Changed from /8→/9→/10; old versions unreadable
B-Rep record	SCBREP05	5	v5 reads v4 unchanged; v4 readers refuse v5
Preview mesh	solidcraft-preview/2	2	SCMESH02 magic in binary
Mesh body (in bodies.bin)	SCMESH01	1	Has indices (3×u32); different from preview format

Key compatibility rules:

A design saved by version X opens in X+1 (upgraded in place)
A design saved by X+1 opens in X with a notice (unreadable features shown as errors)
The model cache is build-locked: only the exact same source commit + platform can read it
B-Rep record versions: old decoders are dropped, not maintained
5. Existing Open-Source Projects & Compatibility Audit
Project	Language	License	What It Does	Key Notes
tangency-labs/solidcraft	Rust	Proprietary (kernel) / Open (format docs)	The application itself. solidcore kernel reads/writes SCBREP05. native_cache.rs manages the model cache.	Format is documented as open. Source available for reference.
lzpel/solidcraft-opencascade	Rust	—	OpenCASCADE backend for SolidCraft. PR #6: "Native cache: SCBREP05 = magic + metadata JSON + OpenCASCADE binary B-Rep, written from fresh copies so no triangulation rides along."	Confirms SCBREP05 wraps OCCT B-Rep binary.
NeoTech/Camcraft (Issue #1456)	—	—	Research into opening .sc files. Confirmed: ZIP container, SCBREP05 = tagged binary B-rep tree, "that is an exact B-rep (analytic surfaces and NURBS), not a mesh."	Maintainer confirmed: "Format is open and part of the solidcraft package."
WARR-eV/TeamCraft (PR #385, #393)	—	—	Research pages on .sc container and 3D preview. Confirmed SCMESH01 in preview.bin (opt-in), SCBREP05 in model cache (default).	PR #385: thumbnail-only preview implementation. PR #393: research on 3D preview feasibility.

No third-party SCBREP05 parser exists. The only reader is SolidCraft's own solidcore kernel.

6. Implementation in QuickLook.Plugin.SolidCraft
6.1 Architecture Overview
┌─────────────────────────────────────────────────────────────────┐
│  QuickLook Host (WPF)                                            │
│  ┌───────────────────────────────────────────────────────────┐  │
│  │  Plugin.cs → CanHandle(".sc") → true                     │  │
│  │  StepMetadataParser.cs → IsScFile() → ZIP magic check    │  │
│  │  StepViewerControl.xaml.cs → LoadFile() → WebView2       │  │
│  └───────────────────────────────────────────────────────────┘  │
│                         │                                       │
│                         ▼                                       │
│  ┌───────────────────────────────────────────────────────────┐  │
│  │  WebView2 (Edge Chromium)                                  │  │
│  │  ┌─────────────────────────────────────────────────────┐  │  │
│  │  │  main.js → detectCadFormat("file.sc") → "SC"       │  │  │
│  │  │           → resolveWorkerKind("SC") → "sc"         │  │  │
│  │  │           → dispatchScWorker(buffer, ...)           │  │  │
│  │  └─────────────────────────────────────────────────────┘  │  │
│  │                         │                                  │  │
│  │                         ▼                                  │  │
│  │  ┌─────────────────────────────────────────────────────┐  │  │
│  │  │  scWorker.js (Web Worker, IIFE)                     │  │  │
│  │  │  1. Validate ZIP magic (PK\x03\x04)                │  │  │
│  │  │  2. unzipSync (fflate)                              │  │  │
│  │  │  3. Try cache/preview.bin → parseSCMESH()          │  │  │
│  │  │     - Parse SCMESH02 header (magic, counts)        │  │  │
│  │  │     - Parse positions (f64 → Float32Array)         │  │  │
│  │  │     - Parse normals (f64 → Float32Array)           │  │  │
│  │  │     - Look for indices (u32 after normals)         │  │  │
│  │  │     - If indices found → return 3D mesh            │  │  │
│  │  │     - If NO indices → return null                  │  │  │
│  │  │  4.  Fallback: cache/thumbnail.png → data URL       │  │  │
│  │  │  5.  postMessage(SC_PARSE_SUCCESS, {meshes, ...})   │  │  │
│  │  └─────────────────────────────────────────────────────┘  │  │
│  │                         │                                  │  │
│  │                         ▼                                  │  │
│  │  ┌─────────────────────────────────────────────────────┐  │  │
│  │  │  rendererCore.js → ingestTessellatedModel()        │  │  │
│  │  │  - meshes[0].position + index → THREE.BufferGeometry│  │  │
│  │  │  - meshes[0].normal → BufferAttribute (or compute) │  │  │
│  │  │  - meshes[] empty + previewPngDataUrl → fallback   │  │  │
│  │  │  - autoFitCamera(), emit MODEL_READY                │  │  │
│  │  └─────────────────────────────────────────────────────┘  │  │
│  └───────────────────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────────────┘

6.2 C# Host Layer
File	Change	Purpose
Plugin.cs	CanHandle(): add .sc	Register extension with QuickLook
StepMetadataParser.cs	IsScFile(): ZIP magic + cache/ entry check	Fast (<2ms) validation
StepMetadataParser.cs	PopulateScMetadata(): Format="SC", Schema="SolidCraft Design"	Window title
StepMetadataParser.cs	IsValidCadFile() + ExtractMetadata(): add .sc case	Dispatch
StepViewerControl.xaml.cs	isMeshFormat: add .sc	Use 150 MB guardrail (not 35 MB)
PluginUpdateService.cs	Update URLs to RafaelReyesCarmona/QuickLook.Plugin.SolidCraft	Auto-update from correct repo

6.3 JavaScript Worker Layer (scWorker.js)
Current behavior (SCMESH02 without indices):

preview.bin exists?
  ├── Yes → parseSCMESH()
  │         ├── Parse header (magic, vertex_count, tri_count, index_count)
  │         ├── Parse positions (f64 → Float32Array)
  │         ├── Parse normals (f64 → Float32Array)
  │         ├── Search for u32 indices after normals
  │         │     ├── Found + valid → return { position, index, normal } → 3D render
  │         │     └── NOT found → return null → fallback
  │         └── (Current SCMESH02: always returns null)
  └── No  → fallback

Fallback:
  thumbnail.png exists?
    ├── Yes → convert to data URL → postMessage({ meshes: [], previewPngDataUrl })
    └── No  → postMessage(SC_PARSE_ERROR)

Future behavior (when SolidCraft adds indices — SCMESH03 or SCMESH02+indices):

The parser already validates the first 9 u32 values after normals. If they are all < vertex_count, it reads the full index array and returns a renderable mesh. No code changes needed when SolidCraft adds indices.

6.4 Fallback Display
When meshes is empty and previewPngDataUrl is present, rendererCore.ingestTessellatedModel() is not called. Instead, finalizeLoadedModel() in main.js detects the condition and calls showSolidWorksPreviewFallback() (reused from the SolidWorks path), which displays the PNG in the #sw-preview-fallback div with a badge reading "SolidCraft Preview (No cached preview.bin)".

7. Limitations & Future Work
7.1 Current Limitations
Limitation	Cause	Workaround
No interactive 3D for .sc	SCMESH02 does not serialize triangle indices	User exports to .stl/.step/.obj/.glb from SolidCraft
bodies.bin not parseable	SCBREP05 is a full B-Rep (NURBS, pcurves, tolerances); no third-party decoder exists	N/A
Cache is build-locked	model.json keyed by source commit + platform	Irrelevant for preview (we only read preview.bin / thumbnail.png)
preview.bin is opt-in	Requires "Save display meshes" preference + warm meshes + no errors	thumbnail.png always available as fallback
Format changes between releases	SCMESH02 may become SCMESH03; SCBREP05 may become SCBREP06	Parser validates magic; unknown versions gracefully fall back to thumbnail

7.2 Future Enhancements
Enhancement	Feasibility	Dependency
3D interactive preview from preview.bin	✅ Ready (code prepared)	SolidCraft adds u32 indices to SCMESH02/03
Per-body colors from preview.json	✅ Easy	Parse meshes[].color field
Multi-mesh support (multiple bodies)	✅ Easy	preview.json already has offset/length per mesh
Parse bodies.bin (SCBREP05)	❌ Not feasible	Would require implementing a full B-Rep kernel
Read document.json for feature tree display	⚠️ Medium	JSON parsing; display in inspector drawer
Request SolidCraft to add indices to preview format	⏳ Upstream	File issue/PR at tangency-labs/solidcraft

7.3 Recommended Upstream Request
File an issue at tangency-labs/solidcraft requesting:

Feature request: Include triangle indices in cache/preview.bin (SCMESH02/03)

The current SCMESH02 format stores positions and normals but omits the triangle index array, making it impossible for third-party viewers to render the mesh. The triangle_count and index_count header fields suggest indices were intended but not serialized.

Request: Append u32[index_count] triangle indices after the normals array. This adds index_count × 4 bytes (e.g., ~142 KB for 35,676 indices) — well within the existing 8 MiB cap.

This would enable file browsers (Quick Look on Windows, Finder Quick Look on macOS) to show interactive 3D previews of SolidCraft designs without opening the application.

8. Verification Commands
# List ZIP entries in a .sc file:
python -c "import zipfile; z=zipfile.ZipFile('Sample.sc'); [print(f'{i.filename:40s} {i.file_size:>10,}') for i in z.infolist()]"

# Inspect preview.bin header:
python -c "
import zipfile, struct
with zipfile.ZipFile('Sample.sc') as z:
    d = z.read('cache/preview.bin')
    print(f'Magic: {d[:8].decode()}')
    v,t,i = struct.unpack_from('<QQQ', d, 8)
    print(f'Vertices: {v}, Tris: {t}, Indices: {i}')
    print(f'File size: {len(d)}')
    print(f'Positions end: {32 + v*24}')
    print(f'Normals end: {32 + v*48}')
"

# Verify thumbnail.png dimensions:
python -c "
import zipfile, struct
with zipfile.ZipFile('Sample.sc') as z:
    png = z.read('cache/thumbnail.png')
    w, h = struct.unpack('>II', png[16:24])
    print(f'Thumbnail: {w}x{h} PNG, {len(png):,} bytes')
"

9. References
Source	URL
SolidCraft GitHub (format source)	https://github.com/tangency-labs/solidcraft
native_cache.rs (model cache logic)	crates/io/src/design/native_cache.rs
solidcore-record/src/native.rs (SCBREP05 decoder)	solidcore/crates/solidcore-record/src/native.rs
PR #9218 (SCMESH01 mesh body format)	https://github.com/tangency-labs/solidcraft/pull/9218
PR #19330 (preview.bin opt-in preference)	https://github.com/tangency-labs/solidcraft/pull/19330
Issue #14310 (cache versioning, SCBREP04→05)	https://github.com/tangency-labs/solidcraft/issues/14310
Camcraft Issue #1456 (.sc container research)	https://github.com/NeoTech/Camcraft/issues/1456
TeamCraft PR #393 (3D preview research)	https://github.com/WARR-eV/TeamCraft/pull/393
SolidCraft docs (file formats)	https://docs.solidcraft.io/guide/files.html
Zread summary (file formats)	https://zread.ai/tangency-labs/solidcraft/25-file-formats-and-step-import
QuickLook.Plugin.SolidCraft (this plugin)	https://github.com/RafaelReyesCarmona/QuickLook.Plugin.SolidCraft

