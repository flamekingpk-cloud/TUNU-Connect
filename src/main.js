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
})();
