// Made by Farbod Yekta.
// Seismic Waveform & Structural Resonance Lab - interactive studio.
import { G, DEFAULT_BUILDING, RECORDS, buildModel, modalAnalysis, simulate, makeRecord, responseSpectrum, spectrumPeriods, } from './engine.js';
const $ = (id) => document.getElementById(id);
const pro = ClayFolksPro.init({ app: 'seismic-resonance-lab', mount: '#pro-slot', freeLabel: 'Free Preview', onChange: () => applyGating() });
const isPro = () => !!pro.isUnlocked();
const state = {
    p: { ...DEFAULT_BUILDING },
    record: 'elcentro',
    scale: 1,
    playing: true,
    speed: 1,
    amp: 6,
    view: 'response',
    mode: 0,
    time: 0,
    gm: null,
    resp: null,
    bare: null,
    modes: null,
    spectrum: [],
    periods: spectrumPeriods(70),
};
function toast(msg) {
    const t = $('toast');
    t.textContent = msg;
    t.classList.add('show');
    setTimeout(() => t.classList.remove('show'), 2200);
}
function download(blob, name) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
// ------------------------------------------------------------------ computation
function recompute() {
    const spec = RECORDS.find((r) => r.id === state.record);
    state.gm = makeRecord(spec, 0.01, state.scale);
    const model = buildModel(state.p);
    state.modes = modalAnalysis(model);
    state.resp = simulate(model, state.gm, state.p.storyHeight);
    state.bare = state.p.tmdEnabled ? simulate(buildModel({ ...state.p, tmdEnabled: false }), state.gm, state.p.storyHeight) : state.resp;
    state.spectrum = responseSpectrum(state.gm, state.periods, 0.05);
    if (state.time > state.gm.duration)
        state.time = 0;
    updateReadouts();
    renderModalTable();
}
function fmt(v, d = 2) { return v.toFixed(d); }
function updateReadouts() {
    const r = state.resp, m = state.modes, p = state.p;
    $('r-t1').textContent = fmt(m.period[0], 3) + ' s';
    $('r-roof').textContent = fmt(r.peakRoof * 1000, 1) + ' mm';
    $('r-drift').textContent = (r.maxDrift * 100).toFixed(3) + ' %';
    $('r-shear').textContent = fmt(r.peakBaseShear / 1e3, 0) + ' kN';
    const W = p.stories * p.floorMass * G;
    $('r-coeff').textContent = fmt(r.peakBaseShear / W, 3);
    const perf = $('r-perf');
    if (r.maxDrift < 0.005) {
        perf.textContent = 'Immediate occupancy';
        perf.className = 'ok';
    }
    else if (r.maxDrift < 0.015) {
        perf.textContent = 'Life safety range';
        perf.className = 'warn';
    }
    else {
        perf.textContent = 'Beyond life safety';
        perf.className = 'bad';
    }
    $('r-stroke').textContent = p.tmdEnabled ? fmt(r.peakTmdStroke * 1000, 1) + ' mm' : '—';
    const red = $('r-reduce');
    if (p.tmdEnabled && state.bare) {
        const pct = (1 - r.peakRoof / state.bare.peakRoof) * 100;
        red.textContent = (pct >= 0 ? '−' : '+') + Math.abs(pct).toFixed(1) + ' %';
        red.className = pct > 0 ? 'ok' : 'warn';
    }
    else {
        red.textContent = '—';
        red.className = '';
    }
}
function renderModalTable() {
    const m = state.modes;
    const tb = $('modal-table').querySelector('tbody');
    const count = Math.min(m.period.length, isPro() ? 8 : 3);
    tb.innerHTML = '';
    for (let i = 0; i < count; i++) {
        const tr = document.createElement('tr');
        tr.innerHTML = '<td>' + (i + 1) + '</td><td>' + m.period[i].toFixed(3) + '</td><td>' + m.freq[i].toFixed(3) + '</td><td>' + (m.massRatio[i] * 100).toFixed(1) + '</td>';
        tb.appendChild(tr);
    }
    if (!isPro() && m.period.length > 3) {
        const tr = document.createElement('tr');
        tr.innerHTML = '<td colspan="4" class="muted">Higher modes unlock with Pro.</td>';
        tb.appendChild(tr);
    }
    const sel = $('mode-sel');
    const prev = state.mode;
    sel.innerHTML = '';
    for (let i = 0; i < count; i++) {
        const o = document.createElement('option');
        o.value = String(i);
        o.textContent = 'Mode ' + (i + 1);
        sel.appendChild(o);
    }
    state.mode = Math.min(prev, count - 1);
    sel.value = String(state.mode);
}
// ------------------------------------------------------------------ drawing helpers
function prep(c, cssHeight) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = c.clientWidth || 600;
    const h = cssHeight ?? c.clientHeight ?? 300;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
        c.width = Math.round(w * dpr);
        c.height = Math.round(h * dpr);
    }
    const ctx = c.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    return { ctx, w, h };
}
const COL = { grid: 'rgba(120,170,220,0.12)', axis: 'rgba(160,200,240,0.45)', text: '#8b9cb0', cyan: '#5fb8e6', gold: '#e2bd6a', red: '#ef6b6b', green: '#5fd39a', orange: '#f0b24a' };
function axes(ctx, box, xr, yr, xt, yt, fx, fy) {
    ctx.lineWidth = 1;
    ctx.font = '11px Inter, system-ui, sans-serif';
    ctx.fillStyle = COL.text;
    for (let i = 0; i <= xt; i++) {
        const v = xr[0] + ((xr[1] - xr[0]) * i) / xt;
        const x = box.x + ((v - xr[0]) / (xr[1] - xr[0])) * box.w;
        ctx.strokeStyle = COL.grid;
        ctx.beginPath();
        ctx.moveTo(x, box.y);
        ctx.lineTo(x, box.y + box.h);
        ctx.stroke();
        ctx.textAlign = 'center';
        ctx.fillText(fx(v), x, box.y + box.h + 15);
    }
    for (let i = 0; i <= yt; i++) {
        const v = yr[0] + ((yr[1] - yr[0]) * i) / yt;
        const y = box.y + box.h - ((v - yr[0]) / (yr[1] - yr[0])) * box.h;
        ctx.strokeStyle = COL.grid;
        ctx.beginPath();
        ctx.moveTo(box.x, y);
        ctx.lineTo(box.x + box.w, y);
        ctx.stroke();
        ctx.textAlign = 'right';
        ctx.fillText(fy(v), box.x - 6, y + 4);
    }
    ctx.strokeStyle = COL.axis;
    ctx.strokeRect(box.x, box.y, box.w, box.h);
}
function series(ctx, box, xs, ys, xr, yr, color, width = 1.4, logx = false) {
    const X = (v) => logx ? box.x + (Math.log(v / xr[0]) / Math.log(xr[1] / xr[0])) * box.w : box.x + ((v - xr[0]) / (xr[1] - xr[0])) * box.w;
    ctx.save();
    ctx.beginPath();
    ctx.rect(box.x, box.y, box.w, box.h);
    ctx.clip();
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    const step = Math.max(1, Math.floor(xs.length / (box.w * 2)));
    for (let i = 0; i < xs.length; i += step) {
        const x = X(xs[i]);
        const y = box.y + box.h - ((ys[i] - yr[0]) / (yr[1] - yr[0])) * box.h;
        if (i === 0)
            ctx.moveTo(x, y);
        else
            ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.restore();
}
function maxAbs(a) { let m = 0; for (let i = 0; i < a.length; i++)
    m = Math.max(m, Math.abs(a[i])); return m; }
// ------------------------------------------------------------------ building drawing
function drawBuilding() {
    const c = $('building');
    const target = Math.max(380, Math.min(600, c.clientWidth * 0.62));
    c.style.height = target + 'px';
    const { ctx, w, h } = prep(c, target);
    const p = state.p, ns = p.stories;
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#08111d');
    bg.addColorStop(1, '#05080d');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    // blueprint grid
    ctx.strokeStyle = 'rgba(95,184,230,0.06)';
    ctx.lineWidth = 1;
    for (let x = 0; x < w; x += 24) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
    }
    for (let y = 0; y < h; y += 24) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
    }
    const groundY = h - 46;
    const topPad = 88;
    const sh = (groundY - topPad) / ns;
    const bw = Math.min(w * 0.34, 230);
    const cx = w * 0.42;
    const r = state.resp;
    const idx = Math.min(r.t.length - 1, Math.round(state.time / r.dt));
    const H = ns * p.storyHeight;
    // ground
    ctx.fillStyle = '#1a2230';
    ctx.fillRect(0, groundY, w, h - groundY);
    ctx.strokeStyle = '#6f89a8';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, groundY);
    ctx.lineTo(w, groundY);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(160,200,240,0.35)';
    ctx.lineWidth = 1;
    for (let x = -20; x < w; x += 14) {
        ctx.beginPath();
        ctx.moveTo(x, groundY + 12);
        ctx.lineTo(x + 10, groundY);
        ctx.stroke();
    }
    // ground motion arrow
    const ag = state.gm.acc[Math.min(idx, state.gm.acc.length - 1)] / G;
    ctx.strokeStyle = COL.orange;
    ctx.fillStyle = COL.orange;
    ctx.lineWidth = 2;
    const ax = w * 0.42, al = ag * 90;
    ctx.beginPath();
    ctx.moveTo(ax - al, h - 18);
    ctx.lineTo(ax + al, h - 18);
    ctx.stroke();
    ctx.font = '11px Inter, system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('üg = ' + ag.toFixed(3) + ' g', 12, h - 14);
    const dispAt = (floor) => {
        if (state.view === 'modes') {
            const ph = state.modes.shapes[state.mode];
            return ph[floor - 1] * 0.035 * H * Math.cos(2 * Math.PI * 0.45 * performance.now() / 1000);
        }
        return floor === 0 ? 0 : r.disp[floor - 1][idx];
    };
    const pxPerM = (sh / p.storyHeight) * state.amp * (state.view === 'modes' ? 1.2 : 1);
    const X = (floor) => cx + dispAt(floor) * pxPerM;
    const Y = (floor) => groundY - floor * sh;
    // undeformed ghost
    ctx.strokeStyle = 'rgba(160,200,240,0.18)';
    ctx.setLineDash([4, 4]);
    ctx.lineWidth = 1;
    ctx.strokeRect(cx - bw / 2, Y(ns), bw, groundY - Y(ns));
    for (let f = 1; f < ns; f++) {
        ctx.beginPath();
        ctx.moveTo(cx - bw / 2, Y(f));
        ctx.lineTo(cx + bw / 2, Y(f));
        ctx.stroke();
    }
    ctx.setLineDash([]);
    // columns and beams
    const bays = 3;
    for (let f = 1; f <= ns; f++) {
        const drift = state.view === 'response' ? Math.abs(r.drift[f - 1][idx]) : 0;
        const col = drift > 0.015 ? COL.red : drift > 0.005 ? COL.orange : '#9fc6e8';
        ctx.strokeStyle = col;
        ctx.lineWidth = Math.max(1.5, Math.min(4, sh * 0.09));
        for (let b = 0; b <= bays; b++) {
            const off = -bw / 2 + (bw * b) / bays;
            ctx.beginPath();
            ctx.moveTo(X(f - 1) + off, Y(f - 1));
            ctx.lineTo(X(f) + off, Y(f));
            ctx.stroke();
        }
        // slab
        ctx.strokeStyle = '#d6e6f5';
        ctx.lineWidth = Math.max(2.5, Math.min(7, sh * 0.16));
        ctx.beginPath();
        ctx.moveTo(X(f) - bw / 2 - 4, Y(f));
        ctx.lineTo(X(f) + bw / 2 + 4, Y(f));
        ctx.stroke();
        if (sh > 15 || f % 2 === 0 || f === ns) {
            ctx.fillStyle = COL.text;
            ctx.font = '10px Inter, system-ui, sans-serif';
            ctx.textAlign = 'right';
            ctx.fillText(String(f), cx - bw / 2 - 26, Y(f) + 3);
        }
    }
    // TMD on roof
    if (p.tmdEnabled && state.view === 'response') {
        const roofX = X(ns), roofY = Y(ns);
        const tmdX = roofX + (r.disp[ns][idx]) * pxPerM;
        const mw = 26 + p.tmdMassRatio * 300, mh = 18;
        // spring and dashpot between roof posts and mass
        ctx.strokeStyle = COL.gold;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(roofX - bw / 2 + 10, roofY - 8);
        ctx.lineTo(roofX - bw / 2 + 10, roofY - 34);
        ctx.lineTo(tmdX - mw / 2, roofY - 34);
        ctx.stroke();
        ctx.beginPath();
        const sx0 = tmdX - mw / 2 - 30, sx1 = tmdX - mw / 2;
        ctx.moveTo(sx0, roofY - 34);
        for (let i = 0; i < 8; i++)
            ctx.lineTo(sx0 + ((i + 0.5) / 8) * (sx1 - sx0), roofY - 34 + (i % 2 ? 5 : -5));
        ctx.stroke();
        const g = ctx.createLinearGradient(0, roofY - 34 - mh / 2, 0, roofY - 34 + mh / 2);
        g.addColorStop(0, '#f1d28a');
        g.addColorStop(1, '#9c7431');
        ctx.fillStyle = g;
        ctx.fillRect(tmdX - mw / 2, roofY - 34 - mh / 2 - 4, mw, mh);
        ctx.strokeStyle = '#3a2a0c';
        ctx.strokeRect(tmdX - mw / 2, roofY - 34 - mh / 2 - 4, mw, mh);
        ctx.fillStyle = COL.gold;
        ctx.font = '10px Inter, system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('TMD', tmdX, roofY - 44);
    }
    // elevation scale on right
    const sx = w - 64;
    ctx.strokeStyle = COL.axis;
    ctx.beginPath();
    ctx.moveTo(sx, groundY);
    ctx.lineTo(sx, Y(ns));
    ctx.stroke();
    const peak = state.view === 'response' ? r.peakDisp : state.modes.shapes[state.mode].slice(0, ns).map(Math.abs);
    for (let f = 1; f <= ns; f++) {
        const y = Y(f);
        ctx.beginPath();
        ctx.moveTo(sx - 4, y);
        ctx.lineTo(sx + 4, y);
        ctx.stroke();
        const val = state.view === 'response' ? r.disp[f - 1][idx] * 1000 : state.modes.shapes[state.mode][f - 1];
        const len = state.view === 'response' ? (val / (maxAbs(r.peakDisp) * 1000 || 1)) * 44 : val * 40;
        ctx.strokeStyle = COL.cyan;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(sx, y);
        ctx.lineTo(sx + len, y);
        ctx.stroke();
        ctx.strokeStyle = COL.axis;
        ctx.lineWidth = 1;
    }
    void peak;
    ctx.fillStyle = COL.text;
    ctx.font = '10px Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(state.view === 'response' ? 'u (mm)' : 'φ' + (state.mode + 1), sx, Y(ns) - 12);
    // title block
    ctx.fillStyle = 'rgba(8,14,24,0.8)';
    ctx.fillRect(12, 12, 250, 62);
    ctx.strokeStyle = 'rgba(120,170,220,0.3)';
    ctx.strokeRect(12, 12, 250, 62);
    ctx.fillStyle = '#e2bd6a';
    ctx.font = '600 13px Inter, system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(ns + '-story shear frame · ' + (state.view === 'modes' ? 'Mode ' + (state.mode + 1) : RECORDS.find((x) => x.id === state.record).name), 22, 32);
    ctx.fillStyle = COL.text;
    ctx.font = '11px Inter, system-ui, sans-serif';
    ctx.fillText('H = ' + H.toFixed(1) + ' m · k = ' + (p.storyStiffness / 1e6).toFixed(0) + ' MN/m · ζ = ' + (p.dampingRatio * 100).toFixed(1) + ' %', 22, 50);
    ctx.fillText(state.view === 'response' ? 'Displacement display ×' + state.amp : 'T' + (state.mode + 1) + ' = ' + state.modes.period[state.mode].toFixed(3) + ' s', 22, 66);
}
function drawTime(id, ys, scaleY, color, unit) {
    const c = $(id);
    const { ctx, w, h } = prep(c, 190);
    const box = { x: 46, y: 12, w: w - 58, h: h - 40 };
    const gm = state.gm;
    const m = Math.max(maxAbs(ys) * scaleY * 1.15, 1e-6);
    axes(ctx, box, [0, gm.duration], [-m, m], 4, 4, (v) => v.toFixed(0), (v) => (Math.abs(v) >= 100 ? v.toFixed(0) : v.toFixed(2)));
    const scaled = Array.from(ys, (v) => v * scaleY);
    series(ctx, box, state.resp.t, scaled, [0, gm.duration], [-m, m], color, 1.2);
    const x = box.x + (state.time / gm.duration) * box.w;
    ctx.strokeStyle = COL.gold;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, box.y);
    ctx.lineTo(x, box.y + box.h);
    ctx.stroke();
    ctx.fillStyle = COL.text;
    ctx.textAlign = 'right';
    ctx.fillText(unit, box.x + box.w, box.y + 12);
    ctx.textAlign = 'center';
    ctx.fillText('time (s)', box.x + box.w / 2, h - 2);
}
function drawDrift() {
    const c = $('drift');
    const { ctx, w, h } = prep(c, 260);
    const r = state.resp, ns = state.p.stories;
    const box = { x: 46, y: 12, w: w - 62, h: h - 42 };
    const xmax = Math.max(0.006, ...r.peakDrift, ...(state.bare && state.p.tmdEnabled ? state.bare.peakDrift : [])) * 1.2;
    axes(ctx, box, [0, xmax * 100], [0.5, ns + 0.5], 4, Math.min(ns, 5), (v) => v.toFixed(2), (v) => v.toFixed(0));
    const bh = (box.h / ns) * 0.62;
    for (let i = 0; i < ns; i++) {
        const y = box.y + box.h - ((i + 1 - 0.5) / ns) * box.h;
        const len = ((r.peakDrift[i] * 100) / (xmax * 100)) * box.w;
        const d = r.peakDrift[i];
        ctx.fillStyle = d > 0.015 ? COL.red : d > 0.005 ? COL.orange : COL.cyan;
        ctx.fillRect(box.x, y - bh / 2, len, bh);
    }
    if (state.p.tmdEnabled && state.bare) {
        ctx.strokeStyle = COL.gold;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        state.bare.peakDrift.forEach((d, i) => {
            const y = box.y + box.h - ((i + 1 - 0.5) / ns) * box.h;
            const x = box.x + (d / xmax) * box.w;
            if (i === 0)
                ctx.moveTo(x, y);
            else
                ctx.lineTo(x, y);
        });
        ctx.stroke();
    }
    for (const [lim, col] of [[0.5, COL.green], [1.5, COL.red]]) {
        if (lim < xmax * 100) {
            const x = box.x + (lim / (xmax * 100)) * box.w;
            ctx.strokeStyle = col;
            ctx.setLineDash([3, 3]);
            ctx.beginPath();
            ctx.moveTo(x, box.y);
            ctx.lineTo(x, box.y + box.h);
            ctx.stroke();
            ctx.setLineDash([]);
        }
    }
    ctx.fillStyle = COL.text;
    ctx.textAlign = 'center';
    ctx.fillText('drift ratio (%)', box.x + box.w / 2, h - 2);
    ctx.save();
    ctx.translate(12, box.y + box.h / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillText('story', 0, 0);
    ctx.restore();
}
function drawSpectrum() {
    const c = $('spectrum');
    const { ctx, w, h } = prep(c, 260);
    const box = { x: 46, y: 12, w: w - 62, h: h - 42 };
    const ymax = Math.max(...state.spectrum, 0.5) * 1.15;
    // log x axis drawn manually
    ctx.font = '11px Inter, system-ui, sans-serif';
    for (const T of [0.05, 0.1, 0.2, 0.5, 1, 2, 4]) {
        const x = box.x + (Math.log(T / 0.05) / Math.log(4 / 0.05)) * box.w;
        ctx.strokeStyle = COL.grid;
        ctx.beginPath();
        ctx.moveTo(x, box.y);
        ctx.lineTo(x, box.y + box.h);
        ctx.stroke();
        ctx.fillStyle = COL.text;
        ctx.textAlign = 'center';
        ctx.fillText(String(T), x, box.y + box.h + 15);
    }
    for (let i = 0; i <= 4; i++) {
        const v = (ymax * i) / 4;
        const y = box.y + box.h - (v / ymax) * box.h;
        ctx.strokeStyle = COL.grid;
        ctx.beginPath();
        ctx.moveTo(box.x, y);
        ctx.lineTo(box.x + box.w, y);
        ctx.stroke();
        ctx.fillStyle = COL.text;
        ctx.textAlign = 'right';
        ctx.fillText(v.toFixed(1), box.x - 6, y + 4);
    }
    ctx.strokeStyle = COL.axis;
    ctx.strokeRect(box.x, box.y, box.w, box.h);
    series(ctx, box, state.periods, state.spectrum, [0.05, 4], [0, ymax], COL.gold, 1.8, true);
    const m = state.modes;
    const marks = isPro() ? Math.min(3, m.period.length) : 1;
    for (let i = 0; i < marks; i++) {
        const T = m.period[i];
        if (T < 0.05 || T > 4)
            continue;
        const x = box.x + (Math.log(T / 0.05) / Math.log(4 / 0.05)) * box.w;
        ctx.strokeStyle = COL.cyan;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(x, box.y);
        ctx.lineTo(x, box.y + box.h);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = COL.cyan;
        ctx.textAlign = 'center';
        ctx.fillText('T' + (i + 1), x, box.y + 12 + i * 12);
    }
    ctx.fillStyle = COL.text;
    ctx.textAlign = 'center';
    ctx.fillText('period T (s)', box.x + box.w / 2, h - 2);
}
function drawAll() {
    drawBuilding();
    const gm = state.gm;
    drawTime('gm', gm.acc, 1 / G, COL.orange, 'g');
    const ns = state.p.stories;
    drawTime('roof', state.resp.disp[ns - 1], 1000, COL.cyan, 'mm');
    drawDrift();
    drawSpectrum();
    $('clock').textContent = 't = ' + state.time.toFixed(2) + ' s';
}
// ------------------------------------------------------------------ animation
let last = performance.now();
function frame(now) {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (state.playing && state.gm && state.view === 'response') {
        state.time += dt * state.speed;
        if (state.time > state.gm.duration)
            state.time = 0;
    }
    drawAll();
    requestAnimationFrame(frame);
}
// ------------------------------------------------------------------ controls
function renderRecords() {
    const host = $('records');
    host.innerHTML = '';
    for (const rec of RECORDS) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'chip' + (rec.id === state.record ? ' active' : '');
        const locked = rec.pro && !isPro();
        b.innerHTML = '<strong>' + rec.name + (locked ? ' · PRO' : '') + '</strong><span>PGA ' + rec.pga.toFixed(2) + ' g · ' + rec.duration + ' s · ' + rec.note + '</span>';
        b.addEventListener('click', () => {
            if (rec.pro && !pro.requirePro(rec.name + ' record'))
                return;
            state.record = rec.id;
            state.time = 0;
            renderRecords();
            recompute();
        });
        host.appendChild(b);
    }
}
function bindSlider(id, out, fn, format) {
    const el = $(id);
    el.addEventListener('input', () => { const v = parseFloat(el.value); fn(v); $(out).textContent = format(v); recompute(); });
}
function applyGating() {
    const locked = !isPro();
    document.querySelectorAll('[data-pro]').forEach((el) => {
        el.classList.toggle('pro-locked', locked);
        el.querySelectorAll('button, input, select').forEach((c) => {
            if (c.classList.contains('pro-unlock-inline'))
                return;
            c.disabled = locked;
        });
    });
    if (locked && RECORDS.find((r) => r.id === state.record)?.pro)
        state.record = 'elcentro';
    renderRecords();
    if (state.resp) {
        renderModalTable();
    }
}
function reportData() {
    const r = state.resp, m = state.modes, p = state.p;
    return {
        application: 'Seismic Waveform & Structural Resonance Lab',
        publisher: 'ClayFolks',
        generated: new Date().toISOString(),
        record: state.gm.name,
        pga_g: state.gm.pga,
        building: p,
        fundamental_period_s: m.period[0],
        modes: m.period.map((T, i) => ({ mode: i + 1, period_s: T, frequency_hz: m.freq[i], mass_ratio: m.massRatio[i], shape: m.shapes[i] })),
        peak_floor_displacement_m: r.peakDisp,
        peak_interstory_drift: r.peakDrift,
        max_drift: r.maxDrift,
        peak_roof_displacement_m: r.peakRoof,
        peak_base_shear_N: r.peakBaseShear,
        peak_tmd_stroke_m: p.tmdEnabled ? r.peakTmdStroke : null,
        spectrum: state.periods.map((T, i) => ({ period_s: T, Sa_g: state.spectrum[i] })),
    };
}
function init() {
    bindSlider('scale', 'scale-out', (v) => { state.scale = v; }, (v) => v.toFixed(2) + '×');
    bindSlider('stories', 'stories-out', (v) => { state.p.stories = Math.round(v); }, (v) => String(Math.round(v)));
    bindSlider('stiff', 'stiff-out', (v) => { state.p.storyStiffness = v * 1e6; }, (v) => v.toFixed(0));
    bindSlider('mass', 'mass-out', (v) => { state.p.floorMass = v * 1000; }, (v) => v.toFixed(0));
    bindSlider('height', 'height-out', (v) => { state.p.storyHeight = v; }, (v) => v.toFixed(1));
    bindSlider('damp', 'damp-out', (v) => { state.p.dampingRatio = v / 100; }, (v) => v.toFixed(1));
    bindSlider('mu', 'mu-out', (v) => { state.p.tmdMassRatio = v / 100; }, (v) => v.toFixed(1) + '%');
    bindSlider('tdamp', 'tdamp-out', (v) => { state.p.tmdDamping = v / 100; }, (v) => v.toFixed(1) + '%');
    bindSlider('tune', 'tune-out', (v) => { state.p.tmdTuning = v; }, (v) => v.toFixed(2));
    $('tmd').addEventListener('change', (e) => { state.p.tmdEnabled = e.target.checked; recompute(); });
    $('play').addEventListener('click', () => { state.playing = !state.playing; $('play').textContent = state.playing ? 'Pause' : 'Play'; });
    $('restart').addEventListener('click', () => { state.time = 0; });
    $('speed').addEventListener('change', (e) => { state.speed = parseFloat(e.target.value); });
    $('amp').addEventListener('change', (e) => { state.amp = parseFloat(e.target.value); });
    document.querySelectorAll('[data-view]').forEach((b) => b.addEventListener('click', () => {
        state.view = b.dataset.view;
        document.querySelectorAll('[data-view]').forEach((x) => x.classList.toggle('active', x === b));
    }));
    $('mode-sel').addEventListener('change', (e) => { state.mode = parseInt(e.target.value, 10); });
    $('export-json').addEventListener('click', () => {
        if (!pro.requirePro('JSON engineering report export'))
            return;
        download(new Blob([JSON.stringify(reportData(), null, 2)], { type: 'application/json' }), 'seismic-resonance-report.json');
        toast('JSON report exported');
    });
    $('export-csv').addEventListener('click', () => {
        if (!pro.requirePro('CSV engineering report export'))
            return;
        const d = reportData();
        const rows = ['section,index,quantity,value'];
        rows.push('summary,0,record,' + d.record, 'summary,0,pga_g,' + d.pga_g, 'summary,0,fundamental_period_s,' + d.fundamental_period_s, 'summary,0,peak_roof_displacement_m,' + d.peak_roof_displacement_m, 'summary,0,max_drift,' + d.max_drift, 'summary,0,peak_base_shear_N,' + d.peak_base_shear_N);
        d.modes.forEach((m) => rows.push('mode,' + m.mode + ',period_s,' + m.period_s, 'mode,' + m.mode + ',mass_ratio,' + m.mass_ratio));
        d.peak_interstory_drift.forEach((v, i) => rows.push('story,' + (i + 1) + ',peak_drift,' + v, 'story,' + (i + 1) + ',peak_displacement_m,' + d.peak_floor_displacement_m[i]));
        d.spectrum.forEach((s, i) => rows.push('spectrum,' + i + ',Sa_g_at_T_' + s.period_s.toFixed(3) + ',' + s.Sa_g));
        download(new Blob([rows.join('\n')], { type: 'text/csv' }), 'seismic-resonance-report.csv');
        toast('CSV report exported');
    });
    document.querySelectorAll('.pro-unlock-inline').forEach((b) => b.addEventListener('click', () => pro.open()));
    applyGating();
    recompute();
    requestAnimationFrame(frame);
    if ('serviceWorker' in navigator && location.protocol.startsWith('http'))
        navigator.serviceWorker.register('sw.js').catch(() => undefined);
}
init();
