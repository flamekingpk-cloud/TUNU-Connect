// TUNU Connect 0.0.2 Alpha - เข้าสู่ระบบ และตั้งค่าโปรไฟล์
// ใช้ตัวช่วย $, call, toast, esc จาก main.js (โหลดก่อนไฟล์นี้)

let me = null;          // โปรไฟล์ปัจจุบันจาก Rust
let editAvatar = null;  // รูปที่กำลังแก้ไขในหน้าตั้งค่า (data URL หรือ null)
let editTheme = "light";
let loginId = "";

function applyTheme(t) {
  const theme = t === "dark" ? "dark" : "light";
  document.documentElement.dataset.theme = theme;
  try { localStorage.setItem("tunu-theme", theme); } catch (_) { /* ไม่เป็นไร */ }
}

function drawAvatar(el, name, avatar) {
  if (avatar) {
    el.innerHTML = `<img alt="" src="${esc(avatar)}" />`;
  } else {
    el.textContent = (name || "?").trim().charAt(0).toUpperCase() || "?";
  }
}

function renderMe() {
  drawAvatar($("me-avatar"), me.name, me.avatar);
  $("me-name").textContent = me.display_name;
  $("me-name").classList.toggle("admin", me.is_admin);
  $("me-sub").textContent = "รหัสนักเรียน " + me.student_id;
}

function enterApp(p) {
  me = p;
  applyTheme(p.theme);
  renderMe();
  $("login").hidden = true;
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
}

["in-id", "in-code"].forEach((id) =>
  $(id).addEventListener("input", (e) => { e.target.value = e.target.value.replace(/\D/g, ""); })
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
    const p = await call("login", { name: $("in-name").value.trim(), studentId: loginId, code });
    enterApp(p);
  } catch (e) {
    err.textContent = String(e);
  }
}
$("btn-login").addEventListener("click", doLogin);
$("in-code").addEventListener("keydown", (e) => { if (e.key === "Enter") doLogin(); });
$("btn-back").addEventListener("click", () => showStep(1));

// ---------- ตั้งค่าโปรไฟล์ ----------
function markTheme(t) {
  editTheme = t;
  $("th-light").classList.toggle("on", t === "light");
  $("th-dark").classList.toggle("on", t === "dark");
  applyTheme(t); // ดูตัวอย่างทันที
}

function openSettings() {
  editAvatar = me.avatar || null;
  $("set-name").value = me.name;
  $("set-id").textContent = "รหัสนักเรียน " + me.student_id + (me.is_admin ? " (Admin)" : "");
  $("set-err").textContent = "";
  drawAvatar($("set-avatar"), me.name, editAvatar);
  markTheme(me.theme);
  $("btn-logout").textContent = "ออกจากระบบ";
  $("btn-logout").dataset.armed = "";
  $("settings").hidden = false;
}
$("btn-settings").addEventListener("click", openSettings);

// ปิดโดยไม่บันทึก: คืนธีมเดิม
$("settings").addEventListener("click", (e) => {
  if (e.target === $("settings") || e.target.closest("[data-close]")) applyTheme(me ? me.theme : "light");
});

$("th-light").addEventListener("click", () => markTheme("light"));
$("th-dark").addEventListener("click", () => markTheme("dark"));

function resizeImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const S = 256;
      const c = document.createElement("canvas");
      c.width = c.height = S;
      const side = Math.min(img.width, img.height);
      c.getContext("2d").drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, S, S);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL("image/jpeg", 0.85));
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
    editAvatar = await resizeImage(f);
    drawAvatar($("set-avatar"), $("set-name").value || me.name, editAvatar);
  } catch (err) {
    $("set-err").textContent = String(err.message || err);
  }
});
$("btn-photo-del").addEventListener("click", () => {
  editAvatar = null;
  drawAvatar($("set-avatar"), $("set-name").value || me.name, null);
});

$("btn-save").addEventListener("click", async () => {
  const name = $("set-name").value.trim();
  if (!name) { $("set-err").textContent = "กรุณากรอกชื่อ-นามสกุล"; return; }
  try {
    me = await call("update_profile", { name, avatar: editAvatar, theme: editTheme });
    applyTheme(me.theme);
    renderMe();
    $("settings").hidden = true;
    toast("บันทึกโปรไฟล์แล้ว");
  } catch (e) {
    $("set-err").textContent = String(e);
  }
});

// แตะสองครั้งเพื่อออกจากระบบ (กันกดพลาด)
$("btn-logout").addEventListener("click", async () => {
  const b = $("btn-logout");
  if (!b.dataset.armed) {
    b.dataset.armed = "1";
    b.textContent = "แตะอีกครั้งเพื่อยืนยันออกจากระบบ";
    return;
  }
  try {
    await call("logout");
    $("settings").hidden = true;
    $("in-name").value = "";
    showLogin();
  } catch (e) {
    $("set-err").textContent = String(e);
  }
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
