// TUNU Connect - เข้าสู่ระบบ โปรไฟล์ ธีม และบัญชี
// ใช้ตัวช่วย $, call, toast, esc จาก main.js (โหลดก่อนไฟล์นี้)

let me = null;          // โปรไฟล์ปัจจุบันจาก Rust
let editAvatar = null;  // รูปโปรไฟล์ที่กำลังแก้ไข
let draft = { mode: "light", accent: "default", bg: null }; // ธีมที่กำลังแก้ไข
let loginId = "";

// ---------- ธีม (โหมด + สี + รูปพื้นหลัง) ----------
const SWATCHES = [
  ["default", "ค่าเริ่มต้น (ชมพู-ฟ้า)"], ["#e53935", "แดง"], ["#e91e63", "ชมพูเข้ม"], ["#fb8c00", "ส้ม"],
  ["#fdd835", "เหลือง"], ["#7cb342", "เขียวอ่อน"], ["#43a047", "เขียว"], ["#00897b", "เขียวน้ำทะเล"],
  ["#00acc1", "ฟ้าอมเขียว"], ["#1e88e5", "ฟ้า"], ["#3949ab", "น้ำเงิน"], ["#8e24aa", "ม่วง"],
  ["#6d4c41", "น้ำตาล"], ["#607d8b", "เทา"], ["#212121", "ดำ"],
];
const HEX = /^#[0-9a-f]{6}$/i;
const toRgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const toHex = (r) => "#" + r.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("");
const mix = (a, b, t) => { const x = toRgb(a), y = toRgb(b); return toHex(x.map((v, i) => v * (1 - t) + y[i] * t)); };
function lumin(rgb) {
  const f = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
  return 0.2126 * f(rgb[0]) + 0.7152 * f(rgb[1]) + 0.0722 * f(rgb[2]);
}
// ทำให้สีเข้มพอให้ตัวหนังสือสีขาวอ่านออก
function readable(hex) {
  let c = hex;
  for (let i = 0; i < 20 && 1.05 / (lumin(toRgb(c)) + 0.05) < 4.5; i++) c = mix(c, "#000000", 0.1);
  return c;
}

function applyTheme(t) {
  const root = document.documentElement;
  const dark = t.mode === "dark";
  root.dataset.theme = dark ? "dark" : "light";
  ["--rose", "--rose-btn", "--blue-btn", "--link", "--blush", "--sky"].forEach((k) => root.style.removeProperty(k));
  const acc = t.accent && HEX.test(t.accent) ? t.accent : "default";
  if (acc !== "default") {
    let btn = readable(acc);
    if (dark && lumin(toRgb(btn)) < 0.06) btn = readable(mix(btn, "#ffffff", 0.28));
    const soft = dark ? mix(acc, "#ffffff", 0.35) : btn;
    const base = dark ? "#12162b" : "#ffffff";
    root.style.setProperty("--rose-btn", btn);
    root.style.setProperty("--blue-btn", btn);
    root.style.setProperty("--rose", soft);
    root.style.setProperty("--link", soft);
    root.style.setProperty("--blush", mix(acc, base, dark ? 0.7 : 0.72));
    root.style.setProperty("--sky", mix(acc, base, dark ? 0.82 : 0.85));
  }
  if (t.bg) {
    root.style.setProperty("--bg-img", `url("${t.bg}")`);
    document.body.classList.add("has-bg");
  } else {
    root.style.removeProperty("--bg-img");
    document.body.classList.remove("has-bg");
  }
  try {
    localStorage.setItem("tunu-theme", dark ? "dark" : "light");
    localStorage.setItem("tunu-accent", acc);
  } catch (_) { /* ไม่เป็นไร */ }
}

const themeOf = (p) => ({ mode: p.theme, accent: p.accent, bg: p.bg_image });

// ใช้ธีมที่จำไว้ก่อนเข้าสู่ระบบ (ไม่รวมรูปพื้นหลัง)
try {
  applyTheme({ mode: localStorage.getItem("tunu-theme"), accent: localStorage.getItem("tunu-accent"), bg: null });
} catch (_) { /* ไม่เป็นไร */ }

// ---------- รูปโปรไฟล์ ----------
function drawAvatar(el, name, avatar) {
  if (avatar) el.innerHTML = `<img alt="" src="${esc(avatar)}" />`;
  else el.textContent = (name || "?").trim().charAt(0).toUpperCase() || "?";
}

function renderMe() {
  drawAvatar($("me-avatar"), me.name, me.avatar);
  $("me-name").textContent = me.display_name;
  $("me-name").classList.toggle("admin", me.is_admin);
  $("me-sub").textContent = "รหัสนักเรียน " + me.student_id;
  renderSettingsMain();
}

// หน้าหลักของตั้งค่า (รายการแบบ LINE)
function renderSettingsMain() {
  if (!me) return;
  drawAvatar($("sp-avatar"), me.name, me.avatar);
  $("sp-name").textContent = me.display_name;
  $("sp-sub").textContent = "รหัสนักเรียน " + me.student_id;
  $("sp-theme-val").textContent = me.theme === "dark" ? "มืด" : "สว่าง";
  $("sp-email-val").textContent = me.email ? me.email : "ยังไม่ได้เชื่อม";
}

function enterApp(p) {
  me = p;
  applyTheme(themeOf(p));
  renderMe();
  $("login").hidden = true;
  document.dispatchEvent(new Event("tunu:login"));
}

// ---------- เข้าสู่ระบบ ----------
function showStep(n) {
  $("step1").hidden = n !== 1;
  $("step2").hidden = n !== 2;
  $("login-err").textContent = "";
}

function showLogin() {
  me = null;
  $("in-id").value = "";
  $("in-code").value = "";
  showStep(1);
  $("login-card").hidden = false;
  $("login").hidden = false;
  document.body.classList.remove("has-bg");
}

document.querySelectorAll('input[inputmode="numeric"], #in-id').forEach((el) =>
  el.addEventListener("input", (e) => { e.target.value = e.target.value.replace(/\D/g, ""); })
);

$("btn-next").addEventListener("click", async () => {
  const err = $("login-err");
  const id = $("in-id").value.trim();
  const name = $("in-name").value.trim();
  err.textContent = "";
  if (!/^\d{5}$/.test(id)) { err.textContent = "รหัสนักเรียนต้องเป็นตัวเลข 5 หลัก"; return; }
  try {
    const exists = await call("check_student_id", { studentId: id });
    if (!exists && !name) { err.textContent = "กรุณากรอกชื่อ-นามสกุล"; return; }
    loginId = id;
    $("code-label").textContent = exists ? "รหัสผ่าน 6 หลัก" : "ตั้งรหัสผ่าน 6 หลัก";
    $("code-hint").textContent = exists
      ? "รหัสนี้มีบัญชีในเครื่องนี้แล้ว กรุณาใส่รหัสผ่านที่เคยตั้งไว้"
      : "ครั้งแรกที่ใช้รหัสนี้ รหัสผ่านที่ตั้งจะใช้เข้าสู่ระบบครั้งต่อไป";
    $("btn-forgot").hidden = !exists;
    $("in-code").value = "";
    showStep(2);
    $("in-code").focus();
  } catch (e) {
    err.textContent = String(e);
  }
});

async function doLogin() {
  const err = $("login-err");
  const code = $("in-code").value.trim();
  err.textContent = "";
  if (!/^\d{6}$/.test(code)) { err.textContent = "รหัสผ่านต้องเป็นตัวเลข 6 หลัก"; return; }
  try {
    enterApp(await call("login", { name: $("in-name").value.trim(), studentId: loginId, code }));
  } catch (e) {
    err.textContent = String(e);
  }
}
$("btn-login").addEventListener("click", doLogin);
$("in-code").addEventListener("keydown", (e) => { if (e.key === "Enter") doLogin(); });
$("btn-back").addEventListener("click", () => showStep(1));
$("btn-forgot").addEventListener("click", () => {
  $("login-err").textContent =
    "การกู้รหัสผ่านทางอีเมลต้องใช้เซิร์ฟเวอร์ส่งอีเมล ซึ่งยังไม่เปิดใช้ในเวอร์ชันทดสอบ กรุณาติดต่อ Admin";
});

// ---------- หน้าตั้งค่า ----------
function buildSwatches() {
  $("swatches").innerHTML = SWATCHES.map(([v, label]) => {
    const bg = v === "default" ? "linear-gradient(135deg,#ffd6e7,#cdebff)" : v;
    return `<button class="sw" data-accent="${v}" style="background:${bg}" aria-label="${esc(label)}" title="${esc(label)}"></button>`;
  }).join("");
}
buildSwatches();

function renderThemeUI() {
  $("th-light").classList.toggle("on", draft.mode === "light");
  $("th-dark").classList.toggle("on", draft.mode === "dark");
  document.querySelectorAll("#swatches .sw").forEach((b) => b.classList.toggle("on", b.dataset.accent.toLowerCase() === (draft.accent || "default").toLowerCase()));
  if (HEX.test(draft.accent)) $("custom-color").value = draft.accent;
}
function previewTheme() { renderThemeUI(); applyTheme(draft); }

function openSettings() {
  editAvatar = me.avatar || null;
  $("set-name").value = me.name;
  $("set-id").textContent = "รหัสนักเรียน " + me.student_id + (me.is_admin ? " (Admin)" : "");
  drawAvatar($("set-avatar"), me.name, editAvatar);
  draft = themeOf(me);
  renderThemeUI();
  ["prof-err", "theme-err", "pw-err", "email-err"].forEach((id) => ($(id).textContent = ""));
  ["pw-old", "pw-new", "pw-new2", "email-pw"].forEach((id) => ($(id).value = ""));
  $("email-in").value = me.email || "";
  renderEmailState();
  $("logout-label").textContent = "ออกจากระบบ";
  $("btn-logout").dataset.armed = "";
  $("set-search").value = "";
  filterSettings("");
  renderSettingsMain();
  spStack = ["sp-main"];
  spShow("sp-main");
  $("settings").hidden = false;
  $("settings").scrollTop = 0;
}

// ---------- เปลี่ยนหน้าในตั้งค่า ----------
let spStack = ["sp-main"];
function spShow(id) {
  document.querySelectorAll("#settings .spage").forEach((pg) => { pg.hidden = pg.id !== id; });
  $("settings").scrollTop = 0;
}
function spGo(id) { spStack.push(id); spShow(id); }
function spBack() {
  const cur = spStack.length > 1 ? spStack.pop() : null;
  if (cur === "sp-theme" && me) { applyTheme(themeOf(me)); }
  spShow(spStack[spStack.length - 1]);
}
function filterSettings(q) {
  q = q.trim().toLowerCase();
  document.querySelectorAll("#sp-main .sp-item, #sp-main .sp-profile").forEach((el) => {
    el.hidden = !!q && !((el.dataset.kw || "") + " " + el.textContent).toLowerCase().includes(q);
  });
  document.querySelectorAll("#sp-main .sp-group").forEach((g) => {
    g.hidden = !!q && !g.querySelector(".sp-item:not([hidden]), .sp-profile:not([hidden])");
  });
}
$("set-search").addEventListener("input", (e) => filterSettings(e.target.value));
$("btn-settings").addEventListener("click", openSettings);

// ปุ่มย้อนกลับ/เข้าหน้าย่อย/ปิดหน้าตั้งค่า (ปิดโดยไม่บันทึก: คืนธีมที่บันทึกไว้)
$("settings").addEventListener("click", (e) => {
  const go = e.target.closest("[data-go]");
  if (go) { spGo(go.dataset.go); return; }
  if (e.target.closest("[data-back]")) { spBack(); return; }
  if (e.target.closest("[data-close]")) {
    $("settings").hidden = true;
    if (me) applyTheme(themeOf(me));
  }
});

// โปรไฟล์
function resizeImage(file, maxSide, square, quality) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const c = document.createElement("canvas");
      const ctx = c.getContext("2d");
      if (square) {
        c.width = c.height = maxSide;
        const side = Math.min(img.width, img.height);
        ctx.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, maxSide, maxSide);
      } else {
        const k = Math.min(1, maxSide / Math.max(img.width, img.height));
        c.width = Math.round(img.width * k);
        c.height = Math.round(img.height * k);
        ctx.drawImage(img, 0, 0, c.width, c.height);
      }
      URL.revokeObjectURL(url);
      let q = quality, out = c.toDataURL("image/jpeg", q);
      while (!square && out.length > 650000 && q > 0.3) { q -= 0.15; out = c.toDataURL("image/jpeg", q); }
      resolve(out);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("เปิดรูปนี้ไม่ได้")); };
    img.src = url;
  });
}

$("btn-photo").addEventListener("click", () => $("photo-input").click());
$("photo-input").addEventListener("change", async (e) => {
  const f = e.target.files && e.target.files[0];
  e.target.value = "";
  if (!f) return;
  try {
    editAvatar = await resizeImage(f, 256, true, 0.85);
    drawAvatar($("set-avatar"), $("set-name").value || me.name, editAvatar);
  } catch (err) { $("prof-err").textContent = String(err.message || err); }
});
$("btn-photo-del").addEventListener("click", () => {
  editAvatar = null;
  drawAvatar($("set-avatar"), $("set-name").value || me.name, null);
});
$("btn-save").addEventListener("click", async () => {
  const name = $("set-name").value.trim();
  if (!name) { $("prof-err").textContent = "กรุณากรอกชื่อ-นามสกุล"; return; }
  try {
    me = await call("update_profile", { name, avatar: editAvatar });
    renderMe();
    $("prof-err").textContent = "";
    toast("บันทึกโปรไฟล์แล้ว");
  } catch (e) { $("prof-err").textContent = String(e); }
});

// ธีม
$("th-light").addEventListener("click", () => { draft.mode = "light"; previewTheme(); });
$("th-dark").addEventListener("click", () => { draft.mode = "dark"; previewTheme(); });
$("swatches").addEventListener("click", (e) => {
  const b = e.target.closest(".sw");
  if (!b) return;
  draft.accent = b.dataset.accent;
  previewTheme();
});
$("custom-color").addEventListener("input", (e) => { draft.accent = e.target.value; previewTheme(); });
$("btn-bg").addEventListener("click", () => $("bg-input").click());
$("bg-input").addEventListener("change", async (e) => {
  const f = e.target.files && e.target.files[0];
  e.target.value = "";
  if (!f) return;
  try {
    draft.bg = await resizeImage(f, 1280, false, 0.7);
    $("theme-err").textContent = "";
    previewTheme();
  } catch (err) { $("theme-err").textContent = String(err.message || err); }
});
$("btn-bg-del").addEventListener("click", () => { draft.bg = null; previewTheme(); });
$("btn-theme-save").addEventListener("click", async () => {
  try {
    me = await call("update_theme", { mode: draft.mode, accent: draft.accent, bgImage: draft.bg });
    applyTheme(themeOf(me));
    renderSettingsMain();
    $("theme-err").textContent = "";
    toast("บันทึกธีมแล้ว");
  } catch (e) { $("theme-err").textContent = String(e); }
});

// รหัสผ่าน (ต้องยืนยันรหัสเดิม)
$("btn-pw").addEventListener("click", async () => {
  const err = $("pw-err");
  const o = $("pw-old").value, n = $("pw-new").value, n2 = $("pw-new2").value;
  err.textContent = "";
  if (!/^\d{6}$/.test(o)) { err.textContent = "กรุณาใส่รหัสผ่านเดิม 6 หลัก"; return; }
  if (!/^\d{6}$/.test(n)) { err.textContent = "รหัสผ่านใหม่ต้องเป็นตัวเลข 6 หลัก"; return; }
  if (n !== n2) { err.textContent = "รหัสผ่านใหม่ทั้งสองช่องไม่ตรงกัน"; return; }
  try {
    await call("change_password", { oldCode: o, newCode: n });
    ["pw-old", "pw-new", "pw-new2"].forEach((id) => ($(id).value = ""));
    toast("เปลี่ยนรหัสผ่านแล้ว");
  } catch (e) { err.textContent = String(e); }
});

// อีเมล (ต้องยืนยันรหัสผ่านของแอป)
function renderEmailState() {
  $("email-now").textContent = me.email ? "อีเมลที่เชื่อมไว้: " + me.email : "ยังไม่ได้เชื่อมอีเมล";
  $("btn-email").textContent = me.email ? "เปลี่ยนอีเมล" : "เชื่อมอีเมล";
  $("btn-email-del").hidden = !me.email;
}
async function saveEmail(email) {
  const err = $("email-err");
  const code = $("email-pw").value;
  err.textContent = "";
  if (!/^\d{6}$/.test(code)) { err.textContent = "กรุณายืนยันด้วยรหัสผ่านของแอป 6 หลัก"; return; }
  try {
    me = await call("set_email", { code, email });
    renderSettingsMain();
    $("email-pw").value = "";
    $("email-in").value = me.email || "";
    renderEmailState();
    toast(me.email ? "เชื่อมอีเมลแล้ว" : "ยกเลิกการเชื่อมอีเมลแล้ว");
  } catch (e) { err.textContent = String(e); }
}
$("btn-email").addEventListener("click", () => {
  const v = $("email-in").value.trim();
  if (!v) { $("email-err").textContent = "กรุณากรอกอีเมล"; return; }
  saveEmail(v);
});
$("btn-email-del").addEventListener("click", () => saveEmail(null));

// ออกจากระบบ (แตะสองครั้ง)
$("btn-logout").addEventListener("click", async () => {
  const b = $("btn-logout");
  if (!b.dataset.armed) {
    b.dataset.armed = "1";
    $("logout-label").textContent = "แตะอีกครั้งเพื่อยืนยันออกจากระบบ";
    return;
  }
  try {
    await call("logout");
    $("settings").hidden = true;
    $("in-name").value = "";
    showLogin();
    document.dispatchEvent(new Event("tunu:logout"));
  } catch (e) { toast(String(e)); }
});

// ---------- เริ่มต้น ----------
(async function bootAuth() {
  try {
    const p = await call("get_session");
    if (p) enterApp(p); else showLogin();
  } catch (_) {
    showLogin();
  }
})();
