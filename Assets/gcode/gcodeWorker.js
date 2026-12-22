/**
 * G-code parser worker (classic script, no dependencies, no build step).
 * In:  { buffer: ArrayBuffer }
 * Out: { ok: true, model } | { ok: false, message } | { progress: 0..1 }
 *
 * Handles FDM toolpaths (Prusa/Orca/Bambu/Cura comments) and, when the file
 * never extrudes, CNC/laser programs where G1/G2/G3 are the cutting moves.
 */
'use strict';

const FEATURES = [
  'Other', 'Outer wall', 'Inner wall', 'Overhang wall', 'Sparse infill', 'Solid infill',
  'Top surface', 'Bridge', 'Gap fill', 'Skirt / Brim', 'Support', 'Support interface',
  'Prime tower', 'Ironing', 'Custom', 'Cut'
];
const CUT = 15;

function featureIndex(name) {
  const n = name.toLowerCase();
  if (n.includes('support')) return n.includes('interface') ? 11 : 10;
  if (n.includes('overhang')) return 3;
  if (n.includes('external perimeter') || n.includes('outer') || n === 'wall-outer') return 1;
  if (n.includes('perimeter') || n.includes('inner wall') || n === 'wall-inner') return 2;
  if (n.includes('top') || n === 'skin') return 6;
  if (n.includes('bridge')) return 7;
  if (n.includes('solid') || n.includes('bottom')) return 5;
  if (n.includes('infill') || n === 'fill') return 4;
  if (n.includes('gap')) return 8;
  if (n.includes('skirt') || n.includes('brim')) return 9;
  if (n.includes('tower')) return 12;
  if (n.includes('ironing')) return 13;
  if (n.includes('custom')) return 14;
  return 0;
}

class Buf {
  constructor(Type, size = 1 << 14) { this.a = new Type(size); this.n = 0; }
  reserve(k) {
    if (this.n + k <= this.a.length) return;
    const next = new this.a.constructor(Math.max(this.a.length * 2, this.n + k));
    next.set(this.a);
    this.a = next;
  }
  push(v) { this.reserve(1); this.a[this.n++] = v; }
  done() { return this.a.slice(0, this.n); }
}

/** "1d 2h 3m 4s" -> seconds */
function parseDuration(text) {
  let total = 0;
  const re = /(\d+(?:\.\d+)?)\s*([dhms])/g;
  let m;
  while ((m = re.exec(text))) total += Number(m[1]) * { d: 86400, h: 3600, m: 60, s: 1 }[m[2]];
  return total || null;
}

/** @param {boolean} cnc  true = no extruder: G1/G2/G3 cut, G0 travels. */
function createParser(cnc) {
  const pos = new Buf(Float32Array);     // x0 y0 z0 x1 y1 z1
  const dim = new Buf(Float32Array);     // width height speed(mm/s) flow(mm3/s)
  const kind = new Buf(Uint8Array);      // feature, tool
  const travel = new Buf(Float32Array);  // x0 y0 z0 x1 y1 z1
  const retract = new Buf(Float32Array); // x y z
  const layers = [];                     // { z, seg, travel, retract }

  let x = 0, y = 0, z = 0, e = 0, f = 1500;
  let absXYZ = true, absE = true, unit = 1, tool = 0, motion = null;
  let feature = 0, width = 0, height = 0, fixedHeight = false;
  let hasLayerComments = false, layerPending = false, lastLayerZ = 0, layerZ = null;
  let time = 0, filamentMm = 0, cutLength = 0, toolChanges = 0, extrudes = false;
  let slicerTime = null, slicerMm = null, slicerG = null, slicer = null;
  let diameter = 1.75, colours = null;

  function openLayer() {
    layers.push({ z, seg: kind.n / 2, travel: travel.n / 6, retract: retract.n / 3 });
  }

  function comment(c) {
    let m;
    if ((m = /^\s*(?:TYPE|FEATURE)\s*:\s*(.+)/i.exec(c))) { feature = featureIndex(m[1].trim()); return; }
    if (/^\s*(?:LAYER_CHANGE|CHANGE_LAYER|LAYER\s*:\s*-?\d+)/i.test(c)) {
      // The first layer comment discards any layers guessed from the start G-code.
      if (!hasLayerComments) { hasLayerComments = true; layers.length = 0; }
      layerPending = true;
      fixedHeight = false;
      return;
    }
    if ((m = /^\s*(?:LINE_)?WIDTH\s*:\s*([\d.]+)/i.exec(c))) { width = Number(m[1]); return; }
    if ((m = /^\s*(?:HEIGHT|LAYER_HEIGHT)\s*:\s*([\d.]+)/i.exec(c))) { height = Number(m[1]); fixedHeight = true; return; }
    if ((m = /filament_diameter\s*[=:]\s*([\d.]+)/i.exec(c))) { diameter = Number(m[1]) || diameter; return; }
    if ((m = /(?:filament_colour|extruder_colour)\s*=\s*(#.*)/i.exec(c))) { colours = m[1].split(';').map((s) => s.trim()); return; }
    if ((m = /total estimated time\s*:\s*([^;]+)/i.exec(c)) ||
        (m = /estimated printing time(?: \(normal mode\))?\s*=\s*(.+)/i.exec(c))) { slicerTime = parseDuration(m[1]); return; }
    if ((m = /^\s*TIME\s*:\s*(\d+)/.exec(c))) { slicerTime = Number(m[1]); return; }
    if ((m = /(?:total )?filament (?:used|length) \[(mm|g)\]\s*[=:]\s*([\d.,\s]+)/i.exec(c))) {
      const sum = m[2].split(',').reduce((s, v) => s + (Number(v) || 0), 0);
      if (m[1] === 'mm') slicerMm = sum; else slicerG = sum;
      return;
    }
    if ((m = /^\s*Filament used\s*:\s*([\d.]+)m\b/i.exec(c))) { slicerMm = Number(m[1]) * 1000; return; }
    if (!slicer && (m = /generated (?:by|with)\s+(.+?)(?:\s+on\s+.*)?$/i.exec(c))) slicer = m[1].trim();
  }

  function addSegment(x0, y0, z0, x1, y1, z1, w, h, speed, flow, type) {
    // Element by element: this runs millions of times and must not allocate.
    pos.reserve(6);
    const p = pos.a, i = pos.n;
    p[i] = x0; p[i + 1] = y0; p[i + 2] = z0; p[i + 3] = x1; p[i + 4] = y1; p[i + 5] = z1;
    pos.n = i + 6;
    dim.reserve(4);
    const d = dim.a, j = dim.n;
    d[j] = w; d[j + 1] = h; d[j + 2] = speed; d[j + 3] = flow;
    dim.n = j + 4;
    kind.reserve(2);
    kind.a[kind.n++] = type; kind.a[kind.n++] = tool;
  }

  function addRetract() {
    retract.reserve(3);
    retract.a.set([x, y, z], retract.n);
    retract.n += 3;
  }

  /** Splits a G2/G3 XY arc (I/J or R form) into chords. */
  function arcPoints(args, nx, ny, nz, clockwise) {
    let cx, cy;
    if (args.R !== undefined) {
      const r = args.R * unit, dx = nx - x, dy = ny - y, d = Math.hypot(dx, dy);
      if (!d) return [[nx, ny, nz]];
      const h = Math.sqrt(Math.max(0, r * r - d * d / 4)) * ((clockwise ? -1 : 1) * Math.sign(r));
      cx = x + dx / 2 - dy / d * h;
      cy = y + dy / 2 + dx / d * h;
    } else {
      cx = x + (args.I || 0) * unit;
      cy = y + (args.J || 0) * unit;
    }
    const r = Math.hypot(x - cx, y - cy);
    if (!r) return [[nx, ny, nz]];
    const a0 = Math.atan2(y - cy, x - cx);
    let sweep = Math.atan2(ny - cy, nx - cx) - a0;
    if (clockwise) { if (sweep >= -1e-6) sweep -= 2 * Math.PI; }
    else if (sweep <= 1e-6) sweep += 2 * Math.PI;
    const steps = Math.max(
      Math.min(360, Math.ceil(Math.abs(sweep) * r / 0.8)),
      Math.ceil(Math.abs(sweep) / (Math.PI / 18)));
    const pts = [];
    for (let i = 1; i < steps; i++) {
      const t = i / steps, a = a0 + sweep * t;
      pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a), z + (nz - z) * t]);
    }
    pts.push([nx, ny, nz]);
    return pts;
  }

  function move(code, args) {
    const axis = (key, cur) => args[key] === undefined ? cur : (absXYZ ? args[key] * unit : cur + args[key] * unit);
    const nx = axis('X', x), ny = axis('Y', y), nz = axis('Z', z);
    if (args.F !== undefined && args.F > 0) f = args.F * unit;
    let de = 0;
    if (args.E !== undefined) {
      const ne = absE ? args.E * unit : e + args.E * unit;
      de = ne - e;
      e = ne;
    }
    const isArc = code >= 2;
    const moved = isArc ? (args.I !== undefined || args.J !== undefined || args.R !== undefined || nx !== x || ny !== y || nz !== z)
      : (nx !== x || ny !== y || nz !== z);
    const speed = f / 60;

    if (!moved) {
      if (de < 0) addRetract();
      time += Math.abs(de) / speed;
      filamentMm += de;
      return;
    }

    const points = isArc ? arcPoints(args, nx, ny, nz, code === 2) : [[nx, ny, nz]];
    let length = 0, px = x, py = y, pz = z;
    for (const p of points) {
      length += Math.hypot(p[0] - px, p[1] - py, p[2] - pz);
      px = p[0]; py = p[1]; pz = p[2];
    }
    time += length / speed;
    filamentMm += de;

    const printing = cnc
      ? code > 0 && length > 0
      : de > 0 && length > 0 && (nx !== x || ny !== y || isArc);
    if (de > 0) extrudes = true;

    if (cnc) {
      if (printing) cutLength += length;
    } else if (printing) {
      if (hasLayerComments) {
        if (layerPending || !layers.length) {
          z = nz; openLayer(); layerPending = false;
          if (!fixedHeight && nz > lastLayerZ) height = nz - lastLayerZ;
          lastLayerZ = nz; layerZ = nz;
          layers[layers.length - 1].z = nz;
        }
      } else if (layerZ === null || Math.abs(nz - layerZ) > 1e-4) {
        height = nz > lastLayerZ ? nz - lastLayerZ : (height || 0.2);
        lastLayerZ = nz; layerZ = nz;
        openLayer();
        layers[layers.length - 1].z = nz;
      }
    }

    const h = height > 0 && height < 2 ? height : 0.2;
    const area = printing ? de * Math.PI * diameter * diameter / 4 / length : 0;
    const w = width || Math.min(2, Math.max(0.15, area / h || 0.4));
    px = x; py = y; pz = z;
    for (const p of points) {
      if (printing) {
        addSegment(px, py, pz, p[0], p[1], p[2], cnc ? 0.4 : w, cnc ? 0.4 : h, speed, area * speed, cnc ? CUT : feature);
      }
      else {
        travel.reserve(6);
        travel.a.set([px, py, pz, p[0], p[1], p[2]], travel.n); travel.n += 6;
      }
      px = p[0]; py = p[1]; pz = p[2];
    }
    // Retract while wiping
    if (de < 0) addRetract();
    x = nx; y = ny; z = nz;
  }

  const WORD = /([A-Z])\s*([-+]?(?:\d+\.?\d*|\.\d+))/g;

  function line(raw) {
    const semi = raw.indexOf(';');
    let code = raw;
    if (semi >= 0) { code = raw.slice(0, semi); comment(raw.slice(semi + 1)); }
    if (code.indexOf('(') >= 0) code = code.replace(/\([^)]*\)/g, ' ');
    code = code.toUpperCase();
    const star = code.indexOf('*');
    if (star >= 0) code = code.slice(0, star);

    WORD.lastIndex = 0;
    let m, g = null, mcode = null, t = null;
    const args = {};
    while ((m = WORD.exec(code))) {
      const v = Number(m[2]);
      if (m[1] === 'G') {
        if (v === 90) { absXYZ = true; absE = true; }
        else if (v === 91) { absXYZ = false; absE = false; }
        else if (v === 20) unit = 25.4;
        else if (v === 21) unit = 1;
        else g = v;
      } else if (m[1] === 'M') mcode = v;
      else if (m[1] === 'T') t = v;
      else if (m[1] !== 'N') args[m[1]] = v;
    }

    if (mcode !== null) {
      if (mcode === 82) absE = true;
      else if (mcode === 83) absE = false;
      else if (mcode === 6 && t !== null) toolChanges++;
      // Other M commands carry parameters that must not be read as moves.
      if (mcode !== 6) return;
    }
    // Ignore Marlin/Bambu pseudo tools such as T255 or T1000.
    if (t !== null && t >= 0 && t < 32) { if (t !== tool && mcode === null) toolChanges++; tool = t; }

    if (g === 0 || g === 1 || g === 2 || g === 3) { motion = g; move(g, args); }
    else if (g === 92) {
      if (args.E !== undefined) e = args.E * unit;
      if (args.X !== undefined) x = args.X * unit;
      if (args.Y !== undefined) y = args.Y * unit;
      if (args.Z !== undefined) z = args.Z * unit;
    } else if (g === 28) {
      const all = !/[XYZ]/.test(code);
      if (all || /X/.test(code)) x = 0;
      if (all || /Y/.test(code)) y = 0;
      if (all || /Z/.test(code)) z = 0;
    } else if (g === 10 && args.P === undefined && args.L === undefined) {
      addRetract();
    } else if (g === null && mcode === null && motion !== null &&
      (args.X !== undefined || args.Y !== undefined || args.Z !== undefined)) {
      move(motion, args); // modal CNC line such as "X10 Y5"
    }
  }

  return {
    line,
    extrudes: () => extrudes,
    result() {
      const segments = kind.n / 2;
      if (!segments && !travel.n) throw new Error('No toolpath moves (G0/G1/G2/G3) found in this file.');
      if (!layers.length) layers.push({ z });
      layers[0] = { z: layers[0].z, seg: 0, travel: 0, retract: 0 };
      return {
        cnc,
        features: FEATURES,
        pos: pos.done(), dim: dim.done(), kind: kind.done(),
        travel: travel.done(), retract: retract.done(), layers,
        stats: {
          time: slicerTime || time, timeFromSlicer: Boolean(slicerTime),
          filamentMm: slicerMm ?? filamentMm,
          filamentG: slicerG ?? (slicerMm ?? filamentMm) * Math.PI * diameter * diameter / 4 * 1.24 / 1000,
          massFromSlicer: slicerG !== null,
          cutLength, toolChanges, slicer, colours
        }
      };
    }
  };
}

/** Parses a whole file. `onLine` input is decoded in chunks to avoid one giant string. */
function parseGcode(buffer, onProgress) {
  const bytes = new Uint8Array(buffer);
  if (bytes.subarray(0, 4096).includes(0)) throw new Error('This is a binary file (for example .bgcode), not plain-text G-code.');
  const eachLine = (fn, progress) => {
    const decoder = new TextDecoder('utf-8');
    const CHUNK = 4 * 1024 * 1024;
    let rest = '';
    for (let off = 0; off < bytes.length; off += CHUNK) {
      const lines = (rest + decoder.decode(bytes.subarray(off, off + CHUNK), { stream: true })).split(/\r\n|\n|\r/);
      rest = lines.pop();
      for (const l of lines) fn(l);
      if (progress) progress(Math.min(1, (off + CHUNK) / bytes.length));
    }
    rest += decoder.decode();
    if (rest) fn(rest);
  };

  const fdm = createParser(false);
  eachLine(fdm.line, onProgress);
  if (fdm.extrudes()) return fdm.result();
  // Never extruded: read it again as a CNC / laser program.
  const cnc = createParser(true);
  eachLine(cnc.line);
  return cnc.result();
}

if (typeof self !== 'undefined' && typeof self.postMessage === 'function') {
  self.onmessage = (ev) => {
    try {
      const model = parseGcode(ev.data.buffer, (progress) => self.postMessage({ progress }));
      self.postMessage({ ok: true, model },
        [model.pos.buffer, model.dim.buffer, model.kind.buffer, model.travel.buffer, model.retract.buffer]);
    } catch (err) {
      self.postMessage({ ok: false, message: String((err && err.message) || err) });
    }
  };
}
