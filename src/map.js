// TUNU Connect - แผนที่โรงเรียน (ซูม/เลื่อน แตะดูสถานที่ ค้นหา และตำแหน่งของฉัน)
// ใช้ $, call, toast, esc จาก main.js และ me จาก auth.js

const GROUPS = {
  main: { label: "อาคารเรียนและหอประชุม", color: "#0f8a77" },
  general: { label: "อาคารและร้านค้า", color: "#c9570f" },
  facility: { label: "สิ่งอำนวยความสะดวก", color: "#1769b0" },
  sign: { label: "ทางเข้า-ออก", color: "#4a5568" },
};

const mapWrap = $("map-wrap"), mapStage = $("map-stage"), mapImg = $("map-img"), mapPins = $("map-pins");
let mapPlaces = [], mapById = {};
let mW = 0, mH = 0, mS = 1, mS0 = 1, mTx = 0, mTy = 0, mLastCw = 0;
let mapMoved = false;

// ---------- ซูม / เลื่อน ----------
function mapClamp() {
  const cw = mapWrap.clientWidth, ch = mapWrap.clientHeight, sw = mW * mS, sh = mH * mS;
  mTx = sw <= cw ? (cw - sw) / 2 : Math.min(0, Math.max(cw - sw, mTx));
  mTy = sh <= ch ? (ch - sh) / 2 : Math.min(0, Math.max(ch - sh, mTy));
}
function mapApply() {
  mapClamp();
  mapStage.style.transform = `translate(${mTx}px,${mTy}px) scale(${mS})`;
  mapStage.style.setProperty("--inv", String(1 / mS));
  mapStage.classList.toggle("zoomed", mS >= mS0 * 2.5);
}
function mapLayout() {
  mW = mapImg.naturalWidth; mH = mapImg.naturalHeight;
  if (!mW) return;
  mapStage.style.width = mW + "px";
  mapStage.style.height = mH + "px";
  mLastCw = mapWrap.clientWidth;
  mS0 = Math.min(mapWrap.clientWidth / mW, mapWrap.clientHeight / mH);
  mS = mS0; mTx = mTy = 0;
  mapApply();
}
function mapZoomAt(k, cx, cy) {
  const ns = Math.min(mS0 * 7, Math.max(mS0, mS * k));
  const f = ns / mS;
  mTx = cx - (cx - mTx) * f;
  mTy = cy - (cy - mTy) * f;
  mS = ns;
  mapApply();
}
function mapCenterOn(x, y, scale) {
  mS = Math.min(mS0 * 7, Math.max(mS0, scale));
  mTx = mapWrap.clientWidth / 2 - x * mS;
  mTy = mapWrap.clientHeight / 2 - y * mS;
  mapApply();
}

const mPtrs = new Map();
let mPinch = 0;
mapWrap.addEventListener("pointerdown", (e) => {
  if (e.target.closest(".zoom, .locate")) return;
  mPtrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (mPtrs.size === 1) mapMoved = false;
  if (mPtrs.size === 2) {
    const [a, b] = [...mPtrs.values()];
    mPinch = Math.hypot(a.x - b.x, a.y - b.y);
    mapMoved = true;
  }
});
mapWrap.addEventListener("pointermove", (e) => {
  const prev = mPtrs.get(e.pointerId);
  if (!prev) return;
  const cur = { x: e.clientX, y: e.clientY };
  if (mPtrs.size === 1) {
    const dx = cur.x - prev.x, dy = cur.y - prev.y;
    if (!mapMoved && Math.hypot(dx, dy) < 6) return;
    mapMoved = true;
    mTx += dx; mTy += dy;
    mPtrs.set(e.pointerId, cur);
    mapApply();
  } else if (mPtrs.size === 2) {
    mPtrs.set(e.pointerId, cur);
    const [a, b] = [...mPtrs.values()];
    const dist = Math.hypot(a.x - b.x, a.y - b.y);
    const r = mapWrap.getBoundingClientRect();
    if (mPinch > 0) mapZoomAt(dist / mPinch, (a.x + b.x) / 2 - r.left, (a.y + b.y) / 2 - r.top);
    mPinch = dist;
  }
});
function mapEndPtr(e) { mPtrs.delete(e.pointerId); if (mPtrs.size < 2) mPinch = 0; }
mapWrap.addEventListener("pointerup", mapEndPtr);
mapWrap.addEventListener("pointercancel", mapEndPtr);
mapWrap.addEventListener("wheel", (e) => {
  e.preventDefault();
  const r = mapWrap.getBoundingClientRect();
  mapZoomAt(e.deltaY > 0 ? 0.87 : 1.15, e.clientX - r.left, e.clientY - r.top);
}, { passive: false });

const mapCx = () => mapWrap.clientWidth / 2, mapCy = () => mapWrap.clientHeight / 2;
$("z-in").addEventListener("click", () => mapZoomAt(1.5, mapCx(), mapCy()));
$("z-out").addEventListener("click", () => mapZoomAt(1 / 1.5, mapCx(), mapCy()));
$("z-reset").addEventListener("click", mapLayout);
mapImg.addEventListener("load", () => { mapLayout(); positionMe(); });
function mapImgFailed() { setStatus("โหลดภาพแผนที่ไม่ได้ กรุณาตรวจว่าอัปโหลดไฟล์ src/map.jpg ขึ้น GitHub แล้ว (ชื่อไฟล์ต้องตรงทุกตัวอักษร)"); }
mapImg.addEventListener("error", mapImgFailed);
if (mapImg.complete && mapImg.naturalWidth === 0) mapImgFailed();
if (mapImg.complete) mapLayout();
window.addEventListener("resize", () => {
  if (mapWrap.clientWidth !== mLastCw) { mapLayout(); positionMe(); }
});

// ---------- หมุดและการ์ดสถานที่ ----------
function pinLabel(p) { return p.number != null ? String(p.number) : p.id === "entrance" ? "เข้า" : "ออก"; }

function renderPins() {
  mapPins.innerHTML = mapPlaces.map((p) =>
    p.pins.map(([x, y]) =>
      `<button class="pin-hit${p.number == null ? " sign" : ""}" data-id="${esc(p.id)}" style="left:${x}px;top:${y}px;--c:${GROUPS[p.group].color}" aria-label="${esc(p.name)}">${pinLabel(p)}</button>`
    ).join("")
  ).join("");
}

mapPins.addEventListener("click", (e) => {
  if (mapMoved) return; // เป็นการลาก ไม่ใช่การแตะ
  const b = e.target.closest(".pin-hit");
  if (b) showPlace(b.dataset.id);
});

function markSelected(id) {
  document.querySelectorAll(".pin-hit").forEach((b) => b.classList.toggle("sel", b.dataset.id === id));
}

function showPlace(id) {
  const p = mapById[id];
  if (!p) return;
  const g = GROUPS[p.group];
  markSelected(id);
  $("place-name").textContent = (p.number != null ? p.number + ". " : "") + p.name;
  $("place-cat").textContent = g.label;
  $("place-cat").style.background = g.color;
  $("place-cat").style.color = "#fff";
  $("place-desc").textContent = p.description;
  const d = distanceTo(p);
  $("place-dist").textContent = d == null ? "" : "ห่างจากคุณประมาณ " + (d < 1000 ? Math.round(d) + " เมตร" : (d / 1000).toFixed(1) + " กิโลเมตร");
  $("place").hidden = false;
  // ภาพตัวอย่าง: ตัดจากแผนที่ตรงตำแหน่งสถานที่
  const box = $("place-img"), Z = 2.4, [x, y] = p.pins[0];
  const bw = box.clientWidth, bh = box.clientHeight;
  box.style.backgroundImage = 'url("map.jpg")';
  box.style.backgroundSize = `${mW * Z}px ${mH * Z}px`;
  box.style.backgroundPosition = `${bw / 2 - x * Z}px ${bh / 2 - y * Z}px`;
}

function focusPlace(id) {
  const p = mapById[id];
  if (!p) return;
  const [x, y] = p.pins[0];
  mapCenterOn(x, y, mS0 * 3);
  showPlace(id);
}

// ---------- ค้นหา ----------
$("map-q").addEventListener("input", (e) => {
  const q = e.target.value.trim().toLowerCase();
  const box = $("map-results");
  if (!q) { box.hidden = true; return; }
  const hits = mapPlaces.filter((p) => p.name.toLowerCase().includes(q) || String(p.number) === q).slice(0, 8);
  box.innerHTML = hits.length
    ? hits.map((p) => `<button data-id="${esc(p.id)}"><span class="num" style="background:${GROUPS[p.group].color}">${esc(pinLabel(p))}</span>${esc(p.name)}</button>`).join("")
    : '<div class="empty">ไม่พบสถานที่</div>';
  box.hidden = false;
});
$("map-results").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-id]");
  if (!b) return;
  $("map-results").hidden = true;
  $("map-q").value = "";
  $("map-q").blur();
  focusPlace(b.dataset.id);
});

// ---------- GPS -> พิกัดบนภาพ (แปลงแบบ affine จากจุดอ้างอิง) ----------
const mGeo = window.__TAURI__ && window.__TAURI__.geolocation ? window.__TAURI__.geolocation : null;
let mePos = null, gpsHeading = null, compassHeading = null;
let shippedPts = [], localPts = [], xform = null, calibMeta = null;
let watchId = null, wantLocate = false, centerNext = false, compassOn = false, rafPending = false;

function setStatus(t) { $("map-status").textContent = t; }

function localEN(lat, lng, lat0, lng0) {
  const k = Math.PI / 180;
  return [(lng - lng0) * Math.cos(lat0 * k) * 111320, (lat - lat0) * 110540];
}
function det3(M) {
  return M[0][0] * (M[1][1] * M[2][2] - M[1][2] * M[2][1])
    - M[0][1] * (M[1][0] * M[2][2] - M[1][2] * M[2][0])
    + M[0][2] * (M[1][0] * M[2][1] - M[1][1] * M[2][0]);
}
function solve3(A, b) {
  const D = det3(A);
  if (!isFinite(D) || Math.abs(D) < 1e-9) return null;
  return [0, 1, 2].map((k) => det3(A.map((row, i) => row.map((v, j) => (j === k ? b[i] : v)))) / D);
}

function fitAffine(pts) {
  if (pts.length < 3) return null;
  const n = pts.length;
  const lat0 = pts.reduce((a, p) => a + p.lat, 0) / n, lng0 = pts.reduce((a, p) => a + p.lng, 0) / n;
  const rows = pts.map((p) => { const [e, nn] = localEN(p.lat, p.lng, lat0, lng0); return { e, n: nn, x: p.x, y: p.y }; });
  const me_ = rows.reduce((a, r) => a + r.e, 0) / n, mn_ = rows.reduce((a, r) => a + r.n, 0) / n;
  let see = 0, snn = 0, sen = 0;
  rows.forEach((r) => { see += (r.e - me_) ** 2; snn += (r.n - mn_) ** 2; sen += (r.e - me_) * (r.n - mn_); });
  if (see * snn - sen * sen < 0.02 * see * snn) return null; // จุดเรียงเกือบเป็นเส้นตรง
  const S = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], bx = [0, 0, 0], by = [0, 0, 0];
  rows.forEach((r) => {
    const v = [r.e, r.n, 1];
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 3; j++) S[i][j] += v[i] * v[j];
      bx[i] += v[i] * r.x; by[i] += v[i] * r.y;
    }
  });
  const px = solve3(S, bx), py = solve3(S, by);
  if (!px || !py) return null;
  const t = { lat0, lng0, a: px[0], b: px[1], c: px[2], d: py[0], f: py[1], g: py[2] };
  const det = t.a * t.f - t.b * t.d;
  if (!isFinite(det) || Math.abs(det) < 1e-6) return null;
  let sq = 0;
  rows.forEach((r) => {
    const ex = t.a * r.e + t.b * r.n + t.c - r.x, ey = t.d * r.e + t.f * r.n + t.g - r.y;
    sq += ex * ex + ey * ey;
  });
  t.rmsMeters = Math.sqrt(sq / n) / Math.sqrt(Math.abs(det)); // ความคลาดเคลื่อนเฉลี่ยโดยประมาณ
  t.det = det;
  return t;
}

function toPixel(lat, lng) {
  const [e, n] = localEN(lat, lng, xform.lat0, xform.lng0);
  return [xform.a * e + xform.b * n + xform.c, xform.d * e + xform.f * n + xform.g];
}
function pixelToEN(x, y) {
  const X = x - xform.c, Y = y - xform.g, det = xform.det;
  return [(xform.f * X - xform.b * Y) / det, (-xform.d * X + xform.a * Y) / det];
}
function distanceTo(place) {
  if (!xform || !mePos) return null;
  const [e1, n1] = localEN(mePos.lat, mePos.lng, xform.lat0, xform.lng0);
  const [e2, n2] = pixelToEN(place.pins[0][0], place.pins[0][1]);
  const d = Math.hypot(e1 - e2, n1 - n2);
  return d < 5000 ? d : null; // ไกลเกินไปแสดงว่าไม่ได้อยู่ที่โรงเรียน
}

function rebuildXform() {
  const pts = localPts.length >= 3 ? localPts : shippedPts;
  xform = fitAffine(pts);
  calibMeta = { source: localPts.length >= 3 ? "เครื่องนี้" : "ค่าที่มากับแอป", count: pts.length };
}

async function loadCalib() {
  try {
    const r = await fetch("calibration.json", { cache: "no-store" });
    const j = await r.json();
    shippedPts = Array.isArray(j.points) ? j.points : [];
  } catch (_) { shippedPts = []; }
  try { localPts = JSON.parse(localStorage.getItem("tunu-calib") || "[]"); } catch (_) { localPts = []; }
  rebuildXform();
  renderCalib();
}

// ---------- ลูกศรตำแหน่งของฉัน ----------
function headingToAngle(h, lat, lng) {
  const r = (h * Math.PI) / 180, eps = 0.0001;
  const [x1, y1] = toPixel(lat, lng);
  const [x2, y2] = toPixel(lat + Math.cos(r) * eps, lng + (Math.sin(r) * eps) / Math.cos((lat * Math.PI) / 180));
  return (Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI + 90;
}

function positionMe() {
  const m = $("me-marker");
  if (!mePos) { m.hidden = true; return; }
  if (!xform) {
    m.hidden = true;
    setStatus("ยังไม่ได้ตั้งค่า GPS ของแผนที่ จึงยังแสดงตำแหน่งของคุณบนแผนที่ไม่ได้ (Admin ตั้งค่าได้ในส่วนล่างของแผนที่)");
    return;
  }
  const [x, y] = toPixel(mePos.lat, mePos.lng);
  if (!(x > -80 && y > -80 && x < mW + 80 && y < mH + 80)) {
    m.hidden = true;
    setStatus("ตำแหน่งของคุณอยู่นอกพื้นที่แผนที่โรงเรียน");
    return;
  }
  m.hidden = false;
  m.style.left = x + "px";
  m.style.top = y + "px";
  const h = compassHeading != null ? compassHeading : gpsHeading;
  m.style.setProperty("--rot", (h != null ? headingToAngle(h, mePos.lat, mePos.lng) : 0) + "deg");
  setStatus("ตำแหน่งของคุณ (ความแม่นยำประมาณ " + Math.round(mePos.acc || 0) + " เมตร)");
  if (centerNext) { centerNext = false; mapCenterOn(x, y, Math.max(mS, mS0 * 3)); }
}

function onPos(pos) {
  const c = pos.coords || pos;
  mePos = { lat: c.latitude, lng: c.longitude, acc: c.accuracy };
  if (typeof c.heading === "number" && !isNaN(c.heading) && (c.speed || 0) > 0.8) gpsHeading = c.heading;
  positionMe();
  renderCalib();
}

function startCompass() {
  if (compassOn) return;
  compassOn = true;
  window.addEventListener("deviceorientationabsolute", (e) => {
    let h = null;
    if (typeof e.webkitCompassHeading === "number") h = e.webkitCompassHeading;
    else if (e.alpha != null) h = (360 - e.alpha) % 360;
    if (h == null) return;
    compassHeading = h;
    if (!rafPending) { rafPending = true; requestAnimationFrame(() => { rafPending = false; positionMe(); }); }
  }, true);
}

async function ensureLocPermission() {
  if (mGeo) {
    let p = await mGeo.checkPermissions();
    if (p.location !== "granted") p = await mGeo.requestPermissions(["location"]);
    return p.location === "granted";
  }
  return !!navigator.geolocation;
}

async function stopLocate() {
  if (watchId === null) return;
  try { if (mGeo) await mGeo.clearWatch(watchId); else navigator.geolocation.clearWatch(watchId); } catch (_) { /* ไม่เป็นไร */ }
  watchId = null;
}

async function startLocate() {
  wantLocate = true;
  setStatus("กำลังหาตำแหน่งของคุณ…");
  try {
    if (!(await ensureLocPermission())) {
      setStatus("ยังไม่ได้อนุญาตการเข้าถึงตำแหน่ง เปิดได้ที่ ตั้งค่า > แอป > TUNU Connect > สิทธิ์ ในมือถือ");
      return;
    }
    await stopLocate();
    if (mGeo) {
      watchId = await mGeo.watchPosition({ enableHighAccuracy: true, timeout: 20000, maximumAge: 2000 }, (pos, err) => {
        if (err || !pos) { setStatus("หาตำแหน่งไม่ได้: " + (err || "ไม่ทราบสาเหตุ")); return; }
        onPos(pos);
      });
    } else {
      watchId = navigator.geolocation.watchPosition(onPos, (er) => setStatus("หาตำแหน่งไม่ได้: " + er.message), { enableHighAccuracy: true });
    }
    startCompass();
  } catch (e) {
    setStatus("หาตำแหน่งไม่ได้: " + e);
  }
}

$("btn-locate").addEventListener("click", () => {
  centerNext = true;
  if (watchId === null) startLocate(); else positionMe();
});
// ประหยัดแบตเตอรี่: หยุดติดตามเมื่อออกจากแอป
document.addEventListener("visibilitychange", () => {
  if (document.hidden) stopLocate();
  else if (wantLocate) startLocate();
});

// ---------- ตั้งค่าจุดอ้างอิง GPS (Admin) ----------
function renderCalib() {
  const list = $("calib-list");
  if (!list) return;
  list.innerHTML = localPts.map((p, i) => {
    const pl = mapById[p.place];
    return `<li><span>${esc(pl ? pl.name : p.place)} (±${Math.round(p.acc || 0)} ม.)</span><button data-i="${i}" class="link-btn">ลบ</button></li>`;
  }).join("") || '<li class="meta">ยังไม่มีจุดอ้างอิงในเครื่องนี้</li>';
  let info = `ใช้ค่าจาก: ${calibMeta ? calibMeta.source : "-"} (${calibMeta ? calibMeta.count : 0} จุด)`;
  if (xform) info += ` · คลาดเคลื่อนเฉลี่ยประมาณ ${Math.round(xform.rmsMeters)} เมตร`;
  else info += " · ยังใช้งานไม่ได้ (ต้องมีอย่างน้อย 3 จุดที่ไม่เรียงเป็นเส้นตรง)";
  if (mePos) info += ` · GPS ตอนนี้ ±${Math.round(mePos.acc || 0)} ม.`;
  $("calib-info").textContent = info;
}

function saveLocal() {
  try { localStorage.setItem("tunu-calib", JSON.stringify(localPts)); } catch (_) { /* ไม่เป็นไร */ }
  rebuildXform();
  positionMe();
  renderCalib();
}

$("calib-add").addEventListener("click", async () => {
  if (!mePos) { await startLocate(); toast("กำลังหา GPS ลองกดอีกครั้งเมื่อมีตำแหน่ง"); return; }
  if ((mePos.acc || 999) > 25) { toast("สัญญาณ GPS ยังไม่แม่น (±" + Math.round(mePos.acc) + " ม.) รอสักครู่แล้วลองใหม่"); return; }
  const id = $("calib-place").value, pl = mapById[id];
  if (!pl) return;
  localPts = localPts.filter((p) => p.place !== id);
  localPts.push({ place: id, x: pl.pins[0][0], y: pl.pins[0][1], lat: +mePos.lat.toFixed(7), lng: +mePos.lng.toFixed(7), acc: Math.round(mePos.acc || 0) });
  saveLocal();
  toast("บันทึกจุดอ้างอิงแล้ว");
});
$("calib-list").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-i]");
  if (!b) return;
  localPts.splice(Number(b.dataset.i), 1);
  saveLocal();
});
$("calib-clear").addEventListener("click", () => { localPts = []; saveLocal(); toast("ล้างจุดอ้างอิงแล้ว"); });
$("calib-copy").addEventListener("click", async () => {
  const pts = (localPts.length ? localPts : shippedPts).map((p) => ({ x: p.x, y: p.y, lat: p.lat, lng: p.lng }));
  const text = JSON.stringify({ points: pts }, null, 2);
  const out = $("calib-out");
  out.value = text;
  out.hidden = false;
  try { await navigator.clipboard.writeText(text); toast("คัดลอกแล้ว ส่งข้อความนี้ให้ผู้พัฒนาเพื่อใส่ใน calibration.json"); }
  catch (_) { out.select(); toast("กดค้างที่ช่องข้อความเพื่อคัดลอก"); }
});

document.addEventListener("tunu:login", () => { $("calib-box").hidden = !(me && me.is_admin); });
document.addEventListener("tunu:logout", () => { $("calib-box").hidden = true; });
if (me) $("calib-box").hidden = !me.is_admin;

// ---------- เริ่มต้น ----------
(async function bootMap() {
  try {
    mapPlaces = await call("get_places");
    mapById = Object.fromEntries(mapPlaces.map((p) => [p.id, p]));
    renderPins();
    $("calib-place").innerHTML = mapPlaces.map((p) => `<option value="${esc(p.id)}">${esc((p.number != null ? p.number + ". " : "") + p.name)}</option>`).join("");
  } catch (e) {
    toast("โหลดแผนที่ไม่สำเร็จ: " + e);
  }
  await loadCalib();
})();
