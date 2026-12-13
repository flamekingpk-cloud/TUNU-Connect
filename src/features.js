// TUNU Connect - คำร้อง จดหมาย และรายชื่อคณะครู
// ใช้ $, call, toast, esc, thaiDate จาก main.js และ me จาก auth.js

// ---------- รายชื่อคณะครู ----------
$("btn-teachers").addEventListener("click", () => { $("teachers").hidden = false; });

// ---------- คำร้อง ----------
const KINDS = {
  school: "ร้องเรียนเกี่ยวกับโรงเรียน → จดหมายคณะครู",
  app: "ร้องเรียนเกี่ยวกับระบบแอป → จดหมาย Admin",
};
let complaintKind = null;

function resetComplaint() {
  complaintKind = null;
  $("cp-step1").hidden = false;
  $("cp-step2").hidden = true;
  $("cp-subject").value = "";
  $("cp-details").value = "";
  $("cp-err").textContent = "";
}
$("btn-complaint").addEventListener("click", () => { resetComplaint(); $("complaint").hidden = false; });
document.querySelectorAll(".type-card").forEach((b) =>
  b.addEventListener("click", () => {
    complaintKind = b.dataset.kind;
    $("cp-kind").textContent = KINDS[complaintKind];
    $("cp-step1").hidden = true;
    $("cp-step2").hidden = false;
    $("cp-subject").focus();
  })
);
$("btn-cp-back").addEventListener("click", resetComplaint);
$("btn-cp-send").addEventListener("click", async () => {
  const err = $("cp-err");
  const subject = $("cp-subject").value.trim();
  const details = $("cp-details").value.trim();
  err.textContent = "";
  if (!subject || !details) { err.textContent = "กรุณากรอกหัวข้อและรายละเอียด"; return; }
  try {
    await call("submit_complaint", { kind: complaintKind, subject, details });
    $("complaint").hidden = true;
    toast("ส่งคำร้องแล้ว ดูใบรับคำร้องได้ที่จดหมาย");
    refreshInbox();
  } catch (e) { err.textContent = String(e); }
});

// ---------- จดหมาย ----------
const KIND_LABEL = {
  update: "อัปเดตแอป", info: "ข่าวสาร", receipt: "ใบรับคำร้อง",
  "complaint-app": "คำร้องระบบแอป", "complaint-school": "คำร้องโรงเรียน",
};
let inbox = [];
let mailTab = "mine";
const openIds = new Set();

function updateBadge() {
  const n = inbox.filter((m) => !m.read).length;
  const b = $("mail-badge");
  b.textContent = n > 99 ? "99+" : String(n);
  b.hidden = n === 0;
}

async function refreshInbox() {
  try {
    inbox = await call("get_inbox");
  } catch (_) {
    inbox = [];
  }
  updateBadge();
  if (!$("mail").hidden) renderMail();
}

function renderMail() {
  const admin = !!(me && me.is_admin);
  $("mail-tabs").hidden = !admin;
  if (!admin) mailTab = "mine";
  $("tab-mine").classList.toggle("on", mailTab === "mine");
  $("tab-admin").classList.toggle("on", mailTab === "admin");
  const list = inbox.filter((m) => m.scope === mailTab);
  $("mail-list").innerHTML = list.length
    ? list.map((m) => {
        const open = openIds.has(m.id);
        const from = m.from_name ? ` · จาก ${esc(m.from_name)}${m.from_id ? " (" + esc(m.from_id) + ")" : ""}` : "";
        return `<div class="mail-item">
          <button class="mail-head" data-id="${m.id}" aria-expanded="${open}">
            <span class="t"><strong>${esc(m.title)}</strong>
              <span class="meta">${esc(KIND_LABEL[m.kind] || "ข้อความ")} · ${thaiDate(m.date)} ${esc(m.time)} น.${from}</span></span>
            ${m.read ? "" : '<span class="unread" aria-label="ยังไม่ได้อ่าน"></span>'}
          </button>
          ${open ? `<div class="mail-body">${esc(m.body)}</div>` : ""}
        </div>`;
      }).join("")
    : '<div class="empty">ยังไม่มีจดหมาย</div>';
}

async function openMail() {
  await refreshInbox();
  mailTab = "mine";
  renderMail();
  $("mail").hidden = false;
}
$("btn-mail").addEventListener("click", openMail);
$("tab-mine").addEventListener("click", () => { mailTab = "mine"; renderMail(); });
$("tab-admin").addEventListener("click", () => { mailTab = "admin"; renderMail(); });

$("mail-list").addEventListener("click", async (e) => {
  const head = e.target.closest(".mail-head");
  if (!head) return;
  const id = Number(head.dataset.id);
  if (openIds.has(id)) openIds.delete(id); else openIds.add(id);
  const m = inbox.find((x) => x.id === id);
  if (m && !m.read) {
    m.read = true;
    try { await call("mark_read", { id }); } catch (_) { m.read = false; }
    updateBadge();
  }
  renderMail();
});

document.addEventListener("tunu:login", () => { openIds.clear(); refreshInbox(); });
document.addEventListener("tunu:logout", () => { inbox = []; updateBadge(); });
if (me) refreshInbox();
