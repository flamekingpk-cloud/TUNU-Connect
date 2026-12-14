// TUNU Connect 0.0.1 Alpha - frontend logic (Vanilla JS)
// Logic และข้อมูลทั้งหมดอยู่ใน Rust (src-tauri/src/lib.rs) เรียกผ่าน invoke()

const tauri = window.__TAURI__;
const invoke = tauri && tauri.core ? tauri.core.invoke : null;
const notif = tauri ? tauri.notification : null;

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

async function call(cmd, args) {
  if (!invoke) throw new Error("ไม่พบ Tauri (เปิดผ่านเบราว์เซอร์ไม่ได้)");
  return invoke(cmd, args);
}

function toast(msg) {
  const t = $("toast");
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => (t.hidden = true), 2800);
}

function thaiDate(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  const months = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
  return `${d} ${months[m - 1]} ${y + 543}`;
}

// ---------- ประกาศโรงเรียน (เพจ Facebook) ----------
const FB_PAGE = "https://www.facebook.com/tunuschool/";

async function openExternal(url) {
  try {
    if (tauri && tauri.opener) await tauri.opener.openUrl(url);
    else window.open(url, "_blank");
  } catch (e) {
    toast("เปิดลิงก์ไม่ได้: " + e);
  }
}

function loadFeed() {
  const box = $("fb-feed");
  if (!navigator.onLine) {
    box.innerHTML = '<div class="empty">ไม่มีอินเทอร์เน็ต กรุณาเชื่อมต่อเพื่อดูประกาศล่าสุด</div>';
    return;
  }
  const w = Math.min(500, Math.max(180, Math.floor(box.clientWidth) || 340));
  const src =
    "https://www.facebook.com/plugins/page.php?href=" + encodeURIComponent(FB_PAGE) +
    "&tabs=timeline&width=" + w + "&height=600&small_header=true&adapt_container_width=true&hide_cover=true&show_facepile=false";
  box.innerHTML = `<iframe title="โพสต์ล่าสุดจากเพจ Facebook ของโรงเรียน" src="${src}" scrolling="no" frameborder="0" allow="encrypted-media"></iframe>`;
}
window.addEventListener("online", loadFeed);
$("btn-fb").addEventListener("click", () => openExternal(FB_PAGE));

// ---------- แจ้งเตือน (ทดสอบ) ----------
async function ensureNotifyPermission() {
  if (!notif) return false;
  let ok = await notif.isPermissionGranted();
  if (!ok) ok = (await notif.requestPermission()) === "granted";
  return ok;
}

$("btn-test").addEventListener("click", async () => {
  try {
    if (await ensureNotifyPermission()) {
      notif.sendNotification({ title: "TUNU Connect", body: "ทดสอบการแจ้งเตือน: ระบบแจ้งเตือนทำงานปกติ" });
      toast("ส่งการแจ้งเตือนทดสอบแล้ว");
    } else {
      toast("ยังไม่ได้อนุญาตการแจ้งเตือน กรุณาเปิดในตั้งค่าแอป");
    }
  } catch (e) {
    toast("ทดสอบไม่สำเร็จ: " + e);
  }
});

// ---------- แผนที่ ----------
const svg = $("map");
const FULL = { x: 0, y: 0, w: 800, h: 600 };
let vb = { ...FULL };
let places = {};

function applyVB() {
  svg.setAttribute("viewBox", `${vb.x} ${vb.y} ${vb.w} ${vb.h}`);
}

function clampVB() {
  vb.w = Math.min(FULL.w, Math.max(200, vb.w));
  vb.h = vb.w * 0.75;
  vb.x = Math.min(FULL.w - vb.w, Math.max(0, vb.x));
  vb.y = Math.min(FULL.h - vb.h, Math.max(0, vb.y));
}

function zoomAt(factor, cx, cy) {
  // cx, cy เป็นพิกัดใน SVG
  const nw = Math.min(FULL.w, Math.max(200, vb.w * factor));
  const k = nw / vb.w;
  vb.x = cx - (cx - vb.x) * k;
  vb.y = cy - (cy - vb.y) * k;
  vb.w = nw;
  clampVB();
  applyVB();
}

function toSvg(clientX, clientY) {
  const r = svg.getBoundingClientRect();
  return { x: vb.x + ((clientX - r.left) / r.width) * vb.w, y: vb.y + ((clientY - r.top) / r.height) * vb.h };
}

const pointers = new Map();
let moved = false;
let pinchDist = 0;

svg.addEventListener("pointerdown", (e) => {
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pointers.size === 1) moved = false;
  if (pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    pinchDist = Math.hypot(a.x - b.x, a.y - b.y);
    moved = true;
  }
});

svg.addEventListener("pointermove", (e) => {
  const prev = pointers.get(e.pointerId);
  if (!prev) return;
  const cur = { x: e.clientX, y: e.clientY };
  if (pointers.size === 1) {
    const dx = cur.x - prev.x, dy = cur.y - prev.y;
    if (!moved && Math.hypot(dx, dy) < 6) return;
    moved = true;
    const r = svg.getBoundingClientRect();
    vb.x -= (dx / r.width) * vb.w;
    vb.y -= (dy / r.height) * vb.h;
    clampVB();
    applyVB();
    pointers.set(e.pointerId, cur);
  } else if (pointers.size === 2) {
    pointers.set(e.pointerId, cur);
    const [a, b] = [...pointers.values()];
    const dist = Math.hypot(a.x - b.x, a.y - b.y);
    if (pinchDist > 0) {
      const c = toSvg((a.x + b.x) / 2, (a.y + b.y) / 2);
      zoomAt(pinchDist / dist, c.x, c.y);
    }
    pinchDist = dist;
  }
});

function endPointer(e) {
  pointers.delete(e.pointerId);
  if (pointers.size < 2) pinchDist = 0;
}
svg.addEventListener("pointerup", endPointer);
svg.addEventListener("pointercancel", endPointer);

svg.addEventListener("wheel", (e) => {
  e.preventDefault();
  const c = toSvg(e.clientX, e.clientY);
  zoomAt(e.deltaY > 0 ? 1.15 : 0.87, c.x, c.y);
}, { passive: false });

$("z-in").addEventListener("click", () => zoomAt(0.75, vb.x + vb.w / 2, vb.y + vb.h / 2));
$("z-out").addEventListener("click", () => zoomAt(1.33, vb.x + vb.w / 2, vb.y + vb.h / 2));
$("z-reset").addEventListener("click", () => { vb = { ...FULL }; applyVB(); });

function showPlace(id) {
  const p = places[id];
  if (!p) return;
  $("place-name").textContent = p.name;
  $("place-img").textContent = p.emoji;
  $("place-cat").textContent = p.category;
  $("place-desc").textContent = p.description;
  $("place-usage").textContent = p.usage;
  $("place").hidden = false;
}

svg.addEventListener("click", (e) => {
  if (moved) return; // เป็นการลาก ไม่ใช่การแตะ
  const el = e.target.closest("[data-place]");
  if (el) showPlace(el.dataset.place);
});

async function loadMap() {
  try {
    const list = await call("get_places");
    const NS = "http://www.w3.org/2000/svg";
    const layer = $("pins");
    layer.innerHTML = "";
    list.forEach((p) => {
      places[p.id] = p;
      const g = document.createElementNS(NS, "g");
      g.setAttribute("class", "pin");
      g.setAttribute("data-place", p.id);
      g.setAttribute("transform", `translate(${p.x} ${p.y})`);
      g.innerHTML = `<circle r="18"></circle><text text-anchor="middle" dy="6" font-size="18">${esc(p.emoji)}</text>`;
      layer.appendChild(g);
    });
  } catch (e) {
    toast("โหลดแผนที่ไม่สำเร็จ: " + e);
  }
}

// ---------- ปิดหน้าต่างย่อย ----------
document.querySelectorAll(".sheet").forEach((s) => {
  s.addEventListener("click", (e) => {
    if (e.target === s || e.target.closest("[data-close]")) s.hidden = true;
  });
});

// ---------- เริ่มต้น ----------
(async function init() {
  try {
    const info = await call("get_app_info");
    $("ver").textContent = `v${info.version} ${info.stage}`;
    $("push-status").textContent = info.push_configured
      ? "Push Notification: ตั้งค่า Firebase แล้ว"
      : "Push Notification: ยังไม่ได้ตั้งค่า Firebase (ใช้การแจ้งเตือนในเครื่องสำหรับทดสอบ)";
  } catch (_) { /* ใช้ค่าเริ่มต้นใน HTML */ }
  loadFeed();
  await loadMap();
})();
