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
    number: Option<u32>,
    name: String,
    group: String,
    description: String,
    pins: Vec<[f64; 2]>, // พิกัดพิกเซลบนภาพ map.jpg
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
    let p = |number: Option<u32>, id: &str, name: &str, group: &str, desc: &str, pins: &[[f64; 2]]| Place {
        id: id.into(),
        number,
        name: name.into(),
        group: group.into(),
        description: desc.into(),
        pins: pins.to_vec(),
    };
    vec![
        p(Some(1), "p1", "อาคารพระฝาง (อาคาร 1)", "main", "หมายเลข 1 ตามแผนผังโรงเรียน รายละเอียดเพิ่มเติมจะเพิ่มภายหลัง", &[[698.0, 382.0]]),
        p(Some(2), "p2", "อาคารสวางคบุรี (อาคาร 2)", "main", "หมายเลข 2 ตามแผนผังโรงเรียน รายละเอียดเพิ่มเติมจะเพิ่มภายหลัง", &[[837.0, 264.0]]),
        p(Some(3), "p3", "อาคารมุนีนาถ (อาคาร 3)", "main", "หมายเลข 3 ตามแผนผังโรงเรียน รายละเอียดเพิ่มเติมจะเพิ่มภายหลัง", &[[945.0, 206.0]]),
        p(Some(4), "p4", "ห้องสมุด", "main", "ห้องสมุดของโรงเรียน ใช้ยืม-คืนหนังสือ อ่านหนังสือ และค้นคว้าข้อมูล", &[[860.0, 354.0]]),
        p(Some(5), "p5", "อาคาร 3D", "main", "หมายเลข 5 ตามแผนผังโรงเรียน รายละเอียดเพิ่มเติมจะเพิ่มภายหลัง", &[[764.0, 431.0]]),
        p(Some(6), "p6", "หอประชุมฟ้า ชมพู", "main", "หอประชุมสำหรับจัดกิจกรรมและพิธีการต่างๆ ของโรงเรียน", &[[490.0, 288.0]]),
        p(Some(7), "p7", "หอประชุมศรีฝางสวางคบุรี/โรงอาหาร", "main", "หอประชุมและโรงอาหารของโรงเรียน", &[[924.0, 506.0]]),
        p(Some(8), "p8", "ลานเสด็จพ่อ ร.5", "general", "หมายเลข 8 ตามแผนผังโรงเรียน รายละเอียดเพิ่มเติมจะเพิ่มภายหลัง", &[[640.0, 281.0]]),
        p(Some(9), "p9", "อาคารเรียน ดนตรีและนาฏศิลป์", "general", "อาคารเรียนสำหรับวิชาดนตรีและนาฏศิลป์", &[[585.0, 239.0]]),
        p(Some(10), "p10", "อาคารเรียน คหกรรม", "general", "อาคารเรียนสำหรับวิชาคหกรรม", &[[599.0, 166.0]]),
        p(Some(11), "p11", "อาคารอาเซียน", "general", "หมายเลข 11 ตามแผนผังโรงเรียน รายละเอียดเพิ่มเติมจะเพิ่มภายหลัง", &[[842.0, 161.0]]),
        p(Some(12), "p12", "อาคารราชพฤกษ์", "general", "หมายเลข 12 ตามแผนผังโรงเรียน รายละเอียดเพิ่มเติมจะเพิ่มภายหลัง", &[[728.0, 301.0]]),
        p(Some(13), "p13", "ร้าน TUNU CAFE", "general", "ร้านกาแฟและเครื่องดื่มของโรงเรียน", &[[779.0, 307.0]]),
        p(Some(14), "p14", "ร้านค้าสหกรณ์โรงเรียน", "general", "ร้านค้าสหกรณ์ของโรงเรียน", &[[836.0, 457.0]]),
        p(Some(15), "p15", "ชุ้มพระโรงเรียน", "facility", "ชุ้มพระประจำโรงเรียน", &[[612.0, 440.0]]),
        p(Some(16), "p16", "ห้องเก็บวัสดุ อุปกรณ์", "facility", "ห้องเก็บวัสดุและอุปกรณ์ของโรงเรียน", &[[764.0, 151.0]]),
        p(Some(17), "p17", "ป้อมยาม", "facility", "ป้อมรักษาความปลอดภัยของโรงเรียน", &[[202.0, 373.0]]),
        p(Some(18), "p18", "บ้านพักครู", "facility", "บ้านพักครู มี 6 หลังตามแผนผัง (แตะหลังไหนก็ได้)", &[[176.0, 290.0], [252.0, 250.0], [315.0, 215.0], [378.0, 182.0], [437.0, 152.0], [499.0, 122.0]]),
        p(Some(19), "p19", "อาคารพละ", "facility", "อาคารสำหรับวิชาพลศึกษาและกิจกรรมกีฬา", &[[908.0, 637.0]]),
        p(Some(20), "p20", "ห้องน้ำหญิง", "facility", "ห้องน้ำหญิง", &[[1026.0, 356.0]]),
        p(Some(21), "p21", "ห้องน้ำชาย", "facility", "ห้องน้ำชาย", &[[469.0, 215.0]]),
        p(None, "entrance", "ทางเข้า", "sign", "ทางเข้าโรงเรียนตามแผนผัง", &[[83.0, 305.0]]),
        p(None, "exit", "ทางออก", "sign", "ทางออกโรงเรียนตามแผนผัง", &[[452.0, 516.0]]),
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
            #[cfg(mobile)]
            app.handle().plugin(tauri_plugin_geolocation::init())?;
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
