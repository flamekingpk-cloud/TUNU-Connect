mod auth;

use serde::Serialize;
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::State;

// ---------------------------------------------------------------------------
// Push Notification (Firebase Cloud Messaging) - PLACEHOLDER
// ---------------------------------------------------------------------------
// เวอร์ชัน 0.0.2 Alpha ใช้การแจ้งเตือนในเครื่อง (Tauri Notification Plugin) เท่านั้น
// หากต้องการส่งแจ้งเตือนไปยังทุกเครื่องจากเซิร์ฟเวอร์ในอนาคต:
//   1) สร้างโปรเจกต์ที่ https://console.firebase.google.com แล้วเพิ่มแอป Android
//      ด้วย package name: th.ac.tunu.connect
//   2) ดาวน์โหลด google-services.json ไปวางที่ src-tauri/gen/android/app/
//      (หรือให้ GitHub Actions สร้างไฟล์จาก GitHub Secret ชื่อ GOOGLE_SERVICES_JSON)
//   3) ห้ามใส่ FCM Server Key / Service Account ในแอปโดยตรง ให้เก็บไว้ที่เซิร์ฟเวอร์
//      ของโรงเรียนแล้วให้เซิร์ฟเวอร์เป็นผู้ยิง push ผ่าน FCM HTTP v1 API
//   4) เมื่อเพิ่ม Firebase แล้ว ให้ใส่ Firebase Project ID แทนค่าด้านล่าง (แอปจะแสดงสถานะว่าตั้งค่าแล้ว)
const FCM_PROJECT_ID: &str = "PUT_YOUR_FIREBASE_PROJECT_ID_HERE";

// ---------------------------------------------------------------------------
// Data models
// ---------------------------------------------------------------------------
#[derive(Serialize, Clone)]
struct Announcement {
    id: u32,
    title: String,
    body: String,
    category: String,
    date: String, // YYYY-MM-DD
    time: String, // HH:MM
}

#[derive(Serialize, Clone)]
struct Place {
    id: String,
    name: String,
    emoji: String,
    category: String,
    description: String,
    usage: String,
    x: f64,
    y: f64,
}

#[derive(Serialize)]
struct AppInfo {
    version: String,
    stage: String,
    push_configured: bool,
}

struct AppState {
    announcements: Mutex<Vec<Announcement>>,
}

fn ann(id: u32, title: &str, body: &str, category: &str, date: &str, time: &str) -> Announcement {
    Announcement {
        id,
        title: title.into(),
        body: body.into(),
        category: category.into(),
        date: date.into(),
        time: time.into(),
    }
}

fn mock_announcements() -> Vec<Announcement> {
    vec![
        ann(
            1,
            "แจ้งกำหนดการสอบกลางภาคเรียนที่ 2",
            "ขอให้นักเรียนทุกคนตรวจสอบตารางสอบจากครูที่ปรึกษา เตรียมบัตรประจำตัวนักเรียนและอุปกรณ์การสอบให้พร้อม และมาถึงโรงเรียนก่อนเวลา 08.00 น.",
            "วิชาการ",
            "2026-12-11",
            "08:30",
        ),
        ann(
            2,
            "ซ้อมใหญ่กิจกรรมกีฬาสี",
            "ขอเชิญนักเรียนทุกสีรวมตัวที่สนามกีฬาเวลา 15.30 น. เพื่อซ้อมขบวนพาเหรดและกองเชียร์ โปรดแต่งกายด้วยชุดพละ และเตรียมน้ำดื่มส่วนตัว",
            "กิจกรรม",
            "2026-12-10",
            "15:45",
        ),
        ann(
            3,
            "ประชุมผู้ปกครองเครือข่ายห้องเรียน",
            "โรงเรียนขอเชิญผู้ปกครองเข้าร่วมประชุมที่หอประชุม เพื่อรับฟังแนวทางการจัดการเรียนการสอนและการดูแลนักเรียนในภาคเรียนนี้ ลงทะเบียนเข้างานเวลา 09.00 น.",
            "ทั่วไป",
            "2026-12-08",
            "10:00",
        ),
        ann(
            4,
            "กิจกรรมวันพ่อแห่งชาติ",
            "ขอเชิญคณะครูและนักเรียนร่วมพิธีถวายพระพรและกิจกรรมจิตอาสาเนื่องในวันพ่อแห่งชาติ ณ หอประชุมโรงเรียน เวลา 07.45 น. แต่งกายเครื่องแบบนักเรียนเรียบร้อย",
            "กิจกรรม",
            "2026-12-05",
            "07:45",
        ),
        ann(
            5,
            "ประกาศปิดปรับปรุงระบบน้ำดื่มอาคารเรียน 2 ชั่วคราว",
            "ขออภัยในความไม่สะดวก ระหว่างวันที่ 29 - 30 พฤศจิกายน ตู้น้ำดื่มอาคารเรียน 2 จะปิดปรับปรุง นักเรียนสามารถใช้บริการที่โรงอาหารแทนได้",
            "ด่วน",
            "2026-11-28",
            "13:20",
        ),
    ]
}

fn mock_places() -> Vec<Place> {
    let p = |id: &str, name: &str, emoji: &str, cat: &str, desc: &str, usage: &str, x: f64, y: f64| Place {
        id: id.into(),
        name: name.into(),
        emoji: emoji.into(),
        category: cat.into(),
        description: desc.into(),
        usage: usage.into(),
        x,
        y,
    };
    vec![
        p("admin", "อาคารอำนวยการ", "🏛️", "อาคาร", "สำนักงานผู้อำนวยการ ฝ่ายบริหารงานต่างๆ และห้องประชาสัมพันธ์", "ติดต่อราชการ ยื่นเอกสาร และรับบริการจากฝ่ายบริหาร", 400.0, 90.0),
        p("b1", "อาคารเรียน 1", "🏫", "อาคาร", "อาคารเรียนหลักสำหรับห้องเรียนสามัญและห้องปฏิบัติการวิทยาศาสตร์", "ใช้จัดการเรียนการสอนในรายวิชาพื้นฐานและวิทยาศาสตร์", 160.0, 85.0),
        p("b2", "อาคารเรียน 2", "📚", "อาคาร", "อาคารเรียนสำหรับห้องเรียนภาษา คณิตศาสตร์ และห้องคอมพิวเตอร์", "ใช้จัดการเรียนการสอนและห้องปฏิบัติการคอมพิวเตอร์", 640.0, 85.0),
        p("library", "ห้องสมุด", "📖", "บริการ", "ห้องสมุดของโรงเรียน มีมุมอ่านหนังสือ มุมสืบค้นข้อมูล และพื้นที่ติวกลุ่ม", "ยืม-คืนหนังสือ อ่านหนังสือ และค้นคว้าข้อมูล", 125.0, 280.0),
        p("hall", "หอประชุม", "🎭", "อาคาร", "หอประชุมอเนกประสงค์ ใช้จัดพิธีการ กิจกรรมโรงเรียน และการแสดงต่างๆ", "จัดประชุมผู้ปกครอง พิธีสำคัญ และกิจกรรมนักเรียน", 600.0, 305.0),
        p("canteen", "โรงอาหาร", "🍜", "บริการ", "โรงอาหารกลางของโรงเรียน มีร้านอาหารและเครื่องดื่มหลากหลายร้าน", "รับประทานอาหารช่วงพักกลางวันและพักเที่ยง", 535.0, 445.0),
        p("field", "สนามกีฬา", "⚽", "กีฬา", "สนามฟุตบอลพร้อมลู่วิ่งรอบสนาม ใช้เรียนพลศึกษาและจัดกีฬาสี", "เรียนพลศึกษา ซ้อมกีฬา และจัดงานกีฬาสีประจำปี", 200.0, 445.0),
        p("gate", "ประตูโรงเรียน", "🚪", "ทางเข้า", "ประตูหลักสำหรับนักเรียน ผู้ปกครอง และผู้มาติดต่อ", "ตรวจเครื่องแบบและต้อนรับผู้มาติดต่อ ผู้มาติดต่อต้องแลกบัตรก่อนเข้า", 400.0, 565.0),
    ]
}

// ---------------------------------------------------------------------------
// Time helpers (Bangkok = UTC+7, no extra crates)
// ---------------------------------------------------------------------------
fn civil_from_days(z: i64) -> (i64, u32, u32) {
    let z = z + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z.rem_euclid(146_097);
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let y = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = (doy - (153 * mp + 2) / 5 + 1) as u32;
    let m = (if mp < 10 { mp + 3 } else { mp - 9 }) as u32;
    (if m <= 2 { y + 1 } else { y }, m, d)
}

fn now_bangkok() -> (String, String) {
    let secs = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0)
        + 7 * 3600;
    let days = secs.div_euclid(86_400);
    let rem = secs.rem_euclid(86_400);
    let (y, m, d) = civil_from_days(days);
    (
        format!("{:04}-{:02}-{:02}", y, m, d),
        format!("{:02}:{:02}", rem / 3600, (rem % 3600) / 60),
    )
}

fn sorted_desc(list: &[Announcement]) -> Vec<Announcement> {
    let mut v = list.to_vec();
    v.sort_by(|a, b| (b.date.as_str(), b.time.as_str()).cmp(&(a.date.as_str(), a.time.as_str())));
    v
}

// ---------------------------------------------------------------------------
// Commands (เรียกจาก JavaScript ด้วย invoke)
// ---------------------------------------------------------------------------
#[tauri::command]
fn get_app_info() -> AppInfo {
    AppInfo {
        version: env!("CARGO_PKG_VERSION").to_string(),
        stage: "Alpha".into(),
        push_configured: !FCM_PROJECT_ID.starts_with("PUT_YOUR"),
    }
}

#[tauri::command]
fn get_latest_announcement(state: State<AppState>) -> Option<Announcement> {
    let list = state.announcements.lock().unwrap();
    sorted_desc(&list).into_iter().next()
}

#[tauri::command]
fn get_announcements(state: State<AppState>, date: Option<String>) -> Vec<Announcement> {
    let list = state.announcements.lock().unwrap();
    let all = sorted_desc(&list);
    match date {
        Some(d) if !d.is_empty() => all.into_iter().filter(|a| a.date == d).collect(),
        _ => all,
    }
}

#[tauri::command]
fn get_announcement_dates(state: State<AppState>) -> Vec<String> {
    let list = state.announcements.lock().unwrap();
    let mut dates: Vec<String> = list.iter().map(|a| a.date.clone()).collect();
    dates.sort_by(|a, b| b.cmp(a));
    dates.dedup();
    dates
}

#[tauri::command]
fn create_test_announcement(state: State<AppState>) -> Announcement {
    let (date, time) = now_bangkok();
    let mut list = state.announcements.lock().unwrap();
    let id = list.iter().map(|a| a.id).max().unwrap_or(0) + 1;
    let item = ann(
        id,
        "ทดสอบการแจ้งเตือน TUNU Connect",
        "นี่คือประกาศทดสอบจากแอปเวอร์ชัน 0.0.2 Alpha หากคุณเห็นข้อความนี้แสดงว่าระบบแจ้งเตือนทำงานปกติ",
        "ทั่วไป",
        &date,
        &time,
    );
    list.push(item.clone());
    item
}

#[tauri::command]
fn get_places() -> Vec<Place> {
    mock_places()
}

// ---------------------------------------------------------------------------
// App entry
// ---------------------------------------------------------------------------
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            auth::init(app)?;
            Ok(())
        })
        .manage(AppState {
            announcements: Mutex::new(mock_announcements()),
        })
        .invoke_handler(tauri::generate_handler![
            get_app_info,
            get_latest_announcement,
            get_announcements,
            get_announcement_dates,
            create_test_announcement,
            get_places,
            auth::get_session,
            auth::check_student_id,
            auth::login,
            auth::logout,
            auth::update_profile,
            auth::update_theme,
            auth::change_password,
            auth::set_email,
            auth::get_inbox,
            auth::mark_read,
            auth::submit_complaint
        ])
        .run(tauri::generate_context!())
        .expect("error while running TUNU Connect");
}
