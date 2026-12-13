// TUNU Connect 0.0.2 Alpha - บัญชีผู้ใช้ (เก็บในเครื่องเท่านั้น)
//
// ข้อจำกัดของเวอร์ชัน Alpha: ข้อมูลบัญชีอยู่ในไฟล์ในเครื่องนี้ ไม่มีเซิร์ฟเวอร์กลาง
// จึงตรวจ "รหัสนักเรียนห้ามซ้ำ" ได้เฉพาะในเครื่องเดียวกัน และสิทธิ์ Admin
// (รหัส 13380) ยังไม่ปลอดภัยจริง ต้องย้ายไปตรวจที่เซิร์ฟเวอร์ในเวอร์ชันถัดไป
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{
    fs,
    path::PathBuf,
    sync::Mutex,
    time::{SystemTime, UNIX_EPOCH},
};
use tauri::{Manager, State};

const ADMIN_ID: &str = "13380";

#[derive(Serialize, Deserialize, Clone)]
struct User {
    student_id: String,
    name: String,
    salt: String,
    hash: String,
    #[serde(default)]
    avatar: Option<String>,
    #[serde(default = "default_theme")]
    theme: String,
    #[serde(default = "default_accent")]
    accent: String,
    #[serde(default)]
    bg_image: Option<String>,
    #[serde(default)]
    email: Option<String>,
}

fn default_accent() -> String {
    "default".into()
}

#[derive(Serialize, Deserialize, Clone)]
struct Message {
    id: u32,
    to: String, // student_id | "*" (ทุกคน) | "admin" | "teacher"
    kind: String,
    title: String,
    body: String,
    #[serde(default)]
    from_id: String,
    #[serde(default)]
    from_name: String,
    date: String,
    time: String,
    #[serde(default)]
    read_by: Vec<String>,
}

#[derive(Serialize)]
pub struct MessageView {
    id: u32,
    scope: String, // "mine" | "admin"
    kind: String,
    title: String,
    body: String,
    from_id: String,
    from_name: String,
    date: String,
    time: String,
    read: bool,
}

fn default_theme() -> String {
    "light".into()
}

#[derive(Serialize, Deserialize, Default)]
struct Saved {
    users: Vec<User>,
    session: Option<String>,
    #[serde(default)]
    messages: Vec<Message>,
}

pub struct AuthStore {
    path: PathBuf,
    data: Mutex<Saved>,
}

#[derive(Serialize)]
pub struct Profile {
    student_id: String,
    name: String,
    display_name: String,
    is_admin: bool,
    avatar: Option<String>,
    theme: String,
    accent: String,
    bg_image: Option<String>,
    email: Option<String>,
}

fn profile_of(u: &User) -> Profile {
    let is_admin = u.student_id == ADMIN_ID;
    Profile {
        student_id: u.student_id.clone(),
        name: u.name.clone(),
        display_name: if is_admin { format!("Admin {}", u.name) } else { u.name.clone() },
        is_admin,
        avatar: u.avatar.clone(),
        theme: u.theme.clone(),
        accent: u.accent.clone(),
        bg_image: u.bg_image.clone(),
        email: u.email.clone(),
    }
}

fn valid_digits(s: &str, n: usize) -> bool {
    s.len() == n && s.chars().all(|c| c.is_ascii_digit())
}

fn new_salt() -> String {
    let n = SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_nanos()).unwrap_or(0);
    let h = format!("{:x}", Sha256::digest(format!("tunu-salt-{n}").as_bytes()));
    h[..16].to_string()
}

fn hash_code(salt: &str, id: &str, code: &str) -> String {
    format!("{:x}", Sha256::digest(format!("{salt}:{id}:{code}").as_bytes()))
}

fn persist(path: &PathBuf, data: &Saved) -> Result<(), String> {
    let json = serde_json::to_string(data).map_err(|e| e.to_string())?;
    let tmp = path.with_extension("tmp");
    fs::write(&tmp, json).map_err(|e| format!("บันทึกข้อมูลไม่สำเร็จ: {e}"))?;
    fs::rename(&tmp, path).map_err(|e| format!("บันทึกข้อมูลไม่สำเร็จ: {e}"))
}

pub fn init(app: &tauri::App) -> Result<(), Box<dyn std::error::Error>> {
    let dir = app.path().app_data_dir()?;
    fs::create_dir_all(&dir)?;
    let path = dir.join("tunu_accounts.json");
    let data = fs::read_to_string(&path)
        .ok()
        .and_then(|s| serde_json::from_str::<Saved>(&s).ok())
        .unwrap_or_default();
    let mut data = data;
    if data.messages.is_empty() {
        // ข้อความตัวอย่างสำหรับทุกคน (Mock)
        push_msg(
            &mut data, "*", "update", "อัปเดตแอป 0.0.2 Alpha",
            "เพิ่มระบบเข้าสู่ระบบ โปรไฟล์ ธีมสีและรูปพื้นหลัง การเปลี่ยนรหัสผ่าน การเชื่อมอีเมล คำร้อง และจดหมาย",
            "", "ทีมพัฒนา TUNU Connect", vec![],
        );
        push_msg(
            &mut data, "*", "info", "ยินดีต้อนรับสู่ TUNU Connect",
            "แอปนี้อยู่ในช่วงทดสอบ หากพบปัญหาในการใช้งาน ส่งคำร้องเรื่องระบบแอปได้ที่ไอคอนสามเหลี่ยมมุมบนของหน้าแรก",
            "", "ทีมพัฒนา TUNU Connect", vec![],
        );
        let _ = persist(&path, &data);
    }
    app.manage(AuthStore { path, data: Mutex::new(data) });
    Ok(())
}

// ---------------------------------------------------------------------------
// Commands
// ---------------------------------------------------------------------------
#[tauri::command]
pub fn get_session(store: State<AuthStore>) -> Option<Profile> {
    let d = store.data.lock().unwrap();
    let id = d.session.as_ref()?;
    d.users.iter().find(|u| &u.student_id == id).map(profile_of)
}

/// true = รหัสนี้มีบัญชีในเครื่องแล้ว (ต้องใส่รหัสผ่านเดิม), false = สมัครใหม่
#[tauri::command]
pub fn check_student_id(store: State<AuthStore>, student_id: String) -> Result<bool, String> {
    if !valid_digits(&student_id, 5) {
        return Err("รหัสนักเรียนต้องเป็นตัวเลข 5 หลัก".into());
    }
    let d = store.data.lock().unwrap();
    Ok(d.users.iter().any(|u| u.student_id == student_id))
}

#[tauri::command]
pub fn login(store: State<AuthStore>, name: String, student_id: String, code: String) -> Result<Profile, String> {
    if !valid_digits(&student_id, 5) {
        return Err("รหัสนักเรียนต้องเป็นตัวเลข 5 หลัก".into());
    }
    if !valid_digits(&code, 6) {
        return Err("รหัสผ่านต้องเป็นตัวเลข 6 หลัก".into());
    }
    let mut d = store.data.lock().unwrap();
    let idx = match d.users.iter().position(|u| u.student_id == student_id) {
        Some(i) => {
            let u = &d.users[i];
            if hash_code(&u.salt, &u.student_id, &code) != u.hash {
                return Err("รหัสผ่านไม่ถูกต้อง".into());
            }
            i
        }
        None => {
            let name = name.trim();
            if name.is_empty() {
                return Err("กรุณากรอกชื่อ-นามสกุล".into());
            }
            let salt = new_salt();
            let hash = hash_code(&salt, &student_id, &code);
            d.users.push(User {
                student_id: student_id.clone(),
                name: name.chars().take(60).collect(),
                salt,
                hash,
                avatar: None,
                theme: default_theme(),
                accent: default_accent(),
                bg_image: None,
                email: None,
            });
            d.users.len() - 1
        }
    };
    d.session = Some(student_id);
    persist(&store.path, &d)?;
    Ok(profile_of(&d.users[idx]))
}

#[tauri::command]
pub fn logout(store: State<AuthStore>) -> Result<(), String> {
    let mut d = store.data.lock().unwrap();
    d.session = None;
    persist(&store.path, &d)
}

fn push_msg(d: &mut Saved, to: &str, kind: &str, title: &str, body: &str, from_id: &str, from_name: &str, read_by: Vec<String>) {
    let (date, time) = crate::now_bangkok();
    let id = d.messages.iter().map(|m| m.id).max().unwrap_or(0) + 1;
    d.messages.push(Message {
        id,
        to: to.into(),
        kind: kind.into(),
        title: title.into(),
        body: body.into(),
        from_id: from_id.into(),
        from_name: from_name.into(),
        date,
        time,
        read_by,
    });
}

fn session_index(d: &Saved) -> Result<usize, String> {
    let id = d.session.as_ref().ok_or_else(|| "ยังไม่ได้เข้าสู่ระบบ".to_string())?;
    d.users
        .iter()
        .position(|u| &u.student_id == id)
        .ok_or_else(|| "ไม่พบบัญชี".to_string())
}

fn code_ok(u: &User, code: &str) -> bool {
    hash_code(&u.salt, &u.student_id, code) == u.hash
}

fn valid_email(s: &str) -> bool {
    if s.len() > 120 || s.chars().any(|c| c.is_whitespace()) {
        return false;
    }
    match s.split_once('@') {
        Some((l, d)) => {
            !l.is_empty()
                && !d.contains('@')
                && d.contains('.')
                && !d.starts_with('.')
                && !d.ends_with('.')
        }
        None => false,
    }
}

#[tauri::command]
pub fn update_profile(store: State<AuthStore>, name: String, avatar: Option<String>) -> Result<Profile, String> {
    let name = name.trim();
    if name.is_empty() {
        return Err("กรุณากรอกชื่อ-นามสกุล".into());
    }
    let avatar = avatar.filter(|a| !a.is_empty());
    if let Some(a) = &avatar {
        if !a.starts_with("data:image/") || a.len() > 400_000 {
            return Err("รูปโปรไฟล์ไม่ถูกต้องหรือใหญ่เกินไป".into());
        }
    }
    let mut d = store.data.lock().unwrap();
    let i = session_index(&d)?;
    let u = &mut d.users[i];
    u.name = name.chars().take(60).collect();
    u.avatar = avatar;
    let p = profile_of(u);
    persist(&store.path, &d)?;
    Ok(p)
}

#[tauri::command]
pub fn update_theme(store: State<AuthStore>, mode: String, accent: String, bg_image: Option<String>) -> Result<Profile, String> {
    if mode != "light" && mode != "dark" {
        return Err("โหมดธีมไม่ถูกต้อง".into());
    }
    let hex_ok = accent.len() == 7
        && accent.starts_with('#')
        && accent[1..].chars().all(|c| c.is_ascii_hexdigit());
    if accent != "default" && !hex_ok {
        return Err("สีไม่ถูกต้อง".into());
    }
    let bg_image = bg_image.filter(|a| !a.is_empty());
    if let Some(b) = &bg_image {
        if !b.starts_with("data:image/") || b.len() > 700_000 {
            return Err("รูปพื้นหลังไม่ถูกต้องหรือใหญ่เกินไป".into());
        }
    }
    let mut d = store.data.lock().unwrap();
    let i = session_index(&d)?;
    let u = &mut d.users[i];
    u.theme = mode;
    u.accent = accent;
    u.bg_image = bg_image;
    let p = profile_of(u);
    persist(&store.path, &d)?;
    Ok(p)
}

#[tauri::command]
pub fn change_password(store: State<AuthStore>, old_code: String, new_code: String) -> Result<(), String> {
    if !valid_digits(&new_code, 6) {
        return Err("รหัสผ่านใหม่ต้องเป็นตัวเลข 6 หลัก".into());
    }
    let mut d = store.data.lock().unwrap();
    let i = session_index(&d)?;
    if !code_ok(&d.users[i], &old_code) {
        return Err("รหัสผ่านเดิมไม่ถูกต้อง".into());
    }
    let salt = new_salt();
    let id = d.users[i].student_id.clone();
    let hash = hash_code(&salt, &id, &new_code);
    d.users[i].salt = salt;
    d.users[i].hash = hash;
    persist(&store.path, &d)
}

/// เชื่อม/เปลี่ยน/ยกเลิกอีเมล (email = None คือยกเลิก) ต้องยืนยันรหัสผ่านก่อนเสมอ
#[tauri::command]
pub fn set_email(store: State<AuthStore>, code: String, email: Option<String>) -> Result<Profile, String> {
    let mut d = store.data.lock().unwrap();
    let i = session_index(&d)?;
    if !code_ok(&d.users[i], &code) {
        return Err("รหัสผ่านไม่ถูกต้อง".into());
    }
    let email = email.map(|e| e.trim().to_string()).filter(|e| !e.is_empty());
    if let Some(e) = &email {
        if !valid_email(e) {
            return Err("รูปแบบอีเมลไม่ถูกต้อง".into());
        }
    }
    d.users[i].email = email;
    let p = profile_of(&d.users[i]);
    persist(&store.path, &d)?;
    Ok(p)
}

#[tauri::command]
pub fn get_inbox(store: State<AuthStore>) -> Result<Vec<MessageView>, String> {
    let d = store.data.lock().unwrap();
    let i = session_index(&d)?;
    let me = &d.users[i];
    let admin = me.student_id == ADMIN_ID;
    let mut out: Vec<MessageView> = Vec::new();
    for m in &d.messages {
        let scope = if m.to == "*" || m.to == me.student_id {
            "mine"
        } else if admin && m.to == "admin" {
            "admin"
        } else {
            continue;
        };
        out.push(MessageView {
            id: m.id,
            scope: scope.into(),
            kind: m.kind.clone(),
            title: m.title.clone(),
            body: m.body.clone(),
            from_id: m.from_id.clone(),
            from_name: m.from_name.clone(),
            date: m.date.clone(),
            time: m.time.clone(),
            read: m.read_by.contains(&me.student_id),
        });
    }
    out.sort_by(|a, b| {
        (b.date.as_str(), b.time.as_str(), b.id).cmp(&(a.date.as_str(), a.time.as_str(), a.id))
    });
    Ok(out)
}

#[tauri::command]
pub fn mark_read(store: State<AuthStore>, id: u32) -> Result<(), String> {
    let mut d = store.data.lock().unwrap();
    let i = session_index(&d)?;
    let uid = d.users[i].student_id.clone();
    let admin = uid == ADMIN_ID;
    if let Some(m) = d.messages.iter_mut().find(|m| m.id == id) {
        let visible = m.to == "*" || m.to == uid || (admin && m.to == "admin");
        if visible && !m.read_by.contains(&uid) {
            m.read_by.push(uid);
        }
    }
    persist(&store.path, &d)
}

/// kind: "school" -> จดหมายคณะครู, "app" -> จดหมาย Admin
#[tauri::command]
pub fn submit_complaint(store: State<AuthStore>, kind: String, subject: String, details: String) -> Result<(), String> {
    let (to, label, mk) = match kind.as_str() {
        "school" => ("teacher", "คณะครู", "complaint-school"),
        "app" => ("admin", "Admin", "complaint-app"),
        _ => return Err("ประเภทคำร้องไม่ถูกต้อง".into()),
    };
    let subject = subject.trim();
    let details = details.trim();
    if subject.is_empty() || details.is_empty() {
        return Err("กรุณากรอกหัวข้อและรายละเอียด".into());
    }
    if subject.chars().count() > 80 || details.chars().count() > 1000 {
        return Err("ข้อความยาวเกินไป (หัวข้อไม่เกิน 80 ตัวอักษร รายละเอียดไม่เกิน 1000)".into());
    }
    let mut d = store.data.lock().unwrap();
    let i = session_index(&d)?;
    let uid = d.users[i].student_id.clone();
    let uname = profile_of(&d.users[i]).display_name;
    push_msg(&mut d, to, mk, subject, details, &uid, &uname, vec![]);
    push_msg(
        &mut d,
        &uid,
        "receipt",
        &format!("ส่งคำร้องแล้ว: {subject}"),
        &format!("บันทึกคำร้องถึง{label}แล้ว (เวอร์ชันทดสอบ: ยังไม่มีเซิร์ฟเวอร์กลาง คำร้องจะไปถึงอีกเครื่องได้เมื่อเปิดระบบออนไลน์)"),
        "",
        "ระบบ",
        vec![uid.clone()],
    );
    persist(&store.path, &d)
}
