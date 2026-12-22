/**
 * Self-contained G-code toolpath viewer (WebGL2, no dependencies).
 * Exposes window.GcodeViewer = { isGcodeFile, load, hide }.
 */
(function () {
  'use strict';

  const COLORS = [
    '#9ca3af', '#f97316', '#facc15', '#3b82f6', '#b91c1c', '#a855f7', '#ef4444', '#38bdf8',
    '#e5e7eb', '#14b8a6', '#22c55e', '#15803d', '#a3a3a3', '#f9a8d4', '#64748b', '#fb923c'
  ];
  const TOOL_COLORS = ['#f97316', '#38bdf8', '#22c55e', '#e11d48', '#a855f7', '#facc15', '#f9fafb', '#64748b'];
  const RAMP = ['#2b59ff', '#22d3ee', '#4ade80', '#facc15', '#ef4444'];
  // dim[] offsets for the numeric color modes
  const MODES = {
    speed: { label: 'Speed', field: 2, unit: 'mm/s' },
    flow: { label: 'Volumetric flow', field: 3, unit: 'mm³/s' },
    height: { label: 'Layer height', field: 1, unit: 'mm' }
  };

  const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) || 0);
  const RAMP_RGB = RAMP.map(rgb);

  const TUBE_VS = `#version 300 es
  layout(location=0) in vec3 corner;   // x: 0 start / 1 end, y: side, z: up
  layout(location=1) in vec3 a;
  layout(location=2) in vec3 b;
  layout(location=3) in vec2 size;
  layout(location=4) in vec4 color;
  uniform mat4 mvp;
  out vec3 vColor;
  void main() {
    vec3 dir = b - a;
    float len = length(dir);
    dir = len > 1e-6 ? dir / len : vec3(1, 0, 0);
    vec3 side = abs(dir.z) > 0.99 ? vec3(1, 0, 0) : normalize(cross(dir, vec3(0, 0, 1)));
    vec3 up = cross(side, dir);
    vec3 offset = side * corner.y * size.x * 0.5 + up * corner.z * size.y * 0.5;
    vec3 base = mix(a, b, corner.x) + dir * (corner.x * 2.0 - 1.0) * size.x * 0.2;
    // Extrusion top is at the nozzle height, so shift half a layer down.
    vec3 p = base + offset - vec3(0, 0, size.y * 0.5);
    vec3 n = normalize(side * corner.y / max(size.x, 0.01) + up * corner.z / max(size.y, 0.01));
    float light = 0.5 + 0.35 * max(dot(n, normalize(vec3(0.4, -0.6, 0.7))), 0.0) + 0.2 * abs(n.z);
    vColor = color.rgb * light;
    gl_Position = color.a < 0.5 ? vec4(2, 2, 2, 1) : mvp * vec4(p, 1);
  }`;
  const LINE_VS = `#version 300 es
  layout(location=0) in vec3 p;
  uniform mat4 mvp; uniform vec4 tint; uniform float pointSize;
  out vec3 vColor;
  void main() { vColor = tint.rgb; gl_Position = mvp * vec4(p, 1); gl_PointSize = pointSize; }`;
  const FS = `#version 300 es
  precision mediump float;
  in vec3 vColor; out vec4 frag;
  void main() { frag = vec4(vColor, 1); }`;

  let ui = null;          // DOM and GL handles, created on first use
  let model = null;
  let worker = null;
  let loadSeq = 0;
  let abort = null;
  let playTimer = null;
  let frame = 0;
  const state = {
    mode: 'feature', hidden: new Set(), travel: false, retract: false,
    low: 0, high: 0, move: 0, yaw: -0.8, pitch: 0.6, dist: 200, target: [0, 0, 0]
  };

  const isGcodeFile = (name) => /\.(gcode|gco|g)$/i.test(String(name || ''));

  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function program(gl, vs) {
    const p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, FS]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    return p;
  }

  function createUi() {
    const root = el('div', 'gc-root');
    const canvas = el('canvas');
    const info = el('div', 'gc-panel gc-info');
    const side = el('div', 'gc-panel gc-side');
    const layersBox = el('div', 'gc-layers');
    const bottom = el('div', 'gc-panel gc-bottom');
    const msg = el('div', 'gc-msg');

    const range = (title) => {
      const input = el('input');
      input.type = 'range';
      input.min = '0';
      input.title = title;
      input.setAttribute('aria-label', title);
      return input;
    };
    const low = range('Lowest visible layer');
    const high = range('Highest visible layer');
    layersBox.append(low, high);
    const play = el('button', '', '▶');
    play.title = 'Play current layer';
    const move = range('Move within layer');
    const label = el('span', 'gc-layerlabel');
    bottom.append(play, move, label);
    root.append(canvas, info, side, layersBox, bottom, msg);
    document.body.appendChild(root);

    const gl = canvas.getContext('webgl2', { antialias: true, preserveDrawingBuffer: true });
    if (!gl) throw new Error('WebGL2 is not available.');
    const tube = program(gl, TUBE_VS);
    const line = program(gl, LINE_VS);

    // Diamond cross-section prism: 4 faces, 8 triangles.
    const ring = [[1, 0], [0, 1], [-1, 0], [0, -1]];
    const corners = [];
    for (let i = 0; i < 4; i++) {
      const p = ring[i], q = ring[(i + 1) % 4];
      corners.push(0, ...p, 1, ...p, 1, ...q, 0, ...p, 1, ...q, 0, ...q);
    }
    const cornerBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, cornerBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(corners), gl.STATIC_DRAW);

    ui = {
      root, canvas, info, side, low, high, move, play, label, msg, gl, tube, line, cornerBuf,
      buffers: {}, tubeVao: gl.createVertexArray(), lineVao: gl.createVertexArray()
    };

    low.addEventListener('input', () => setLayers(Number(low.value), Math.max(Number(low.value), state.high)));
    high.addEventListener('input', () => setLayers(Math.min(state.low, Number(high.value)), Number(high.value)));
    move.addEventListener('input', () => { stopPlay(); state.move = Number(move.value); requestDraw(); });
    play.addEventListener('click', togglePlay);
    bindCamera(canvas);
    new ResizeObserver(requestDraw).observe(root);
  }

  function bindCamera(canvas) {
    let drag = null;
    canvas.addEventListener('pointerdown', (ev) => {
      drag = { x: ev.clientX, y: ev.clientY, pan: ev.button !== 0 || ev.shiftKey };
      canvas.setPointerCapture(ev.pointerId);
    });
    canvas.addEventListener('pointermove', (ev) => {
      if (!drag) return;
      const dx = ev.clientX - drag.x, dy = ev.clientY - drag.y;
      drag.x = ev.clientX; drag.y = ev.clientY;
      if (drag.pan) {
        const k = state.dist * 0.73 / Math.max(1, canvas.clientHeight);
        const { right, up } = basis();
        state.target = state.target.map((v, i) => v - right[i] * dx * k + up[i] * dy * k);
      } else {
        state.yaw -= dx * 0.008;
        state.pitch = Math.max(-1.55, Math.min(1.55, state.pitch + dy * 0.008));
      }
      requestDraw();
    });
    const end = () => { drag = null; };
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
    canvas.addEventListener('contextmenu', (ev) => ev.preventDefault());
    canvas.addEventListener('wheel', (ev) => {
      ev.preventDefault();
      state.dist = Math.max(2, Math.min(20000, state.dist * Math.exp(ev.deltaY * 0.001)));
      requestDraw();
    }, { passive: false });
    canvas.addEventListener('dblclick', () => setView('iso'));
  }

  function basis() {
    const cp = Math.cos(state.pitch), sp = Math.sin(state.pitch);
    const cy = Math.cos(state.yaw), sy = Math.sin(state.yaw);
    return {
      back: [cp * sy, -cp * cy, sp],   // from target to eye
      right: [cy, sy, 0],
      up: [-sp * sy, sp * cy, cp]
    };
  }

  function viewProjection() {
    const { back, right, up } = basis();
    const eye = state.target.map((v, i) => v + back[i] * state.dist);
    const dot = (a) => a[0] * eye[0] + a[1] * eye[1] + a[2] * eye[2];
    const f = 1 / Math.tan(20 * Math.PI / 180);
    const aspect = ui.canvas.width / Math.max(1, ui.canvas.height);
    const near = Math.max(0.1, state.dist / 100), far = state.dist * 20 + 2000;
    const A = (far + near) / (near - far), B = 2 * far * near / (near - far);
    const sx = f / aspect;
    // projection * view, column-major
    return new Float32Array([
      sx * right[0], f * up[0], A * back[0], -back[0],
      sx * right[1], f * up[1], A * back[1], -back[1],
      sx * right[2], f * up[2], A * back[2], -back[2],
      -sx * dot(right), -f * dot(up), -A * dot(back) + B, dot(back)
    ]);
  }

  function fitBounds() {
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    const scan = (data, skipCustom) => {
      for (let i = 0; i < data.length; i += 3) {
        if (skipCustom && model.kind[Math.floor(i / 6) * 2] === 14) continue;
        for (let k = 0; k < 3; k++) {
          min[k] = Math.min(min[k], data[i + k]);
          max[k] = Math.max(max[k], data[i + k]);
        }
      }
    };
    scan(model.pos, true);             // ignore purge lines when framing
    if (min[0] === Infinity) scan(model.pos, false);
    if (min[0] === Infinity) scan(model.travel, false);
    return { min, max };
  }

  function setView(name) {
    if (!model) return;
    const { min, max } = model.bounds;
    state.target = min.map((v, i) => (v + max[i]) / 2);
    const radius = Math.max(5, Math.hypot(...max.map((v, i) => v - min[i])) / 2);
    const aspect = ui.root.clientWidth / Math.max(1, ui.root.clientHeight);
    state.dist = radius * 3 / Math.min(1, aspect);
    [state.yaw, state.pitch] = name === 'top' ? [0, 1.55] : name === 'front' ? [0, 0] : name === 'side' ? [Math.PI / 2, 0] : [-0.7, 0.6];
    requestDraw();
  }

  function buffer(name, data) {
    const gl = ui.gl;
    if (!ui.buffers[name]) ui.buffers[name] = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, ui.buffers[name]);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  }

  function updateColors() {
    const count = model.kind.length / 2;
    const out = new Uint8Array(count * 4);
    const mode = MODES[state.mode];
    let min = Infinity, max = -Infinity;
    if (mode) {
      for (let i = 0; i < count; i++) {
        if (model.kind[i * 2] === 14) continue;
        const v = model.dim[i * 4 + mode.field];
        if (v < min) min = v;
        if (v > max) max = v;
      }
      if (min === Infinity) { min = 0; max = 0; }
    }
    const filament = (model.stats.colours || []).map((c, i) => (/^#[0-9a-f]{6}/i.test(c) ? rgb(c) : rgb(TOOL_COLORS[i % 8])));
    const palette = COLORS.map(rgb), tools = TOOL_COLORS.map(rgb);
    for (let i = 0; i < count; i++) {
      const type = model.kind[i * 2], tool = model.kind[i * 2 + 1];
      let c;
      if (mode) {
        const t = max - min > 1e-6 ? Math.max(0, Math.min(1, (model.dim[i * 4 + mode.field] - min) / (max - min))) * 4 : 2;
        const k = Math.min(3, Math.floor(t));
        c = RAMP_RGB[k].map((v, j) => v + (RAMP_RGB[k + 1][j] - v) * (t - k));
      } else if (state.mode === 'filament') c = filament[tool] || tools[tool % 8];
      else c = palette[type];
      out[i * 4] = c[0]; out[i * 4 + 1] = c[1]; out[i * 4 + 2] = c[2];
      out[i * 4 + 3] = state.hidden.has(type) ? 0 : 255;
    }
    buffer('color', out);
    ui.scale.hidden = ui.ramp.hidden = !mode;
    if (mode) {
      ui.scale.replaceChildren(el('span', '', min.toFixed(2)), el('span', '', mode.unit), el('span', '', max.toFixed(2)));
    }
    requestDraw();
  }

  function formatTime(s) {
    const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60;
    return h ? `${h} h ${m} min` : m ? `${m} min ${Math.round(s % 60)} s` : `${Math.round(s)} s`;
  }

  function buildPanels(fileName) {
    const s = model.stats, size = model.bounds.max.map((v, i) => (v - model.bounds.min[i]).toFixed(1));
    const list = el('dl');
    const row = (k, v) => list.append(el('dt', '', k), el('dd', '', v));
    row('Size (mm)', size.join(' × '));
    row(model.cnc ? 'Cutting time' : 'Print time', `${s.timeFromSlicer ? '' : '≈ '}${formatTime(s.time)}`);
    if (model.cnc) row('Cut length', `${(s.cutLength / 1000).toFixed(2)} m`);
    else {
      row('Filament', `${(s.filamentMm / 1000).toFixed(2)} m`);
      row('Weight', `${s.massFromSlicer ? '' : '≈ '}${s.filamentG.toFixed(1)} g${s.massFromSlicer ? '' : ' (PLA)'}`);
      row('Layers', String(model.layers.length));
    }
    if (s.toolChanges) row('Tool changes', String(s.toolChanges));
    if (s.slicer) row('Slicer', s.slicer.slice(0, 28));
    ui.info.replaceChildren(el('div', 'gc-name', fileName), list);

    const select = el('select');
    select.setAttribute('aria-label', 'Color mode');
    const modes = [['feature', 'Feature'], ...(model.cnc ? [['speed', 'Speed']] : Object.entries(MODES).map(([k, v]) => [k, v.label])), ['filament', model.cnc ? 'Tool' : 'Filament']];
    for (const [value, text] of modes) {
      const o = el('option', '', text);
      o.value = value;
      select.append(o);
    }
    if (!modes.some((m) => m[0] === state.mode)) state.mode = 'feature';
    select.value = state.mode;
    select.addEventListener('change', () => { state.mode = select.value; updateColors(); });

    ui.ramp = el('div', 'gc-ramp');
    ui.scale = el('div', 'gc-scale');
    const toggle = (text, color, checked, onChange) => {
      const label = el('label');
      const box = el('input');
      box.type = 'checkbox';
      box.checked = checked;
      box.addEventListener('change', () => onChange(box.checked));
      const swatch = el('span', 'gc-swatch');
      swatch.style.background = color;
      label.append(box, swatch, el('span', '', text));
      return label;
    };
    const present = new Set();
    for (let i = 0; i < model.kind.length; i += 2) present.add(model.kind[i]);
    const legend = el('div');
    for (const type of [...present].sort((a, b) => a - b)) {
      legend.append(toggle(model.features[type], COLORS[type], true, (on) => {
        if (on) state.hidden.delete(type); else state.hidden.add(type);
        updateColors();
      }));
    }
    const extra = el('div', 'gc-sep');
    extra.append(toggle(model.cnc ? 'Rapid moves' : 'Travel', '#64748b', state.travel, (on) => { state.travel = on; requestDraw(); }));
    if (!model.cnc) extra.append(toggle('Retractions', '#e11d48', state.retract, (on) => { state.retract = on; requestDraw(); }));
    const views = el('div', 'gc-views');
    for (const name of ['iso', 'top', 'front', 'side']) {
      const b = el('button', '', name[0].toUpperCase() + name.slice(1));
      b.addEventListener('click', () => setView(name));
      views.append(b);
    }
    ui.side.replaceChildren(select, ui.ramp, ui.scale, legend, extra, views);
  }

  /** [start, end) of a per-layer index range for segments, travel or retractions. */
  function layerSpan(key, layer, total) {
    return [model.layers[layer][key], layer + 1 < model.layers.length ? model.layers[layer + 1][key] : total];
  }

  function setLayers(low, high) {
    stopPlay();
    state.low = low;
    state.high = high;
    const [a, b] = layerSpan('seg', high, model.kind.length / 2);
    state.move = b - a;
    ui.move.max = String(b - a);
    ui.low.value = String(low);
    ui.high.value = String(high);
    requestDraw();
  }

  function stopPlay() {
    if (playTimer) cancelAnimationFrame(playTimer);
    playTimer = null;
    if (ui) ui.play.textContent = '▶';
  }

  function togglePlay() {
    if (playTimer) { stopPlay(); return; }
    const max = Number(ui.move.max);
    if (state.move >= max) state.move = 0;
    ui.play.textContent = '❚❚';
    const step = Math.max(1, Math.round(max / 600)); // about 10 s per layer at most
    const tick = () => {
      state.move = Math.min(max, state.move + step);
      requestDraw();
      if (state.move < max) playTimer = requestAnimationFrame(tick);
      else stopPlay();
    };
    playTimer = requestAnimationFrame(tick);
  }

  function requestDraw() {
    if (!frame) frame = requestAnimationFrame(draw);
  }

  function draw() {
    frame = 0;
    if (!ui || !model) return;
    const { gl, canvas } = ui;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    const mvp = viewProjection();

    const lines = (name, mode, first, count, color, pointSize) => {
      if (count <= 0) return;
      gl.useProgram(ui.line);
      gl.bindVertexArray(ui.lineVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, ui.buffers[name]);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
      gl.uniformMatrix4fv(gl.getUniformLocation(ui.line, 'mvp'), false, mvp);
      gl.uniform4f(gl.getUniformLocation(ui.line, 'tint'), ...color, 1);
      gl.uniform1f(gl.getUniformLocation(ui.line, 'pointSize'), pointSize || 1);
      gl.drawArrays(mode, first, count);
    };

    lines('grid', gl.LINES, 0, model.gridCount, [0.35, 0.4, 0.48]);

    const segTotal = model.kind.length / 2;
    const first = model.layers[state.low].seg;
    const top = model.layers[state.high].seg + state.move;
    if (top > first) {
      gl.useProgram(ui.tube);
      gl.bindVertexArray(ui.tubeVao);
      const attr = (loc, buf, size, type, stride, offset, divisor, normalized) => {
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, size, type, Boolean(normalized), stride, offset);
        gl.vertexAttribDivisor(loc, divisor);
      };
      attr(0, ui.cornerBuf, 3, gl.FLOAT, 0, 0, 0);
      attr(1, ui.buffers.pos, 3, gl.FLOAT, 24, first * 24, 1);
      attr(2, ui.buffers.pos, 3, gl.FLOAT, 24, first * 24 + 12, 1);
      attr(3, ui.buffers.dim, 2, gl.FLOAT, 16, first * 16, 1);
      attr(4, ui.buffers.color, 4, gl.UNSIGNED_BYTE, 4, first * 4, 1, true);
      gl.uniformMatrix4fv(gl.getUniformLocation(ui.tube, 'mvp'), false, mvp);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 24, top - first);
    }

    // Travel and retractions follow the visible layer range.
    const travelEnd = layerSpan('travel', state.high, model.travel.length / 6)[1];
    const retractEnd = layerSpan('retract', state.high, model.retract.length / 3)[1];
    if (state.travel) {
      const a = model.layers[state.low].travel;
      lines('travel', gl.LINES, a * 2, (travelEnd - a) * 2, [0.45, 0.55, 0.7]);
    }
    if (state.retract) {
      const a = model.layers[state.low].retract;
      lines('retract', gl.POINTS, a, retractEnd - a, [0.9, 0.15, 0.3], 4 * dpr);
    }
    const last = layerSpan('seg', state.high, segTotal);
    if (top > 0 && top < last[1]) {
      buffer('nozzle', model.pos.subarray(top * 6 - 3, top * 6));
      gl.disable(gl.DEPTH_TEST);
      lines('nozzle', gl.POINTS, 0, 1, [1, 1, 1], 10 * dpr);
    }

    ui.move.value = String(state.move);
    ui.label.textContent = model.cnc
      ? `Move ${state.move} / ${ui.move.max}`
      : `Layer ${state.high + 1} / ${model.layers.length} · Z ${model.layers[state.high].z.toFixed(2)} mm`;
  }

  function showModel(data, fileName) {
    model = data;
    model.bounds = fitBounds();
    const { min, max } = model.bounds;
    const grid = [];
    const z = Math.min(0, min[2]), pad = 10, step = 10;
    const x0 = Math.floor((min[0] - pad) / step) * step, x1 = Math.ceil((max[0] + pad) / step) * step;
    const y0 = Math.floor((min[1] - pad) / step) * step, y1 = Math.ceil((max[1] + pad) / step) * step;
    for (let x = x0; x <= x1 && grid.length < 6000; x += step) grid.push(x, y0, z, x, y1, z);
    for (let y = y0; y <= y1 && grid.length < 12000; y += step) grid.push(x0, y, z, x1, y, z);
    model.gridCount = grid.length / 3;

    buffer('pos', model.pos);
    buffer('dim', model.dim);
    buffer('travel', model.travel);
    buffer('retract', model.retract);
    buffer('grid', new Float32Array(grid));

    state.hidden.clear();
    state.mode = 'feature';
    state.travel = state.retract = false;
    buildPanels(fileName);
    updateColors();
    ui.low.max = ui.high.max = String(model.layers.length - 1);
    ui.low.parentElement.style.display = model.layers.length > 1 ? '' : 'none';
    setLayers(0, model.layers.length - 1);
    ui.msg.textContent = '';
    setView('iso');
  }

  function cancel() {
    loadSeq++;
    stopPlay();
    if (abort) { abort.abort(); abort = null; }
    if (worker) { worker.terminate(); worker = null; }
  }

  function hide() {
    cancel();
    model = null;
    if (!ui) return;
    ui.root.classList.remove('gc-on');
    for (const name of Object.keys(ui.buffers)) ui.gl.deleteBuffer(ui.buffers[name]);
    ui.buffers = {};
  }

  /**
   * @param {{url: string, fileName: string, requestId: string|null, notify: (msg: object) => void}} opts
   */
  async function load({ url, fileName, requestId, notify }) {
    const fail = (message) => {
      if (ui) ui.msg.textContent = message;
      notify({ type: 'LOAD_ERROR', action: 'LOAD_ERROR', requestId, message });
    };
    try {
      hide();
      const seq = loadSeq;
      if (!ui) createUi();
      ui.root.classList.add('gc-on');
      ui.info.replaceChildren(el('div', 'gc-name', fileName));
      ui.side.replaceChildren();
      ui.label.textContent = '';
      ui.gl.clear(ui.gl.COLOR_BUFFER_BIT);
      ui.msg.textContent = 'Reading G-code…';

      abort = new AbortController();
      const response = await fetch(url, { signal: abort.signal });
      if (!response.ok) throw new Error(`HTTP ${response.status} loading ${fileName}`);
      const data = await response.arrayBuffer();
      if (seq !== loadSeq) return;

      worker = new Worker('gcode/gcodeWorker.js');
      worker.onerror = (err) => { if (seq === loadSeq) fail(`G-code worker error: ${err.message || 'crash'}`); };
      worker.onmessage = (ev) => {
        if (seq !== loadSeq) return;
        const msg = ev.data;
        if (msg.progress !== undefined) {
          ui.msg.textContent = `Parsing G-code… ${Math.round(msg.progress * 100)} %`;
          return;
        }
        worker.terminate();
        worker = null;
        if (!msg.ok) { fail(msg.message); return; }
        try {
          showModel(msg.model, fileName);
          notify({ type: 'MODEL_READY', action: 'MODEL_READY', requestId });
        } catch (err) {
          fail(`G-code render error: ${err.message}`);
        }
      };
      worker.postMessage({ buffer: data }, [data]);
    } catch (err) {
      if (err && err.name === 'AbortError') return;
      fail(`Failed to load G-code: ${(err && err.message) || err}`);
    }
  }

  // While the overlay is shown, keep keys away from the CAD shortcuts hidden behind it.
  // Registered before the app bundle loads, so this capture listener runs first.
  window.addEventListener('keydown', (ev) => {
    if (!ui || !ui.root.classList.contains('gc-on')) return;
    ev.stopImmediatePropagation(); // native slider / select behaviour is unaffected
    if (ev.key === 'Escape') {
      window.chrome?.webview?.postMessage({ type: 'REQUEST_CLOSE_PREVIEW', action: 'REQUEST_CLOSE_PREVIEW' });
    }
  }, true);

  // The CAD router handles RESET_SCENE for its own scene; this overlay mirrors it.
  window.chrome?.webview?.addEventListener('message', (ev) => {
    let msg = ev.data;
    if (typeof msg === 'string') { try { msg = JSON.parse(msg); } catch { return; } }
    const cmd = String(msg?.type || msg?.action || '').toUpperCase();
    if (cmd === 'RESET_SCENE' || cmd === 'CANCEL' || cmd === 'DISPOSE') hide();
  });

  window.GcodeViewer = Object.freeze({ isGcodeFile, load, hide });
})();
