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
}

fn default_theme() -> String {
    "light".into()
}

#[derive(Serialize, Deserialize, Default)]
struct Saved {
    users: Vec<User>,
    session: Option<String>,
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

#[tauri::command]
pub fn update_profile(
    store: State<AuthStore>,
    name: String,
    avatar: Option<String>,
    theme: String,
) -> Result<Profile, String> {
    let name = name.trim();
    if name.is_empty() {
        return Err("กรุณากรอกชื่อ-นามสกุล".into());
    }
    if theme != "light" && theme != "dark" {
        return Err("ธีมไม่ถูกต้อง".into());
    }
    let avatar = avatar.filter(|a| !a.is_empty());
    if let Some(a) = &avatar {
        if !a.starts_with("data:image/") || a.len() > 400_000 {
            return Err("รูปโปรไฟล์ไม่ถูกต้องหรือใหญ่เกินไป".into());
        }
    }
    let mut d = store.data.lock().unwrap();
    let id = d.session.clone().ok_or("ยังไม่ได้เข้าสู่ระบบ")?;
    let u = d.users.iter_mut().find(|u| u.student_id == id).ok_or("ไม่พบบัญชี")?;
    u.name = name.chars().take(60).collect();
    u.avatar = avatar;
    u.theme = theme;
    let p = profile_of(u);
    persist(&store.path, &d)?;
    Ok(p)
}
