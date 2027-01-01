/* 니짐내짐 레슨예약 시험판 v3.17 (2027-01-02). 빌드 없이 열리는 화면 하나짜리 앱.

   읽는 법
   - 화면은 주소의 # 뒤로 정해진다. #/m 회원, #/t 선생님, #/c 센터. 전체 목록은 docs/09_screens.md
   - 아래 구역 이름으로 찾는다. 예: "[구역 07]" 검색
   - "🧮" 는 화면을 건드리지 않는 계산 함수. 서버로 그대로 옮기면 되는 후보
   - "[SERVER]" 는 실서비스에서 서버가 대신해야 하는 곳. 설명은 docs/08_server.md
   - 주석의 v2.77 같은 표시는 그 규칙이 들어온 판. 판마다 바뀐 점은 docs/01_changes.md 에 주제별로 있다

   바꾸면 깨지는 것
   - 남은 자리와 남은 횟수는 저장하지 않고 bookings, ledger 에서 센다
   - ledger 는 줄을 더하기만 한다. 고치거나 지우지 않는다
   - 정산 단가는 살 때 저장한 값을 쓴다. 센터 설정을 바꿔도 이미 산 멤버십은 그대로다
   - 다른 센터의 수업은 센터 화면에 시간만 나온다

   72     [구역 01] 부트·공통 유틸
   191    [구역 02] 멤버십(수강권) — 상태·보유·차감 자격
   754    [구역 03] 소속·권한 범위
   920    [구역 04] 시간 겹침·예약 자격 관문
   1190   [구역 05] 원장·정산 금액 계산
   1346   [구역 06] 일시정지(멤버십 홀딩)
   1455   [구역 07] 대강·담당 선생님 교체
   1786   [구역 08] 앞으로의 예약 · 해지 취소
   1817   [구역 09] 완료 보고 · 수강 확인 · 이의 · 노쇼
   1977   [구역 10] 대기 승격 · 회차 수명
   2135   [구역 11] 반복 수업(8주 롤링)
   2487   [구역 12] UI 기반 — 모션·시트·모달·토스트
   2654   [구역 13] 배지·알림 문구 SSOT
   3053   [구역 14] 공통 셸 · 탭 · 해야 할 일
   3326   [구역 15] 화면 — 회원(vM*)
   4297   [구역 16] 화면 — 선생님(vT*)
   4558   [구역 17] 수업 만들기(2단계 · cc*)
   5458   [구역 18] 선생님 보고·정산 화면
   5639   [구역 19] 화면 — 센터(vC*)
   7058   [구역 20] 공통 위젯 — 회원 검색기 · 필터 · 정책 편집
   7924   [구역 21] 내보내기 · 샐리 전송 경계
   8792   [구역 22] QR 수강 확인
   8844   [구역 23] 액션(App) — 화면에서 부르는 모든 동작
   12317  [구역 24] 라우터 · UI 상태 레지스트리 · 부트
*/
(function () {
  const DB = window.DB;

  // ══ [이식 상수] 도메인 매직넘버 SSOT — v2.68 정리하면서 리터럴을 여기로 올렸다 ══
  // ⛔여기 값을 호출부에 다시 리터럴로 풀어 쓰지 마라. 실서버 이식 때 바꿀 곳이 한 군데여야 한다.
  const MS_MIN = 60000, MS_HOUR = 3600000, MS_DAY = 86400000;
  const KST_OFFSET_MS = 9 * MS_HOUR;   // 브라우저 시계 → KST 보정. [SERVER] 실서버는 서버가 Asia/Seoul 로 계산해 내려준다.
  const MIN_PER_DAY = 1440;            // 자정 넘김 판정의 기준(분). «3일 창»과 짝이다.
  const DEFAULT_DURATION_MIN = 50;     // 수업 길이 기본값 — class.duration 이 없을 때만. [SERVER] DDL 기본값도 같게.
  const VAT_RATE = 0.1;                // 부가가치세율. [SERVER] 세율 변경 시 과거 스냅샷은 소급하지 않는다.
  const VAT_DIVISOR = 1 + VAT_RATE;    // 세포함가 → 공급가 환산. calcSettleBase 전용(환불은 회원 기준가).
  const ROLL_WATCH_MS = MS_MIN;        // 날짜 바뀜 감시 주기. [SERVER] 실서버는 매일 04:00 KST 배치가 대신한다.
  // v2.50: 실제 현재시각 (데모 고정 폐지 — data.js가 시드를 오늘 기준으로 시프트)
  // v2.58: 로드 시각 고정이면 탭을 오래 열어 둔 사이 «취소 기한·지난 회차·만료» 판정이 멈춘다 — 조작·렌더마다 갱신한다.
  let NOW = new Date();
  const tick = () => { NOW = new Date(); };
  document.addEventListener("pointerdown", tick, true);
  document.addEventListener("keydown", tick, true);
  const $app = document.getElementById("app");
  // v2.65: 모달·폼 입력값 읽기 공통 — 값이 없으면 "" (지금까지 화면마다 (getElementById(..)||{}).value 를 따로 썼다)
  const gv = (id) => { const el = document.getElementById(id); return el ? String(el.value) : ""; };

  // ── 헬퍼 ──
  const won = (n) => n.toLocaleString("ko-KR") + "원";
  // v2.58: 사용자 입력 텍스트 방어 — 저장 전 꺾쇠(<>)를 전각으로 바꿔 HTML 주입을 무력화(문구 의미는 유지),
  // 렌더 지점엔 esc()로 한 번 더. (수업명·상품명·메모·사유·과목 등 자유 입력 전부)
  const clean = (v) => String(v == null ? "" : v).replace(/</g, "＜").replace(/>/g, "＞");
  // v2.67: 홑따옴표가 빠져 있었다. 지금은 onclick 인자가 전부 시스템 id 라 무사하지만,
  // `onclick="App.f('${...}')"` 형태에 사람이 쓴 글자를 넣는 순간 뚫린다 — 선제로 막는다.
  const esc = (v) => String(v == null ? "" : v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  // ═══════════════════════════════════════════════════════════════════════════════
  // [구역 01] 부트·공통 유틸
  //   DB 핸들 · 이식 상수 · 날짜/시각 포맷. 표시 문자열은 전부 여기서 만든다.
  // ═══════════════════════════════════════════════════════════════════════════════
  const DOW = ["일", "월", "화", "수", "목", "금", "토"];
  // v2.74: 화면 날짜는 이 한 모양 — «12/19 (토)», 올해가 아니면 «2027. 1. 27 (수)».
  // ⛔화면에 «2026-12-19»·«2026.12.19»·«12-19»·요일 없는 «12/19»를 직접 찍지 마라 — dlabel 또는 t12text(자유 문자열)를 지난다.
  function dlabel(dateStr) {
    const ds = String(dateStr || "").slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(ds)) return String(dateStr || "");
    const d = new Date(ds + "T12:00:00+09:00");
    const y = d.getUTCFullYear(); const thisY = Number(String((window.DB && DB.TODAY) || "").slice(0, 4)) || new Date().getFullYear();
    return y === thisY ? `${d.getUTCMonth() + 1}/${d.getUTCDate()} (${DOW[d.getUTCDay()]})` : `${y}. ${d.getUTCMonth() + 1}. ${d.getUTCDate()} (${DOW[d.getUTCDay()]})`;
  }
  // v3.14: 뒤에 «부터»·«까지»가 붙는 날짜, 수업 이름 속 «PT 1:1»은 띄어 쓴 자리에서 두 줄로 갈리지 않는다(줄 안 바꾸는 빈칸).
  //   ⛔입력칸 값에는 쓰지 마라(저장되는 글자가 바뀐다). 화면·알림 글에만.
  const dTie = (d) => { const x = dlabel(d); return x && `${x.replace(/ /g, "\u00a0")}\u2060`; }; // 끝의 \u2060 = 닫는 괄호와 «부터» 사이도 안 갈리게(폭 없음)
  const ttl = (x) => esc(x).replace(/ (?=1:1)/g, "\u00a0");
  // 연도 없는 «M/D»·«MM-DD» 를 오늘에서 가장 가까운 해로 붙인다(기록 문자열은 해가 빠져 있다).
  function ymdNear(m, d) {
    const t = String((window.DB && DB.TODAY) || new Date().toISOString().slice(0, 10)); const ty = Number(t.slice(0, 4));
    const c = [ty - 1, ty, ty + 1].map((y) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`);
    return c.sort((a, b) => Math.abs(new Date(a) - new Date(t)) - Math.abs(new Date(b) - new Date(t)))[0];
  }
  // 자유 문자열 속 날짜를 dlabel 모양으로 — «2026-12-16 18:20»·«2026.12.15»·«12/12 09:30»·«09-18 10:00»
  const dtext = (x) => String(x == null ? "" : x)
    .replace(/\b(20\d\d)[-.](\d{1,2})[-.](\d{1,2})\b(?!\s*\()/g, (m0, y, mo, d) => dlabel(`${y}-${mo.padStart(2, "0")}-${d.padStart(2, "0")}`))
    .replace(/(^|[^\d/.])(\d{1,2})\/(\d{1,2})(?![\d/])(?!\s*\()(?=\s+\d{1,2}:\d{2}|\s+[가-힣]|\s*(?:·|$))/g, (m0, p, mo, d) => `${p}${dlabel(ymdNear(mo, d))}`)
    .replace(/(^|[^\d-])(\d{2})-(\d{2})(?=\s+\d{1,2}:\d{2})/g, (m0, p, mo, d) => `${p}${dlabel(ymdNear(mo, d))}`);
  const cls = (id) => DB.classes.find((c) => c.id === id);
  const slot = (id) => DB.slots.find((s) => s.id === id);
  const teacher = (id) => DB.teachers.find((t) => t.id === id);
  const pass = (id) => DB.passes.find((p) => p.id === id);
  const member = (id) => DB.members.find((m) => m.id === id);
  const memberName = (id) => (member(id) || { name: "회원" }).name;
  // v2.67: 참조가 끊긴 레코드 한 건이 화면을 통째로 멎게 하던 자리가 40곳 넘게 남아 있었다.
  // ⛔`tName(id)`·`clsTitle(id)` 처럼 맨몸으로 읽지 마라 — 아래 헬퍼를 써라. 기록은 지우지 않는다.
  const tName = (id) => (teacher(id) || { name: "(삭제된 선생님)" }).name;
  // v3.01 조사: 바뀌는 이름·시각·금액 뒤에는 조사를 직접 쓰지 말고 joP(말,"을") 로 — 받침을 보고 고른다(«PT 20회을»·«그만하기이» 같은 글자 방지).
  const JO = { 을: ["을", "를"], 이: ["이", "가"], 은: ["은", "는"], 과: ["과", "와"], 으로: ["으로", "로"], 이라: ["이라", "라"], 이에요: ["이에요", "예요"] };
  const JO_NUM = "영일이삼사오육칠팔구";
  function joP(word, j) {
    const w = String(word == null ? "" : word).replace(/<[^>]*>/g, "").replace(/&[a-z#0-9]+;/gi, "").trim();
    const tm = w.match(/:(\d\d)$/);
    let ch = tm ? (tm[1] === "00" ? "시" : "분") : /\([월화수목금토일]\)$/.test(w) ? "일" : (w.replace(/[^0-9A-Za-z가-힣]+$/, "").slice(-1) || "");
    if (/\d/.test(ch)) ch = /0$/.test(w.replace(/\D+$/, "")) && /[1-9]0+$/.test(w.replace(/\D+$/, "")) ? "십" : JO_NUM[+ch];
    const c = ch.charCodeAt(0), t = c >= 0xac00 && c <= 0xd7a3 ? (c - 0xac00) % 28 : /[lr]/i.test(ch) ? 8 : /[mn]/i.test(ch) ? 16 : 0;
    return JO[j][t && !(j === "으로" && t === 8) ? 0 : 1];
  }
  const phTail = (m) => { const d = String((m && m.phone) || "").replace(/\D/g, ""); return d ? `끝 ${d.slice(-4)}` : ""; }; // v3.01 고르는 화면의 전화번호는 뒤 4자리만
  const clsTitle = (id) => (cls(id) || { title: "(삭제된 수업)" }).title;
  const clsCap = (id) => (cls(id) || { capacity: 0 }).capacity;
  const slotOf = (id) => slot(id) || { id, date: "", time: "00:00", status: "canceled", classId: "" };
  // v2.66: 참조 회차·수업이 사라진 기록이 한 건이라도 섞이면 화면 전체가 렌더 예외로 멎는다(«수강 확인 관리»).
  // v2.67: 이 문자열은 20곳 넘는 화면에 그대로 들어간다 — 수업명을 여기서 한 번 막는다.
  const slotDesc = (s) => (s ? `${dlabel(s.date)} ${t12(s.time)} · ${esc((cls(s.classId) || {}).title || "(삭제된 수업)")}` : "(삭제된 수업)");
  const slotAt = (s) => new Date(`${s.date}T${s.time}:00+09:00`);
  // v2.67: Date → KST 달력일·시:분. 자정 넘김 회차의 «끝나는 날»을 데이터로 남길 때 쓴다.
  const kstDateOf = (d) => new Date(d.getTime() + KST_OFFSET_MS).toISOString().slice(0, 10);
  const kstTimeOf = (d) => new Date(d.getTime() + KST_OFFSET_MS).toISOString().slice(11, 16);
  const isPast = (s) => slotAt(s) <= NOW;
  function hoursUntil(s) { return (slotAt(s) - NOW) / MS_HOUR; }
  function dday(dateStr) {
    if (!dateStr) return null;
    // v2.58: 달력 날짜 차이 — 만료 당일=0(D-Day)·내일=1. (예전엔 23:59 기준 ceil이라 하루씩 크게 나왔다)
    return Math.round((new Date(dateStr + "T12:00:00+09:00") - new Date(DB.TODAY + "T12:00:00+09:00")) / MS_DAY);
  }
  function addDays(dateStr, n) {
    // 정오 기준으로 더해 UTC 변환 시 날짜 밀림 방지
    const d = new Date(new Date(dateStr + "T12:00:00+09:00").getTime() + n * MS_DAY);
    return d.toISOString().slice(0, 10);
  }
  // v2.65: 두 날짜 사이 «일수»(b − a). dday와 같은 정오 기준 — 일시정지 기간·만료일 연장 계산의 단일 출처.
  const daysBetween = (a, b) => (!a || !b ? 0
    : Math.round((new Date(b + "T12:00:00+09:00") - new Date(a + "T12:00:00+09:00")) / MS_DAY));
  let seq = 100;
  const nid = (p) => p + seq++;
  // v2.50: 실제 현재시각 · v2.58: 로드 시각이 아니라 «기록하는 순간»의 시각을 찍는다(함수화)
  const p2 = (n) => String(n).padStart(2, "0");
  const stampOf = () => { const d = new Date(); return `${kstDateOf(d)} ${kstTimeOf(d)}`; }; // 기기 시간대와 무관하게 한국 시각
  // v2.55: 보고·확인 행의 짧은 표시용 시각 ("M/D HH:MM") — 시드의 표기 규칙과 동일
  const shortOf = () => { const k = kstDateOf(new Date()); return `${+k.slice(5, 7)}/${+k.slice(8, 10)} ${kstTimeOf(new Date())}`; };

  // ══ v2.62 — 시각 표기 SSOT ══
  // 화면에 보이는 모든 시각은 t12/t12span/t12text 셋 중 하나를 반드시 지난다. 화면마다 문자열을 따로
  // 조립하면 «요약 바만 오전 11:00, 목록은 11:00» 같은 혼재가 다시 생긴다(v2.60에서 실제로 났다).
  // ⛔ 내부 데이터·정렬·비교·겹침 판정은 계속 24시간 "HH:MM" — 12시간 문자열끼리 localeCompare 하면
  //    "오전 9:00" > "오후 1:00" 이 되어 정렬이 틀어진다. 저장·비교는 24h, 표시만 12h.
  // 경계: 00:00→오전 12:00 · 00:30→오전 12:30 · 12:00→오후 12:00 · 12:30→오후 12:30 · 23:59→오후 11:59
  const t12 = (t) => {
    const m = String(t == null ? "" : t).trim().match(/^(\d{1,2}):([0-5]\d)$/);
    if (!m) return String(t == null ? "" : t);
    const h = Number(m[1]);
    if (h > 23) return String(t);
    return `${h < 12 ? "오전" : "오후"} ${h % 12 === 0 ? 12 : h % 12}:${m[2]}`;
  };
  const mer12 = (t) => (Number(String(t).split(":")[0]) < 12 ? "오전" : "오후");
  // 구간 표기 — 오전/오후를 넘나들면 양쪽 다 적는다(오전 11:30–오후 12:20). 같은 쪽이면 앞에만.
  const t12span = (a, b) => `${t12(a)}\u2013${mer12(a) === mer12(b) ? t12(b).replace(/^(오전|오후) /, "") : t12(b)}`;
  // 시각이 박힌 자유 문자열(desc·scheduleLabel·기록 시각)의 표시용 변환 — 규칙을 다시 짜지 않고 t12를 태운다.
  const t12text = (x) => { const src = dtext(x);
    return src.replace(/(^|[^\d:])([01]?\d|2[0-3]):([0-5]\d)(?![\d:])/g, (m0, p, h, mi, off) =>
      (/(오전|오후)\s*$/.test(src.slice(0, off + p.length)) ? m0 : `${p}${t12(`${h}:${mi}`)}`)); };

  // ── 좌석·대기 파생 (bookings가 단일 진실) ──
  const SEAT = ["booked", "confirm_wait", "noshow_wait", "confirmed", "disputed"];
  const ACTIVE = ["booked", "waitlisted", "confirm_wait"]; // 중복 예약 판정용
  const seatBk = (slotId) => DB.bookings.filter((b) => b.slotId === slotId && SEAT.includes(b.status));
  const seatCount = (slotId) => seatBk(slotId).length;
  const waitBk = (slotId) => DB.bookings.filter((b) => b.slotId === slotId && b.status === "waitlisted").sort((a, b) => a.pos - b.pos);
  // v2.67: 참석자 이름은 화면 목록에만 쓰인다 — 여기서 막는다(토스트·감사 문구는 memberName 을 직접 쓴다).
  const attendeeNames = (slotId) => seatBk(slotId).map((b) => esc(memberName(b.memberId)));
  const myBk = () => DB.bookings.filter((b) => b.memberId === DB.me.member);
  const snapPolicy = () => ({ cancelHours: DB.policy.cancelHours, cancelMode: DB.policy.cancelMode });
  const line = (id) => DB.slines.find((l) => l.id === id);

  // ── 수업권 상태 (기간 만료·소진·정지 판정) ──
  // v2.59: 만료 판정의 «기준일»이 센터 설정이라 인자로 받는다 — 없으면 오늘(종전 동작).
  // [SERVER] 멤버십 상태(만료·소진·정지) 판정. 프론트 계산은 표시용 — 서버 권위. 기준일은 서버가 (now() AT TIME ZONE 'Asia/Seoul')::date 로 만든다(브라우저 시계 금지).
  // ═══════════════════════════════════════════════════════════════════════════════
  // [구역 02] 멤버십(수강권) — 상태·보유·차감 자격
  //   🧮순수: passState·byExpiry·eligiblePasses. [SERVER] 만료·잔여 판정은 서버 권위.
  // ═══════════════════════════════════════════════════════════════════════════════
  // 🧮[순수] passState — 멤버십의 «지금 상태» 1개를 판정한다 (부수효과 없음)
  //   입력  p{status,expiresAt,remaining} · onDate=기준일(YYYY-MM-DD, 없으면 DB.TODAY)
  //   출력  "frozen" | "expired" | "exhausted" | "active"  (우선순위가 곧 이 순서)
  //   불변식 DB에 실제로 저장되는 status 는 frozen 뿐 — 나머지 3개는 파생이다.
  //          ⛔expired/exhausted/refunded 를 컬럼으로 만들지 마라(파생과 컬럼이 어긋나는 순간 정산이 틀어진다).
  function passState(p, onDate) {
    if (p.status === "frozen") return "frozen";
    if (p.expiresAt && p.expiresAt < (onDate || DB.TODAY)) return "expired";
    if (p.remaining <= 0 && !passNoLimit(p)) return "exhausted";
    return "active";
  }
  // v2.99: 횟수 제한 없는 멤버십 — 남은 횟수로 막지도, 깎지도 않는다(이용 기록만 원장에 0으로 남긴다)
  const passNoLimit = (p) => !!p && p.unlimited === true;
  // ══ v2.99 새로 예약할 수 있는 횟수 — 🔴계산은 여기 하나뿐 ══
  //   남은 횟수 − 앞으로 잡힌 예약 − 수업은 끝났지만 아직 안 빠진 것(보고 전·확인 기다림·결석 이의 기간·차감 전 이의)
  //   회원·선생님·센터 예약, 반복으로 열린 회차, 대기 승격, 제안 수락이 모두 bookGuard → passFree 로 온다. ⛔화면마다 따로 세지 마라.
  //   대기(waitlisted)는 자리가 아니라 세지 않는다 — 자리가 나는 순간(승격) 같은 계산을 다시 탄다.
  // [SERVER] POST /bookings 트랜잭션에서 pass FOR UPDATE 후 같은 식으로 재계산(동시에 두 건이 들어와도 하나만 통과).
  const rpWillDeduct = (r) => !r.deducted && !(r.noshow && !rpPol(r, "noshowDeduct"));
  const RP_OPEN = ["pending", "noshow_wait", "disputed"];
  function bkHolds(b) {
    if (b.status === "booked") { const s = slot(b.slotId); return !!s && s.status !== "canceled"; }
    if (!["confirm_wait", "noshow_wait", "disputed"].includes(b.status)) return false;
    const r = DB.reports.find((x) => x.bookingId === b.id && RP_OPEN.includes(x.status));
    return r ? rpWillDeduct(r) : b.status === "confirm_wait";
  }
  const passHolds = (p, exceptBk) => DB.bookings.filter((b) => b.passId === p.id && b.id !== exceptBk && bkHolds(b));
  const passHoldN = (p, exceptBk) => passHolds(p, exceptBk).length
    + DB.reports.filter((r) => !r.bookingId && r.passId === p.id && RP_OPEN.includes(r.status) && rpWillDeduct(r)).length;
  const passFree = (p, exceptBk) => (passNoLimit(p) ? Infinity : p.remaining - passHoldN(p, exceptBk));
  // 끝났는데 아직 안 빠진 수업 수 — 앞으로 예약이 쓸 수 있는 횟수 = 남은 횟수 − 이 수
  const passUnsettledN = (p) => passHoldN(p) - passHolds(p).filter((b) => b.status === "booked" && !isPast(slot(b.slotId))).length;
  const passLeftForBks = (p) => (passNoLimit(p) ? Infinity : Math.max(0, p.remaining - passUnsettledN(p)));
  const FULL_MSG_M = "남은 횟수를 모두 예약했어요. 센터에 문의해 주세요";
  const fullMsg = (mid, role) => (role === "t" || role === "c"
    ? `${esc(memberName(mid))} 회원은 남은 횟수를 모두 예약했어요. ${role === "c" ? "횟수를 추가하거나 잡힌 예약을 정리하면" : "센터가 횟수를 추가하면"} 예약할 수 있어요.` : FULL_MSG_M);
  const passUsable = (p) => passState(p) === "active";
  const passUsableOn = (p, onDate) => passState(p, onDate) === "active";

  // ══ v2.83 1:1 레슨 «담당 선생님» ══
  // 담당은 «회원 × 1:1 레슨 멤버십(pass.kind=private)» 단위. 그룹 수업·그룹 멤버십엔 담당이 없다(지정 가능 회원 범위 그대로).
  // 기록은 DB.assigns 한 표 — 지금 담당 = to 가 빈 줄 1개, 지난 담당 = to 가 찬 줄(지우지 않는다 = 이력).
  //   { id, passId, memberId, teacherId, centerId, from, to, endReason, endBy, by, byName, note, notice, prevTid, mAck }
  //   v2.94: notice = 회원이 «확인했어요»를 눌러야 하는 소식("set" 처음 정해짐 | "changed" 바뀜 | null 이어받기처럼 달라진 게 없음), prevTid = 바뀌기 전 담당, mAck = 확인한 회원 id 들
  //   endReason: changed | expired | exhausted | refunded | teacher_left — 상태 변화·퇴사는 assignEnd()/assignSet() 만 부르면 된다.
  // ⛔첫 예약 선생님을 담당으로 자동 채우지 마라. 담당은 센터가 정한다.
  // [SERVER] 담당 판정·변경은 서버 권위 — 예약 API·수락 API 가 lessonGate 와 같은 검사를 다시 한다.
  const isLessonPass = (p) => !!p && p.kind === "private";
  let _asgIdx = null, _asgKey = "";
  function asgIdx() { // passId → 지금 담당 줄. 1:1 멤버십 1,300장 × 화면마다 부르므로 캐시(줄 수+변경 카운터로 무효화)
    const key = (DB.assigns || []).length + ":" + (DB._asgRev || 0);
    if (_asgIdx && _asgKey === key) return _asgIdx;
    _asgIdx = new Map(); (DB.assigns || []).forEach((a) => { if (!a.to) _asgIdx.set(a.passId, a); }); _asgKey = key;
    return _asgIdx;
  }
  const assignNow = (p) => (p ? asgIdx().get(p.id) || null : null);
  const assigneeOf = (p) => (assignNow(p) || {}).teacherId || null;
  const assignRowsOf = (pid) => (DB.assigns || []).filter((a) => a.passId === pid);
  // 🧮[순수] lessonGate — 이 수업을 이 멤버십으로 잡을 수 있나(담당 기준). "ok" | "none"(담당 없음) | "other"(다른 선생님 담당)
  //   기준 선생님 = 수업 담당(class.teacherId). 대강(slot.teacherId)은 «그 회차만» 다른 사람이 하는 것이라 판정에 안 쓴다 — 담당은 그대로.
  //   그룹 수업이거나 1:1 멤버십이 아니면 언제나 ok(그룹엔 담당 없음).
  //   v2.99: withTid = 이 수업을 실제로 맡을 선생님을 따로 지정(담당이 바뀌어 새 담당이 이어받은 요청에 답할 때만).
  function lessonGate(c, p, withTid) {
    if (!c || c.kind !== "private" || !isLessonPass(p)) return "ok";
    const tid = assigneeOf(p);
    if (!tid) return "none";
    return tid === (withTid || c.teacherId) ? "ok" : "other";
  }
  // 막힌 이유 한 줄 — 회원/선생님·센터 말투가 다르다. ps = 자격은 되는데 담당 때문에 막힌 멤버십들.
  function lessonGateMsg(c, ps, mid, role) {
    const staff = role === "t" || role === "c";
    const none = ps.find((p) => lessonGate(c, p) === "none");
    if (none) return staff
      ? `${esc(memberName(mid))} 회원의 ${esc(none.name)}${joP(none.name, "은")} 담당 선생님이 아직 없어요. 1:1 레슨은 센터가 담당을 정한 뒤에 잡을 수 있어요.`
      : `담당 선생님 배정 중이에요. 센터가 담당 선생님을 정하면 예약할 수 있어요.`;
    const tn = [...new Set(ps.map((p) => (teacher(assigneeOf(p)) || {}).name).filter(Boolean))].join("·");
    return staff
      ? `${esc(memberName(mid))} 회원의 1:1 담당은 ${esc(tn)} 선생님이에요. 이 멤버십으로는 담당 선생님만 1:1을 잡을 수 있어요.`
      : `이 멤버십의 담당은 ${esc(tn)} 선생님이에요. 1:1 레슨은 담당 선생님 수업으로만 예약할 수 있어요.`;
  }
  // 담당 정하기·바꾸기 — 이미 잡힌 1:1 예약은 손대지 않는다(원래 선생님으로 진행). 새 예약부터 새 담당.
  const assignSet = (p, tid, opts) => reqMove(() => assignSet0(p, tid, opts));
  function assignSet0(p, tid, opts) {
    const o = opts || {};
    if (!isLessonPass(p)) return { ok: false, msg: "1:1 레슨 멤버십만 담당을 정해요." };
    const cur = assignNow(p);
    if (cur && cur.teacherId === tid) return { ok: false, msg: "이미 이 선생님이 담당이에요." };
    const t = teacher(tid);
    if (!t || !teacherActiveAt(t, passCenter(p))) return { ok: false, msg: "이 센터에 재직 중인 선생님만 담당으로 정할 수 있어요." };
    const at = stampOf();
    if (cur) { cur.to = at; cur.endReason = o.endReason || "changed"; cur.endBy = o.byName || "센터"; }
    const last = cur || lastClosedAsg(p); // 퇴사로 담당이 비었다가 새로 정해진 것도 회원에겐 «바뀐 것»이다
    const prevTid = last && last.teacherId !== tid ? last.teacherId : null;
    const row = { id: nid("as"), passId: p.id, memberId: p.memberId, teacherId: tid, centerId: passCenter(p), from: at, to: null, endReason: null,
      by: o.by || "center", byName: o.byName || "센터", note: o.note || "", notice: o.by === "system" ? null : prevTid ? "changed" : "set", prevTid, mAck: [] };
    (DB.assigns = DB.assigns || []).push(row);
    DB._asgRev = (DB._asgRev || 0) + 1;
    const prevName = cur ? (teacher(cur.teacherId) || {}).name || "" : "";
    // 잡힌 예약 안내는 부른 쪽이 넘긴 건수(moveN)·남긴 건수(stayN)로만 쓴다 — 모르면 쓰지 않는다(넘기기 동의 요청과 어긋나지 않게)
    const mvN = o.moveN || 0, stN = o.stayN || 0;
    const bkLine = !cur ? "" : (mvN ? ` 잡힌 예약 ${mvN}건은 새 선생님이 진행해도 될지 홈에서 여쭤볼게요. 좋다고 하면 ${esc(t.name)} 선생님이 진행하고, 동의하지 않으면 그 예약은 취소돼요(횟수 차감 없음).` : "")
      + (stN ? ` ${mvN ? "나머지 " : "이미 잡힌 "}예약 ${stN}건은 ${esc(prevName)} 선생님이 그대로 진행해요.` : "");
    [p.memberId].concat(p.shared ? p.companions || [] : []).forEach((mid) => alertPush(mid, "assign", cur ? "담당 선생님이 바뀌었어요" : "담당 선생님이 정해졌어요",
      cur ? `<b>${esc(p.name)}</b> 담당 선생님이 <b>${esc(t.name)} 선생님</b>으로 바뀌었어요. (기존 ${esc(prevName)} 선생님)${bkLine}`
        : `<b>${esc(p.name)}</b> 담당은 <b>${esc(t.name)} 선생님</b>이에요. 이제 1:1 레슨을 예약할 수 있어요.`, { passId: p.id, teacherId: tid }));
    // v3.00: 새 담당·옛 담당 선생님도 안다(여러 명이면 «새 담당 회원 8명» 한 건)
    tTell(tid, "asg_new", `<b>${esc(memberName(p.memberId))}</b> · ${esc(p.name)}${mvN ? ` · 잡힌 예약 ${mvN}건은 회원 답을 기다려요` : ""}`, { pid: p.id, one: `새 담당 회원 · ${esc(memberName(p.memberId))}`, many: (n) => `새 담당 회원 ${n}명`, go: "#/t/members", cid: passCenter(p) });
    if (cur && o.endReason !== "teacher_left") tTell(cur.teacherId, "asg_out", `<b>${esc(memberName(p.memberId))}</b> · ${esc(p.name)} → ${esc(t.name)} 선생님${stN ? ` · 잡힌 예약 ${stN}건은 그대로 내가 해요` : ""}`, { one: `${esc(memberName(p.memberId))} 회원 담당이 바뀌었어요`, many: (n) => `담당에서 빠진 회원 ${n}명`, go: "#/t/members", cid: passCenter(p) });
    audit(cur ? "assign_change" : "assign_set", `${esc(memberName(p.memberId))} · ${esc(p.name)} 담당 ${cur ? `${esc(prevName)} → ` : ""}${esc(t.name)}`,
      { passId: p.id, from: cur ? cur.teacherId : null, to: tid, by: row.byName });
    return { ok: true, row, prev: cur };
  }
  // 담당 끝내기 — 줄을 지우지 않고 «지난 담당»으로 닫는다(만료·소진·해지·퇴사에서 부른다)
  const assignEnd = (p, reason, opts) => reqMove(() => assignEnd0(p, reason, opts));
  function assignEnd0(p, reason, opts) {
    const cur = assignNow(p);
    if (!cur) return null;
    cur.to = stampOf(); cur.endReason = reason; cur.endBy = (opts || {}).byName || "자동";
    DB._asgRev = (DB._asgRev || 0) + 1;
    audit("assign_end", `${esc(memberName(p.memberId))} · ${esc(p.name)} 담당 종료(${ASG_END[reason] || reason})`, { passId: p.id, teacherId: cur.teacherId, reason });
    return cur;
  }
  const ASG_END = { changed: "담당 바뀜", expired: "기간 끝", exhausted: "횟수 다 씀", refunded: "해지", teacher_left: "선생님 퇴사" };

  // ══ v2.84 ══
  // 🧩 passEvent(p, ev) — 멤버십 상태 변화 «한 건»을 받아 담당·잡힌 예약·화면 반응을 한 곳에서 처리한다.
  //   ⛔판매·상품 설정·환불·일시정지 처리 화면은 레슨예약에 만들지 않는다. 기존 서비스가 상태를 바꾼 «뒤» 이 이벤트를 보내면 반응만 한다.
  //   ev.type: created | extend{to} | add{n} | expire | exhaust | freeze{to,keep?,reason?,memo?} | unfreeze | correct{to?,cut?,refund?} | terminate{refund?}
  //            | restore{n?}(해지·전체 환불을 되돌림) | payfix{payments,total?,memo?}(결제 정정·부분취소 → 정산 단가)   받을 값 = `docs/07_existing_service.md` 3장
  //   원칙: 담당은 지우지 않고 «지난 담당»으로 닫는다 / 예약은 자동 취소보다 센터 할 일(해지만 예외 — 멤버십이 없어짐).
  //   돌려주는 값 { ok, msg, before, after, asg: kept|ended|revived|inherited|none|-, review: 정리 필요로 올린 예약 수, canceled, dropWait }
  // [SERVER] 실서비스 = 멤버십 변경 트랜잭션 안에서 같은 이벤트를 발행 → 이 반응을 서버가 처리(담당 표·예약·알림 아웃박스).
  const PASS_EV = { created: "새 1:1 멤버십 생김", extend: "기간 추가", add: "횟수 추가", expire: "만료(기간 끝)", exhaust: "소진(횟수 다 씀)",
    freeze: "일시정지", unfreeze: "정지 풀림", correct: "센터 정정(줄임)", terminate: "중도 해지", restore: "해지 취소", payfix: "결제 정정" };
  const passOpenSt = (st) => st === "active" || st === "frozen";
  const lastClosedAsg = (p) => assignRowsOf(p.id).filter((a) => a.to).sort((x, y) => String(y.to).localeCompare(String(x.to)))[0] || null;
  // v2.99: 재직 여부는 «그 수업·멤버십의 센터» 기준 — 한 센터를 그만둬도 다른 센터 수업은 그대로다. cid 를 꼭 넘긴다.
  const tActiveById = (tid, cid) => { const t = teacher(tid); return !!(t && teacherActiveAt(t, cid)); };
  function cAlertPush(kind, title, body, go, goLabel, extra) {
    (DB.cAlerts = DB.cAlerts || []).push(Object.assign({ id: nid("ca"), centerId: DB.center.id, kind, title, body, go, goLabel, at: stampOf(), ack: false }, extra || {}));
  }
  function tAlertPush(tid, kind, title, body, go, extra) {
    if (!tid) return;
    (DB.tAlerts = DB.tAlerts || []).push(Object.assign({ id: nid("ta"), teacherId: tid, kind, title, body, go: go || "#/t/members", at: stampOf(), ack: false }, extra || {}));
  }
  // ══ v3.00 바뀐 일은 «바꾼 사람이 아닌 쪽»에게 실제 내용으로 한 건 ══
  //   ① 본인이 누른 일은 본인에게 안 보낸다(누른 화면이 이미 말했다) ② 한 번 눌러 여러 건이 바뀌면 받는 선생님마다 한 건으로 묶는다
  //   ③ 답하거나 할 일이 없는 소식(info)은 «해야 할 일» 숫자에 안 넣는다 — 홈 한 줄 + 종 모양 목록(#/m|t|c/alerts)에 남는다.
  // [SERVER] 바뀐 일과 같은 트랜잭션에서 알림 아웃박스에 넣고, 요청 1건 안에서 받는 사람별로 묶어 발송한다.
  let sysRun = 0; // 시간이 지나 저절로 도는 일(스위퍼) — 누른 사람이 없다
  const bySystem = (fn) => { sysRun++; try { return fn(); } finally { sysRun--; } };
  const actRole = () => (sysRun ? "sys" : location.hash.split("/")[1] || "");
  let tBuf = new Map(), tHandFrom = null; // tHandFrom = 퇴사 인계 중(수업·회원을 한 건으로)
  // line = 한 건의 내용. o: { one:제목(1건) | many:(n)=>제목(여러 건) , go, cid=어느 센터 일인지, slotId }
  function tTell(tid, kind, line, o) {
    if (!tid || (actRole() === "t" && tid === DB.me.teacher)) return;
    const hand = tHandFrom && ["asg_new", "cls_new"].includes(kind), key = `${tid}|${hand ? "handover" : kind}`;
    const e = tBuf.get(key) || { tid, kind: hand ? "handover" : kind, from: tHandFrom, list: [] };
    e.list.push(Object.assign({ line, kind }, o));
    tBuf.set(key, e);
  }
  // v3.01: 보고 끝나는 소식(info)과 달리 «확인했어요»를 누를 때까지 할 일에 남는 것 — 새 담당 회원·오늘 수업 취소
  //   until = 그날이 지나면 할 일에서 빠지고 알림 목록에만 남는다(지난 수업 취소를 며칠 뒤에 확인하라고 하지 않는다)
  const tAckOf = (kind, l) => {
    if (["asg_new", "handover"].includes(kind)) return { info: false, pid: l.length === 1 ? l[0].pid || null : null };
    // v3.12: 회원이 대강을 거절했거나 답이 없어 취소된 «내» 오늘 수업도 같다(slotId 는 그 수업을 하던 선생님 것에만 붙는다)
    // v3.14: 센터가 «이 회차 쉬기»로 없앤 오늘 수업도 같다. slotId 는 센터가 쉰 것에만 붙는다(선생님이 쉰 것은 소식 그대로)
    if (["bk_cancel", "sub_closed", "slot_off"].includes(kind) && l.some((x) => (slot(x.slotId) || {}).date === DB.TODAY)) return { info: false, until: DB.TODAY, slotIds: l.map((x) => x.slotId) };
    return { info: true };
  };
  function tFlush() {
    if (!tBuf.size) return;
    // 담당이 바뀌며 요청도 함께 넘어온 경우 — 담당 소식 한 건에 이어 적는다
    [...tBuf.values()].filter((e) => e.kind === "req_moved").forEach((e) => { const m = tBuf.get(`${e.tid}|handover`) || tBuf.get(`${e.tid}|asg_new`);
      if (m) { m.reqs = e.list; tBuf.delete(`${e.tid}|req_moved`); } });
    const all = [...tBuf.values()]; tBuf = new Map();
    all.forEach((e) => {
      const l = e.list, a = l[0], n = l.length, many = tAffilN(e.tid) > 1;
      const txt = (x) => `${many && x.cid ? `${esc(centerNameOf(x.cid))} · ` : ""}${x.line}`;
      let title = n > 1 && a.many ? a.many(n) : a.one, go = n > 1 && a.goMany ? a.goMany : a.go;
      if (e.kind === "handover") {
        const cn = l.filter((x) => x.kind === "cls_new").length, mn = n - cn;
        title = `${esc(e.from)} 선생님이 하던 ${[cn ? `수업 ${cn}개` : "", mn ? `회원 ${mn}명` : ""].filter(Boolean).join("·")}${mn ? "을" : "를"} 맡았어요`; go = mn ? "#/t/members" : a.go;
      }
      tAlertPush(e.tid, e.kind, title, l.slice(0, 5).map(txt).join("<br>") + (n > 5 ? `<br>외 ${n - 5}건` : "") + (e.reqs ? `<br>${e.reqs.map((x) => x.line).join("<br>")}` : ""), e.reqs ? "#/t/inbox" : go, tAckOf(e.kind, l));
    });
  }
  const tAffilN = (tid) => DB.affils.filter((a) => a.memberId === (teacher(tid) || {}).memberId && a.role === "teacher" && a.status === "active").length;
  // 회원에게 «선생님이 바뀌어도 괜찮은지» 물어본다 — 요청 저장과 알림을 한 곳에서. 한 번에 여러 수업을 물으면 한 건에 이어 적는다.
  function chgAsk(n) {
    DB.negos.push(n);
    const s = n.slotId && slot(n.slotId), who = `${esc(tName(n.fromTeacherId))} → <b>${esc(tName(n.teacherId))} 선생님</b>`;
    const line = s ? `${sLine(s)} · ${who}` : `<b>${ttl(clsTitle(n.classId))}</b> 수업 담당 · ${who}`;
    const e = (DB.alerts || []).find((a) => a.memberId === n.memberId && a.kind === "sub_ask" && a.at === stampOf() && !a.seen);
    if (e) { e.n++; e.title = `선생님이 바뀌는 수업 ${e.n}개, 괜찮은지 답해 주세요`; e.body = `${line}<br>${e.body}`; return; }
    alertPush(n.memberId, "sub_ask", "선생님이 바뀌어도 괜찮은지 답해 주세요", `${line}<br>${s ? "수업 시작 전까지" : `${dTie(n.date)}까지`} 답이 없으면 취소돼요 · 횟수 그대로`, { go: "#/m/book/mine", n: 1 });
  }
  const cTell = (kind, title, body, go, goLabel, cid) => { if (actRole() !== "c") cAlertPush(kind, title, body, go, goLabel, { info: true, centerId: cid || DB.center.id }); };
  const sLine = (s) => `<b>${dlabel(s.date)} ${t12(s.time)}</b> ${ttl(clsTitle(s.classId))}`;
  const CANCEL_WHO = { center_cancel: "센터가 취소", pass_corrected: "센터가 멤버십을 정정", refund: "멤버십 환불", pass_ended: "멤버십 종료", freeze: "멤버십 일시정지",
    sub_declined: "대강에 동의하지 않음", sub_expired: "대강 답이 없음", teacher_change_declined: "담당 변경에 동의하지 않음", teacher_change_expired: "담당 변경 답이 없음" };
  const tTellCancel = (b, s, o) => tTell(slotTeacher(s), "bk_cancel", `${sLine(s)} · ${esc(memberName(b.memberId))}님 (${o.status === "forfeited" ? "늦은 취소 · 1회 차감" : CANCEL_WHO[o.reason] || (o.by === "center" ? "센터가 취소" : "회원이 취소")})`,
    { one: s.date === DB.TODAY ? `오늘 ${t12(s.time)} 취소 · ${esc(memberName(b.memberId))}` : `${esc(memberName(b.memberId))} 회원 예약이 취소됐어요`, many: (n) => `예약 ${n}건이 취소됐어요`, go: "#/t/schedule", cid: slotCenter(s), slotId: s.id });
  // 대기에서 올라온 사람 — 같은 클릭에서 취소된 자리면 그 줄에 이어 적는다(소식 두 건이 되지 않게)
  function tTellSeat(b, s, how) {
    const e = tBuf.get(`${slotTeacher(s)}|bk_cancel`), x = e && e.list.find((y) => y.slotId === s.id);
    if (x) { x.line += ` → 대기하던 ${esc(memberName(b.memberId))}님이 예약됨`; return; }
    tTell(slotTeacher(s), "bk_new", `${sLine(s)} · ${esc(memberName(b.memberId))}님${how ? ` (${how})` : ""}`, { one: `${esc(memberName(b.memberId))} 회원 예약이 잡혔어요`, many: (n) => `새 예약 ${n}건이 잡혔어요`, go: `#/t/slot/${s.id}`, goMany: "#/t/schedule", cid: slotCenter(s), slotId: s.id });
  }
  // 수업(회차·반복) 단위로 바뀐 일 — 그 수업을 하는 선생님들에게. 선생님이 직접 눌렀으면 센터에 확인 줄로.
  const clsTeachers = (c, slots) => [...new Set([c.teacherId, ...(slots || []).map((s) => slotTeacher(s))].filter(Boolean))];
  function clsTell(tids, kind, title, line, c, go, slotId) {
    tids.forEach((tid) => tTell(tid, kind, line, { one: title, many: () => title, go, cid: classCenter(c), slotId }));
    if (actRole() === "t") cTell(kind, `${esc(tName(DB.me.teacher))} 선생님 · ${title}`, line, `#/c/class/${c.id}`, "수업 보기", classCenter(c));
  }
  // 함께 쓰는 멤버십 — 구매자가 아닌 사람에게도 자기 예약이 어떻게 됐는지 알린다
  const companionTell = (p, kind, title, body) => (p.shared ? p.companions || [] : []).forEach((mid) => alertPush(mid, kind, title, body(mid), { passId: p.id }));
  // 줄어든 범위 밖 예약 — 자동 취소하지 않고 «정리 필요» 표시만(센터 할 일). 이미 표시된 건 건너뛴다(멱등).
  function passReviewMark(p, why) {
    const futs = futureBookingsOfPass(p).filter((b) => b.status === "booked");
    const out = new Map();
    if (p.expiresAt && passBasis() === "class_date") futs.filter((b) => slot(b.slotId).date > p.expiresAt).forEach((b) => out.set(b.id, "range"));
    if (why === "count") futs.slice(passLeftForBks(p)).forEach((b) => { if (!out.has(b.id)) out.set(b.id, "count"); });
    let n = 0;
    out.forEach((reason, id) => { const b = DB.bookings.find((x) => x.id === id);
      if (b.review && !b.review.done) return;
      b.review = { reason, passId: p.id, at: stampOf(), done: null, expiresAt: p.expiresAt, remaining: p.remaining }; n++; });
    return n;
  }
  // 기간·횟수가 다시 늘면 «정리 필요» 표시 중 이제 범위 안인 것은 지운다(센터가 처리할 필요가 없어짐)
  function passReviewRefresh(p) {
    const futs = futureBookingsOfPass(p).filter((b) => b.status === "booked"), left = passLeftForBks(p);
    let n = 0;
    futs.forEach((b, i) => { if (!b.review || b.review.done) return;
      const inRange = (!p.expiresAt || passBasis() !== "class_date" || slot(b.slotId).date <= p.expiresAt) && (b.review.reason !== "count" || i < left);
      if (inRange && passOpenSt(passState(p))) { b.review.done = "resolved"; b.review.doneAt = stampOf(); n++; } });
    return n;
  }
  // 대기 명단에서 빼기 — 쓸 수 없게 된 멤버십으로 걸어 둔 대기만(잡힌 예약은 그대로)
  const passDropWait = (p) => releaseBks(DB.bookings.filter((b) => b.passId === p.id && b.status === "waitlisted"), { by: "system", reason: "pass_ended" }).length;
  // ══ v2.99 🔴예약이 없어지는 길은 전부 여기로 온다 ══
  //   회원 취소·센터 취소·환불·해지·정지·담당 변경·대강 거절·쉬기·그만하기·결석 무차감… 이유가 무엇이든 뒷정리는 같다:
  //   ① 상태·이유 ② 대기 번호 지움 ③ «정리 필요» 표시 닫음 ④ 그 예약에 걸린 요청·제안·동의 요청 닫음 ⑤ 빈자리 → 대기 1번 ⑥ 빈 회차 정리
  //   이미 시작했거나 끝난 수업의 예약은 건드리지 않는다(수업·정산 보호). o.started = 수업 시작까지 답이 없어 «안 하는 것»으로 닫는 동의 요청만.
  //   o: { by, reason, status="canceled", started, noPromote(회차 자체가 없어질 때) } → 실제로 정리한 예약 배열
  // [SERVER] 취소 트랜잭션 하나 — booking UPDATE + nego 닫기 + 승격(advisory lock) + 알림 아웃박스.
  function releaseBks(list, o) {
    const done = [], slots = new Set(), passes = new Set();
    list.forEach((b) => {
      if (!b || !["booked", "waitlisted"].includes(b.status)) return;
      const s = slot(b.slotId);
      if (b.status === "booked" && s && isPast(s) && !o.started) return;
      b.prevStatus = b.status; b.status = o.status || "canceled";
      if (b.status === "canceled") { b.cancelBy = o.by; b.cancelReason = o.reason; }
      delete b.pos;
      if (b.review && !b.review.done) { b.review.done = "canceled"; b.review.doneAt = stampOf(); }
      negoCloseSys((n) => n.bookingId === b.id || (n.kind === "teacher_change" && n.subKind === "sub" && n.slotId === b.slotId && n.memberId === b.memberId), "booking_gone");
      done.push(b); slots.add(b.slotId); if (b.passId) passes.add(b.passId);
      if (b.prevStatus === "booked" && s && !o.quiet) tTellCancel(b, s, o); // quiet = 부른 쪽이 수업·멤버십 단위로 이미 알린다
    });
    passes.forEach((pid) => { const p = pass(pid); if (p) passReviewRefresh(p); });
    if (!o.noPromote) slots.forEach((sid) => { const s = slot(sid); if (!s) return;
      waitBk(sid).forEach((b, i) => (b.pos = i + 1));
      if (!isPast(s)) promoteWaitlist(sid);
      cleanupSlot(s); });
    return done;
  }
  // 상대가 답한 게 아니라 «걸려 있던 예약·멤버십·담당이 없어져서» 닫는다 — 화면엔 이유를 그대로 적는다(NEGO_CLOSE)
  const NEGO_CLOSE = { booking_gone: "예약이 취소돼 닫혔어요", pass_gone: "멤버십을 쓸 수 없게 돼 닫혔어요", teacher_gone: "담당 선생님이 바뀌어 닫혔어요", class_done: "수업이 끝나 닫혔어요", moved: "센터가 시간을 옮겨 닫혔어요" };
  function negoCloseSys(pred, why) {
    let k = 0;
    DB.negos.filter((n) => n.status === "pending" && pred(n)).forEach((n) => { n.status = "canceled"; n.canceledBy = "system"; n.closeReason = why; n.closedAt = stampOf(); k++; });
    return k;
  }
  // ══ v2.99 회원이 보낸 요청은 «지금 담당»에게 간다 ══
  //   담당이 바뀌면 옛 선생님 목록·할 일에서 바로 빠지고 새 담당에게 간다. 담당이 없으면 정해질 때까지 보관(회원에겐 «담당 선생님 배정 중»).
  //   저장하지 않고 그때그때 계산한다 — 담당 표와 어긋날 수 없게. 그룹 수업 요청은 지금처럼 수업 담당에게.
  const arrPassOf = (n) => { const b = n.bookingId && DB.bookings.find((x) => x.id === n.bookingId);
    return pass(n.passId || (b && b.passId)) || eligiblePassesRaw(cls(n.classId), n.memberId, n.date)[0] || null; };
  function arrTo(n) {
    const c = cls(n.classId);
    if (!c) return null;
    const p = isPrivateCls(c) ? arrPassOf(n) : null;
    if (!isLessonPass(p)) return c.teacherId;
    if (tchPendingOfClass(c.id).some((x) => x.memberId === n.memberId)) return null; // 새 담당에게 넘어갈지 회원이 아직 고르는 중
    // 횟수를 다 써서 담당 줄이 닫힌 것은 «담당이 바뀐 것»이 아니다 — 마지막 담당에게 그대로 두고, 답할 때 «남은 횟수를 모두 예약»으로 막는다
    const last = !assigneeOf(p) && passState(p) === "exhausted" ? assignRowsOf(p.id).slice(-1)[0] : null;
    const tid = assigneeOf(p) || (last && last.endReason === "exhausted" ? last.teacherId : null);
    return tid && tActiveById(tid, classCenter(c)) ? tid : null;
  }
  // 답이 끝난 요청은 «답한 선생님» 기록에 남는다
  const chgTid = (b) => arrTo({ classId: slot(b.slotId).classId, bookingId: b.id, memberId: b.memberId, date: slot(b.slotId).date });
  const reqNotMine = (a) => { if (!isPrivateCls(cls(a.classId)) || arrTo(a) === DB.me.teacher) return false;
    closeModal(); render(); toast("담당 선생님이 바뀌어 이 요청은 이제 내가 답하지 않아요."); return true; };
  const arrOwner = (n) => (negoState(n) === "pending" ? arrTo(n) : n.answeredBy || (cls(n.classId) || {}).teacherId || null);
  const arrHeld = (n) => negoState(n) === "pending" && n.initiator === "member" && !arrTo(n);
  let reqDepth = 0;
  // 담당을 바꾸는 모든 길을 이것으로 감싼다 — 앞뒤를 비교해 받을 사람이 달라진 요청만 알린다(겹쳐 불러도 맨 바깥에서 한 번)
  function reqMove(fn) {
    if (reqDepth) return fn();
    const reqs = DB.negos.filter((n) => n.initiator === "member" && ["request", "change"].includes(n.kind || "request") && negoState(n) === "pending" && isPrivateCls(cls(n.classId)));
    const props = DB.negos.filter((n) => n.initiator === "teacher" && ["slot", "alt"].includes(n.kind) && negoState(n) === "pending" && isPrivateCls(cls(n.classId)));
    const gateOk = (n) => eligiblePasses(cls(n.classId), n.memberId, n.date, n.teacherId).length > 0;
    const was = new Map(reqs.map((n) => [n.id, arrTo(n)])), open = props.filter(gateOk);
    let r;
    reqDepth++;
    try { r = fn(); } finally { reqDepth--; }
    const told = new Map(); // 회원에게는 받을 선생님이 같은 요청끼리 한 건
    reqs.forEach((n) => {
      if (n.status !== "pending") return;
      const a = was.get(n.id), z = arrTo(n);
      if (a === z) return;
      (n.moves = n.moves || []).push({ from: a, to: z, at: stampOf() });
      const c = cls(n.classId), what = `${ttl(c.title)} · ${optsLabel(n)}`, kind = n.kind === "change" ? "시간 변경 요청" : "예약 요청";
      if (z) {
        tTell(z, "req_moved", `<b>${what}</b> 희망 · ${esc(memberName(n.memberId))}님 ${kind}. 답해 주세요.`, { one: `${esc(memberName(n.memberId))} 회원의 ${kind}${joP(kind, "이")} 넘어왔어요`, many: (k) => `답할 요청 ${k}건이 넘어왔어요`, go: "#/t/inbox", cid: classCenter(c) });
      }
      const k = `${n.memberId}|${z || ""}`; told.set(k, (told.get(k) || []).concat({ n, z, line: `<b>${what}</b> ${kind}` }));
    });
    told.forEach((l) => { const { n, z } = l[0], many = l.length > 1, ls = l.map((x) => x.line).join("<br>");
      if (z) alertPush(n.memberId, "req_moved", `보낸 요청${many ? ` ${l.length}건` : ""}이 ${esc(tName(z))} 선생님에게 넘어갔어요`, `${ls}<br>지금 담당인 <b>${esc(tName(z))} 선생님</b>이 답할 거예요.`, { negoId: n.id, teacherId: z });
      else alertPush(n.memberId, "req_hold", `보낸 요청${many ? ` ${l.length}건` : ""}을 보관하고 있어요`, `${ls}<br>담당 선생님 배정 중이에요. 정해지면 그 선생님에게 전달돼요.`, { negoId: n.id }); });
    const gone = open.filter((n) => n.status === "pending" && !gateOk(n)).map((n) => n.id);
    if (gone.length) negoCloseSys((n) => gone.includes(n.id), "teacher_gone");
    return r;
  }
  // 담당 반응 — 상태만 보고 정한다(어느 이벤트로 왔든 같은 답). 해지 > 닫힘 > 다시 열림 > 새로 생김
  function passAsgReact(p, ev, before) {
    if (!isLessonPass(p)) return "-";
    const cur = assignNow(p), st = passState(p);
    if (p.terminatedAt) { if (cur) assignEnd(p, "refunded", { byName: "센터" }); return cur ? "ended" : "-"; }
    if (!passOpenSt(st)) { if (cur) { assignEnd(p, st === "expired" ? "expired" : "exhausted"); return "ended"; } return "-"; }
    if (cur) return "kept";
    if (ev.type === "created") {
      // 같은 종류(같은 상품, 없으면 같은 센터의 1:1)의 직전 멤버십 담당이 재직 중이면 이어받는다
      const mine = DB.passes.filter((x) => x.id !== p.id && x.memberId === p.memberId && isLessonPass(x) && passCenter(x) === passCenter(p));
      const byNew = (a, b) => passBuyDate(b).localeCompare(passBuyDate(a));
      const prevs = mine.filter((x) => x.productId && x.productId === p.productId).sort(byNew).concat(mine.filter((x) => !(x.productId && x.productId === p.productId)).sort(byNew));
      let hit = null;
      for (const x of prevs) { const a = assignNow(x) || lastClosedAsg(x); if (a) { hit = { x, a }; break; } }
      if (hit && tActiveById(hit.a.teacherId, passCenter(p))) {
        assignSet(p, hit.a.teacherId, { by: "system", byName: "자동(직전 멤버십 담당)", note: "직전 멤버십 담당 이어받기" });
        cAlertPush("asg_inherit", `${esc(memberName(p.memberId))} 회원의 새 1:1 멤버십도 같은 선생님이 맡아요`,
          `${esc(p.name)} 담당을 직전 멤버십 담당 <b>${esc(tName(hit.a.teacherId))} 선생님</b>으로 이어 두었어요. 바꾸려면 멤버십 상세에서 담당 바꾸기를 눌러 주세요.`, `#/c/pass/${p.id}`, "멤버십 보기", { centerId: passCenter(p) });
        return "inherited";
      }
      return "none"; // 담당 없음 → cUnassigned() 가 센터 할 일 «담당을 정해 주세요»로 올린다
    }
    if (!passOpenSt(before)) {
      // 만료·소진 뒤 다시 살아남 — 직전 담당이 «기간 끝/횟수 다 씀»으로 닫혔고 그 선생님이 재직 중일 때만 되살린다
      const last = lastClosedAsg(p);
      if (last && ["expired", "exhausted"].includes(last.endReason) && tActiveById(last.teacherId, passCenter(p))) {
        assignRevive(p, last, "자동(지난 담당 되살림)", "멤버십을 다시 이용해 지난 담당이 이어서 맡음");
        alertPush(p.memberId, "assign", "담당 선생님이 그대로 이어져요", `<b>${esc(p.name)}</b>${joP(p.name, "을")} 다시 쓸 수 있어요. 담당은 그대로 <b>${esc(tName(last.teacherId))} 선생님</b>이에요.`, { passId: p.id });
        tTell(last.teacherId, "asg_new", `<b>${esc(memberName(p.memberId))}</b> · ${esc(p.name)} (멤버십을 다시 써요)`, { one: `${esc(memberName(p.memberId))} 회원을 이어서 맡아요`, many: (n) => `새 담당 회원 ${n}명`, go: "#/t/members", cid: passCenter(p) });
        audit("assign_revive", `${esc(memberName(p.memberId))} · ${esc(p.name)} 담당을 ${esc(tName(last.teacherId))} 선생님으로 되살림`, { passId: p.id, teacherId: last.teacherId });
        return "revived";
      }
      if (last) cAlertPush("asg_none", `${esc(memberName(p.memberId))} 회원 멤버십이 다시 열렸어요. 담당을 정해 주세요`,
        `${esc(p.name)}의 지난 담당 ${esc(tName(last.teacherId))} 선생님이 ${tActiveById(last.teacherId, passCenter(p)) ? "다른 이유로 담당이 끝나" : "퇴사해서"} 이어 붙이지 않았어요.`, "#/c/assign", "담당 정하기", { centerId: passCenter(p) });
      return "none";
    }
    return "none";
  }
  // 닫힌 담당을 같은 선생님으로 다시 연다(지난 줄은 이력으로 남는다)
  const assignRevive = (p, last, byName, note) => reqMove(() => {
    DB.assigns.push({ id: nid("as"), passId: p.id, memberId: p.memberId, teacherId: last.teacherId, centerId: passCenter(p), from: stampOf(), to: null, endReason: null,
      by: "system", byName, note, revivedFrom: last.id });
    DB._asgRev = (DB._asgRev || 0) + 1;
  });
  function passEvent(p, ev) {
    if (!p || !ev || !PASS_EV[ev.type]) return { ok: false, msg: "알 수 없는 상태 변화예요." };
    if (p.terminatedAt && !["created", "restore"].includes(ev.type)) return { ok: false, msg: "해지된 멤버십이에요." };
    const before = passState(p);
    const r = { ok: true, type: ev.type, before, review: 0, canceled: 0, dropWait: 0 };
    switch (ev.type) {
      case "created": break;
      case "extend": {
        if (!ev.to || (p.expiresAt && ev.to <= p.expiresAt)) return { ok: false, msg: "지금 만료일보다 뒤 날짜여야 해요." };
        const old = p.expiresAt; p.expiresAt = ev.to;
        audit("pass_extend", `${esc(p.name)} 기간 추가 (만료일 ${old ? dlabel(old) : "없음"} → ${dlabel(ev.to)})`, { passId: p.id, from: old, to: ev.to });
        break; }
      case "add": {
        const n = Math.floor(Number(ev.n) || 0); if (n <= 0) return { ok: false, msg: "1회 이상 넣어 주세요." };
        applyLedger(p, n, "count_add", `횟수 추가 ${n}회`); p.total += n; break; }
      case "expire": { // 만료일이 지난 것과 같은 상태 — 실서비스에선 날짜가 지나면 스위퍼가 같은 이벤트를 낸다
        if (before === "expired") return { ok: false, msg: "이미 기간이 끝났어요." };
        if (isFrozen(p)) freezeEnd(p);
        const old = p.expiresAt; p.expiresAt = addDays(DB.TODAY, -1);
        audit("pass_expire", `${esc(p.name)} 기간 끝 (만료일 ${old ? dlabel(old) : "없음"} → ${dlabel(p.expiresAt)})`, { passId: p.id, from: old });
        break; }
      case "exhaust": {
        if (passNoLimit(p)) return { ok: false, msg: "횟수 제한이 없는 멤버십이에요." };
        if (p.remaining <= 0) return { ok: false, msg: "이미 남은 횟수가 없어요." };
        applyLedger(p, -p.remaining, "count_used_up", "남은 횟수를 다 씀"); break; }
      case "freeze": { const res = freezeStart(p, ev.to, ev.reason || "other", ev.memo || "상태 변화"); if (!res.ok) return res;
        const fb = freezeBks(p, ev.to, ev.keep); r.canceled = fb.out.length; r.dropWait = fb.waits.length;
        alertPush(p.memberId, "freeze", "멤버십이 일시정지됐어요", `<b>${esc(p.name)}</b> 멤버십이 ${dTie(ev.to)}까지 일시정지됐어요. 그동안은 예약할 수 없고, 다시 시작하면 멈춘 날수만큼 유효기간이 뒤로 밀려요.${fb.txt}`, { passId: p.id });
        break; }
      case "unfreeze": { const res = freezeEnd(p); if (!res.ok) return res;
        alertPush(p.memberId, "freeze_end", "멤버십 정지가 풀렸어요", `<b>${esc(p.name)}</b>${joP(p.name, "을")} 다시 쓸 수 있어요. 남은 횟수는 그대로예요.${res.oldExpiresAt && res.days ? ` 유효기간은 ${res.days}일 늘어나 ${dTie(res.newExpiresAt)}까지예요.` : ""}`, { passId: p.id });
        break; }
      case "correct": {
        const cut = Math.floor(Number(ev.cut) || 0);
        if (!ev.to && cut <= 0) return { ok: false, msg: "줄일 만료일이나 횟수를 골라 주세요." };
        if (ev.to && p.expiresAt && ev.to >= p.expiresAt) return { ok: false, msg: "정정은 만료일을 앞당길 때만 써요. 늘리려면 기간 추가를 골라 주세요." };
        if (cut > p.remaining) return { ok: false, msg: `남은 ${p.remaining}회보다 많이 줄일 수 없어요.` };
        const old = p.expiresAt;
        if (ev.to) p.expiresAt = ev.to;
        if (cut) applyLedger(p, -cut, ev.refund ? "refund" : "admin_adjust", ev.refund ? `일부 환불로 ${cut}회 반납` : `센터가 횟수를 ${cut}회 줄여 정정`);
        audit("pass_correct", `${esc(p.name)} 센터 정정${ev.to ? ` (만료일 ${old ? dlabel(old) : "없음"} → ${dlabel(ev.to)})` : ""}${cut ? ` (횟수 −${cut})` : ""}`, { passId: p.id, to: ev.to || null, cut });
        // 0 이 되면 만료·소진과 같다(잡힌 예약도 같은 규칙) — 그 전에는 범위 밖 예약만 정리 필요로
        r.review = passReviewMark(p, cut ? "count" : "range");
        if (cut && ev.refund) { // 일부 환불 — 앞으로의 예약은 저절로 취소하지 않고 위에서 «정리 필요»로만
          alertPush(p.memberId, "refund", "멤버십 환불이 처리됐어요", `<b>${esc(p.name)}</b> ${cut}회를 반납했어요. 남은 횟수는 ${p.remaining}회예요.`, { passId: p.id });
          companionTell(p, "refund", "함께 쓰는 멤버십 횟수가 줄었어요", () => `${esc(memberName(p.memberId))}님의 <b>${esc(p.name)}</b>에서 ${cut}회를 환불했어요. 남은 횟수는 ${p.remaining}회예요.`);
        }
        break; }
      case "terminate": {
        if (isFrozen(p)) freezeEnd(p);
        const futs = futureBookingsOfPass(p);
        const tids = new Set();
        futs.forEach((b) => tids.add(slotTeacher(slot(b.slotId))));
        r.canceled = releaseBks(futs, { by: "center", reason: ev.refund ? "refund" : "pass_terminated", quiet: true }).length;
        negoCloseSys((n) => n.passId === p.id, "pass_gone");
        p.ended = { n: Math.max(0, p.remaining), bks: futs.map((b) => b.id), refund: !!ev.refund }; // 해지 취소(restore) 때 되돌릴 것
        if (p.remaining > 0) applyLedger(p, -p.remaining, ev.refund ? "refund" : "terminate", ev.refund ? `전체 환불로 ${p.remaining}회 반납` : "중도 해지로 멤버십이 없어짐");
        p.terminatedAt = stampOf();
        const asgT = assigneeOf(p); if (asgT) tids.add(asgT);
        if (ev.refund) alertPush(p.memberId, "refund", "멤버십 환불이 처리됐어요", `<b>${esc(p.name)}</b> ${p.ended.n}회를 반납했어요.${futs.length ? ` 앞으로 잡힌 수업 ${futs.length}건도 취소됐어요.` : ""}`, { passId: p.id, needAck: true });
        else alertPush(p.memberId, "refund", "멤버십이 해지됐어요", `<b>${esc(p.name)}</b>${joP(p.name, "이")} 해지됐어요.${futs.length ? ` 앞으로 잡힌 수업 ${futs.length}건도 취소됐어요.` : ""}`, { passId: p.id, needAck: true });
        companionTell(p, "refund", "함께 쓰던 멤버십이 끝났어요", (mid) => { const k = futs.filter((b) => b.memberId === mid);
          return `${esc(memberName(p.memberId))}님의 <b>${esc(p.name)}</b>${joP(p.name, "이")} 해지됐어요.${k.length ? ` 내 예약 ${k.length}건도 취소됐어요(횟수 차감 없음): ${k.map((b) => sLine(slot(b.slotId))).join(", ")}` : ""}`; });
        tids.forEach((tid) => tAlertPush(tid, "pass_terminated", `${esc(memberName(p.memberId))} 회원 멤버십이 해지됐어요`,
          `${DB.affils.filter((a) => a.memberId === (teacher(tid) || {}).memberId && a.role === "teacher" && a.status === "active").length > 1 ? `${esc(centerNameOf(passCenter(p)))} · ` : ""}${esc(p.name)} 해지${futs.filter((b) => slotTeacher(slot(b.slotId)) === tid).length ? ` · 내 수업 예약 ${futs.filter((b) => slotTeacher(slot(b.slotId)) === tid).length}건 취소` : ""}`));
        audit("pass_terminate", `${esc(memberName(p.memberId))} · ${esc(p.name)} 중도 해지${futs.length ? ` · 예약 ${futs.length}건 취소` : ""}`, { passId: p.id, canceled: futs.length });
        break; }
      case "restore": {
        if (!p.terminatedAt) return { ok: false, msg: "해지된 멤버십이 아니에요." };
        const e = p.ended || { n: 0, bks: [] }, n = Math.floor(Number(ev.n) || 0) || e.n;
        if (n > 0) applyLedger(p, n, "admin_adjust", `해지 취소로 ${n}회 되돌림`);
        delete p.terminatedAt; delete p.ended;
        const back = passRestore(p, n, e); r.revived = back.asg; r.restored = back.ok.length;
        audit("pass_restore", `${esc(p.name)} 해지 취소 (${n}회 되돌림)`, { passId: p.id });
        break; }
      case "payfix": { // 결제 정정·부분취소 — 회원 기준 단가(unitPrice)는 그대로, 정산 기준 단가만 다시 계산한다. 이미 보낸 수업은 조정 줄로만.
        const pays = (ev.payments || []).map((x) => ({ method: x.method, amount: Math.max(0, Math.floor(Number(x.amount) || 0)), cashReceipt: x.cashReceipt ?? null }));
        if (!pays.length) return { ok: false, msg: "결제 내용이 비어 있어요." };
        const sum = paySum(pays), was = p.purchasePrice != null ? p.purchasePrice : p.unitPrice * p.total;
        const rc = (l) => (l || []).some((x) => x.method === "cash" && x.cashReceipt === true);
        const why = sum < was ? "payment_voided" : rc(pays) !== rc(p.payments) ? "cash_receipt_issued" : "payment_method_fixed";
        const cutN = ev.total ? p.total - Math.floor(Number(ev.total)) : 0;
        if (cutN > 0) { const led = applyLedger(p, -cutN, "admin_adjust", `결제 부분취소로 총 ${p.total}회에서 ${p.total - cutN}회로 줄임`); if (!led.ok) return led; p.total -= cutN; r.review = passReviewMark(p, "count"); }
        p.payments = pays; p.purchasePrice = sum;
        r.settle = applySettleBase(p, calcSettleBase({ ...p, unitPrice: Math.floor(sum / p.total) }, pays).base, why, ev.memo || "");
        break; }
    }
    r.after = passState(p);
    if (["extend", "add", "unfreeze"].includes(ev.type)) r.cleared = passReviewRefresh(p);
    r.asg = passAsgReact(p, ev, before);
    if (r.revived) r.asg = "revived";
    if (!passOpenSt(r.after) && !p.terminatedAt) {
      r.dropWait = passDropWait(p);
      // 수업일 기준 센터: 만료일 뒤 잡힌 예약은 원래 생길 수 없다 — 정정·시연으로 생겼으면 자동 취소 말고 정리 필요로
      if (r.after === "expired") r.review += passReviewMark(p, "range");
      // v2.99: 센터가 횟수를 줄여 0회가 됐는데 잡힌 예약이 남았으면 — 저절로 취소하지 않고 «정리 필요»
      if (r.after === "exhausted") r.review += passReviewMark(p, "count");
    }
    DB._asgRev = (DB._asgRev || 0) + 1;
    return r;
  }
  // 날짜가 지나 저절로 만료·소진된 멤버십의 담당 닫기(실서비스 = 서버 스위퍼). 열린 담당 줄만 훑는다.
  function sweepPassAssign() {
    const idx = asgIdx();
    const ends = [];
    idx.forEach((a) => { const p = pass(a.passId); if (p && (p.terminatedAt || !passOpenSt(passState(p)))) ends.push(p); });
    ends.forEach((p) => passAsgReact(p, { type: "sweep" }, passState(p)));
    return ends.length;
  }

  // ══ v2.65 ⭐ 회차 담당 선생님 = slot.teacherId override ══
  // 🔴이 한 줄이 «대강»과 «담당 교체»가 공유하는 유일한 진실이다. 새 필드를 만들지 마라.
  //   null  = 수업 담당(class.teacherId) 상속 — 기존 데이터 전부가 여기 해당하므로 마이그레이션이 없다
  //   값 있음 = 그 회차만 그 선생님 (대강 지정 / 담당 교체 시 «교체일 이전»에 박아 둔 전임자 스냅샷)
  // ⛔`class.teacherId`를 그냥 덮어쓰면 회차가 매번 라이브 조회라 과거 회차 표기까지 소급된다.
  //   담당 교체는 반드시 교체일 이전 회차에 전임자를 «못 박고» 나서 class.teacherId를 바꾼다.
  // v2.66: s 가 없으면 둘째 항에서 그대로 터졌다(첫 항만 가드돼 있었다). 호출부가 30곳이라 여기서 막는다.
  const slotTeacher = (s) => (s ? s.teacherId || (cls(s.classId) || {}).teacherId || null : null);
  const slotTeacherName = (s) => esc((teacher(slotTeacher(s)) || {}).name || "선생님"); 
  // 대강 배지 — 회차가 수업 담당과 «다른» 사람에게 붙어 있을 때만. 담당 교체로 박힌 과거 회차엔 붙지 않는다
  // (그 회차 당시엔 그 사람이 정식 담당이었으므로 «대강»이 아니다 — subReason 유무로 가른다).
  const isSub = (s) => !!(s && s.teacherId && s.subReason && s.teacherId !== (cls(s.classId) || {}).teacherId);
  const subTag = (s) => (isSub(s) ? ` <span class="badge b-rose">${s.subReason === "assign" ? "담당 변경" : "대강"}</span>` : "");
  // ══ v3.10 회원 화면 전용 ══ 앞으로 있을 수업의 선생님이 그 센터에서 더 이상 활동하지 않으면 옛 이름·사진 대신 이것을 보인다.
  //   ⛔slotTeacherName 을 바꾸지 마라 — 끝난 수업 기록·정산·선생님·센터 화면이 같이 바뀐다. 퇴사 예정이지만 아직 활동 중이면 옛 이름 그대로.
  //   멤버십 담당만 정해지고 그 수업의 선생님(slot.teacherId)이 아직이면 계속 이 글이 맞다.
  const T_NEW = "선생님 새로 정하는 중";
  const mSlotGone = (s) => !!(s && s.classId && s.status === "scheduled" && !isPast(s) && !tActiveById(slotTeacher(s), slotCenter(s)));
  const mClsGone = (c) => c.status !== "closed" && !tActiveById(c.teacherId, classCenter(c));
  const mSlotAv = (s, size) => (mSlotGone(s) ? avIcon("users", size) : av("t", s.classId ? slotTeacher(s) : null, size));
  const mSlotT = (s, html) => (mSlotGone(s) ? `<span class="nb">${T_NEW}</span>` : html);
  // 보낸 요청을 받을 선생님이 지금 없음(그룹 요청은 arrTo 가 수업 담당을 그대로 주므로 활동 여부까지 본다)
  const HELD_T = `담당 선생님 배정 중 · <span class="nb">정해지면 그 선생님에게 전달돼요</span>`;
  const mHeld = (n) => arrHeld(n) || (negoState(n) === "pending" && n.initiator === "member" && !tActiveById(arrTo(n), classCenter(cls(n.classId))));
  // ══ v2.59: 멤버십 «유효 기준» (센터 설정 · DB.policy.passValidBasis) ══
  // class_date(기본) = 수업이 열리는 «그 날»에 유효해야 예약 가능 — 만료 뒤 날짜의 수업은 막는다.
  // booking_date     = 예약하는 «오늘» 유효하면 만료 뒤 수업도 허용 (v2.58까지의 동작).
  // 예약 가드·차감 대상 선택·회원 안내 문구가 전부 이 한 값을 본다.
  const passBasis = () => (DB.policy.passValidBasis === "booking_date" ? "booking_date" : "class_date");
  const validRefDate = (classDate) => (passBasis() === "class_date" && classDate ? classDate : DB.TODAY);
  // v2.4: 회원 3,000명 규모 — 매 호출 전체 스캔 대신 memberId 인덱스 (passes는 append만 되므로 길이로 무효화)
  let passIdxLen = -1, passIdx = null;
  function passesOf(mid) {
    if (passIdxLen !== DB.passes.length) {
      passIdx = new Map();
      DB.passes.forEach((p) => { const a = passIdx.get(p.memberId); a ? a.push(p) : passIdx.set(p.memberId, [p]); });
      passIdxLen = DB.passes.length;
    }
    return passIdx.get(mid) || [];
  }

  // ══ v2.61 다중 센터 소속 ══
  // ① 수업의 센터 = «고른 멤버십의 센터». 선생님이 센터를 고르는 드롭다운은 만들지 않는다.
  // ② 회원 목록은 «멤버십 단위»로 행이 갈린다 — 행을 고르면 회원·멤버십·센터가 한 번에 확정된다.
  // ③ 예약 카드 센터명은 활성 소속 2곳 이상인 선생님에게만.
  // ④ 🔴 시간 겹침(overlapSlots/teacherDaySlots)은 «센터 무관 전체 합산»이다 — 선생님 몸은 하나다.
  //    A센터 10시와 B센터 10시는 충돌이다. ⛔여기에 센터 필터를 걸지 마라 (이 개선 최대 함정).
  const centerObj = (cid) => DB.centers.find((c) => c.id === cid) || { id: cid, name: cid, area: "" };
  const centerNameOf = (cid) => centerObj(cid).name;
  // 센터 미기재 옛 레코드는 운영 센터(ct1)로 읽는다 — 시드는 전부 채워 두지만 런타임 생성분 방어
  const passCenter = (p) => (p && p.centerId) || DB.center.id;
  const classCenter = (c) => (c && c.centerId) || DB.center.id;
  const slotCenter = (s) => classCenter(cls((s || {}).classId));
  // v3.13: 🔴센터 화면에서 다른 센터 수업은 «시간이 찼다»만 알린다. 회원·수업명·인원·상대 센터 이름을 적지 않는다. 가르는 기준은 수업의 센터 하나(선생님·회원 소속으로 가르지 않는다).
  //   ⛔겹침 판정·빈칸 수에는 쓰지 마라. 그리는 곳에서만 쓴다. 선생님·회원 화면에서는 늘 false.
  // [SERVER] 화면에서 감추는 건 표시용이다. 서버가 처음부터 시간과 «다른 센터 수업» 표시만 보내야 한다(`docs/01_changes.md` 10장)
  const OTHER_CTR = "다른 센터 수업";
  const otherCtr = (s) => !!s && /^#\/c(\/|$)/.test(location.hash) && slotCenter(s) !== DB.center.id;
  const slotTitle = (s) => (otherCtr(s) ? OTHER_CTR : clsTitle(s.classId));

  // 회원 센터 소속 인덱스 — centerId → Set(memberId). 2,113명 규모라 회원마다 affils 선형 탐색을 걸면 안 된다.
  // affils는 append-only(행 삭제 없음)이므로 길이 + 상태 변경 카운터로 무효화한다.
  let _cmIdx = null, _cmKey = "";
  const affilVer = () => DB.affils.length + ":" + (DB._affilRev || 0);
  function centerMemberIdx() {
    if (_cmIdx && _cmKey === affilVer()) return _cmIdx;
    const idx = {};
    for (const a of DB.affils) {
      if (a.role !== "member" || a.status !== "active") continue;
      (idx[a.centerId] || (idx[a.centerId] = new Set())).add(a.memberId);
    }
    _cmIdx = idx; _cmKey = affilVer();
    return idx;
  }
  const centerMemberSet = (cid) => centerMemberIdx()[cid] || new Set();
  const centerMembers = (cid) => DB.members.filter((m) => !m.staff && centerMemberSet(cid).has(m.id));

  // 내(선생님) 활동 소속 센터 — 2곳 이상이면 «다중 소속». 카드마다 부르므로 캐시한다.
  let _tcIds = null, _tcKey = "";
  // ═══════════════════════════════════════════════════════════════════════════════
  // [구역 03] 소속·권한 범위
  //   선생님↔센터 소속(affils)과 «지정 가능 회원 범위»(tScope). [SERVER] 인가는 서버 권위.
  // ═══════════════════════════════════════════════════════════════════════════════
  function myTeacherCenters() {
    const key = affilVer() + ":" + DB.me.teacher;
    if (_tcIds && _tcKey === key) return _tcIds;
    const acc = (DB.teachers.find((t) => t.id === DB.me.teacher) || {}).memberId;
    _tcIds = [...new Set(DB.affils.filter((a) => a.memberId === acc && a.role === "teacher" && a.status === "active").map((a) => a.centerId))];
    if (!_tcIds.length) _tcIds = [DB.center.id];
    _tcKey = key;
    return _tcIds;
  }
  const isMultiCenterTeacher = () => myTeacherCenters().length >= 2;
  // v2.66: 회원도 여러 센터에 동시 소속된다(시드 m1 = ct1+ct2). 멤버십·상품 카드가 «어느 센터 것인지»를
  // 말하지 않으면 같은 이름의 다른 센터 상품이 화면에서 구분되지 않는다(«PT 20회» 두 장).
  let _mcIds = null, _mcKey = "";
  function myMemberCenters() {
    const key = affilVer() + ":" + DB.me.member;
    if (_mcIds && _mcKey === key) return _mcIds;
    _mcIds = [...new Set(DB.affils.filter((a) => a.memberId === DB.me.member && a.role === "member" && a.status === "active").map((a) => a.centerId))];
    if (!_mcIds.length) _mcIds = [DB.center.id];
    _mcKey = key;
    return _mcIds;
  }
  const isMultiCenterMember = () => myMemberCenters().length >= 2;
  // 선생님 역할이 회원·멤버십을 다룰 수 있는 센터 범위. 센터 역할은 자기 센터 한 곳.
  const roleCenters = (role) => (role === "t" ? myTeacherCenters() : [DB.center.id]);
  // ③ 센터명 태그 — 다중 소속 선생님에게만. 1곳 소속자에겐 매 줄 같은 이름이 반복돼 잡음이다.
  const centerTag = (cid) => (isMultiCenterTeacher() ? `<span class="ctr-tag">${esc(centerNameOf(cid))}</span>` : "");
  const slotCenterTag = (s) => centerTag(slotCenter(s));
  // v2.88: 선생님 화면에서 회원 이름이 나오는 줄의 센터 이름. 위 ③과 같은 규칙(소속 2곳 이상)
  // + 소속이 1곳이어도 «지금 소속이 아닌 센터»의 지난 기록이면 그 줄에는 붙인다. 회원·센터 역할 화면에선 항상 빈 값.
  const tCtrOn = (cid) => /^#\/t\//.test(location.hash) && (isMultiCenterTeacher() || !myTeacherCenters().includes(cid));
  const tCtrTag = (cid) => (cid && tCtrOn(cid) ? `<span class="ctr-tag full">${esc(centerNameOf(cid))}</span>` : "");
  const tCtrLine = (cid) => { const t = tCtrTag(cid); return t ? `<div class="ctr-line">${t}</div>` : ""; };
  const tCtrTxt = (cid) => (cid && tCtrOn(cid) ? `${esc(centerNameOf(cid))} · ` : "");
  // v2.99: 센터 화면(수강 확인·정산·자동 확인 비율)은 우리 센터 기록만 — 두 센터에서 일하는 선생님 기록이 섞이던 문제
  const rpHere = (r) => (rpCenter(r) || DB.center.id) === DB.center.id;
  const rpCenter = (r) => (r.slotId && slot(r.slotId) ? slotCenter(slot(r.slotId)) : r.passId && pass(r.passId) ? passCenter(pass(r.passId)) : null);

  // ── 수업 개설·관리 권한 — 센터가 지정한 선생님만 ──
  // «자격 멤버십»(유효 수업권 보유 시 권한 자동 부여) 경로 폐기. 센터 지정(memberIds) 단일 경로.
  // [SERVER] 수업 개설·관리 권한. 프론트 계산은 표시용 — 서버 권위. POST/PATCH /classes 인가 + 센터×선생님 권한 테이블 RLS.
  function classAuth(t) {
    if (!t) return { ok: false };
    const A = DB.policy.classAuth || { memberIds: [] };
    if ((A.memberIds || []).includes(t.memberId)) return { ok: true, via: "센터 지정" };
    return { ok: false };
  }

  // ── v2.3: 선생님별 «지정 가능 회원 범위» ──
  // 범위 = productIds(멤버십 단위: 유효 수업권 보유 회원 전체) ∪ memberIds(멤버십 하위 개별 선택).
  // 미설정·mode:"all" = 전체 회원 (기본값 — v2.2까지의 동작과 동일).
  // [SERVER] 선생님별 «지정 가능 회원 범위». 프론트 계산은 표시용 — 서버 권위. 지정 확정 API 에서 재검증. 스키마에 center_id 축 필요(정할 것).
  function tScope(tid) {
    const S = (DB.policy.teacherScope || {})[tid];
    return S && S.mode === "custom" ? S : { mode: "all", productIds: [], memberIds: [] };
  }
  function inTScope(tid, mid) {
    const S = tScope(tid);
    if (S.mode === "all") return true;
    // v2.83: 내 담당 회원은 범위 설정과 상관없이 자동으로 범위 안
    if (passesOf(mid).some((p) => assigneeOf(p) === tid)) return true;
    if ((S.memberIds || []).includes(mid)) return true;
    return passesOf(mid).filter(passUsable).some((p) => (S.productIds || []).includes(p.productId));
  }
  const tScopeMembers = (tid) => DB.members.filter((m) => !m.staff && inTScope(tid, m.id));
  const holdersOf = (pid) => DB.members.filter((m) => !m.staff && passesOf(m.id).filter(passUsable).some((p) => p.productId === pid));
  function tScopeLabel(tid) {
    const S = tScope(tid);
    if (S.mode === "all") return "전체 회원";
    const parts = (S.productIds || []).map((pid) => (DB.products.find((p) => p.id === pid) || { name: pid }).name + " 전체");
    if ((S.memberIds || []).length) parts.push(`개별 ${S.memberIds.length.toLocaleString("ko-KR")}명`);
    return parts.length ? `${parts.join(" + ")} · 총 ${tScopeMembers(tid).length.toLocaleString("ko-KR")}명` : "지정할 수 있는 회원 없음";
  }
  // v2.7: 리스트 행 요약 — 상세 나열 대신 개수 요약 (수십 명 규모 리스트용)
  function tScopeShort(tid) {
    const S = tScope(tid);
    if (S.mode === "all") return "전체 회원";
    const np = (S.productIds || []).length, nm = (S.memberIds || []).length;
    const parts = [];
    if (np) parts.push(`멤버십 ${np}개`);
    if (nm) parts.push(`회원 ${nm.toLocaleString("ko-KR")}명`);
    return parts.length ? `범위 지정 · ${parts.join(" · ")} · 총 ${tScopeMembers(tid).length.toLocaleString("ko-KR")}명` : "범위 지정 · 지정할 수 있는 회원 없음";
  }

  // ── 예약 자격 (eligibility 실검증) ──
  // v2.25: 차감 우선순위 = 만료가 가장 임박한 수업권부터. 만료일이 같으면 먼저 등록된 것.
  // 기간 제한 없는 수업권(expiresAt=null)은 만료가 없으니 항상 뒤로 — 기한 있는 권을 먼저 소진시키는 게 회원에게 유리.
  const passSeq = (p) => DB.passes.indexOf(p);
  function byExpiry(list) {
    return list.slice().sort((a, b) => {
      if (a.expiresAt && b.expiresAt) { if (a.expiresAt !== b.expiresAt) return a.expiresAt < b.expiresAt ? -1 : 1; }
      else if (a.expiresAt) return -1;
      else if (b.expiresAt) return 1;
      return passSeq(a) - passSeq(b);
    });
  }
  // 이 수업에 쓸 수 있는 수업권 전체 — [0]=자동 선택되는 기본 수업권(만료 임박 순)
  // [SERVER] 자격 멤버십 후보 + 차감 우선순위. 프론트 계산은 표시용 — 서버 권위. 차감 대상은 서버가 정하고, 회원이 고른 passId 는 «허용 후보 안인가»만 검증.
  // 🧮[순수] eligiblePasses — 이 수업에 쓸 수 있는 내 멤버십 목록 (차감 우선순위 순)
  //   입력  c=수업{eligibility:'pass'|'list'|'both', eligibleProductIds[], kind} · mid=회원id · onDate=유효 기준일
  //   출력  pass[] — 앞에 올수록 먼저 차감. [0] 이 기본 선택값(eligiblePass)
  //   불변식 ① 정렬은 byExpiry(만료 임박 우선) ② 센터가 같아야 한다(passCenter===classCenter)
  //          ③ 유효 기준일은 policy.passValidBasis 가 정한다(class_date 기본 / booking_date)
  // v2.83: 1:1 수업은 «담당이 이 수업 선생님인 1:1 멤버십»만 후보 — 화면·예약·수락·대기 승격이 전부 여기를 지난다.
  //   담당 때문에 빠진 권을 알고 싶으면 eligiblePassesRaw(막힌 이유 문구용).
  function eligiblePasses(c, mid, onDate, withTid) {
    return eligiblePassesRaw(c, mid, onDate).filter((p) => lessonGate(c, p, withTid) === "ok");
  }
  // spent=true 면 «횟수를 다 쓴 것»만 — 막힌 이유를 «멤버십 없음»이 아니라 «남은 횟수를 모두»로 말하기 위한 것(예약 자격이 아니다)
  function eligiblePassesRaw(c, mid, onDate, spent) {
    // v2.59: «수업일 기준»이면 그 수업 날짜에 살아 있는 멤버십만 후보 — 만료 임박 권은 자연히 빠지고 다음 권이 기본이 된다
    const ref = validRefDate(onDate);
    // v2.67 🔴: «수업의 센터 = 고른 멤버십의 센터». v2.61 의 2중 방어가 «수업 만들기»
    // 경로에만 들어가 있어, 회원 셀프 예약에서는 다른 센터 멤버십이 후보로 떠 그대로 차감됐다.
    // ⛔이 필터를 빼지 마라. 센터 미기재 옛 멤버십은 passCenter() 폴백으로 운영 센터에 들어오므로 기존 예약엔 영향이 없다.
    const cc = classCenter(c);
    // v2.72: 공유 멤버십의 동반자(companions)도 그 수업권을 후보로 받는다 — 차감은 수업권(구매자 귀속)에서, 실사용자는 booking.memberId/usedBy 로 남는다.
    const mine = passesOf(mid).concat(sharedPassesFor(mid)).filter((p) => (spent ? passState(p, ref) === "exhausted" : passUsableOn(p, ref)) && passCenter(p) === cc);
    const byProduct = byExpiry(mine.filter((p) => (c.eligibleProductIds || []).includes(p.productId)));
    const byKind = byExpiry(mine.filter((p) => p.kind === c.kind && !byProduct.includes(p)));
    const listed = (c.memberIds || []).includes(mid);
    if (c.eligibility === "list") return listed ? byProduct.concat(byKind) : [];
    if (c.eligibility === "pass") return byProduct;
    // both(혼합): 지정 회원이거나 자격 수업권 보유
    return listed ? byProduct.concat(byKind) : byProduct;
  }
  const eligiblePass = (c, mid, onDate) => eligiblePasses(c, mid, onDate)[0] || null;
  // ── v2.72 공유 멤버십(실서비스 «그룹멤버십») 보조 ──
  // 수업권은 구매자(pass.memberId) 1명에게 귀속. companions[] 는 «자기 앱에서 이 수업권으로 예약할 수 있는 사람».
  // [SERVER] 구성원 목록은 실서비스 공유 멤버십이 진실(개발자 질문 Q11) — 못 받으면 구매자가 동반자를 등록하는 화면 1개 추가.
  const sharedPassesFor = (mid) => DB.passes.filter((p) => p.shared && (p.companions || []).includes(mid));
  const passOwnerOf = (p) => (p ? p.memberId : null);
  const isCompanionUse = (p, mid) => !!p && p.memberId !== mid && (p.companions || []).includes(mid);
  // 좌석 이름 — 실사용자 이름 + (구매자와 다르면) «○○님 멤버십» 병기. 선생님 화면·수강 확인·정산 라인이 모두 이것을 쓴다.
  const seatOwnerTag = (b) => { const p = b && b.passId && pass(b.passId); return p && p.memberId !== b.memberId ? memberName(p.memberId) : null; };
  const seatLabel = (b) => { const o = seatOwnerTag(b); return `${memberName(b.memberId)}${o ? ` (${o}님 멤버십)` : ""}`; };
  const seatNameHtml = (b) => { const o = seatOwnerTag(b); return `${esc(memberName(b.memberId))}${o ? ` <span class="muted small">· ${esc(o)}님 공유 멤버십</span>` : ""}`; };
  const passDisplayName = (p, mid) => `${p.name}${isCompanionUse(p, mid || DB.me.member) ? ` (${memberName(p.memberId)}님 공유 멤버십)` : ""}`;

  // ── v2.25 선생님 시간 겹침(경고 후 강행 허용) ──
  // 같은 선생님의 [시작, 시작+수업시간) 구간이 겹치는 다른 회차. 차단하지 않고 확인 모달만 띄운다.
  const slotEndAt = (s) => new Date(slotAt(s).getTime() + ((cls(s.classId) || {}).duration || DEFAULT_DURATION_MIN) * MS_MIN);
  // v3.00: «시작했다»(isPast)와 «끝났다»(isOver)를 나눈다 — 예약·취소는 시작하면 막고, «보고 필요»는 끝난 뒤에만 말한다.
  const isOver = (s) => slotEndAt(s) <= NOW;
  const inClass = (s) => s.status === "scheduled" && slotAt(s) <= NOW && !isOver(s);
  const endT = (s) => t12(addMin(s.time, (cls(s.classId) || {}).duration || DEFAULT_DURATION_MIN));
  // v2.33: 구간 계산과 «유효 회차» 필터를 한 벌로 모았다. 겹침을 보는 곳(선생님·회원)이 늘어도
  // 판정 규칙은 여기 하나뿐 — 같은 필터를 두 벌 두면 한쪽만 고쳐지는 사고가 난다.
  const spanOf = (date, time, duration) => { const st = new Date(`${date}T${time}:00+09:00`); return [st, new Date(st.getTime() + (duration || DEFAULT_DURATION_MIN) * MS_MIN)]; };
  const spanHits = (s, st, en) => slotAt(s) < en && slotEndAt(s) > st;
  // 시:분 문자열 연산 — 표시용 종료 시각은 타임존을 타지 않게 문자열로 계산한다
  const addMin = (t, m) => { const [h, mi] = t.split(":").map(Number); const x = h * 60 + mi + (m || 0); return `${String(Math.floor(x / 60) % 24).padStart(2, "0")}:${String(x % 60).padStart(2, "0")}`; };
  // v2.67: addMin 의 %24 는 «며칠 뒤»를 통째로 버린다 — 25시간 수업은 종료가 시작보다
  // 빨라 보이기까지 했다. 기존 addMin 은 그대로 두고(호출처 다수) 넘김 일수를 함께 돌려주는 짝을 새로 만든다.
  const addMinX = (t, m) => { const [h, mi] = String(t || "0:0").split(":").map(Number); const x = h * 60 + mi + (m || 0);
    return { t: `${String(Math.floor(x / 60) % 24).padStart(2, "0")}:${String(x % 60).padStart(2, "0")}`, d: Math.floor(x / MIN_PER_DAY) }; };
  const nextDayTag = (d) => (d === 1 ? " (다음날)" : d > 1 ? ` (${d}일 뒤)` : "");
  // 시작–종료 구간 텍스트. 자정을 넘으면 «며칠 뒤»인지 반드시 말한다.
  const spanLabel = (time, dur) => { const e = addMinX(time, dur || DEFAULT_DURATION_MIN); return t12span(time, e.t) + nextDayTag(e.d); };
  // v2.67: addMin 은 %24 라 «01:00»만 돌려준다 — 날짜가 바뀐다는 사실이 라벨에서 사라진다.
  const endsNextDay = (time, dur) => { const [h, mi] = String(time || "0:0").split(":").map(Number); return h * 60 + mi + (dur || DEFAULT_DURATION_MIN) > MIN_PER_DAY; };
  const slotSpanLabel = (s) => spanLabel(s.time, (cls(s.classId) || {}).duration || DEFAULT_DURATION_MIN);
  // 그 선생님의 그 날 «유효 회차» — 취소 회차·폐강 수업 제외, 시간 오름차순
  // ═══════════════════════════════════════════════════════════════════════════════
  // [구역 04] 시간 겹침·예약 자격 관문
  //   🔴자정 넘김 3일 창. bookGuard 가 예약 자격의 단일 관문이다.
  // ═══════════════════════════════════════════════════════════════════════════════
  function teacherDaySlots(teacherId, date) {
    return DB.slots.filter((s) => {
      if (s.status === "canceled" || s.date !== date) return false;
      const c = cls(s.classId);
      return !!c && c.status !== "closed" && slotTeacher(s) === teacherId;
    }).sort((a, b) => a.time.localeCompare(b.time));
  }
  // v2.67 🔴자정 넘김: 23:30 시작 50분 수업은 «다음날 00:20»에 끝난다. 후보를 그 날짜 한 칸으로
  // 좁히면 전날에서 넘어온 회차·다음날로 넘어가는 회차를 통째로 놓쳐 겹침이 «조용히» 안 잡혔다.
  // ⛔후보 창을 date 하루로 되돌리지 마라. 판정 규칙은 spanHits(절대시각) 한 벌 그대로다 — 창만 넓힌다.
  const teacherSpanSlots = (teacherId, date) =>
    [addDays(date, -1), date, addDays(date, 1)].flatMap((d) => teacherDaySlots(teacherId, d));
  // [SERVER] 선생님 시간 겹침 판정. 프론트 계산은 표시용 — 서버 권위. 회차 생성/수정 API 에서 재판정, 강행은 override:true 를 명시적으로 받아 감사 기록.
  // 🧮[순수] overlapSlots — 그 선생님의 시간이 겹치는 회차들
  //   입력  teacherId · date · time(HH:mm) · duration(분) · excludeIds=자기 자신 제외용
  //   출력  slot[] (시작 순). 빈 배열이면 겹침 없음
  //   불변식 🔴후보 창은 «전날·당일·다음날» 3일(teacherSpanSlots) — 자정 넘김 때문이다.
  //          판정 자체는 spanHits(절대시각 비교) 한 벌이다. ⛔창을 하루로 좁히지 마라.
  function overlapSlots(teacherId, date, time, duration, excludeIds) {
    const [st, en] = spanOf(date, time, duration);
    const skip = excludeIds || [];
    return teacherSpanSlots(teacherId, date).filter((s) => !skip.includes(s.id) && spanHits(s, st, en))
      .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  }
  // v2.33: 회원 본인 일정 겹침. 좌석을 실제로 점유한 상태만 본다 — waitlisted는 좌석 미확보라 제외.
  const SEAT_HELD = ["booked", "confirm_wait"];
  // [SERVER] 회원 본인 일정 겹침 판정. 프론트 계산은 표시용 — 서버 권위. 예약 API 에서 재판정(경고 응답).
  // 🧮[순수] memberBusyAt — 그 회원이 이미 자리를 잡고 있는 예약들(본인 겹침 경고용)
  //   입력  memberId · date · time · duration · excludeBookingIds
  //   출력  booking[] (시작 순). 자리를 점유하는 상태만 센다(SEAT_HELD = booked·confirm_wait)
  //   불변식 overlapSlots 와 같은 3일 창·같은 spanHits 를 쓴다(선생님/회원 판정을 갈라 두지 않는다).
  function memberBusyAt(memberId, date, time, duration, excludeBookingIds) {
    const [st, en] = spanOf(date, time, duration);
    const skip = excludeBookingIds || [];
    const win = [addDays(date, -1), date, addDays(date, 1)]; // v2.67: 자정 넘김 — 선생님 쪽과 같은 창
    return DB.bookings.filter((b) => {
      if (b.memberId !== memberId || !SEAT_HELD.includes(b.status) || skip.includes(b.id)) return false;
      const s = slot(b.slotId);
      if (!s || s.status === "canceled" || !win.includes(s.date)) return false;
      const c = cls(s.classId);
      return !!c && c.status !== "closed" && spanHits(s, st, en);
    }).sort((x, y) => { const a = slot(x.slotId), b = slot(y.slotId);
      return ((a && a.date + a.time) || "").localeCompare((b && b.date + b.time) || ""); });
  
  }
  // v2.67: «그 날짜 화면»에 놓여야 하는 회차 = 그 날 시작한 것 + 전날에서 자정을 넘어 이어지는 것.
  // 이어지는 회차는 s.date !== date 로 구분된다(화면은 «전날에서 이어짐» 배지를 단다).
  const prevDay = (d) => addDays(d, -1);
  // 절대시각으로 판정한다 — 24시간을 넘는 수업도 정확히 잡힌다(%24 되감기 없음).
  const carriesInto = (s, date) => { if (!s || s.date >= date) return false;
    const day0 = new Date(`${date}T00:00:00+09:00`);
    return slotEndAt(s) > day0 && slotAt(s) < new Date(day0.getTime() + MS_DAY); };
  // 정렬 키 = 그 날 00:00 기준 분(전날에서 이어지면 음수) — 이어지는 회차가 목록 맨 위에 온다.
  const dayMin = (s, date) => { const [h, mi] = String(s.time || "0:0").split(":").map(Number);
    return h * 60 + mi - (s.date === date ? 0 : MIN_PER_DAY); };
  const dayList = (list, date) => list.filter((s) => s.date === date || carriesInto(s, date))
    .slice().sort((a, b) => dayMin(a, date) - dayMin(b, date));
  const CARRY_BADGE = `<span class="badge b-gray">전날에서 이어짐</span>`;
  const carryBadge = (s, date) => (s.date !== date ? CARRY_BADGE : "");
  const slotOverlaps = (s) => { const c = cls(s.classId); return c ? overlapSlots(slotTeacher(s), s.date, s.time, c.duration, [s.id]) : []; };
  const OV_BADGE = `<span class="badge b-danger">시간 겹침</span>`; // 배지 문법 SSOT — 신규 문구 만들지 않는다
  const overlapBadge = (s) => (slotOverlaps(s).length ? OV_BADGE : "");
  // v2.33: 회원 «내 예약»·홈에도 같은 배지. 판정 기준만 «회원 본인 일정»으로 바뀐다.
  const mOverlapBadge = (b) => {
    const s = b && slot(b.slotId); const c = s && cls(s.classId);
    if (!c || s.status === "canceled" || !SEAT_HELD.includes(b.status)) return "";
    return memberBusyAt(b.memberId, s.date, s.time, c.duration, [b.id]).length ? OV_BADGE : "";
  };
  // ── v2.31 — 겹침을 «해야 할 일»에 올리되 «의도한 겹침»은 내린다 ──
  // 강행 허용·«시간 겹침» 배지·경고 모달은 그대로 유지한다. 무시는 «해야 할 일» 노출에만 적용된다.
  // 저장 위치 = 회차 데이터(s.ovOk = 상대 회차 id 배열). 양쪽에 기록해 어느 쪽에서 봐도 같은 판정이 나온다.
  const ovIgnored = (a, b) => (a.ovOk || []).includes(b.id) || (b.ovOk || []).includes(a.id);
  const slotOverlapsOpen = (s) => slotOverlaps(s).filter((o) => !ovIgnored(s, o));
  // v2.67: 대강으로 내가 진행하는 회차의 겹침이 «내» 겹침 목록에 안 떴다(센터 화면엔 떴다).
  // ⛔cls().teacherId(수업 담당)로 되돌리지 마라. 기준은 slotTeacher(실제 진행자) 하나다(회차 담당과 같은 규칙).
  // v2.99: 센터 할 일은 «우리 센터 회차»에서 시작한 겹침만. 상대 회차는 다른 센터여도 센다(선생님 몸은 하나 — overlapSlots 그대로).
  const ovScope = (role) => DB.slots.filter((s) => s.status === "scheduled" && !isPast(s)
    && (role === "t" ? slotTeacher(s) === DB.me.teacher : slotCenter(s) === DB.center.id));
  // 목록·무시 단위 = «겹침 쌍». 같은 쌍이 두 번 나오지 않게 id 정렬 키로 접는다.
  function ovPairs(role, all) {
    const seen = new Set(), out = [];
    ovScope(role).forEach((s) => (all ? slotOverlaps(s) : slotOverlapsOpen(s)).forEach((o) => {
      const k = [s.id, o.id].sort().join("|");
      if (seen.has(k)) return;
      seen.add(k);
      // 카드 안 두 회차는 «이른 시각 먼저» — 키(정렬 안정용)는 id, 표시는 일시 순
      const [a, b] = (s.date + s.time) <= (o.date + o.time) ? [s, o] : [o, s];
      out.push({ key: k, a, b, ignored: ovIgnored(s, o) });
    }));
    return out.sort((x, y) => (x.a.date + x.a.time).localeCompare(y.a.date + y.a.time));
  }
  // 겹침 확인 모달 — [취소] / [그래도 진행]. 진행을 누르면 보류해 둔 동작을 그대로 실행한다.
  let overlapPending = null; let overlapBack = null; // 겹침 창에서 취소하면 돌아갈 창
  // v2.33: 한 동작에서 «선생님 겹침»과 «회원 본인 겹침»이 동시에 걸려도 모달은 하나 — 사유만 함께 적는다.
  // opts.anon = 회원이 보는 화면. 다른 회원 이름·수업명을 적지 않고 시간 구간만 적는다(프라이버시).
  function overlapAsk(hits, onProceed, opts) {
    const o = opts || {}, mh = o.mHits || [], anon = !!o.anon;
    overlapPending = onProceed; overlapBack = o.back || null;
    const tl = hits.map((s) => {
      const c = cls(s.classId);
      if (anon) return `선생님은 <b>${slotSpanLabel(s)}</b>에 이미 수업이 있어요.`;
      if (otherCtr(s)) return `이미 <b>${slotSpanLabel(s)}</b>에 <b>${OTHER_CTR}</b>이 있어요.`;
      const who = attendeeNames(s.id);
      return `이미 <b>${t12(s.time)}</b>에 <b>${who.length ? `${who.join(", ")} 회원` : "예약자 없는"}</b> 수업(${tCtrTxt(classCenter(c))}${ttl(c.title)} · ${c.duration}분)이 있어요.`;
    });
    const ml = mh.map((b) => {
      const s = slot(b.slotId), c = cls(s.classId);
      if (otherCtr(s)) return `${esc(memberName(b.memberId))} 회원은 <b>${slotSpanLabel(s)}</b>에 이미 <b>${OTHER_CTR}</b> 예약이 있어요.`;
      return `${anon ? "회원님은" : `${esc(memberName(b.memberId))} 회원은`} <b>${slotSpanLabel(s)}</b>에 이미 <b>${tCtrTxt(classCenter(c))}${ttl(c.title)}</b> 예약이 있어요.`;
    });
    const sum = [hits.length ? `선생님 수업 ${hits.length}건` : "", mh.length ? `회원님 예약 ${mh.length}건` : ""].filter(Boolean).join(" · ");
    modal(`<h3>${hits.length && !mh.length ? "선생님 시간이 겹쳐요" : "이 시간에 겹치는 일정이 있어요"}</h3>
      ${mh.length ? `<p class="muted small">${sum}</p>` : ""}
      <p>${tl.concat(ml).join("<br>")}<br>${o.askText || "그래도 진행할까요?"}</p>
      ${hits.length ? `<p class="muted small mt8">진행하면 두 수업 모두 선생님·센터 화면에 시간 겹침으로 표시돼요.</p>` : ""}
      <div class="btn-row"><button class="btn ghost" onclick="App.overlapCancel()">취소</button>
      <button class="btn primary" onclick="App.overlapGo()">${o.goLabel || "그래도 진행"}</button></div>`);
  }

  // ── v2.25 일정 변경 제안 = 1:1(개인) 수업 전용 ──
  // 그룹수업은 진입점을 숨기는 데 그치지 않고 상태 로직에서도 거부한다 — 못 오는 회원은 취소/거절 플로우로.
  const isPrivateClass = (c) => !!c && (c.kind === "private" || c.capacity === 1);
  const CHANGE_GROUP_MSG = "그룹수업은 시간 제안을 보낼 수 없어요. 못 오는 회원은 예약 취소(회원) 또는 센터 취소로 처리해 주세요.";
  // v2.59: opts = { date: 수업일(YYYY-MM-DD) · role: "m"(회원, 기본)|"t"(선생님)|"c"(센터) }
  // 같은 거절이라도 «누가 읽느냐»에 따라 다음 행동이 다르다 — 회원은 센터 문의, 선생님·센터는 지정 회원 추가.
  const PASS_NONE_MSG = "이 수업에 쓸 수 있는 멤버십이 없어요. (만료·소진 멤버십은 쓸 수 없어요)";
  const LIST_ONLY_MSG_M = "지정 회원만 예약할 수 있는 수업이에요. 센터에 문의해 주세요.";
  const LIST_ONLY_MSG_T = "지정 회원만 예약할 수 있는 수업이에요. 수업 관리에서 지정 회원에 추가한 뒤 예약해 주세요.";
  // [SERVER] 🔴예약 자격 단일 관문. 프론트 계산은 표시용 — 서버 권위. POST /bookings 트랜잭션 안에서 재실행: slot FOR UPDATE → 정원 → guard → INSERT, (slot_id,member_id) 활성 부분 UNIQUE.
  // 🧮[순수] bookGuard — 🔴예약 자격의 단일 관문 (여기를 통과 못 하면 어떤 경로로도 예약되지 않는다)
  //   입력  c=수업 · mid=회원id · opts{date, role:'m'|'t'|'c', passKey, ...}
  //   출력  {ok:true, pass, over} | {ok:false, msg}  — msg 는 그대로 화면에 띄우는 완성 문장
  //   불변식 ① 폐강·타센터·담당 공석·지정회원 아님·자격 멤버십 없음을 모두 여기서 막는다
  //          ② 예약·대기 승격·일정 요청 수락·제안 수락이 **전부 이 함수 하나**를 탄다 — 분기를 복제하지 마라
  function bookGuard(c, mid, opts) {
    const o = opts || {};
    if (c.status === "closed") return { ok: false, msg: "그만한 수업이에요." };
    // v2.67 🔴: 소속하지 않은 센터의 수업을 직접 URL 로 열어 예약까지 됐고, 그렇게 만든 예약은
    // «내 예약»에 나타나지도 않았다. 판정은 화면이 아니라 여기(코어) 한 곳에서 한다.
    if (o.role !== "t" && o.role !== "c" && !myCenterClass(c))
      return { ok: false, msg: `${esc(centerNameOf(classCenter(c)))} 수업이에요. 회원님이 등록한 센터의 수업만 예약할 수 있어요.` };
    // v2.65: 담당 선생님이 퇴사한 수업은 예약을 받지 않는다 — 센터가 담당을 정하면 바로 다시 열린다.
    // v2.99 o.teacherId = 담당이 바뀌어 요청을 이어받은 새 담당이 답하는 경우(그 선생님이 이 센터에 재직 중이어야 한다)
    if (o.teacherId ? !tActiveById(o.teacherId, classCenter(c)) : !clsTeacherActive(c)) return { ok: false, msg: "이 수업은 담당 선생님이 정해질 때까지 예약을 받지 않아요. 센터에 문의해 주세요." };
    if (c.eligibility === "list" && !(c.memberIds || []).includes(mid))
      return { ok: false, msg: o.role === "t" || o.role === "c" ? LIST_ONLY_MSG_T : LIST_ONLY_MSG_M };
    // v2.61: 회원이 «어느 멤버십으로» 들어오는지 이미 골랐으면 그 권을 쓴다 — 자동 선택이 조용히 덮어쓰지 않게.
    // 고른 권이 이 수업 자격에 안 맞으면 다른 권으로 몰래 대체하지 않고 그 사실을 말한다.
    if (o.passId) {
      const chosen = pass(o.passId);
      if (!chosen || (chosen.memberId !== mid && !isCompanionUse(chosen, mid))) return { ok: false, msg: "고른 멤버십을 찾을 수 없어요. 목록에서 다시 골라 주세요." };
      if (!eligiblePasses(c, mid, o.date, o.teacherId).some((x) => x.id === chosen.id)) {
        if (eligiblePassesRaw(c, mid, o.date, true).some((x) => x.id === chosen.id)) return { ok: false, spent: true, msg: fullMsg(mid, o.role) };
        if (eligiblePassesRaw(c, mid, o.date).some((x) => x.id === chosen.id))
          return { ok: false, gate: lessonGate(c, chosen, o.teacherId), msg: lessonGateMsg(c, [chosen], mid, o.role) };
        if (passCenter(chosen) === classCenter(c) && passUsable(chosen) && !passUsableOn(chosen, validRefDate(o.date)))
          return { ok: false, lapsed: true, msg: lapsedMsg(chosen, o.date) };
        return { ok: false, msg: `${esc(chosen.name)}${joP(chosen.name, "으로")}는 이 수업을 들을 수 없어요. 다른 멤버십을 골라 주세요.` };
      }
      if (passFree(chosen) <= 0) return { ok: false, full: true, msg: fullMsg(mid, o.role) };
      return { ok: true, pass: chosen };
    }
    const fits = eligiblePasses(c, mid, o.date, o.teacherId);
    const p = fits.find((x) => passFree(x) > 0);
    if (!p && fits.length) return { ok: false, full: true, msg: fullMsg(mid, o.role) };
    if (!p) {
      // v2.83: 자격은 되는데 담당 때문에 막힌 경우를 먼저 말한다(«멤버십 없음»으로 뭉개지 않게)
      const blocked = eligiblePassesRaw(c, mid, o.date);
      if (blocked.length) return { ok: false, gate: blocked.some((x) => lessonGate(c, x) === "none") ? "none" : "other", msg: lessonGateMsg(c, blocked, mid, o.role) };
      // v2.59: «수업일 기준»에서만 생기는 거절 — 오늘은 쓸 수 있는데 그 수업 날짜엔 만료된 경우를 따로 말한다
      if (passBasis() === "class_date" && o.date && o.date > DB.TODAY && eligiblePasses(c, mid, DB.TODAY).length)
        return { ok: false, lapsed: true, msg: `${dlabel(o.date)} 수업 전에 멤버십 유효기간이 끝나요. 이 센터는 수업 날짜를 기준으로 멤버십을 확인해서 만료 뒤 날짜는 예약할 수 없어요. 멤버십을 연장하거나 새로 구매하면 예약할 수 있어요.` };
      if (eligiblePassesRaw(c, mid, o.date, true).length) return { ok: false, spent: true, msg: fullMsg(mid, o.role) };
      return { ok: false, msg: PASS_NONE_MSG };
    }
    return { ok: true, pass: p };
  }
  const lapsedMsg = (p, d) => `${esc(p.name)}${joP(p.name, "은")} ${dTie(p.expiresAt)}까지 쓸 수 있어요. ${dlabel(d)}은 그 뒤라 고를 수 없어요.`;
  // v2.99: 이미 잡힌 예약의 «시간만» 옮길 때 — 새 예약이 아니라 횟수는 다시 보지 않는다. 멤버십 기간만 본다. 막히면 이유 문장, 괜찮으면 null
  function moveBlock(b, date) {
    const p = b && b.passId && pass(b.passId);
    if (!p || passBasis() !== "class_date" || !p.expiresAt || date <= p.expiresAt) return null;
    return lapsedMsg(p, date);
  }
  // v2.77 (센터): «회원 지정»이 한 카드 안에서 두 뜻(바로 예약 / 신청 자격)이던 것 — 자격 세 칸은 결과 말로, 칸마다 설명 한 줄
  function eligLabel(c) {
    if (c.eligibility === "list") return `내가 고른 회원만 (${(c.memberIds || []).length}명)`;
    if (c.eligibility === "both") return `멤버십 회원 + 고른 회원 ${(c.memberIds || []).length}명`;
    return "멤버십 있는 회원 누구나";
  }
  const ELIG_OPTS = [
    ["pass", "멤버십 있는 회원 누구나", "아래 상품의 멤버십이 있는 회원이 신청해요"],
    ["list", "내가 고른 회원만", "고른 회원만 신청할 수 있어요 · 신청하면 그 회원 멤버십에서 차감돼요"],
    ["both", "멤버십 회원 + 내가 고른 회원", "멤버십이 있는 회원 누구나, 그리고 따로 고른 회원도 신청해요"],
  ];
  const eligSegHtml = (id, cur, onclick) => `<div class="seg seg-col" id="${id}" role="radiogroup" aria-label="예약 가능 회원">${ELIG_OPTS.map(([v, t, d]) =>
    `<button type="button" role="radio" aria-checked="${cur === v}" class="${cur === v ? "on" : ""}" data-v="${v}" onclick="${onclick}"><b>${t}</b><span class="sg-d">${d}</span></button>`).join("")}</div>`;

  // ── v2.25 예약 화면 «사용 수업권 (변경)» — 기본=만료 임박 순 자동, 회원이 직접 다른 권으로 교체 ──
  // key: "s:<slotId>"(회차 예약) | "c:<classId>"(일정 요청). 선택은 화면 이탈 시 초기화 → 다시 기본값.
  let bookPass = {}, bookPassAt = ""; // bookPassAt = 고른 화면 주소 — 담당 선생님 화면에 다녀와도 고른 멤버십이 남게
  const passCtxClass = (key) => (key.slice(0, 2) === "s:" ? cls((slot(key.slice(2)) || {}).classId) : cls(key.slice(2)));
  const passCtxDate = (key) => (key.slice(0, 2) === "s:" ? (slot(key.slice(2)) || {}).date || null : null); // v2.59: 회차 예약은 그 회차 날짜가 유효 기준일
  function chosenPass(key, list) {
    const pid = bookPass[key] || (mPassSel && list.some((p) => p.id === mPassSel) ? mPassSel : null); // v2.76: 입구에서 고른 멤버십이 기본
    return (pid && list.find((p) => p.id === pid)) || list.find((p) => passFree(p) > 0) || list[0] || null; // v2.99: 새로 예약할 횟수가 남은 것부터
  }
  const passLine = (p) => `${passNoLimit(p) ? "횟수 제한 없음" : `잔여 ${p.remaining}회`} · ${p.expiresAt ? `${dTie(p.expiresAt)}까지` : "기간 제한 없음"}`;
  // v2.29: 상품명이 수업 범위를 배반할 수 있어(«필라테스 그룹 10회»로 크로스핏 예약)
  // 이 수업권으로 실제 들을 수 있는 범위를 한 줄로 적는다. 기존 상품명은 바꾸지 않는다 — 회원이 구매 시점에 본 이름이라서.
  function passScopeLabel(p) {
    const open = DB.classes.filter((c) => c.status !== "closed");
    const kindOf = (c) => (c.kind === "private" ? "개인수업 1:1" : "그룹수업");
    const okc = open.filter((c) => (c.eligibleProductIds || []).includes(p.productId));
    if (!okc.length) return "지정된 수업 없음";
    // v2.71: «그룹수업 전체»처럼 묶어 말하면 실제 지정 수업과 어긋난다 — 항상 수업 이름을 그대로 나열한다.
    void kindOf;
    return okc.map((c) => c.title).join(" · ");
  }
  // 예약 전 화면: 자동 선택된 수업권 + «변경». 예약 뒤에는 실제 차감될 수업권을 고정 표기(분쟁 방지).
  function passPickRow(key, sel, count) {
    // v2.83: 입구에서 고른 1:1 멤버십이 담당 때문에 이 수업에 못 쓰이면, 조용히 다른 권으로 바꾸지 않고 그 사실을 먼저 말한다
    const gc = passCtxClass(key), gp = mPassSel ? pass(mPassSel) : null;
    const gNote = gc && gp && gp.id !== sel.id && lessonGate(gc, gp) !== "ok"
      ? `<div class="banner warn asg-gnote">${icb("info")}<span>고른 ${esc(gp.name)}${joP(gp.name, "은")} ${lessonGate(gc, gp) === "none" ? "<b>담당 선생님 배정 중</b>이라" : `담당이 <b>${esc(tName(assigneeOf(gp)))} 선생님</b>이라`} 이 수업엔 못 써요. 아래 멤버십으로 예약돼요.</span></div>` : "";
    return `${gNote}<div class="pass-pick">
      <div class="pp-head"><span class="muted">사용 멤버십</span>
        <button class="btn sm ghost pass-chg" onclick="App.passPick('${key}')">변경</button></div>
      <b class="pp-name">${esc(passDisplayName(sel))}</b>
      <div class="muted small">${passLine(sel)} · 회당 ${won(sel.unitPrice)}</div>
      ${isCompanionUse(sel, DB.me.member) ? `<div class="muted small mt4">공유 멤버십이에요. 결석(노쇼)·늦은 취소 차감은 ${esc(memberName(sel.memberId))}님의 이 멤버십에서 깎여요.</div>` : ""}
      ${(() => { // v2.76: 멤버십 규칙 설명 2줄 → «쓸 수 있는 멤버십 N장 ⓘ» 안으로(누르면 펼침)
        const c = passCtxClass(key), d = passCtxDate(key);
        const excl = passBasis() === "class_date" && c && d ? eligiblePasses(c, DB.me.member).length - eligiblePasses(c, DB.me.member, d).length : 0;
        const lines = [count > 1 ? `기본은 <b>만료가 임박한 것</b>부터 써요.` : "", excl > 0 ? `수업 날짜(${dlabel(d)})에 이미 만료되는 멤버십 ${excl}장은 빠졌어요. 이 센터는 <b>수업일 기준</b>으로 유효기간을 봐요.` : ""].filter(Boolean);
        return lines.length ? `<button type="button" class="pp-info mt4" aria-expanded="false" onclick="App.toggleNext(this)">쓸 수 있는 멤버십 ${count}장 ⓘ</button>
          <div class="muted small mt4" hidden>${lines.join("<br>")}</div>` : `<div class="muted small mt4">쓸 수 있는 멤버십 ${count}장</div>`; })()}</div>`;
  }

  // ── 원장·확정 트랜잭션 ──
  // ══ v2.30: 저장은 enum 코드, 표시는 라벨 맵 ══
  // 원장 사유·확인 수단을 한글 표시 문자열로 저장하면 문구 정비 한 번이 곧 데이터 마이그레이션이 된다
  // (실제로 확인 수단 한글 문구를 그대로 비교하는 코드가 로직 분기였다). 저장=코드, 화면=라벨로 분리한다.
  const LEDGER_REASON = {
    purchase: "구매",
    attend: "수강 확인",
    late_cancel_forfeit: "늦은 취소 (취소 기한 지남)",
    noshow_forfeit_auto: "결석(노쇼) 처리 · 차감",
    noshow_forfeit_reject: "결석(노쇼) 처리 · 이의 받아들이지 않음",
    noshow_forfeit_center: "결석(노쇼) 처리 · 센터 판정",
    dispute_restore: "이의 받아들임 · 복원",
    auto_cancel_restore: "차감 취소 · 1회 돌려줌",
    // v2.65 (코드값 목록은 docs/02_data.md)
    refund: "환불 · 남은 횟수 반납",
    admin_adjust: "센터 수기 조정",
    count_add: "횟수 추가", count_used_up: "남은 횟수 다 씀", terminate: "중도 해지", // v2.84 멤버십 상태 변화
  };
  const CONFIRM_METHOD = { app: "앱 확인", qr: "QR 확인", auto: "자동 확인", attendance_check: "출석 체크", center_override: "이의 받아들이지 않음" };
  const ledgerLabel = (l) => LEDGER_REASON[l.reason] || l.reason || "";
  const methodLabel = (m) => CONFIRM_METHOD[m] || m || "";
  const isAuto = (m) => m === "auto";

  // ══ v2.30: 잔여 횟수 = 원장 합의 캐시 — 단일 기입 함수 ══
  // 캐시(p.remaining)와 원장 행을 손으로 병기하던 6개 지점을 여기 하나로 모았다.
  // 이 함수 밖에서 remaining을 직접 건드리는 코드는 없어야 한다 (검증: 전 pass remaining === Σledger).
  // [SERVER] 🔴잔여 회차 단일 기입. 프론트 계산은 표시용 — 서버 권위. pass_ledger 는 INSERT-only, 잔여는 트리거 캐시. 차감 tx 는 pass FOR UPDATE + remaining+delta>=0 CHECK.
  // ═══════════════════════════════════════════════════════════════════════════════
  // [구역 05] 원장·정산 금액 계산
  //   🧮순수: calcSettleBase·smallSkip·settleImpact. 🔴단가는 passSettleBase.
  // ═══════════════════════════════════════════════════════════════════════════════
  // v2.77 회원: 수업 때문에 생긴 줄엔 예약·회차를 같이 남긴다 — 이용 내역에서 그 수업으로 바로 간다
  function applyLedger(p, delta, reason, detail, link) {
    if (!p) return { ok: false, msg: "연결된 멤버십이 없어요. 센터에서 멤버십 연결 후 처리할 수 있어요." };
    if (passNoLimit(p)) { DB.ledger.push(Object.assign({ passId: p.id, delta: 0, reason, detail, at: stampOf() }, link && link.slotId ? { slotId: link.slotId, bookingId: link.bookingId || null } : {})); return { ok: true }; }
    if (delta < 0 && p.remaining + delta < 0) return { ok: false, short: true, msg: "잔여 횟수가 0회라 차감할 수 없어요. 센터에서 멤버십 연장·추가 결제 후 처리하는 예외 절차로 넘어가요." };
    p.remaining += delta;
    DB.ledger.push(Object.assign({ passId: p.id, delta, reason, detail, at: stampOf() }, link && link.slotId ? { slotId: link.slotId, bookingId: link.bookingId || null } : {}));
    return { ok: true };
  }

  // ══════════ v2.65 정산 기준 단가 · 조정 라인 · 감사 로그 ══════════

  // ── 감사 로그 (append-only). 조정을 «생략»했을 때도 반드시 여기엔 남는다 ──
  function audit(kind, summary, detail) {
    const a = { id: nid("au"), kind, summary, detail: detail || {}, at: stampOf(), by: ccRole() === "c" ? "center" : "teacher" };
    (DB.audits = DB.audits || []).push(a);
    return a;
  }
  const auditsOf = (passId) => (DB.audits || []).filter((a) => a.detail && a.detail.passId === passId).slice().reverse();

  // ── ⭐ 정산 기준 회당 단가 ──
  // 판매 시점에 한 번 계산해 pass에 박는다. 정산 라인은 이 값을 «곱하기만» 한다.
  //   부가세 포함 센터(기본) = unitPrice 그대로 — 결제수단이 정산에 전혀 영향을 주지 않는다
  //   부가세 제외 센터       = 카드·현금영수증 발행분만 /1.1 한 가중평균
  // ⛔«대표 결제수단 1개»로 전체를 판정하지 마라 — 51:49면 49%가 틀리고 절벽처럼 갈린다.
  const PAY_VATABLE = (pm) => pm.method === "card" || pm.cashReceipt === true;
  // [SERVER] 정산 기준 회당 단가 산출(부가세·결제수단). 프론트 계산은 표시용 — 서버 권위. 결제수단·현금영수증 여부는 PG 응답에서만 받는다.
  // 🧮[순수] calcSettleBase — 정산 기준 «회당 단가»를 결제 구성에서 산출
  //   입력  p{unitPrice,total,purchasePrice,payments} · payments(생략 시 p.payments) · vatMode('included'|'excluded')
  //   출력  {base:회당단가(원, 버림), mode, parts:결제수단별 공급가 | null}
  //   불변식 ① included = p.unitPrice 그대로 ② excluded = 카드·현금영수증 발행분만 VAT_DIVISOR 로 나눈 가중평균
  //          ③ 🔴정산 라인 단가는 passSettleBase(스냅샷 우선). ⛔환불 계산에 쓰지 마라 — 환불은 p.unitPrice
  function calcSettleBase(p, payments, vatMode) {
    const mode = vatMode || DB.policy.vatMode || "included";
    const total = p.total || 1;
    if (mode === "included") return { base: p.unitPrice, mode, parts: null };
    const pays = (payments || p.payments || []).slice();
    if (!pays.length) return { base: Math.floor((p.purchasePrice || p.unitPrice * total) / VAT_DIVISOR / total), mode, parts: null };
    const parts = pays.map((pm) => ({ ...pm, basis: PAY_VATABLE(pm) ? Math.floor(pm.amount / VAT_DIVISOR) : pm.amount }));
    return { base: Math.floor(parts.reduce((a, x) => a + x.basis, 0) / total), mode, parts };
  }
  // 저장된 스냅샷 우선 — 센터가 나중에 부가세 설정을 바꿔도 «이미 판 권»의 기준은 흔들리지 않는다(스냅샷 원칙).
  // [SERVER] 정산 단가 스냅샷. 프론트 계산은 표시용 — 서버 권위. settle_base 는 판매 tx 에서 NOT NULL 로 박고 조정 tx 외 UPDATE 금지.
  // v3.06: 파는 곳은 기존 서비스 — 새 멤버십을 보낼 때 실구매가·결제수단을 같이 받아 이 값을 한 번 박는다. 폴백은 옛 데이터·시드용 안전망일 뿐이다.
  const passSettleBase = (p) => (p && p.settleBase != null ? p.settleBase : calcSettleBase(p).base);
  const paySum = (pays) => (pays || []).reduce((a, x) => a + (Number(x.amount) || 0), 0);
  const PAY_METHOD = { card: "카드", cash: "현금/계좌이체" };
  const vatExcluded = () => (DB.policy.vatMode || "included") === "excluded";

  // ── ⭐ 조정 라인 ──
  // 샐리로 «이미 보낸» 라인은 원본을 영구히 건드리지 않는다. 차액만 «변경일이 속한 달»에 한 줄 얹는다.
  // 🔴잠금 경계 = sline.pushed (월마감 신설 폐기, 샐리 trainer_settlement.approved 가 확정 권한).
  const isAdjust = (l) => l.type === "adjustment";
  const isLesson = (l) => !isAdjust(l);
  const ADJ_REASON = {
    cash_receipt_issued: "현금영수증 발행",
    payment_method_fixed: "결제수단 정정",
    payment_voided: "결제 부분취소",
    teacher_reassigned: "담당 선생님 변경 (귀속)",
    sub_teacher: "대강 (귀속)",
    manual: "센터 수기 조정",
  };
  // 귀속 변경(사람이 바뀌는 조정)은 금액이 작아도 절대 생략하지 않는다.
  const ADJ_NO_SKIP = ["teacher_reassigned", "sub_teacher"];
  // [SERVER] 정산 조정 라인 생성. 프론트 계산은 표시용 — 서버 권위. sline INSERT 는 서버 전용, type='adjustment' 는 orig_line_id 또는 승인자 기록 CHECK.
  function makeAdjust(teacherId, amount, reason, orig, extra) {
    const today = DB.TODAY;
    const l = Object.assign({
      id: nid("sl"), type: "adjustment", teacherId, amount,
      lessonDate: today, lessonTime: "", classTitle: "정산 조정",
      origLineId: orig ? orig.id : null, origYm: orig ? (slineDate(orig) || "").slice(0, 7) : null,
      origAmount: orig ? orig.unitPrice : null,
      reason, member: orig ? orig.member : "", memberId: orig ? orig.memberId : null,
      passId: orig ? orig.passId : null, passName: orig ? orig.passName : "",
      desc: orig ? orig.desc : "", unitPrice: amount, status: "eligible", pushed: false, pushId: null,
    }, extra || {});
    DB.slines.push(l);
    return l;
  }
  // 소액 생략 — 확정 «비대칭»: 깎는 건 임계값 미만이면 생략 / 주는 건 금액 무관 항상 반영.
  // ⚠️판정 단위는 pass 1건 «합계»다 — 단, v2.67부터 «선생님별 합계»로 한 단계 내렸다.
  //   «회차별로 쪼개지 마라»가 뜻이지 «여러 선생님을 한 덩어리로 묶어라»가 아니다.
  //   한 덩어리로 묶으면 t1 +10,000 / t2 −10,000 이 서로 상쇄돼 합계 0 → 두 사람 모두 조정이 사라졌다.
  //   ⛔다시 «pass 합계 스칼라»로 되돌리지 마라. 회차 단위로 더 쪼개는 것도 금지(위와 같은 이유).
  // [SERVER] 소액 조정 생략 판정(비대칭·선생님별 합계). 프론트 계산은 표시용 — 서버 권위. 임계값은 센터 설정 테이블에서만 읽고 변경 자체를 감사 대상으로.
  // 🧮[순수] smallSkip — 이 조정액을 «소액이라 생략»할 것인가
  //   입력  totalDelta=«pass × 선생님» 합계 차액(원) · reason=ADJ_REASON 키
  //   출력  true=조정 라인을 만들지 않음 / false=만듦
  //   불변식 ① 판정 단위는 🔴«pass × 선생님» 합계다 — ⛔pass 합계 스칼라로 합치면 ±가 상쇄돼 두 사람 다 누락
  //          ② ADJ_NO_SKIP(귀속 변경)은 금액과 무관하게 항상 남긴다 ③ asymmetric=깎는 것만 생략
  function smallSkip(totalDelta, reason) {
    if (ADJ_NO_SKIP.includes(reason)) return false;
    const mode = DB.policy.smallAdjMode || "asymmetric";
    const th = DB.policy.smallAdjThreshold || 0;
    if (mode === "none" || !th) return false;
    if (Math.abs(totalDelta) >= th) return false;
    if (mode === "symmetric") return true;
    return totalDelta < 0; // asymmetric: 깎는 것만 생략
  }

  // pass 1건의 settleBase 변경이 정산에 미치는 영향 — «저장 전 미리보기»와 «실제 반영»이 같은 함수를 쓴다.
  //   미전송(eligible/held) 라인 = 그 자리에서 재계산 / 전송 완료 라인 = 원본 불변 + 조정 라인
  // [SERVER] 단가 변경 영향 미리보기. 프론트 계산은 표시용 — 서버 권위. 미리보기 응답에 계산 해시를 실어 실행 요청과 대조(불일치 409).
  // 🧮[순수] settleImpact — 단가를 newBase 로 바꾸면 정산이 어떻게 되는가(미리보기·실행 공용)
  //   입력  p=pass · newBase=새 회당 단가
  //   출력  {lines, live(미전송), locked(전송완료), delta(조정 총액), byT{선생님별 차액}}
  //   불변식 🔴잠금 경계는 sline.pushed 하나다. 전송된 라인은 원본 불변 + 조정 라인으로만 정정한다.
  function settleImpact(p, newBase) {
    const lines = DB.slines.filter((l) => l.passId === p.id && isLesson(l) && l.status !== "removed");
    const live = lines.filter((l) => !l.pushed);
    const locked = lines.filter((l) => l.pushed);
    const delta = locked.reduce((a, l) => a + (newBase - l.unitPrice), 0);
    const byT = {};
    locked.forEach((l) => { byT[l.teacherId] = (byT[l.teacherId] || 0) + (newBase - l.unitPrice); });
    return { lines, live, locked, delta, byT };
  }
  // 실제 반영. reason 은 ADJ_REASON 키. 반환값을 그대로 토스트 문구에 쓴다.
  // [SERVER] 정산 기준 단가 변경 + 조정 라인 생성. 프론트 계산은 표시용 — 서버 권위. POST /passes/:id/settle-base — pass·대상 sline FOR UPDATE, 사유 enum·센터 role 필수.
  function applySettleBase(p, newBase, reason, memo) {
    const im = settleImpact(p, newBase);
    const oldBase = passSettleBase(p);
    p.settleBase = newBase;
    im.live.forEach((l) => { l.unitPrice = newBase; l.settleBase = newBase; });
    const ignore = (DB.policy.adjustPolicy || "adjust") === "ignore";
    // v2.67: 생략은 «선생님별 합계»로 판정한다. 한 사람이 생략돼도 다른 사람은 그대로 반영된다.
    const skipByT = {};
    Object.keys(im.byT).forEach((tid) => { skipByT[tid] = ignore || smallSkip(im.byT[tid], reason); });
    const skipped = ignore || Object.keys(im.byT).every((tid) => skipByT[tid]);
    let made = 0;
    im.locked.forEach((l) => {
      const d = newBase - l.unitPrice;
      if (!d || skipByT[l.teacherId]) return;
      makeAdjust(l.teacherId, d, reason, l, { memo: memo || "" });
      made++;
    });
    audit("settle_base", `${esc(p.name)} 정산 기준 단가 ${won(oldBase)} → ${won(newBase)}`, {
      passId: p.id, reason, oldBase, newBase, recalced: im.live.length, locked: im.locked.length,
      delta: im.delta, byT: im.byT, adjustMade: made,
      // v2.67: «왜 이 사람만 생략됐나»를 설명할 수 있게 선생님별 판정을 그대로 남긴다.
      skippedBy: Object.keys(skipByT).filter((tid) => skipByT[tid]),
      skipReason: skipped ? (ignore ? "센터 설정이 차액 무시" : `소액 생략 (임계값 ${won(DB.policy.smallAdjThreshold || 0)})`) : null,
    });
    return { ...im, made, skipped, ignore, oldBase, newBase };
  }

  // ══════════ v2.65 일시정지 ══════════
  // 🔴동작 규칙 4가지.
  //   ① 정지 중 예약 차단 = passState(p)==="frozen" → passUsable false. ⛔여기 말고 다른 데서 또 막지 마라.
  //   ② 만료일 연장 = 「해제일 − 시작일」 실제 경과 일수만큼 expiresAt 을 뒤로 민다. 기간 없는 권(null)은 안 민다.
  //      연장 근거는 «예정 종료일(planTo)»이 아니라 «실제 해제일»이다 — 조기 해제하면 그만큼만 연장된다.
  //   ③ 정산 영향 0 — 회차가 움직이지 않으므로 원장·정산 라인을 한 줄도 만들지 않는다(freezeAssertNoSettle로 보증).
  //   ④ v3.06: 최소 일수·연 한도·정지 받기 화면은 기존 서비스 몫 — 여기서는 정해져서 온 정지에 반응만 한다(다시 막지 않는다).
  // ═══════════════════════════════════════════════════════════════════════════════
  // [구역 06] 일시정지(멤버십 홀딩)
  //   정지는 잔여·원장·정산에 손대지 않는다(freezeAssertNoSettle 가 지킨다).
  // ═══════════════════════════════════════════════════════════════════════════════
  const freezes = (p) => p.freezes || (p.freezes = []);
  const openFreeze = (p) => freezes(p).find((f) => !f.endedAt) || null;
  const isFrozen = (p) => p.status === "frozen";
  // 그 해에 이미 쓴 정지 일수 — 끝난 건 실제 사용분, 진행 중인 건 «오늘까지» 경과분으로 센다.
  function freezeUsedDays(p, year) {
    const y = year || DB.TODAY.slice(0, 4);
    return freezes(p).filter((f) => (f.from || "").slice(0, 4) === y)
      .reduce((a, f) => a + (f.endedAt ? f.extendedDays : daysBetween(f.from, DB.TODAY)), 0);
  }
  // [SERVER] 일시정지 시작. 프론트 계산은 표시용 — 서버 권위. 정지 이력은 append-only.
  function freezeStart(p, planTo, reason, memo) {
    if (isFrozen(p)) return { ok: false, msg: "이미 정지 중인 멤버십이에요." };
    if (passState(p) === "expired") return { ok: false, msg: "이미 기간이 끝난 멤버십은 정지할 수 없어요." };
    const want = daysBetween(DB.TODAY, planTo);
    if (!(want >= 1)) return { ok: false, msg: "정지가 끝나는 날은 오늘보다 뒤여야 해요." };
    const before = settleSnapshot(p);
    p.status = "frozen";
    freezes(p).push({ id: nid("fz"), from: DB.TODAY, planTo, days: want, reason, memo: memo || "",
      at: stampOf(), by: "center", endedAt: null, extendedDays: 0 });
    audit("freeze_start", `${esc(p.name)} 일시정지 시작 (${DB.TODAY} ~ ${planTo}, ${want}일)`, { passId: p.id, reason, days: want });
    freezeAssertNoSettle(p, before, "freeze_start");
    return { ok: true, days: want };
  }
  // [SERVER] 정지 해제 + 만료일 연장(실제 경과일). 프론트 계산은 표시용 — 서버 권위. 연장 일수는 서버가 started_at~ended_at 으로 계산.
  // 📐[규칙] freezeEnd — 정지 해제 + 만료일 연장 (부수효과 있음: pass·audit 갱신)
  //   연장 규칙  실제 경과일 used = daysBetween(정지시작일, 해제일) 만큼 expiresAt 을 뒤로 민다.
  //              기간 없는 권(expiresAt === null)은 만료가 없으므로 밀 것도 없다.
  //   불변식 🔴정지는 잔여·원장·정산 라인을 **하나도** 건드리지 않는다 — freezeAssertNoSettle 이 즉시 콘솔에 터뜨린다.
  function freezeEnd(p, onDate) {
    const f = openFreeze(p);
    if (!isFrozen(p) || !f) return { ok: false, msg: "정지 중인 멤버십이 아니에요." };
    const end = onDate || DB.TODAY;
    const used = Math.max(0, daysBetween(f.from, end));
    const before = settleSnapshot(p);
    const oldExp = p.expiresAt;
    f.endedAt = end; f.extendedDays = used;
    // ⭐ 만료일 연장 — 기간 없는 권(expiresAt === null)은 만료가 없으므로 밀 것도 없다.
    if (p.expiresAt) p.expiresAt = addDays(p.expiresAt, used);
    p.status = "active";
    audit("freeze_end", `${esc(p.name)} 일시정지 해제 (${used}일 정지)${oldExp ? ` · 만료일 ${oldExp} → ${p.expiresAt}` : " · 기간 제한 없는 권이라 만료일 변동 없음"}`,
      { passId: p.id, days: used, oldExpiresAt: oldExp, newExpiresAt: p.expiresAt });
    freezeAssertNoSettle(p, before, "freeze_end");
    return { ok: true, days: used, oldExpiresAt: oldExp, newExpiresAt: p.expiresAt };
  }
  // ══ v2.99 정지 기간에 잡혀 있던 예약 — 기본은 취소. v3.06: 고르는 자리는 센터 할 일 «일시정지로 취소한 예약»(#/c/review/freeze), keep 을 미리 받으면 그것만 유지 ══
  const freezeBkList = (p, to) => futureBookingsOfPass(p).filter((b) => b.status === "booked" && slot(b.slotId).date <= to);
  function freezeBks(p, to, keep) {
    const list = freezeBkList(p, to), keeps = list.filter((b) => (keep || []).includes(b.id));
    const waits = futureBookingsOfPass(p).filter((b) => b.status === "waitlisted" && slot(b.slotId).date <= to);
    const out = releaseBks(list.filter((b) => !keeps.includes(b)), { by: "center", reason: "freeze", quiet: true });
    releaseBks(waits, { by: "center", reason: "freeze" });
    const f = openFreeze(p); if (f) { f.canceled = out.map((b) => b.id); f.kept = keeps.map((b) => b.id); }
    const line = (b) => { const s = slot(b.slotId); return `${dlabel(s.date)} ${t12(s.time)} ${ttl(clsTitle(s.classId))}`; };
    companionTell(p, "freeze", "함께 쓰는 멤버십이 일시정지됐어요", (mid) => { const k = out.filter((b) => b.memberId === mid), g = keeps.filter((b) => b.memberId === mid);
      return `${esc(memberName(p.memberId))}님의 <b>${esc(p.name)}</b>${joP(p.name, "이")} ${dTie(to)}까지 멈춰요.${k.length ? ` 내 예약 ${k.length}건은 취소됐어요(횟수 그대로): ${k.map(line).join(", ")}.` : ""}${g.length ? ` ${g.map(line).join(", ")} 수업은 그대로 해요.` : ""}`; });
    [...new Set([...out, ...keeps].map((b) => slotTeacher(slot(b.slotId))))].forEach((tid) => {
      const mineO = out.filter((b) => slotTeacher(slot(b.slotId)) === tid), mineK = keeps.filter((b) => slotTeacher(slot(b.slotId)) === tid);
      tAlertPush(tid, "pass_frozen", `${esc(memberName(p.memberId))} 회원 멤버십이 일시정지됐어요`,
        [mineO.length ? `취소된 수업 ${mineO.length}건: ${mineO.map(line).join(", ")}` : "", mineK.length ? `그대로 하는 수업 ${mineK.length}건: ${mineK.map(line).join(", ")}` : ""].filter(Boolean).join(" · "));
    });
    return { out, keeps, waits, txt: `${out.length ? ` 정지 기간 예약 ${out.length}건은 취소됐어요(횟수 그대로): ${out.map(line).join(", ")}.` : ""}${keeps.length ? ` 예약 ${keeps.length}건은 그대로 진행해요: ${keeps.map(line).join(", ")}.` : ""}${waits.length ? ` 대기 ${waits.length}건은 빠졌어요.` : ""}` };
  }
  const bkFrozenKeep = (b) => { const p = b.status === "booked" && pass(b.passId); const f = p && isFrozen(p) && openFreeze(p); return !!(f && (f.kept || []).includes(b.id)); };
  // 취소된 예약을 그 자리에 다시 앉힌다 — 자리·담당·자격·겹침을 새 예약과 같은 관문(bookGuard)으로 본다. 해지 취소·정지 중 유지가 같이 쓴다.
  function bkRevive(p, b) {
    const s = slot(b.slotId), c = s && cls(s.classId);
    if (!c || b.status !== "canceled" || isPast(s)) return false;
    const swept = s.status === "canceled" && s.adhoc && !s.cancelReason; // 예약이 없어져 저절로 정리된 1:1 회차
    if (c.status === "closed" || (s.status !== "scheduled" && !swept)) return false;
    const st = p.status; if (isFrozen(p)) p.status = "active"; // 정지 중 «그대로 진행»은 정지만 빼고 나머지 조건을 본다
    let g; try { g = bookGuard(c, b.memberId, { date: s.date, passId: p.id, role: "c" }); } finally { p.status = st; }
    if (!g.ok || seatHeld(s.id) >= c.capacity || DB.bookings.some((x) => x.slotId === s.id && x.memberId === b.memberId && x.id !== b.id && ACTIVE.includes(x.status))) return false;
    if (swept && overlapSlots(slotTeacher(s), s.date, s.time, c.duration, [s.id]).length) return false;
    if (swept) s.status = "scheduled";
    b.status = "booked"; delete b.cancelBy; delete b.cancelReason;
    return true;
  }
  // ⭐ «정산 영향 0»을 코드로 보증한다. 정지가 원장·정산 라인을 건드리면 콘솔에 즉시 터진다.
  const settleSnapshot = (p) => ({
    remaining: p.remaining,
    ledger: DB.ledger.filter((x) => x.passId === p.id).length,
    lines: DB.slines.filter((l) => l.passId === p.id).length,
  });
  function freezeAssertNoSettle(p, before, where) {
    const now = settleSnapshot(p);
    const bad = ["remaining", "ledger", "lines"].filter((k) => now[k] !== before[k]);
    if (bad.length) console.error(`[v2.65 freeze] 일시정지가 정산을 건드렸다 (${where}) — ${bad.join(",")}`, before, now);
    return !bad.length;
  }
  // v3.06 센터 할 일 — 정지로 취소했지만 아직 센터가 보지 않은 앞으로의 예약. 정지가 풀리면 저절로 빠진다.
  const cFreezeBks = () => { const out = [];
    DB.passes.forEach((p) => { const f = isFrozen(p) && passCenter(p) === DB.center.id && openFreeze(p); if (!f) return;
      (f.canceled || []).filter((id) => !(f.seen || []).includes(id)).forEach((id) => { const b = DB.bookings.find((x) => x.id === id), s = b && slot(b.slotId);
        if (b && b.status === "canceled" && b.cancelReason === "freeze" && s && !isPast(s)) out.push({ p, f, b, s }); }); });
    return out.sort((x, y) => slotAt(x.s) - slotAt(y.s)); };
  const FREEZE_REASON = { health: "부상·건강", travel: "출장·여행", pregnancy: "임신·출산", relocation: "이사 준비", other: "기타" };

  // ══════════ v2.65 대강 · 담당 교체 코어 ══════════
  // 💡 둘은 `slot.teacherId` 필드 «하나»를 공유한다. 따로 하면 같은 마이그레이션을 두 번, 정산 귀속을 두 번 고친다.
  const SUB_REASON = { sick: "병가", personal: "개인 사정", training: "교육·연수", other: "기타", assign: "담당 변경" }; // v2.83 assign = 1:1 담당이 바뀌며 넘긴 예약
  const SUB_ASK_T = (s) => ({ one: "회원이 좋다고 하면 내가 맡는 수업이 있어요", many: (n) => `회원이 좋다고 하면 내가 맡는 수업 ${n}개`, go: "#/t/schedule", cid: slotCenter(s) });
  const TCH_REASON = { resign: "퇴사", handover: "인수인계", center: "센터 요청", other: "기타" };

  // 대강 지정 — 범위는 «이 회차만» 고정이다. «앞으로 전부»는 대강이 아니라 담당 교체(별도 경로)다.
  // 금액 기준은 수업 설정값 그대로 — 사람만 바뀌고 금액은 안 바뀐다.
  // ═══════════════════════════════════════════════════════════════════════════════
  // [구역 07] 대강·담당 선생님 교체
  //   회차 override(slot.teacherId)가 진행자. 과거 회차엔 전임자를 박아 둔다.
  // ═══════════════════════════════════════════════════════════════════════════════
  function subAssign(s, newTid, reason, memo) {
    const c = cls(s.classId);
    if (!c) return { ok: false, msg: "수업을 찾을 수 없어요." };
    if (newTid === c.teacherId) return { ok: false, msg: "이미 이 수업의 담당 선생님이에요." };
    const prev = slotTeacher(s), ran = isPast(s), asg = reason === "assign", nn = esc(tName(newTid));
    const who = seatBk(s.id).map((b) => `${esc(memberName(b.memberId))}님`).slice(0, 3).join(", ");
    tTell(newTid, "sub_in", `${sLine(s)}${who ? ` · ${who}` : ""}${asg ? "" : ` · 원래 담당 ${esc(tName(c.teacherId))} 선생님`}`, { one: ran ? "내가 한 수업으로 바로잡았어요" : asg ? "담당 회원 수업이 넘어왔어요" : "대강 수업을 맡았어요", many: (n) => asg ? `넘어온 수업 ${n}개` : `대강 수업 ${n}개를 맡았어요`, go: `#/t/slot/${s.id}`, goMany: "#/t/schedule", cid: classCenter(c) });
    if (prev !== newTid) tTell(prev, "sub_out", `${sLine(s)} → ${nn} 선생님`, { one: ran ? `${nn} 선생님이 한 수업으로 바로잡았어요` : `${nn} 선생님이 대신 하는 수업이 있어요`, many: (n) => `다른 선생님이 대신 하는 수업 ${n}개`, go: "#/t/schedule", cid: classCenter(c) });
    s.teacherId = newTid; s.subReason = reason; s.subMemo = memo || ""; s.subAt = stampOf(); s.subFrom = c.teacherId;
    // 사후 입력(정산 라인 생성 후 대강 지정)
    //   미전송: 라인 teacherId 교체 / 전송 완료: 원본 불변 + 조정 라인 2줄(전임 −N / 대강 +N)
    //   🔴귀속 변경은 소액 생략 «제외»다 — 금액이 아니라 사람 문제라 작아도 반드시 두 줄 다 만든다.
    const { moved, adj } = slotSettleTo(s, newTid, "sub_teacher", "대강");
    audit("sub_assign", `${dlabel(s.date)} ${t12(s.time)} ${ttl(c.title)} 대강 지정 (${(teacher(prev) || {}).name || ""} → ${(teacher(newTid) || {}).name || ""})`,
      { slotId: s.id, classId: c.id, from: prev, to: newTid, reason, movedLines: moved, adjustMade: adj });
    return { ok: true, moved, adj };
  }
  // v2.99: 이 회차의 정산을 «실제로 진행한 선생님» 몫으로 맞춘다 — 대강 지정·바꾸기·해제가 모두 같은 계산.
  //   안 보낸 줄 = 이름만 바꿈 / 샐리로 보낸 줄 = 원본 그대로 두고 지금까지의 조정까지 더해 모자란 만큼만 조정 줄을 얹는다(해제하면 합계 0원으로 돌아온다)
  function slotSettleTo(s, tid, reason, word) {
    let moved = 0, adj = 0;
    DB.slines.filter((l) => l.slotId === s.id && isLesson(l) && l.status !== "removed").forEach((l) => {
      const prev = DB.slines.filter((x) => isAdjust(x) && x.origLineId === l.id && ADJ_NO_SKIP.includes(x.reason) && x.status !== "removed");
      if (!l.pushed && !prev.length) { if (l.teacherId !== tid) { l.teacherId = tid; moved++; } return; }
      const net = {}; net[l.teacherId] = l.unitPrice; net[tid] = net[tid] || 0;
      prev.forEach((x) => { net[x.teacherId] = (net[x.teacherId] || 0) + x.amount; });
      Object.keys(net).forEach((t) => { const d = (t === tid ? l.unitPrice : 0) - net[t];
        if (d) { makeAdjust(t, d, reason, l, { memo: d < 0 ? `${word} 귀속 이동 → ${(teacher(tid) || {}).name || ""}` : `${word} 귀속 (원 라인 ${(teacher(l.teacherId) || {}).name || ""})` }); adj++; } });
    });
    DB.reports.filter((r) => r.slotId === s.id && r.noshow && r.teacherId && !r.rewardPushed).forEach((r) => { r.teacherId = tid; }); // 결석 보상도 진행한 사람 몫
    return { moved, adj };
  }
  function subClear(s) {
    const c = cls(s.classId);
    const prev = slotTeacher(s);
    delete s.teacherId; delete s.subReason; delete s.subMemo; delete s.subAt; delete s.subFrom;
    const back = slotTeacher(s);
    tTell(prev, "sub_undo", `${sLine(s)} · ${esc(tName(back))} 선생님이 그대로 해요`, { one: "맡은 대강이 취소됐어요", many: (n) => `맡은 대강 ${n}개가 취소됐어요`, go: "#/t/schedule", cid: slotCenter(s) });
    tTell(back, "sub_back", sLine(s), { one: "대강이 취소돼 다시 내가 하는 수업이에요", many: (n) => `다시 내가 하는 수업 ${n}개`, go: `#/t/slot/${s.id}`, cid: slotCenter(s) });
    if (!isPast(s)) seatBk(s.id).forEach((b) => alertPush(b.memberId, "sub_teacher", `${esc(tName(back))} 선생님이 그대로 수업해요`, `${sLine(s)}${joP(sLine(s), "은")} 대강 없이 <b>${esc(tName(back))} 선생님</b>이 해요.`, { slotId: s.id }));
    const { moved, adj } = slotSettleTo(s, back, "sub_teacher", "대강 해제");
    audit("sub_clear", `${dlabel(s.date)} ${t12(s.time)} ${(c || {}).title || ""} 대강 해제 (${(teacher(prev) || {}).name || ""} → ${(teacher(back) || {}).name || ""})`,
      { slotId: s.id, from: prev, to: back, movedLines: moved, adjustMade: adj });
    return { ok: true, moved, adj };
  }

  // ── ⭐ 담당 교체 — 교체일 D 기준으로 과거를 «못 박고» 넘긴다 ──
  //   ① D 이전 모든 회차에 slot.teacherId = 전임자 를 박는다  ← 과거 고정 (소급 방지)
  //   ② class.teacherId = 신임
  //   ③ D 이후 회차는 slot.teacherId = null 유지 → 신임 상속
  // ⛔②만 하고 ①을 빠뜨리면 회원 앱의 3월 수업 기록이 새 선생님으로 바뀐다. 이게 이 기능의 유일한 진짜 난점이다.
  const clsSlots = (cid) => DB.slots.filter((s) => s.classId === cid);
  function tchImpact(c, fromDate, newTid, cutNow) {
    const all = clsSlots(c.id).filter((s) => s.status !== "canceled");
    // v2.84 cutNow(즉시 퇴사): 오늘 이미 시작한 회차도 «지난 회차» — 그 수업·정산은 원래 선생님 몫으로 못 박는다
    // v2.99: «오늘부터» 바꿀 때도 같다 — 오늘 이미 시작한 수업은 원래 선생님이 했다
    const before = (s) => s.date < fromDate || ((cutNow || fromDate === DB.TODAY) && s.date === fromDate && isPast(s));
    const past = all.filter(before);
    const future = all.filter((s) => !before(s));
    // 신임 강사 일정 겹침 — 교체 전 미래 회차 전건 사전 검사
    // v2.99: 과거 날짜로 잡은 «사후 교체»라도 끝난 수업은 겹침·취소·동의 대상이 아니다 — 정산 주인만 바뀐다
    const ahead = future.filter((s) => !isPast(s));
    const clash = ahead.map((s) => ({ s, hits: overlapSlots(newTid, s.date, s.time, c.duration, [s.id]) })).filter((x) => x.hits.length);
    const bks = ahead.reduce((a, s) => a.concat(DB.bookings.filter((b) => b.slotId === s.id && ["booked", "waitlisted"].includes(b.status))), []);
    const members = [...new Set(bks.map((b) => b.memberId))];
    const pend = negoPendingOfClass(c.id).filter((n) => n.kind !== "teacher_change");
    const pendGroup = pend.filter((n) => !isPrivateCls(c));
    const pend11 = pend.filter((n) => isPrivateCls(c));
    const reports = DB.reports.filter((r) => r.slotId && slot(r.slotId) && slotOf(r.slotId).classId === c.id
      && !["resolved", "confirmed", "auto", "noshow_final", "noshow_no_deduct"].includes(r.status));
    const newT = teacher(newTid) || {};
    return { all, past, future, clash, bks, members, pend, pendGroup, pend11, reports,
      asgs: tchAsgs(c, c.teacherId), authNeeded: !classAuth(newT).ok, private: isPrivateCls(c) };
  }
  // v2.99: 이 1:1 수업을 넘기면 담당도 함께 넘어갈 멤버십 — 옛 담당이 맡고 있고, 이 센터에 그 멤버십을 쓸 다른 1:1 수업이 옛 담당에게 없는 것
  const clsTakes = (c, p) => passCenter(p) === classCenter(c) && ((c.eligibleProductIds || []).includes(p.productId) || (c.eligibility !== "pass" && (c.memberIds || []).includes(p.memberId)))
    && (c.eligibility !== "list" || (c.memberIds || []).includes(p.memberId));
  function tchAsgs(c, tid) {
    if (!isPrivateCls(c)) return [];
    const others = DB.classes.filter((x) => x.id !== c.id && x.status !== "closed" && isPrivateCls(x) && x.teacherId === tid && classCenter(x) === classCenter(c));
    return (DB.assigns || []).filter((a) => a.teacherId === tid && !a.to).map((a) => pass(a.passId))
      .filter((p) => p && passOpenSt(passState(p)) && clsTakes(c, p) && !others.some((x) => clsTakes(x, p)));
  }
  const tchChange = (c, newTid, fromDate, reason, memo, opts) => reqMove(() => tchChange0(c, newTid, fromDate, reason, memo, opts));
  function tchChange0(c, newTid, fromDate, reason, memo, opts) {
    const o = opts || {};
    const prevTid = c.teacherId;
    if (newTid === prevTid) return { ok: false, msg: "이미 이 수업의 담당 선생님이에요." };
    const im = tchImpact(c, fromDate, newTid, o.cutNow), orphan = !clsTeacherActive(c);
    // ① 과거 고정 — 이미 override(대강)가 박힌 회차는 그대로 둔다(그 회차의 진실은 대강 선생님이다)
    let pinned = 0;
    im.past.forEach((s) => { if (!s.teacherId) { s.teacherId = prevTid; s.pinnedBy = "teacher_change"; pinned++; } });
    // ② 담당 교체
    c.teacherId = newTid;
    c.teacherHistory = (c.teacherHistory || []).concat([{ from: prevTid, to: newTid, fromDate, reason, memo: memo || "", at: stampOf() }]);
    // ③ D 이후 회차는 override 없음 = 신임 상속. 단 교체일 이후에 «전임자로 박힌» 잔재는 풀어 준다.
    im.future.forEach((s) => { if (s.pinnedBy === "teacher_change" && s.teacherId === prevTid) { delete s.teacherId; delete s.pinnedBy; } });
    // 미전송 정산 라인의 귀속 — 교체일 이후 회차분만 신임으로. 전송 완료분은 조정 라인 2줄
    let moved = 0, adj = 0;
    im.future.forEach((sl) => {
      DB.slines.filter((l) => l.slotId === sl.id && isLesson(l) && l.status !== "removed").forEach((l) => {
        if (l.teacherId === newTid) return;
        if (!l.pushed) { l.teacherId = newTid; moved++; return; }
        makeAdjust(l.teacherId, -l.unitPrice, "teacher_reassigned", l, { memo: `담당 교체로 귀속 이동 → ${(teacher(newTid) || {}).name || ""}` });
        makeAdjust(newTid, l.unitPrice, "teacher_reassigned", l, { memo: `담당 교체 후 진행분 귀속 (전임 ${(teacher(l.teacherId) || {}).name || ""})` });
        adj += 2;
      });
    });
    // 겹치는 회차 처리 — 건너뛰기(취소) / 그대로 두기(경고만 남김)
    let skipped = 0;
    if (o.clashMode === "skip") im.clash.forEach(({ s }) => {
      s.status = "canceled"; s.cancelReason = "teacher_change_overlap";
      releaseBks(DB.bookings.filter((b) => b.slotId === s.id), { by: "center", reason: "center_cancel", noPromote: true, quiet: true })
        .forEach((b) => alertPush(b.memberId, "center_cancel", "수업이 취소됐어요", `<b>${dlabel(s.date)} ${t12(s.time)} ${ttl(c.title)}</b>${joP(c.title, "은")} 담당 선생님이 바뀌면서 취소됐어요. 차감은 없어요.`, { slotId: s.id }));
      skipped++;
    });
    { const off = skipped ? ` · 시간이 겹친 ${skipped}개는 취소` : "", when = fromDate <= DB.TODAY ? "오늘부터" : `${dTie(fromDate)}부터`;
      tTell(newTid, "cls_new", `<b>${ttl(c.title)}</b> · ${when} · 전 담당 ${esc(tName(prevTid))} 선생님${off}`, { one: `${ttl(c.title)} 수업을 맡았어요`, many: (n) => `새로 맡은 수업 ${n}개`, go: "#/t/schedule", cid: classCenter(c) });
      if (reason !== "resign") tTell(prevTid, "cls_out", `<b>${ttl(c.title)}</b> · ${when} ${esc(tName(newTid))} 선생님이 해요${off}`, { one: `${ttl(c.title)} 담당이 바뀌었어요`, many: (n) => `담당이 바뀐 수업 ${n}개`, go: "#/t/schedule", cid: classCenter(c) }); }
    // 대기 중 일정 협상 — v2.99: 회원이 보낸 요청은 거절하지 않고 새 담당에게 넘긴다(arrTo 가 계산, reqMove 가 알림).
    //   1:1 은 회원이 새 담당에 동의하거나 담당이 정해질 때까지 보관. 옛 선생님이 보낸 1:1 제안은 그 사람 시간이라 닫는다.
    let negoMoved = 0, negoClosed = 0;
    im.pend.forEach((n) => {
      if (im.private && n.initiator === "teacher") { negoCloseSys((x) => x.id === n.id, "teacher_gone"); negoClosed++; }
      else { if (!im.private) n.teacherId = newTid; negoMoved++; }
    });
    // 미처리 보고 — 라이브 파생이라 교체 시점에 전임자로 박아 고정. 전임자가 퇴사했으면 센터가 맡는다.
    const prevLeft = !tActiveById(prevTid, classCenter(c));
    im.reports.forEach((r) => { if (!r.teacherId) r.teacherId = prevLeft ? null : prevTid; if (prevLeft) r.toCenter = true; });
    // teacherScope 고아 키 정리 — 전임자가 이 센터에 남은 수업이 없을 때만 지운다
    tchScopeGc(prevTid, classCenter(c));
    // 개설 권한 — 신임이 없으면 같이 부여할지 물어서 여기로 온다
    if (o.grantAuth && im.authNeeded) {
      const t = teacher(newTid);
      const CA = DB.policy.classAuth.memberIds || (DB.policy.classAuth.memberIds = []);
      if (t && !CA.includes(t.memberId)) CA.push(t.memberId);
    }
    // 회원 통지·동의 — 그룹 통보(DB.alerts) / 1:1 동의(negos kind:teacher_change)
    let notified = 0, asked = 0;
    im.members.forEach((mid) => {
      if (im.private) {
        chgAsk({ id: nid("tc"), initiator: "center", kind: "teacher_change", subKind: "class",
          classId: c.id, slotId: null, memberId: mid, teacherId: newTid, fromTeacherId: prevTid,
          date: fromDate, time: "23:59", reason, memo: memo || "", at: stampOf(), status: "pending" });
        asked++;
      } else {
        alertPush(mid, "teacher_change", "수업 담당 선생님이 바뀌었어요",
          `<b>${ttl(c.title)}</b>의 담당 선생님이 ${dTie(fromDate)}부터 <b>${esc((teacher(newTid) || {}).name || "")} 선생님</b>으로 바뀌어요. (기존 ${esc((teacher(prevTid) || {}).name || "")} 선생님)`,
          { classId: c.id, teacherId: newTid });
        notified++;
      }
    });
    // v2.99: 앞으로 잡힌 예약이 없는 담당 회원은 물을 예약이 없으니 바로 새 담당으로(알림). 예약이 있는 회원은 «좋아요»를 누르면 함께 넘어간다(tchMemberAccept).
    let asgMoved = 0;
    if (!o.noAsg) im.asgs.filter((p) => !im.members.includes(p.memberId)).forEach((p) => { if (assignSet(p, newTid, { byName: `${centerNameOf(classCenter(c))} 사장님`, note: "수업 담당 변경" }).ok) asgMoved++; });
    audit("teacher_change", `${ttl(c.title)} 담당 교체 (${(teacher(prevTid) || {}).name || ""} → ${(teacher(newTid) || {}).name || ""}, ${fromDate}부터)`,
      { classId: c.id, from: prevTid, to: newTid, fromDate, reason, memo, pinned, movedLines: moved, adjustMade: adj,
        skippedSlots: skipped, negoMoved, negoClosed, asgMoved, notified, asked });
    // v3.05: 담당이 없는 동안은 자리가 나도 대기를 올리지 않았다. 담당이 정해졌으니 새 담당이 맡는 회차부터 올린다
    const ahead = new Set(im.future), filled = orphan && !im.private ? fillSeats(c, aheadOf(c).filter((s) => ahead.has(s))) : null;
    return { ok: true, filled, pinned, moved, adj, skipped, negoMoved, negoClosed, asgMoved, notified, asked, im };
  }
  // 정리 — 퇴사·교체로 그 센터에 담당 수업이 하나도 없어진 선생님의 정책 키를 지운다.
  //   v2.99: 이 설정엔 센터 축이 없다 — 다른 센터에 아직 재직 중이면 지우지 않는다(남은 센터에서 쓰던 설정이 사라지지 않게).
  const authGc = (tid) => { const mid = (teacher(tid) || {}).memberId, CA = DB.policy.classAuth.memberIds || [], i = CA.indexOf(mid); if (i >= 0 && !tActiveAny(tid)) CA.splice(i, 1); };
  const tActiveAny = (tid) => { const mid = (teacher(tid) || {}).memberId; return !!mid && DB.affils.some((a) => a.memberId === mid && a.role === "teacher" && a.status === "active"); };
  function tchScopeGc(tid, cid) {
    if (!tid) return false;
    const T = DB.policy.teacherScope || {};
    if (!T[tid]) return false;
    // v2.67b: «남은 수업»을 센터 무관 전수로 봐서, 남은 게 다른 센터 수업뿐인데도 이 센터 설정이 남았다.
    // 설정 자체는 운영 센터 1곳 기준(키에 센터 축이 없다 — 넣으려면 표를 바꿔야 한다)이므로 판정만 센터로 좁힌다.
    const stillHas = DB.classes.some((c) => c.teacherId === tid && c.status !== "closed" && classCenter(c) === (cid || DB.center.id));
    const t = teacher(tid);
    if (stillHas || tActiveAny(tid)) return false;
    delete T[tid];
    audit("scope_gc", `${(t || {}).name || tid} 선생님의 지정 가능 회원 범위 설정을 정리했어요 (담당 수업 없음)`, { teacherId: tid });
    return true;
  }
  // ══ v2.84 선생님 퇴사 — 즉시 퇴사 / 퇴사 예정일 ══
  //   즉시 퇴사 = 오늘로 끝. 지금 이후 수업·담당 회원은 바로 넘긴다(못 넘기면 담당 없음 → 예약 막힘 + 센터 할 일).
  //   퇴사 예정일 = 그날(마지막 근무일)까지 수업 그대로, 다음 날부터 새 담당. 예정일 바꾸기·즉시 퇴사로 앞당기기·취소 가능.
  //   넘기는 규칙은 기존 그대로: 수업 = tchChange(1:1 회원 동의, 무응답이면 그 회원 예약 취소·횟수 안 깎임 / 그룹은 통보),
  //   담당 회원 = assignSet(알림), 수업은 안 넘겼는데 회원만 넘긴 1:1 예약 = 회차별 동의 요청(asgDo 와 같은 길).
  //   정산 = 지난 회차는 원래 선생님(과거 회차에 못 박음), 넘긴 뒤 회차부터 새 선생님(slotTeacher 가 정산 라인 주인).
  //   DB.leaves { id, affilId, teacherId, centerId, mode:"now"|"date", date(마지막 근무일), status:"planned"|"done"|"canceled",
  //     by:"center"|"self", at, plan:{ cls:{classId:tid}, mem:{passId:tid} }, centerSeen, doneAt, endedOn, result }
  // [SERVER] 예정일 처리 = 서버 스위퍼(마지막 근무일 다음 날 00:00 KST). 프론트 sweepLeaves 는 흉내.
  const leaveRows = () => (DB.leaves = DB.leaves || []);
  const leaveOfAffil = (aid) => leaveRows().filter((l) => l.affilId === aid && l.status !== "canceled").slice(-1)[0] || null;
  const leavesPlanned = () => leaveRows().filter((l) => l.centerId === DB.center.id && l.status === "planned");
  // 이 선생님이 넘겨야 할 것 — cut: 마지막 근무일(그날까지는 원래 선생님). null 이면 «지금» 기준
  //   v2.99: cid = 그만두는 센터. 다른 센터 수업·담당 회원·예약은 절대 섞지 않는다.
  function tLeaveScope(tid, cut, cid) {
    const at = cid || DB.center.id;
    const classes = DB.classes.filter((c) => c.teacherId === tid && c.status !== "closed" && classCenter(c) === at);
    const asgs = (DB.assigns || []).filter((a) => a.teacherId === tid && !a.to).map((a) => ({ a, p: pass(a.passId) }))
      .filter((x) => x.p && passCenter(x.p) === at && passOpenSt(passState(x.p)))
      .sort((x, y) => memberName(x.p.memberId).localeCompare(memberName(y.p.memberId), "ko"));
    const after = (s) => (cut ? s.date > cut : !isPast(s));
    const bks = DB.bookings.filter((b) => ["booked", "confirm_wait", "waitlisted"].includes(b.status)).filter((b) => { const s = slot(b.slotId);
      return s && s.status !== "canceled" && slotTeacher(s) === tid && classCenter(cls(s.classId) || {}) === at && after(s); })
      .sort((x, y) => slotAt(slot(x.slotId)) - slotAt(slot(y.slotId)));
    return { classes, asgs, bks };
  }
  // 예약 하나가 어디로 가나 — 수업째 넘김(cls) > 1:1 담당 따라감(mem) > 넘길 사람 없음(none)
  function leaveBkDest(plan, b) {
    const s = slot(b.slotId), c = cls(s.classId);
    const ct = plan.cls[c.id];
    if (ct && !s.subReason) return { kind: "cls", tid: ct, consent: isPrivateCls(c) };
    const p = b.passId && pass(b.passId);
    const mt = p && isPrivateCls(c) ? plan.mem[p.id] : null;
    if (mt) return { kind: "mem", tid: mt, consent: true };
    return { kind: "none", tid: null };
  }
  const leaveRun = (L) => { tHandFrom = tName(L.teacherId); try { return reqMove(() => leaveRun0(L)); } finally { tHandFrom = null; } };
  function leaveRun0(L) {
    const a = affilById(L.affilId);
    if (!a || L.status !== "planned") return null;
    const now = L.mode === "now";
    const E = now ? DB.TODAY : L.date, from = now ? DB.TODAY : addDays(E, 1);
    const byName = L.by === "self" ? `${tName(L.teacherId)} 선생님(본인)` : `${centerNameOf(L.centerId)} 사장님`;
    const sc = tLeaveScope(L.teacherId, now ? null : E, L.centerId);
    const dests = sc.bks.map((b) => ({ b, d: leaveBkDest(L.plan, b) }));
    const res = { cls: 0, clsNone: 0, mem: 0, memNone: 0, bkCls: 0, bkMem: 0, bkNone: 0, from, endedOn: E };
    // ① 수업 넘기기 — 과거 회차를 원래 선생님으로 못 박은 뒤 넘긴다(정산 몫이 넘긴 시점에서 갈린다)
    sc.classes.forEach((c) => { const nt = L.plan.cls[c.id];
      if (nt && nt !== c.teacherId && tActiveById(nt, L.centerId)) { const r = tchChange(c, nt, from, "resign", `${tName(L.teacherId)} 선생님 퇴사 인계`, { cutNow: now, noAsg: true }); if (r.ok) res.cls++; else res.clsNone++; }
      else res.clsNone++; });
    // ② 담당 회원 넘기기 — 못 넘긴 회원은 «지난 담당»으로 닫고 담당 없음(예약 막힘 + 센터 할 일 «담당을 정해 주세요»)
    sc.asgs.forEach(({ p }) => { const nt = L.plan.mem[p.id];
      if (nt && nt !== L.teacherId && tActiveById(nt, L.centerId)) { const r = assignSet(p, nt, { byName, note: "퇴사 인계", endReason: "teacher_left" }); if (r.ok) { res.mem++; return; } }
      assignEnd(p, "teacher_left", { byName });
      alertPush(p.memberId, "assign", "담당 선생님이 퇴사했어요", `<b>${esc(p.name)}</b> 담당 ${esc(tName(L.teacherId))} 선생님이 ${now ? "퇴사했어요" : `${dTie(E)}까지 근무했어요`}. 센터가 새 담당 선생님을 정하면 다시 예약할 수 있어요.`, { passId: p.id, group: `lv_${L.id}` });
      res.memNone++; });
    // ③ 남은 예약 — 수업째 넘긴 건 tchChange 가 동의 요청·통보까지 했다. 담당만 따라가는 1:1 예약은 회차별 동의 요청.
    dests.forEach(({ b, d }) => {
      if (d.kind === "cls") { res.bkCls++; return; }
      if (d.kind === "mem" && tActiveById(d.tid, L.centerId) && b.status === "booked") { const s = slot(b.slotId);
        if (!tchPendingOfSlot(s.id)) tTell(d.tid, "sub_ask", `${sLine(s)} · ${esc(memberName(b.memberId))}님`, SUB_ASK_T(s));
        if (!tchPendingOfSlot(s.id)) chgAsk({ id: nid("tc"), initiator: "center", kind: "teacher_change", subKind: "sub", classId: s.classId, slotId: s.id, bookingId: b.id, memberId: b.memberId,
          teacherId: d.tid, fromTeacherId: L.teacherId, date: s.date, time: s.time, reason: "assign", memo: `${tName(L.teacherId)} 선생님이 퇴사해 새 담당에게 넘김`, at: stampOf(), status: "pending" });
        res.bkMem++; return; }
      res.bkNone++; });
    // 떠난 선생님이 보낸 제안은 답을 받을 사람이 없다 — 회원 «답해 주세요»에 남지 않게 닫는다(예약은 그대로)
    negoCloseSys((n) => n.initiator === "teacher" && n.teacherId === L.teacherId && classCenter(cls(n.classId)) === L.centerId, "teacher_gone");
    // ④ 소속 끝 — 개설 권한 회수·정책 키 정리(기존 afRemove·tcLeave 와 같은 규칙)
    a.status = "left"; a.endedAt = E; a.endedBy = L.by === "self" ? "self" : "center"; DB._affilRev = (DB._affilRev || 0) + 1;
    authGc(L.teacherId);
    tchScopeGc(L.teacherId, L.centerId);
    L.status = "done"; L.doneAt = stampOf(); L.endedOn = E; L.result = res;
    audit("teacher_leave", `${esc(tName(L.teacherId))} 선생님 ${now ? "즉시 퇴사" : `퇴사(마지막 근무일 ${E})`}. 수업 ${res.cls}개·담당 회원 ${res.mem}명 넘김, 담당 없음 ${res.memNone}명, 넘길 사람 없는 예약 ${res.bkNone}건`,
      { leaveId: L.id, teacherId: L.teacherId, ...res });
    return res;
  }
  // 예정일이 지난 퇴사를 처리한다 — onDate 가 마지막 근무일 «다음 날» 이상이면 실행(그날까지는 아무것도 안 바뀐다)
  function sweepLeaves(onDate) {
    const due = leaveRows().filter((l) => l.status === "planned" && l.mode === "date" && l.date < onDate);
    due.forEach(leaveRun);
    return due.length;
  }
  // 퇴사한 선생님에게 남아 있는 앞으로 예약(넘길 사람이 없어 센터가 정리해야 하는 것)
  function leaveOrphanBks(L) {
    if (!L || L.status !== "done") return [];
    return tLeaveScope(L.teacherId, L.mode === "now" ? null : L.endedOn, L.centerId).bks.filter((b) => !tchPendingOfSlot(b.slotId));
  }
  // v3.01: 아직 정리할 게 남은 퇴사(+ 본인이 신청했는데 센터가 아직 안 본 것). 회원 = 이 퇴사로 담당이 없어진 멤버십, 예약 = 넘길 사람 없는 예약, 반복 = 담당이 없어 멈춘 반복
  const leaveLeft = (l) => { if (l.status !== "done") return { mem: 0, bk: 0, rc: 0, any: false };
    const lo = lvLeftovers(l, l.teacherId), rc = orphanRecurs().filter((r) => (cls(r.classId) || {}).teacherId === l.teacherId).length;
    return { mem: lo.asgs.length, bk: lo.bks.length, rc, any: !!(lo.asgs.length + lo.bks.length + rc), pass: lo.asgs.map((x) => x.p.id) }; };
  const leavesOpen = () => leaveRows().filter((l) => l.centerId === DB.center.id && l.status !== "canceled"
    && ((l.by === "self" && !l.centerSeen) || (leaveOfAffil(l.affilId) === l && leaveLeft(l).any)));
  const cUnassignedRest = () => { const ls = leavesOpen(); if (!ls.length) return cUnassigned(); const own = new Set(ls.flatMap((l) => leaveLeft(l).pass || [])); return cUnassigned().filter((p) => !own.has(p.id)); };
  const orphanRest = () => { const ts = new Set(leavesOpen().filter((l) => l.status === "done").map((l) => l.teacherId)); return orphanRecurs().filter((r) => !ts.has((cls(r.classId) || {}).teacherId)); };
  // 월말(남은 날 2일 이하)·다음 달 10일까지 — 안 보낸 정산이 있으면 센터 할 일로(홈에서 정산 칸을 뺀 대신)
  function settleUnsent() {
    const cur = DB.TODAY.slice(0, 7), n = (ym) => cSlines().filter((l) => l.status === "eligible" && !l.pushed && (slineDate(l) || "").slice(0, 7) === ym).length;
    const prev = shiftMonth(cur, -1);
    if (Number(DB.TODAY.slice(8)) <= 10 && n(prev)) return { m: Number(prev.slice(5)), n: n(prev), sel: `${prev}-01` };
    return monthDaysLeft(cur) <= 2 && n(cur) ? { m: Number(cur.slice(5)), n: n(cur), sel: DB.TODAY } : null;
  }
  // 무응답 자동 마감 — 회차 시작·적용일이 지나도 답이 없으면 «거절과 동일»하게 닫는다(침묵은 동의가 아니다).
  // [SERVER] 스위퍼 — 대강·담당교체 동의 거절/무응답 마감. 프론트 render() 훑기는 시늉 — 서버 크론 권위. 만료 판정은 서버 시각, 취소는 트랜잭션 + 알림 아웃박스.
  function sweepTeacherChange() {
    if (!tchNeedsClose().length) return;
    reqMove(() => sweepTeacherChange0());
  }
  function sweepTeacherChange0() {
    tchNegos().filter((n) => !n.closedAt && (n.status === "declined" || negoState(n) === "expired")).forEach((n) => {
      const expired = n.status !== "declined";
      if (n.subKind === "sub") {
        const s = slot(n.slotId);
        // v2.99: 이미 끝난 것으로 보고된 수업이나, 끝난 뒤에 물은 요청(옛 기록)이면 취소하지 않는다 — 수업은 실제로 있었다
        const ran = s && (n.afterClass || DB.bookings.some((b) => b.slotId === s.id && !["booked", "waitlisted", "canceled"].includes(b.status)));
        if (s && s.status === "scheduled" && !ran) {
          // 1:1 대강 거절·무응답 → 그 회차 취소. 후차감이라 회차 손실 0.
          s.status = "canceled"; s.cancelReason = "sub_declined";
          const why = expired ? "sub_expired" : "sub_declined", mn = esc(memberName(n.memberId));
          releaseBks(DB.bookings.filter((b) => b.slotId === s.id), { by: "center", reason: why, noPromote: true, started: true, quiet: true }).forEach((b) => {
            if (expired || b.memberId !== n.memberId) alertPush(b.memberId, "sub_closed", "수업이 취소됐어요", `${sLine(s)} · ${expired ? "선생님이 바뀌는 것에 답이 없어" : "대강이 정해지지 않아"} 취소됐어요. <b>횟수는 그대로</b>예요.`, { slotId: s.id }); });
          const say = expired ? `${mn} 회원 답이 없어` : `${mn} 회원이 동의하지 않아`;
          [...new Set([slotTeacher(s), n.teacherId])].forEach((tid) => tTell(tid, "sub_closed", `${sLine(s)} · ${say} 취소됐어요`, { one: "대강이 안 정해져 수업이 취소됐어요", many: (k) => `대강이 안 정해져 취소된 수업 ${k}개`, go: "#/t/schedule", cid: slotCenter(s), slotId: tid === slotTeacher(s) ? s.id : null }));
          cAlertPush("sub_closed", `${say} 수업이 취소됐어요`, `${sLine(s)} · ${esc(tName(slotTeacher(s)))} → ${esc(tName(n.teacherId))} 선생님 대강${n.declineReason && !expired ? `<br>이유: ${esc(n.declineReason)}` : ""}<br>횟수는 그대로예요.`, `#/c/slot/${s.id}`, "수업 보기", { centerId: slotCenter(s) });
        }
      } else {
        // 1:1 담당 교체 거절·무응답 → 그 회원의 «적용일 이후» 앞으로 예약 전부 취소(끝난 수업은 그대로). 수강권은 남는다.
        const c = cls(n.classId), mn = esc(memberName(n.memberId)), ct = esc((c || {}).title || "");
        const out = releaseBks(clsSlots(n.classId).filter((s) => s.date >= n.date && s.status !== "canceled" && !isPast(s))
          .flatMap((s) => DB.bookings.filter((b) => b.slotId === s.id && b.memberId === n.memberId)), { by: "center", reason: expired ? "teacher_change_expired" : "teacher_change_declined", quiet: true });
        const say = expired ? `${mn} 회원 답이 없어` : `${mn} 회원이 동의하지 않아`, days = out.map((b) => sLine(slot(b.slotId))).join(", ");
        if (expired) alertPush(n.memberId, "sub_closed", out.length ? `예약 ${out.length}건이 취소됐어요` : "담당 변경 답변 기한이 지났어요", `${ct} 담당이 ${esc(tName(n.teacherId))} 선생님으로 바뀌는 것에 답이 없었어요.${out.length ? ` 취소된 예약: ${days}. <b>횟수는 그대로</b>예요.` : ""}`, { classId: n.classId });
        tTell(n.teacherId, "sub_closed", `${ct} · ${say}${out.length ? ` 예약 ${out.length}건이 취소됐어요: ${days}` : " 담당이 넘어오지 않았어요"}`, { one: `${mn} 회원이 넘어오지 않았어요`, many: (k) => `넘어오지 않은 회원 ${k}명`, go: "#/t/schedule", cid: c ? classCenter(c) : null });
        cAlertPush("sub_closed", `${say} ${out.length ? `예약 ${out.length}건이 취소됐어요` : "담당이 바뀌지 않았어요"}`, `${ct} 담당 변경 · ${esc(tName(n.fromTeacherId))} → ${esc(tName(n.teacherId))} 선생님${days ? `<br>${days}` : ""}${n.declineReason && !expired ? `<br>이유: ${esc(n.declineReason)}` : ""}`, `#/c/class/${n.classId}`, "수업 보기", { centerId: c ? classCenter(c) : DB.center.id });
      }
      n.closedAt = stampOf(); n.closedBy = expired ? "expired" : "declined";
      audit("teacher_change_closed", `${n.subKind === "sub" ? "대강" : "담당 교체"} 동의 ${expired ? "무응답으로" : "안 돼요로"} 종료 (${esc(memberName(n.memberId))} 회원)`,
        { negoId: n.id, classId: n.classId, slotId: n.slotId, memberId: n.memberId, closedBy: n.closedBy });
    });
  }

  // ══════════ v2.65 환불 · 부분취소 → v3.06 반응만 (환불 처리는 기존 서비스) ══════════
  // ⭐⭐ 남은 원칙: **환불은 정산에 영향을 주지 않는다.** 이미 쓴 회차는 수업이 실제로 있었고 선생님은 일했다.
  // ⛔환불했다고 과거 정산 라인을 removed 처리하지 마라 — 선생님 급여를 소급해 빼앗는 것이다.
  //   «그 수업은 실제로 없었다»가 쟁점이면 그건 환불이 아니라 «이의 인정»(dispute_accepted)이고 이미 구현돼 있다.
  //   들어오는 길 = passEvent: 전체 환불 terminate{refund:true} · 일부 환불 correct{cut,refund:true} · 되돌림 restore · 결제 정정 payfix
  const passListUnit = (p) => (p.listPrice != null ? Math.floor(p.listPrice / p.total) : p.unitPrice);
  // 후차감 모델이라 «확정된 미래 예약»이 잔여 회차 안에 그대로 들어 있다.
  // ═══════════════════════════════════════════════════════════════════════════════
  // [구역 08] 앞으로의 예약 · 해지 취소
  //   환불액 계산·환불 창은 v3.06 에서 없앴다(기존 서비스 몫).
  // ═══════════════════════════════════════════════════════════════════════════════
  function futureBookingsOfPass(p) {
    return DB.bookings.filter((b) => b.passId === p.id && ["booked", "waitlisted", "confirm_wait"].includes(b.status)
      && slot(b.slotId) && !isPast(slot(b.slotId)) && slotOf(b.slotId).status !== "canceled")
      .sort((x, y) => slotAt(slot(x.slotId)) - slotAt(slot(y.slotId)));
  }
  // v2.99 → v3.06: 해지를 되돌리면 담당·예약까지 해지 전으로 — 예약은 자리가 비어 있고 앞으로 것만, 나머지는 «다시 잡아야 할 예약»으로 남긴다
  const passRedo = (p) => (p.redoBks || []).map((id) => DB.bookings.find((b) => b.id === id)).filter((b) => b && b.status === "canceled" && slot(b.slotId) && !isPast(slot(b.slotId)) && !DB.bookings.some((x) => x.slotId === b.slotId && x.memberId === b.memberId && x.id !== b.id && ACTIVE.includes(x.status)));
  function passRestore(p, n, e) {
    const out = { ok: [], no: [], asg: false }, last = lastClosedAsg(p);
    if (isLessonPass(p) && !assignNow(p) && last && last.endReason === "refunded" && passOpenSt(passState(p)) && tActiveById(last.teacherId, passCenter(p))) { assignRevive(p, last, "해지 취소", "해지를 취소해 담당을 되살림"); out.asg = true; }
    (e.bks || []).map((id) => DB.bookings.find((b) => b.id === id)).filter((b) => b && b.status === "canceled" && b.prevStatus !== "waitlisted" && slot(b.slotId) && !isPast(slot(b.slotId)))
      .forEach((b) => { (bkRevive(p, b) ? out.ok : out.no).push(b); });
    p.redoBks = out.no.map((b) => b.id);
    const w = (l) => l.map((b) => { const s = slot(b.slotId); return `${dlabel(s.date)} ${t12(s.time)}`; }).join(", ");
    alertPush(p.memberId, "refund_void", `${e.refund ? "환불" : "해지"}${e.refund ? "이" : "가"} 취소돼 멤버십을 다시 쓸 수 있어요`, `<b>${esc(p.name)}</b> ${n}회가 돌아왔어요.${out.ok.length ? ` 다시 잡힌 예약: ${w(out.ok)}.` : ""}${out.no.length ? ` 그 사이 자리가 없어져 다시 잡아야 할 예약: ${w(out.no)}.` : ""}`, { passId: p.id });
    out.ok.forEach((b) => tTellSeat(b, slot(b.slotId), "해지 취소로 다시 잡힘"));
    if (out.no.length) cAlertPush("pass_restore", `${esc(memberName(p.memberId))} 회원의 예약 ${out.no.length}건을 다시 잡아 주세요`, `${esc(p.name)} 해지를 취소했는데 그 사이 자리가 없어졌어요: ${w(out.no)}`, `#/c/pass/${p.id}`, "멤버십 보기", { centerId: passCenter(p) });
    return out;
  }

  // ══ v2.30: 보고·확인·이의 전이 단일 함수 + append-only 이벤트 로그 ══
  // 실서버 표는 completion_reports / attend_confirmations / disputes 3테이블 분리인데, 시험판은 DB.reports 한 배열을
  // in-place 변이하고 같은 상태를 bookings.status에도 복제한다. 두 레코드를 손으로 맞추던 전 지점을 이 함수로 모으고,
  // 모든 전이를 DB.repEvents에 append한다 — 수정·삭제 없음(서버에서도 확인 행은 INSERT/SELECT만).
  // ⚠️ 동시에 처리될 때: expect를 주면 그 상태일 때만 전이한다 — 스위퍼(자동확정)와 회원 원탭이 같은 보고를 잡아도
  //    뒤에 온 쪽은 조용히 무시된다(실서비스 = 조건부 UPDATE ... WHERE status=? + 영향 행 0이면 무시).
  // [SERVER] 보고 상태 전이 + append-only 이벤트. 프론트 계산은 표시용 — 서버 권위. UPDATE ... WHERE status=ANY(expect), 영향행 0이면 무시.
  // ═══════════════════════════════════════════════════════════════════════════════
  // [구역 09] 완료 보고 · 수강 확인 · 이의 · 노쇼
  //   🔴confirmTx 가 «차감+정산라인+상태전환» 단일 트랜잭션.
  // ═══════════════════════════════════════════════════════════════════════════════
  function repTx(r, b, patch, opts) {
    const o = opts || {};
    if (!r) return { ok: false, msg: "보고 기록을 찾을 수 없어요." };
    if (o.expect && [].concat(o.expect).indexOf(r.status) < 0) return { ok: false, msg: "이미 처리된 건이에요." };
    const from = r.status;
    Object.assign(r, patch.report || {});
    if (b && patch.booking) b.status = patch.booking;
    DB.repEvents.push({ id: nid("ev"), reportId: r.id, bookingId: b ? b.id : r.bookingId || null,
      type: o.event || (patch.report || {}).status || "update", from, to: r.status, actor: o.actor || "system", at: stampOf() });
    return { ok: true };
  }

  // 확인 성립 = 차감 + 정산라인 + 상태전환이 한 단위. 잔여>0 가드.
  // v2.30: 라인에 bookingId(멱등키)·slotId·lessonDate/lessonTime·classTitle·listPrice를 정식 컬럼으로 기록.
  //   desc는 «표시 전용»으로 강등 — 월 필터·정산 캘린더·엑셀 어디서도 desc를 파싱하지 않는다.
  // [SERVER] 🔴차감+정산라인+상태전환 단일 트랜잭션. 프론트 계산은 표시용 — 서버 권위. 회원 세션만 호출 가능(선생님 role RLS 차단), sline.booking_id UNIQUE, 시작 여부는 서버 시각.
  //   v2.99 o.noDeduct = 남은 횟수가 모자란 수업을 «횟수 안 깎고» 끝냄 — 선생님 정산은 그대로 생긴다(수업은 실제로 했다)
  function confirmTx(b, r, method, o) {
    const nd = !!(o && o.noDeduct);
    // v2.30 경합 규정: 아직 열려 있는 보고에만 확인이 성립한다.
    if (r && ["pending", "disputed"].indexOf(r.status) < 0) return { ok: false, msg: "이미 처리된 확인 요청이에요." };
    const p = b && b.passId ? pass(b.passId) : null;
    if (!p) return { ok: false, msg: "연결된 멤버십이 없어요. 센터에서 멤버십 연결 후 처리할 수 있어요." };
    const s = slot(b.slotId); const c = cls(s.classId);
    if (!s || !c) return { ok: false, msg: "연결된 수업을 찾을 수 없어요." };
    // v2.67 🔴: 선생님이 미리 완료보고를 올리면 «수업 전»에 차감 + 정산 라인이 성립했다.
    // 게이트를 confirmAttend 가 아니라 여기(코어)에 둬야 QR 경로·센터 대행 경로까지 한 번에 막힌다.
    // ⛔기준을 «종료 시각»으로 올리지 마라 — 진행 중 확인이 막혀 현장 운영이 불편해진다(시작 기준이 맞다).
    if (!isPast(s)) return { ok: false, msg: "아직 시작하지 않은 수업이에요. 수업이 시작한 뒤에 확인할 수 있어요." };
    const led = nd ? { ok: true } : applyLedger(p, -1, "attend", `${slotDesc(s)} · ${methodLabel(method)}${seatOwnerTag(b) ? ` · 실사용자 ${memberName(b.memberId)}` : ""}`, { bookingId: b.id, slotId: s.id }); // v2.72 원장에도 실사용자
    if (!led.ok) return led;
    const l = { id: nid("sl"), bookingId: b.id, slotId: s.id, lessonDate: s.date, lessonTime: s.time, classTitle: c.title,
      teacherId: slotTeacher(s), memberId: b.memberId, member: seatLabel(b), passId: p.id, passName: p.name,
      // v2.67 🔴: 부가세 «제외» 센터에서 회차당 9,091원 많게 계산됐다. 화면(passSettleBase)은
      // 90,909 를 보여주는데 라인만 100,000 으로 태어나 화면 ≠ 전송이었다. «라인은 settleBase 를 곱한다».
      // ⛔환불 계산까지 settleBase 로 바꾸지 마라 — 환불은 «회원 기준가»(p.unitPrice)가 맞다.
      desc: slotDesc(s), unitPrice: passSettleBase(p), settleBase: passSettleBase(p),
      memberUnitPrice: p.unitPrice, listPrice: p.listPrice != null ? p.listPrice : null,
      listUnitPrice: p.listPrice != null ? Math.floor(p.listPrice / p.total) : null,
      // v2.67: 자정 넘김 회차를 나중에 재분류할 수 있게 «종료 일시»를 데이터로만 남긴다.
      // ⛔월 귀속 규칙은 그대로 lessonDate(시작일) 기준이다 — 집계·엑셀에 이 컬럼을 넣지 마라(금액이 달 사이를 옮겨간다).
      // 이 파일의 날짜·시각은 전부 KST 문자열이다 — 종료도 같은 문법으로 남긴다(ISO/UTC 를 섞으면 대조가 어긋난다).
      durationMin: c.duration || DEFAULT_DURATION_MIN, lessonEndDate: kstDateOf(slotEndAt(s)), lessonEndTime: kstTimeOf(slotEndAt(s)),
      method, auto: isAuto(method), status: "eligible", pushed: false, pushId: null };
    DB.slines.push(l);
    if (r) repTx(r, b, { report: { status: isAuto(method) ? "auto" : "confirmed", method, label: nd ? "확인 완료 · 횟수 안 깎음" : "확인 완료", deducted: !nd, noDeduct: nd, lineId: l.id }, booking: "confirmed" }, { event: "confirm", actor: method });
    else b.status = "confirmed";
    return { ok: true };
  }
  // ══ v2.30: «회원의 첫 번째 수업권» 폴백 제거 ══
  // 예전엔 예약에 passId가 없으면 passesOf(mid)[0] — 구매 순서라는 우연이 어느 권을 깎을지 정했고,
  // 유효성(passUsable) 필터도 없어 만료·정지 권이 걸릴 수 있었다. 이제 차감 대상은 둘 중 하나로만 정해진다:
  //   ① 예약에 연결된 수업권(b.passId) ② 보고 행에 스냅샷된 수업권(r.passId — 보고 시점에 확정)
  // 둘 다 없으면 «차감 불가»로 센터 예외처리 — confirmTx와 같은 규칙(연결 필수).
  const passForReport = (r, b) => ((b && b.passId) ? pass(b.passId) : (r && r.passId ? pass(r.passId) : null));
  // ══ v2.99: 횟수가 모자란 수업 — 수업은 했는데 뺄 횟수가 없어 확인·자동 확인·결석 처리가 멈춘 것 ══
  //   예전엔 말없이 정산에서 빠졌다. 센터 할 일로 올려 «횟수 추가하고 끝내기 / 횟수 안 깎고 끝내기» 중 고르게 한다.
  //   남은 횟수가 있으면 오래된 수업부터 그 횟수만큼은 정상 처리될 수 있으니 뺀다. 이의가 걸린 것은 «수강 확인 › 이의»에서 먼저 정한다.
  function repShort(r) {
    if (!["pending", "noshow_wait"].includes(r.status) || !r.bookingId || !rpWillDeduct(r)) return false;
    const b = DB.bookings.find((x) => x.id === r.bookingId), p = passForReport(r, b);
    if (!p || passNoLimit(p)) return false;
    if (p.remaining <= 0) return true;
    const key = (x) => `${rpDate(x) || ""} ${rpTime(x)} ${x.id}`;
    const same = DB.reports.filter((x) => RP_OPEN.includes(x.status) && rpWillDeduct(x) && passForReport(x, x.bookingId ? DB.bookings.find((y) => y.id === x.bookingId) : null) === p);
    return same.filter((x) => key(x) < key(r)).length >= p.remaining;
  }
  const cShortReps = () => DB.reports.filter((r) => rpHere(r) && repShort(r)).sort((x, y) => (rpDate(x) || "").localeCompare(rpDate(y) || ""));
  const bkShort = (b) => { const p = pass(b.passId); return !!p && !passNoLimit(p) && p.remaining <= 0; };
  // 이 예약까지 쓰기엔 횟수가 모자란가 — 앞선 예약부터 남은 횟수를 차례로 쓴다고 보고 센다
  const bkOver = (b) => { const p = pass(b.passId); if (!p || passNoLimit(p) || !["booked", "confirm_wait"].includes(b.status)) return false;
    return b.status === "confirm_wait" ? bkShort(b) : futureBookingsOfPass(p).filter((x) => x.status === "booked").findIndex((x) => x.id === b.id) >= passLeftForBks(p); };
  const SHORT_MSG_M = "남은 횟수가 없어요. 센터에 문의해 주세요";
  const NO_PASS_MSG = "이 예약에 멤버십이 연결돼 있지 않아요. 센터에서 멤버십을 연결한 뒤 처리할 수 있어요.";
  // v2.58: 이의제기는 «본인 예약»에만 — 확인·QR과 같은 계정 귀속 규칙
  // [SERVER] 이의제기 자격(본인·상태·기간). 프론트 계산은 표시용 — 서버 권위. POST /bookings/:id/disputes 에서 세션 회원 대조 + 서버 시각 기간 검증.
  // v3.02: 결석 이의는 보고 때 정한 마감일까지만. 자동 확인 작업이 돌기 전 틈에도 막는다 — 서버도 같은 조건을 직접 본다.
  const nsLate = (b) => { const r = b && b.status === "noshow_wait" ? DB.reports.find((x) => x.bookingId === b.id && x.status === "noshow_wait") : null; return !!r && noshowDeadline(r) < DB.TODAY; };
  function disputeAllowed(b) {
    if (!b) { toast("예약을 찾을 수 없어요."); return false; }
    if (b.memberId !== DB.me.member) { toast("이의는 해당 수업 회원 본인 계정에서만 가능해요."); return false; }
    if (!["confirm_wait", "noshow_wait", "confirmed"].includes(b.status)) { toast("이 상태에서는 이의를 제기할 수 없어요."); return false; }
    if (nsLate(b)) { toast("이의 기간이 지난 결석이에요. 궁금한 점은 센터에 문의해 주세요."); return false; }
    if (b.status === "confirmed" && !disputeOpen(b)) { toast("이의 기간이 지났거나 이미 센터가 판정한 수업이에요."); return false; }
    return true;
  }

  // ── 노쇼 ──
  // 판정: 선생님 보고 → 회원 즉시 통지 → 이의기간 내 무이의 시 자동 확정·차감. 이의 건만 센터 중재.
  // v2.30: 판정·표시는 «보고 시점» 정책 스냅샷을 읽는다 — 센터가 나중에 기간을 줄여도 진행 중 건에 소급되지 않는다.
  // 회차를 완료한 시점의 값을 쓴다. 스냅샷 없는 옛 레코드만 현재 정책으로 폴백.
  const rpPol = (r, k) => (r && r.policySnap && r.policySnap[k] != null ? r.policySnap[k] : DB.policy[k]);
  const snapReportPolicy = () => ({ disputeDays: DB.policy.disputeDays, autoConfirmHours: DB.policy.autoConfirmHours, noshowDeduct: DB.policy.noshowDeduct });
  const noshowDeadline = (r) => addDays(r.date || (r.slotId ? slotOf(r.slotId).date : DB.TODAY), rpPol(r, "disputeDays"));
  // v2.65: 노쇼 보상 귀속도 «실제 진행한 사람»을 따른다 — 대강 회차의 노쇼는 대강 선생님 몫.
  const noshowTeacher = (r) => r.teacherId || (r.slotId && slot(r.slotId) ? slotTeacher(slot(r.slotId)) : null);
  const noshowFinals = (tid) => DB.reports.filter((r) => r.status === "noshow_final" && noshowTeacher(r) === tid);
  // 보상 단가는 현재 정책으로 동적 계산 — 옵션 전환이 정산 미리보기에 즉시 반영
  // percent 모드: 해당 노쇼 회차의 수업권 회당 단가(정상 단가) × n% — 원 단위 반올림(Math.round) 일관 적용.
  // noshowRewardCustomMode 키 없음=amount (구버전 저장분 하위 호환).
  const pctAmount = (unit, pct) => Math.round(((unit || 0) * pct) / 100);
  const noshowUnit = (r) => {
    if (DB.policy.noshowRewardPrice !== "custom") return r.unitPrice || 0;
    if ((DB.policy.noshowRewardCustomMode || "amount") === "percent") return pctAmount(r.unitPrice, DB.policy.noshowRewardPercent || 0);
    return DB.policy.noshowRewardCustom;
  };
  // v2.24: 표시·집계용 금액 — 샐리로 보낸 건은 전송 시점 스냅샷(rewardAmount)을 그대로 쓴다.
  // 미전송 건만 현재 정책으로 동적 계산(옵션 전환 즉시 반영이라는 원래 의도 유지).
  const noshowAmt = (r) => (r.rewardPushed && r.rewardAmount != null ? r.rewardAmount : noshowUnit(r));
  // v2.59: 보상액이 0원인 건(별도 단가 0원·0% 설정)은 «보상»으로 세지도, 샐리로 보내지도 않는다.
  // 0원 라인이 정산 카드·전송 payload에 끼면 «보상 3건 · +0원»처럼 뜻 없는 행이 남는다.
  const noshowRewarded = (r) => noshowAmt(r) > 0;
  // 정산·설정 화면 공통 라벨 — 별도 단가의 두 방식(고정 금액/%)을 한 곳에서 표기
  const customPriceLabel = () => ((DB.policy.noshowRewardCustomMode || "amount") === "percent"
    ? `수업료의 ${DB.policy.noshowRewardPercent || 0}%`
    : `별도 단가 ${won(DB.policy.noshowRewardCustom)}`);
  // % 설정 실시간 예시 — 예시 단가 5만원 + 실제 시드 단가 반영
  const clampPct = (v) => Math.min(100, Math.max(0, parseInt(v, 10) || 0));
  const pctPreviewText = (pct) => {
    const p = clampPct(pct);
    return `예시: <b>${p}%</b> → 회당 단가 50,000원이면 <b>${won(pctAmount(50000, p))}</b> · 35,000원이면 <b>${won(pctAmount(35000, p))}</b> (원 단위 반올림)`;
  };
  const rewardOn = () => DB.policy.noshowReward === "support";
  // [SERVER] 노쇼 확정 차감(보고 시점 정책 스냅샷). 프론트 계산은 표시용 — 서버 권위. 스위퍼 S2 가 실행, policySnap 은 보고 tx 에서 박고 불변.
  // v3.00: 횟수·정산이 정해진 일은 회원과 그 수업 선생님에게 «어떻게 됐는지» 그대로 알린다
  const rpLine = (r) => `<b>${r.slotId ? slotDesc(slot(r.slotId)) : esc(r.desc || "")}</b>`;
  function rpTell(r, kind, mTitle, mWhat, tTitle, tWhat) {
    const note = r.centerNote && kind === "dispute_done" ? `<br>센터: “${esc(r.centerNote)}”` : "";
    alertPush(rpMid(r), kind, mTitle, `${rpLine(r)} · ${mWhat}${note}`, { reportId: r.id, slotId: r.slotId || undefined });
    if (tTitle) tTell(rTeacher(r), kind, `${rpLine(r)} · ${esc(r.member)}님 · ${tWhat}${note}`, { one: tTitle, many: (n) => `${tTitle} · ${n}건`, go: "#/t/report", cid: rpCenter(r) });
  }
  function finalizeNoshow(r, mode) { // mode: "auto"(무이의 자동확정) | "reject"(이의 기각)
    const b = r.bookingId ? DB.bookings.find((x) => x.id === r.bookingId) : null;
    const p = passForReport(r, b);
    if (!p) return { ok: false, msg: NO_PASS_MSG };
    // v2.30: 차감 여부도 «보고 시점» 정책으로 판정 — 확정 시점 정책이 뒤집혀도 소급 적용하지 않는다.
    if (!rpPol(r, "noshowDeduct")) return { ok: false, msg: "보고할 때 정책으로는 결석(노쇼)을 차감하지 않아요. 차감 없이 종결해 주세요." };
    const led = applyLedger(p, -1, mode === "auto" ? "noshow_forfeit_auto" : "noshow_forfeit_reject",
      `${r.slotId ? slotDesc(slot(r.slotId)) : r.desc || ""} · ${mode === "auto" ? "이의 없이 자동 확인" : "센터가 이의를 받아들이지 않음"}`, { bookingId: r.bookingId, slotId: r.slotId });
    if (!led.ok) return { ok: false, short: !!led.short && !!b, msg: "남은 횟수가 없어 차감하지 못했어요. 센터 홈의 해야 할 일에서 어떻게 끝낼지 정해 주세요." };
    const rep = mode === "auto"
      ? { status: "noshow_final", deducted: true, autoFinal: true, method: "auto", label: "결석(노쇼) 처리 · 이의 없이 자동 확인" }
      : { status: "noshow_final", deducted: true, autoFinal: false, method: "center_override", label: "결석(노쇼) 처리 · 이의 받아들이지 않음" };
    repTx(r, b, { report: rep, booking: "noshow_final" },
      { event: mode === "auto" ? "noshow_auto_final" : "noshow_reject_final", actor: mode === "auto" ? "system" : "center" });
    return { ok: true };
  }
  // ══ v2.30: 수강 확인 자동확정 전이 ══
  // 그동안 auto 상태는 시드로만 존재했다(호출자 0건). 실서비스는 스위퍼 크론이고, 시험판은 데모 버튼으로 시연한다.
  // 경합(스위퍼 vs 회원 원탭/QR)은 confirmTx 진입부의 조건부 전이로 막는다 — 뒤에 온 쪽은 무시.
  const autoConfirmHoursOf = (r) => rpPol(r, "autoConfirmHours");

  // ══ v2.59: 종료된 회차의 대기는 스스로 끝난다 ══
  // 회차 시각이 지나면 자리가 날 일이 없는데도 «대기 중»으로 남아 회원 목록에 영원히 떠 있었다.
  // 실서비스에선 스위퍼 크론이 맡는 일이다(docs/08_server.md 4장) — 시험판은 렌더마다 훑는다(데이터가 작다).
  // [SERVER] 스위퍼 S3 — 지난 회차 대기 자동 종료. 프론트 render() 훑기는 시늉 — 서버 크론(1~5분) 권위. 차감 없음·pos NULL, 멱등.
  // ═══════════════════════════════════════════════════════════════════════════════
  // [구역 10] 대기 승격 · 회차 수명
  //   스위퍼 S3. 대기는 차감 전 상태라 종료해도 차감이 없다.
  // ═══════════════════════════════════════════════════════════════════════════════
  // ══ v3.00: 무료 취소 기한이 지난 뒤 난 대기 자리는 회원에게 먼저 물어본다 ══
  //   바로 예약해 버리면 회원이 모르는 새 «취소해도 1회 빠지는» 예약이 생긴다. 답할 동안(최대 30분·수업 시작 전까지) 그 자리는 잡아 둔다.
  //   답이 없거나 안 하면 다음 사람에게 넘어간다. 남은 횟수는 물어볼 때도, «예약할게요»를 누를 때도 예약과 같은 검사(bookGuard)를 탄다.
  // [SERVER] offer 는 booking 행에 저장(offered_at·offer_until). 만료는 서버 스위퍼, 수락은 만료·정원·남은 횟수를 같은 트랜잭션에서 다시 확인.
  const OFFER_MIN = 30;
  const offerOn = (b) => b.status === "waitlisted" && !!b.offer && b.offer.until > NOW.getTime() && !!slot(b.slotId) && !isPast(slot(b.slotId));
  // v3.10: 날짜는 «답할 시각»의 한국 날짜(수업 날짜 아님). 화면 = 오늘·내일, 저장돼 나중에도 보는 알림 = 12/22 (화)
  const offerDay = (b) => kstDateOf(new Date(b.offer.until)), offerHm = (b) => t12(kstTimeOf(new Date(b.offer.until))).replace(" ", "\u00a0");
  const offerT = (b) => { const d = offerDay(b), n = kstDateOf(NOW); return `${d === n ? "오늘" : d === addDays(n, 1) ? "내일" : dlabel(d)} ${offerHm(b)}`; };
  const offerAt = (b) => `${dlabel(offerDay(b))} ${offerHm(b)}`;
  // 자리를 차지한 수 = 예약 + 답을 기다리며 잡아 둔 자리. 새로 앉힐 수 있는지는 항상 이것으로 본다.
  const seatHeld = (slotId) => seatCount(slotId) + waitBk(slotId).filter(offerOn).length;
  const noFreeCancel = (b, s) => { const sn = b.policySnap || snapPolicy(); return sn.cancelMode !== "conditional" || hoursUntil(s) < sn.cancelHours; };
  const offerWarn = (b) => ((b.policySnap || snapPolicy()).cancelMode !== "conditional" ? "예약하면 취소할 수 없어요" : "무료 취소 시간이 지나 예약 뒤 취소하면 1회 빠져요");
  function offerSeat(b, s) {
    b.offer = { at: NOW.getTime(), until: Math.min(NOW.getTime() + OFFER_MIN * MS_MIN, slotAt(s).getTime()) };
    alertPush(b.memberId, "offer", "대기하던 수업에 자리가 났어요", `${sLine(s)} · <b>${offerAt(b)}까지</b> '예약할게요'를 눌러 주세요. ${offerWarn(b)}.`, { slotId: s.id, go: "#/m/book/mine" });
  }
  function sweepOffers() {
    const late = DB.bookings.filter((b) => b.status === "waitlisted" && b.offer && !offerOn(b));
    late.forEach((b) => { b.status = "canceled"; b.cancelBy = "system"; b.cancelReason = "offer_late"; delete b.pos; delete b.offer;
      const s = slot(b.slotId); if (s) alertPush(b.memberId, "offer_late", "답이 없어 대기가 끝났어요", `${sLine(s)} · 횟수는 그대로예요.`, { slotId: s.id }); });
    [...new Set(late.map((b) => b.slotId))].forEach((sid) => { waitBk(sid).forEach((b, i) => (b.pos = i + 1)); promoteWaitlist(sid); cleanupSlot(slot(sid)); });
  }
  // v3.02: 결석(노쇼) 이의 — 마감 이틀 전부터 마감날까지 «해야 할 일»에 올리고 알림도 한 번. [SERVER] 하루 한 번 도는 작업으로 보낸다(기한은 서버가 계산)
  const nsReport = (b) => DB.reports.find((x) => x.bookingId === b.id && x.status === "noshow_wait");
  const nsDue = (r) => { const n = r ? dday(noshowDeadline(r)) : 99; return n >= 0 && n <= 2; };
  function sweepNoshowDue() {
    DB.reports.filter((r) => r.status === "noshow_wait" && r.bookingId && !r.dueTold && nsDue(r)).forEach((r) => {
      const b = DB.bookings.find((x) => x.id === r.bookingId), s = b && slot(b.slotId); if (!b || b.status !== "noshow_wait" || !s) return;
      r.dueTold = true;
      alertPush(b.memberId, "noshow_due", `결석 이의는 ${dTie(noshowDeadline(r))}까지예요`, `${sLine(s)} · 출석했다면 그날까지 이의를 내 주세요. 이의가 없으면 1회 빠져요.`, { slotId: s.id, reportId: r.id, go: "#/m/book/mine" });
    });
  }
  const nsDueRow = (b, r) => { const s = slot(b.slotId);
    return `<div class="todo-row off-row" data-due="${b.id}"><span class="ic">${IC.alert}</span>
    <span class="tr-t"><b>결석 이의는 ${dTie(noshowDeadline(r))}까지예요</b><span class="off-body">${sLine(s)}<br>출석했다면 이의를 내 주세요. 이의가 없으면 1회 빠져요.</span>
    <span class="off-acts"><button type="button" class="btn sm primary" onclick="App.askDispute('${b.id}')">이의 내기</button>
    <button type="button" class="btn sm ghost" onclick="App.nsDueAck('${r.id}')">결석이 맞아요</button></span></span></div>`; };
  function sweepExpiredWaitlists() {
    let n = 0;
    for (const b of DB.bookings) {
      if (b.status !== "waitlisted") continue;
      const s = slot(b.slotId);
      if (!s || s.status !== "scheduled" || !isPast(s)) continue;
      b.status = "canceled"; b.cancelBy = "system"; b.cancelReason = "waitlist_expired";
      delete b.pos;
      n++;
    }
    return n;
  }

  // 대기 자동 승격
  // [SERVER] 🔴대기 자동 승격(정원 경합). 프론트 계산은 표시용 — 서버 권위. 취소 tx 와 같은 트랜잭션 또는 pg_advisory_xact_lock(slot_id) 안에서, 승격마다 bookGuard 재검증.
  function promoteWaitlist(slotId) {
    if (DB.policy.waitlistPromote !== "auto") return;
    const s = slot(slotId);
    if (!s || s.status !== "scheduled" || isPast(s)) return;
    const c = cls(s.classId);
    if (!c || c.status === "closed" || !clsTeacherActive(c)) return; // v2.99: 담당이 빈 수업 — 대기를 떨어뜨리지 말고 담당이 정해질 때까지 그대로 둔다
    const renumber = () => waitBk(slotId).forEach((b, i) => (b.pos = i + 1));
    while (seatHeld(slotId) < c.capacity) {
      const q = waitBk(slotId).filter((b) => !offerOn(b)); // 이미 물어본 사람은 건너뛴다 — 자리는 잡아 두었다
      if (!q.length) break;
      const first = q[0];
      // v2.30: 승격도 예약과 같은 자격 검사를 다시 통과해야 한다 — 대기 등록 뒤 수업권이 만료·소진·정지됐을 수 있다.
      // (예약·일정 요청·제안·수업 만들기는 전부 bookGuard를 타는데 승격만 무가드였다.) 탈락자는 대기 종료 후 다음 순번으로.
      //   v2.99: 대기할 때 고른 멤버십으로 먼저 보고, 그걸 못 쓰면 쓸 수 있는 다른 것으로. 남은 횟수를 다 예약해 못 올라간 것은 이유를 따로 말한다.
      let g = first.passId ? bookGuard(c, first.memberId, { date: s.date, passId: first.passId, role: "c" }) : { ok: false };
      if (!g.ok) g = bookGuard(c, first.memberId, { date: s.date, role: "c" });
      if (!g.ok) {
        delete first.pos;
        first.status = "canceled"; first.cancelBy = "system"; first.cancelReason = g.full || g.spent ? "waitlist_full" : "waitlist_ineligible";
        renumber();
        alertPush(first.memberId, "waitlist_out", "대기가 끝났어요", `<b>${dlabel(s.date)} ${t12(s.time)} ${ttl(c.title)}</b>에 자리가 났지만 ${g.full || g.spent ? FULL_MSG_M.replace("예약했어요.", "예약해서 대기가 끝났어요.") : "지금 쓸 수 있는 멤버십이 없어 대기가 끝났어요. 센터에 문의해 주세요"}.`, { slotId: s.id });
        if (first.memberId === DB.me.member) toast(g.full || g.spent ? "대기 순번이 됐지만 남은 횟수를 모두 예약해서 대기가 끝났어요." : "대기 순번이 됐지만 지금은 쓸 수 있는 멤버십이 없어 대기가 종료됐어요. 센터에 문의해 주세요.");
        continue;
      }
      const swapped = first.passId && first.passId !== g.pass.id;
      if (noFreeCancel(first, s)) { first.passId = g.pass.id; offerSeat(first, s); continue; }
      delete first.pos;
      first.status = "booked";
      first.promoted = true;
      first.passId = g.pass.id;
      renumber();
      // v2.65: 승격은 «본인이 그 화면을 보고 있을 때만» 토스트로 알려졌다 — 레코드로 남겨 언제 봐도 알 수 있게.
      alertPush(first.memberId, "waitlist_promoted", `${ttl(c.title)} 예약됐어요`,
        `대기하던 <b>${dlabel(s.date)} ${t12(s.time)}</b> 수업에 자리가 나서 예약됐어요.${swapped ? ` 고른 멤버십을 쓸 수 없어 ${esc(g.pass.name)}${joP(g.pass.name, "으로")} 예약됐어요.` : ""}`, { slotId: s.id });
      tTellSeat(first, s, "대기에서 예약");
      if (first.memberId === DB.me.member) toast("대기하던 수업에 자리가 나서 예약됐어요! 알림을 보냈어요.");
    }
  }
  // ══ v3.05: 취소 말고 자리가 생기는 길(정원 늘림 · 담당이 비어 있던 수업에 담당이 정해짐) ══
  //   예약 규칙을 새로 만들지 않는다. 앞으로 열릴 회차마다 이른 순서로 promoteWaitlist 를 부르고, 저장 안내에 쓸 사람 수만 센다.
  // [SERVER] 정원(담당) 변경과 대기 승격은 같은 트랜잭션. 수업·회차를 잠근 뒤 새 정원·새 예약 조건으로 판정한다. 규칙 = `docs/01_changes.md` 3-6
  const aheadOf = (c) => DB.slots.filter((s) => s.classId === c.id && s.status === "scheduled" && !isPast(s)).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  function fillSeats(c, slots) {
    const list = slots || aheadOf(c);
    const ws = list.flatMap((s) => waitBk(s.id).filter((b) => !b.offer));
    bySystem(sweepOffers); // 답 기한이 막 지난 사람을 먼저 정리한다. 남겨 두면 같은 사람에게 또 물어본다
    list.forEach((s) => promoteWaitlist(s.id));
    const n = (f) => new Set(ws.filter(f).map((b) => b.memberId)).size;
    return { booked: n((b) => b.status === "booked"), asked: n(offerOn), out: n((b) => b.status === "canceled"),
      left: n((b) => b.status === "waitlisted" && !b.offer && seatHeld(b.slotId) < c.capacity) };
  }
  const fillMsg = (r, role) => [r.booked && `대기하던 ${r.booked}명이 예약됐어요.`,
    r.asked && `무료 취소 시간이 지난 수업의 대기 ${r.asked}명에게는 예약할지 먼저 물어봤어요.`,
    r.out && `${r.out}명은 쓸 수 있는 멤버십이나 남은 횟수가 없어 대기가 끝났어요.`,
    r.left && (DB.policy.waitlistPromote === "auto" ? `대기 ${r.left}명은 담당 선생님이 정해지면 예약돼요.`
      : role === "t" ? `대기 ${r.left}명은 센터가 직접 예약으로 올려야 해요.` : `대기 ${r.left}명은 예약 현황에서 직접 예약으로 올려 주세요.`)].filter(Boolean).join(" ");
  // ══ v2.30: 회차 생성 공통 함수 — 같은 수업·같은 일시 회차가 있으면 재사용 ══
  // 일정 요청 수락·제안 수락이 각자 무조건 새 adhoc 회차를 만들어, 같은 수업·같은 시간에 회차가 복수로 생겼다
  // (1:1에선 두 번째 수락이 사실상 더블부킹). 그룹=기존 회차 합류(정원 여유 시), 1:1=거부.
  //   v2.99 withTid = 이 회차를 맡을 선생님(담당이 바뀌어 새 담당이 답한 요청). 수업 담당과 다르면 그 회차에만 박는다 — 그 선생님 일정·정산으로 간다.
  function ensureSlot(c, date, time, withTid) {
    const tid = withTid || c.teacherId;
    const found = DB.slots.find((x) => x.classId === c.id && x.date === date && x.time === time && x.status === "scheduled" && (!isPrivateClass(c) || slotTeacher(x) === tid));
    if (found) {
      if (isPrivateClass(c)) return { ok: false, msg: "그 시간엔 이 1:1 수업이 이미 잡혀 있어요. 다른 시간으로 잡아 주세요." };
      if (seatHeld(found.id) >= c.capacity) return { ok: false, msg: "그 시간 수업은 이미 정원이 찼어요." };
      return { ok: true, slot: found, reused: true };
    }
    const s = { id: nid("s"), classId: c.id, date, time, status: "scheduled", adhoc: true };
    if (tid !== c.teacherId) Object.assign(s, { teacherId: tid, subReason: "assign", subFrom: c.teacherId, subAt: stampOf() });
    DB.slots.push(s);
    return { ok: true, slot: s, reused: false };
  }
  // 이미 잡힌 1:1 예약의 «시간 얘기»를 맡는 선생님 — 담당이 바뀌며 넘겨받은 회차면 넘겨받은 분, 하루짜리 대강이면 원래 담당
  const bkTid = (s) => (s.teacherId && s.subReason === "assign" ? s.teacherId : (cls(s.classId) || {}).teacherId);
  // v2.99: 예약 시간 옮기기(회원 요청·선생님 제안 공용) — 새 예약이 아니라 횟수는 다시 세지 않는다
  function moveBk(b, to, n) {
    const s0 = slot(b.slotId);
    b.slotId = to.id;
    if (n) { b.fromNego = n.id; n.status = "accepted"; n.slotId = to.id; } // n 없음 = 센터가 바로 옮김
    negoCloseSys((x) => x.kind === "teacher_change" && x.subKind === "sub" && x.slotId === s0.id && x.memberId === b.memberId, "booking_gone");
    promoteWaitlist(s0.id); cleanupSlot(s0);
    const p = pass(b.passId); if (p) passReviewRefresh(p);
  }

  // 센터가 바로 시간을 바꿀 수 있는 예약 — 우리 센터의 아직 시작하지 않은 1:1
  const cbMovable = (b) => { const s = b && b.status === "booked" && slot(b.slotId); return !!s && s.status === "scheduled" && !isPast(s) && slotCenter(s) === DB.center.id && isPrivateCls(cls(s.classId)); };
  // 일정 요청·«수업 만들기»로 만든 회차가 비면 정리 (유령 슬롯 방지)
  // v2.28: 반복 생성 회차는 «자리를 비워 두는 것»이 정상이라 이 정리에서 제외한다.
  function cleanupSlot(s) {
    if (s && s.adhoc && !s.recurId && s.status === "scheduled" && seatCount(s.id) === 0 && waitBk(s.id).length === 0) s.status = "canceled";
  }

  // ══ v2.64 공휴일 — «표시»만 한다 ══
  // 🔴원칙: 공휴일에 수업하는 센터도 있다 → ⛔자동 제외 로직 금지.
  //   이 블록이 하는 일은 딱 둘이다: ① 날짜에 이름표를 붙인다 ② 반복 만들 때 «골라서» 건너뛸 후보를 보여준다.
  //   실제로 빠지는 건 사람이 체크박스를 눌렀을 때뿐이고, 그 결과는 기존 recurs.skips[]에 들어간다(새 저장소 없음).
  // 데이터: 시험판은 상수 테이블. 실서비스는 한국천문연구원 «특일 정보» API(공공데이터포털) 연 1회 동기화.
  //   대체공휴일 포함(어린이날·부처님오신날·성탄절·3·1절·광복절·개천절·한글날이 토·일과 겹칠 때, 설·추석 연휴가
  //   일요일·다른 공휴일과 겹칠 때). 현충일은 대체공휴일 대상이 아니다.
  // ═══════════════════════════════════════════════════════════════════════════════
  // [구역 11] 반복 수업(8주 롤링)
  //   🧮순수: recurDates. 생성은 멱등 — 몇 번 돌려도 회차가 늘지 않는다.
  // ═══════════════════════════════════════════════════════════════════════════════
  const HOLIDAYS = {
    "2026-01-01": "신정",
    "2026-02-16": "설날 연휴", "2026-02-17": "설날", "2026-02-18": "설날 연휴",
    "2026-03-01": "삼일절", "2026-03-02": "삼일절 대체공휴일",
    "2026-05-05": "어린이날",
    "2026-05-24": "부처님오신날", "2026-05-25": "부처님오신날 대체공휴일",
    "2026-06-06": "현충일",
    "2026-08-15": "광복절", "2026-08-17": "광복절 대체공휴일",
    "2026-09-24": "추석 연휴", "2026-09-25": "추석", "2026-09-26": "추석 연휴", "2026-09-28": "추석 대체공휴일",
    "2026-10-03": "개천절", "2026-10-05": "개천절 대체공휴일",
    "2026-10-09": "한글날",
    "2026-12-25": "성탄절",
    "2027-01-01": "신정",
    "2027-02-06": "설날 연휴", "2027-02-07": "설날", "2027-02-08": "설날 연휴", "2027-02-09": "설날 대체공휴일",
    "2027-03-01": "삼일절",
    "2027-05-05": "어린이날", "2027-05-13": "부처님오신날",
    "2027-06-06": "현충일",
    "2027-08-15": "광복절", "2027-08-16": "광복절 대체공휴일",
    "2027-09-14": "추석 연휴", "2027-09-15": "추석", "2027-09-16": "추석 연휴",
    "2027-10-03": "개천절", "2027-10-04": "개천절 대체공휴일",
    "2027-10-09": "한글날", "2027-10-11": "한글날 대체공휴일",
    "2027-12-25": "성탄절", "2027-12-27": "성탄절 대체공휴일",
  };
  const holiName = (d) => HOLIDAYS[d] || "";
  const isHoli = (d) => !!HOLIDAYS[d];
  // 표시 전용 배지 — 이 배지가 붙었다고 회차가 빠지는 일은 없다.
  const holiBadge = (d) => (isHoli(d) ? `<span class="badge b-holi">${esc(holiName(d))}</span>` : "");
  const holiTag = (d) => (isHoli(d) ? ` <span class="holi-tag">${esc(holiName(d))}</span>` : "");
  // «골라서 건너뛰기» 후보 — 앞으로 8주 안에서 그 반복이 공휴일에 걸리는 날짜만 모은다.
  // ⛔이 함수는 아무것도 빼지 않는다. 체크박스 목록을 만들기 위한 «조회»일 뿐이다.
  function holiHits(startDate, wdays, endMode, endDate) {
    if (!wdays || !wdays.length) return [];
    const anchor = recurAnchor();
    const from = startDate && startDate > anchor ? startDate : anchor;
    return recurDates({ weekdays: wdays, skips: [], endMode, endDate }, from, recurHorizon()).filter(isHoli);
  }
  // 기본 «해제». 센터 토글(policy.holidaySkipDefault)이 켜져 있으면 «기본값만» 체크로 바뀐다.
  function holiPickHtml(hits, picked, onClickPrefix) {
    if (!hits.length) return `<div class="field holi-none"><div class="hint">앞으로 ${ROLL_WEEKS}주 안에 공휴일에 걸리는 수업은 없어요.</div></div>`; // v2.81: .field 밖이면 .hint 크기가 안 먹어 본문 크기로 커졌다
    return `<div class="field"><label>공휴일에 걸리는 수업 ${hits.length}개</label>
      <div class="holi-pick">${hits.map((d) => `<label class="holi-row"><input type="checkbox"${(picked || []).includes(d) ? " checked" : ""} onclick="${onClickPrefix}'${d}')"><span class="grow">${dlabel(d)} <b>${esc(holiName(d))}</b></span></label>`).join("")}</div>
      <div class="hint"><b>체크한 날짜만 쉬어요. 기본은 정상 진행이에요.</b> 공휴일에 수업하는 센터도 있어서 시스템이 임의로 빼지 않아요.${DB.policy.holidaySkipDefault ? " 센터 설정 때문에 기본 체크돼 있어요. 진행할 날은 체크를 풀어 주세요." : ""}</div></div>`;
  }

  // ══ v2.28 «매주 반복 수업 자동 개설» ══
  // ① 롤링 생성: 기준일(실서비스=오늘)부터 항상 앞으로 8주치 회차를 미리 만들어 둔다. 기준일이 한 주
  //    밀리면 뒤에 한 주가 자동으로 붙는다. ② 종료=«종료일 지정»/«중단할 때까지». ③ 기본형=자리 열기,
  //    지정 확정도 반복 가능하되 수업권이 모자란 회차는 «확정 보류»로 남기고 선생님·센터에 알린다.
  // ④ 공휴일·휴무는 «이번만 건너뛰기»(skips), 수정은 «이 회차만/앞으로 전부» 선택. ⑤ 회차엔 🔁 배지.
  const ROLL_WEEKS = 8;
  const RECUR_MAX_DAYS = 400; // 생성 루프 상한 — 규칙이 잘못돼도 무한 루프가 되지 않게
  const dowOf = (d) => new Date(d + "T12:00:00+09:00").getUTCDay();
  const recur = (id) => DB.recurs.find((r) => r.id === id);
  const recurOf = (s) => (s && s.recurId ? recur(s.recurId) : null);
  const recurBadge = (s) => (s && s.recurId ? `<span class="badge b-rc">🔁 반복</span>` : "");
  // v2.42: 수업 카드용 — 이 수업에 켜져 있는 반복 규칙이 있으면 «반복 설정으로 회차가 저절로 생기는 수업»이라는 뜻
  const clsRecurBadge = (c) => (c && DB.recurs.some((r) => r.classId === c.id && r.active) ? `<span class="badge b-rc">🔁 반복</span>` : "");
  const recurDowLabel = (r) => r.weekdays.slice().sort().map((d) => DOW[d]).join("·");
  const recurLabel = (r) => `매주 ${recurDowLabel(r)} ${t12(r.time)}`;
  const recurEndLabel = (r) => (r.endMode === "date" && r.endDate ? `${dTie(r.endDate)}까지` : "중단할 때까지");
  const recurAnchor = () => DB.TODAY; // v2.42: 데모 «한 주 지나가기»(rollAnchor) 폐지 — 기준일=오늘
  const recurHorizon = () => addDays(recurAnchor(), ROLL_WEEKS * 7);
  // 🧮[순수] recurDates — 반복 규칙이 만들어 낼 날짜 목록
  //   입력  r{weekdays:[0~6], skips:[YYYY-MM-DD], endMode:'none'|'date', endDate} · from · to
  //   출력  YYYY-MM-DD[] (오름차순)
  //   불변식 ① 루프 상한 RECUR_MAX_DAYS — 규칙이 잘못돼도 무한 루프가 안 된다
  //          ② 날짜만 만든다. 자리 충돌·멱등은 recurGenerate 가 본다(생성은 몇 번 돌려도 회차가 안 는다)
  function recurDates(r, from, to) {
    const out = [];
    let d = from, guard = 0;
    while (d <= to && guard++ < RECUR_MAX_DAYS) {
      if (r.weekdays.includes(dowOf(d)) && !(r.skips || []).includes(d)
        && !(r.endMode === "date" && r.endDate && d > r.endDate)) out.push(d);
      d = addDays(d, 1);
    }
    return out;
  }
  // v2.64: 중복 키에 recurId를 더한다. 규칙 교체(요일 변경)를 넣으면 옛 규칙·새 규칙이 잠시 공존하는데,
  // 예전 키(classId+date+time)만으로는 서로의 회차를 흡수해 엉뚱한 규칙 밑으로 끌려갔다.
  // «주인 없는 회차»(recurId 없음)는 종전대로 흡수한다 — 그게 이 키의 원래 목적(수동 회차 재사용)이다.
  const recurSlotAt = (r, d) => DB.slots.find((s) => s.classId === r.classId && s.date === d && s.time === r.time
    && s.status !== "canceled" && (!s.recurId || s.recurId === r.id));
  // 다른 규칙·다른 회차가 이미 점유한 자리. 여기엔 새로 만들지도, 여기로 옮기지도 않는다 — 자리를 뺏지 않는다.
  const slotBusyAt = (classId, d, t, exceptId) => DB.slots.find((s) => s.classId === classId && s.date === d && s.time === t
    && s.status !== "canceled" && s.id !== exceptId);
  const recurSlots = (r) => DB.slots.filter((s) => s.recurId === r.id && s.status !== "canceled").sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  const recurNext = (r) => recurSlots(r).find((s) => !isPast(s)) || null;
  // v2.34: 반복은 «자리 열어두고 신청 받기» 전용 — 회차만 열고 예약은 회원이 직접 넣는다(자동 확정 없음).
  // ══ v2.65 정리 ══
  // recurGenerate 가 r.active·c.status 만 보고 «강사 재직 여부»를 검사하지 않았다 →
  // 퇴사자 수업의 반복 규칙이 켜져 있으면 부팅마다 앞으로 8주치가 계속 생기고, 회원이 그 수업을 예약할 수 있었다.
  // 규칙 자체를 지우지 않는다(담당을 정하면 그대로 살아나야 한다) — 생성만 멈추고 센터 «해야 할 일»에 올린다.
  const clsTeacherActive = (c) => !!c && tActiveById(c.teacherId, classCenter(c));
  const orphanRecurs = () => DB.recurs.filter((r) => { const c = cls(r.classId); return r.active && c && c.status !== "closed" && classCenter(c) === DB.center.id && !clsTeacherActive(c); });
  const tchPendingAll = () => tchNegos().filter((n) => negoState(n) === "pending" && classCenter(cls(n.classId)) === DB.center.id);
  // 이 사유로 취소된 반복 회차는 «되살리지 않는다» — r.skips 에 기록이 남지 않는 경로들이다.
  const RECUR_NO_REVIVE = ["teacher_change_overlap", "sub_declined", "teacher_change_declined"];
  // [SERVER] 반복 회차 생성(멱등). 프론트 계산은 표시용 — 서버 배치 권위. (class_id,date,time) UNIQUE + ON CONFLICT DO NOTHING 으로 TOCTOU 제거.
  function recurGenerate(r) {
    if (!r.active) return { made: 0 };
    const c = cls(r.classId);
    if (!c || c.status === "closed") return { made: 0 };
    if (!clsTeacherActive(c)) return { made: 0, orphan: true }; // v2.65: 담당이 퇴사했으면 자리를 더 열지 않는다
    const anchor = recurAnchor();
    const from = r.startDate > anchor ? r.startDate : anchor;
    let made = 0;
    for (const d of recurDates(r, from, recurHorizon())) {
      const exist = recurSlotAt(r, d);
      if (exist) { if (!exist.recurId) exist.recurId = r.id; continue; } // 같은 일시 회차가 있으면 흡수 — 중복 생성 금지
      if (slotBusyAt(c.id, d, r.time)) continue; // v2.64: 다른 규칙이 쓰는 자리 — 뺏지도, 겹쳐 만들지도 않는다
      // v2.67: r.skips 에 안 남는 취소 경로로 취소한 회차가 다음 롤링에서 되살아났다(취소한 수업이 부활).
      // ⛔허용목록(RECUR_NO_REVIVE)에만 적용한다 — «반복 중단»·«이번만 건너뛰기»는 각각 되살아나야 정상이다
      //   (반복 재개·건너뛰기 해제가 그 자리를 다시 채운다). 취소 경로가 늘면 여기에 사유를 추가해라.
      if (DB.slots.some((x) => x.classId === c.id && x.date === d && x.time === r.time
        && x.status === "canceled" && x.recurId === r.id && RECUR_NO_REVIVE.includes(x.cancelReason))) continue;
      DB.slots.push({ id: nid("s"), classId: c.id, date: d, time: r.time, status: "scheduled", recurId: r.id });
      made++;
    }
    return { made };
  }
  // ══ v2.64 8주 롤링 — 매일 새벽 04:00 KST 자동 실행 ══
  // 실서비스는 스케줄러가 이 함수를 하루 한 번 부른다. 사양 전문 = `docs/08_server.md` 5장.
  // 규칙 단위 try/catch — 한 규칙이 터져도 나머지는 계속 돌고, 실패한 규칙 id가 로그에 남아 다음 날 재시도된다.
  // 멱등성: 이미 있는 회차는 recurSlotAt(보강 키)에 걸린다 → 두 번 돌려도 회차가 늘지 않는다.
  // [SERVER] 스위퍼 S4 — 8주 롤링 배치. 프론트 «날짜 바뀜 감지»는 시늉 — 매일 04:00 KST 서버 배치 권위(`docs/08_server.md` 5장). 규칙 단위 lock + 실패 id 재시도.
  function recurRollAll(trigger) {
    let made = 0;
    const failed = [];
    for (const r of DB.recurs) {
      try { made += recurGenerate(r).made; }
      catch (e) { failed.push(r.id); console.error("[recurRoll] 규칙 처리 실패", r.id, e); }
    }
    DB.rollLog = DB.rollLog || [];
    DB.rollLog.push({ at: stampOf(), trigger: trigger || "boot", rules: DB.recurs.length, made, failed });
    if (DB.rollLog.length > 20) DB.rollLog = DB.rollLog.slice(-20);
    return { made, failed };
  }
  // 시험판엔 서버가 없어 진짜 배치를 못 돈다 → «날짜 바뀜 감지»로 같은 동작을 흉내 낸다.
  // 앱을 켜 둔 채 자정을 넘기거나, 탭을 다시 열었을 때 날이 바뀌어 있으면 재실행한다.
  // ⛔부팅 롤링(맨 아래)은 그대로 둔다 — 배치가 실패한 날의 안전망이다. 멱등이라 중복 생성되지 않는다.
  const kstToday = () => new Date(Date.now() + KST_OFFSET_MS).toISOString().slice(0, 10); // Asia/Seoul 고정
  let rollDay = kstToday();
  function rollWatch() {
    const d = kstToday();
    if (d === rollDay) return;
    rollDay = d;
    const res = recurRollAll("rollover");
    if (res.made) render();
  }
  setInterval(rollWatch, ROLL_WATCH_MS);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) rollWatch(); });
  // 반복을 끌 때 «앞으로의 빈 회차»만 정리 — 예약이 있는 회차는 건드리지 않는다(회원 보호).
  function recurPurge(r) {
    let n = 0;
    DB.slots.filter((s) => s.recurId === r.id && s.status === "scheduled" && !isPast(s) && !s.detached
      && seatCount(s.id) === 0 && waitBk(s.id).length === 0).forEach((s) => { s.status = "canceled"; s.cancelReason = "반복 중단"; n++; });
    return n;
  }
  // ══ v2.64 요일·시간 변경 — «자연스러운 UI + 내부 규칙 교체» ══
  // 🔴UI 어휘: 화면엔 «규칙»·«분할»·«재생성»이 한 글자도 나오지 않는다. 버튼 이름은 «요일·시간 변경» 하나다.
  // 🔴새로 만드는 대상은 «수업»이 아니라 «반복 규칙»이다. classId가 그대로라 회원 명부·수강 대상 상품·과거
  //   예약·출석 보고·정산 라인이 하나도 끊기지 않는다. ⛔classes를 새로 만들어 해결하려 들지 마라
  //   (같은 수업이 회원 화면에 둘로 보이고 이력이 전부 끊긴다).
  // 🔴회차 승계는 slot.id를 유지한 채 date/time만 갈아끼운다. bookings는 slotId 하나로만 물려 있고
  //   앱 전체에 slot.id 재대입 코드가 없다 → id만 지키면 예약·출석·정산이 자동으로 따라온다.
  //   ⛔승계를 «옛 회차 취소 + 새 회차 생성»으로 바꾸지 마라. 그 순간 예약이 전부 날아간다.
  const weekStartOf = (d) => addDays(d, -((dowOf(d) + 6) % 7)); // 주의 시작 = 월요일
  const nextWeekStart = () => addDays(weekStartOf(DB.TODAY), 7); // 기본 적용 시점 — 이번 주 예약자가 당일 통보를 받지 않게
  const wdaysLabel = (ws) => ws.slice().sort((a, b) => a - b).map((d) => DOW[d]).join("·");
  const wdaysKey = (ws) => ws.slice().sort((a, b) => a - b).join(",");
  const openBk = (slotId) => DB.bookings.filter((b) => b.slotId === slotId && ["booked", "waitlisted"].includes(b.status));
  // ══ v2.74: «이 날 수업 없음»은 두 가지뿐 ══
  //   «이 회차 쉬기»(하루) / «수업 그만하기»(전체). 센터 «공휴일 쉬기·이번만 건너뛰기·폐강», 선생님 «이번만 건너뛰기·폐강»을 이 둘로 합쳤다.
  //   창 문장은 한 벌(offImpactHtml) — 영향 인원은 «예약·대기 중인 회원 수»(사람 수, 예약 건수 아님)를 실제로 센다.
  //   v2.77: 선생님도 단발 회차(PT 등)를 «이 회차 쉬기»로 쉰다 — 반복 회차와 같은 이름·같은 창.
  //     센터 승인 없이 바로 그 회차만 쉼(같은 수업 다른 회차·예약은 그대로), 예약 회원 + 센터 관리자(DB.cAlerts)에게 알림, 횟수 그대로.
  //     ⛔넣지 않는 것: 센터 승인제 전환 스위치.
  const offPeople = (slots) => new Set(slots.flatMap((x) => openBk(x.id).map((b) => b.memberId))).size;
  // v2.77 (선생님): 대기자가 있으면 «예약한 4명·대기 2명» — 회차 상세의 «4명 + 대기 2명»과 같은 숫자로 말한다
  const offSplit = (slots) => { const bk = new Set(), wt = new Set();
    slots.forEach((x) => openBk(x.id).forEach((b) => (b.status === "waitlisted" ? wt : bk).add(b.memberId)));
    wt.forEach((m) => bk.has(m) && wt.delete(m)); return { bk: bk.size, wt: wt.size }; };
  const offImpactHtml = (n, slots, toCenter) => { const sp = slots ? offSplit(slots) : { bk: n, wt: 0 };
    const who = sp.wt ? `예약한 <b>${sp.bk}명</b>·대기 <b>${sp.wt}명</b>` : `예약한 <b>${sp.bk}명</b>`;
    return `<div class="off-impact">${ici("bell")}<span>${n ? `${who}에게 알림 · <b>횟수 그대로</b>` : `예약한 사람이 없어요 · 알림 없음 · 횟수 그대로`}${toCenter ? " · 센터에도 알려요" : ""}</span></div>`; };
  // v2.77: 센터 관리자 알림(선생님 «이 회차 쉬기») — 센터 홈 «해야 할 일»에 «확인했어요»를 누를 때까지
  const cOffAlerts = () => (DB.cAlerts || []).filter((a) => a.centerId === DB.center.id && !a.ack && !a.info);
  // 회원 «확인이 필요한 일»에 «확인했어요»를 누를 때까지 남는 통보(쉬기·그만하기·센터 취소)
  const OFF_KINDS = ["recur_skip", "class_closed", "center_cancel"];

  // 저장 전 미리보기와 실제 적용이 같은 숫자를 쓰도록 «계획»을 먼저 순수 함수로 만든다(부작용 0).
  // mode: "time" = 요일 그대로·시간만 → 제자리 수정(2-D) / "weekday" = 요일이 바뀜 → 규칙 교체(2-B)
  function recurChangePlan(r, wdays, time, D) {
    const mode = wdaysKey(r.weekdays) === wdaysKey(wdays) ? "time" : "weekday";
    const targets = DB.slots.filter((s) => s.recurId === r.id && s.status === "scheduled"
        && s.date >= D && !isPast(s) && !s.detached) // ⛔detached(사람이 따로 옮긴 회차)는 손대지 않는다
      .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
    // 옮겨갈 자리 판정에서 «지금 비우는 중인 회차»는 빼야 한다 — 월·수 → 수·금처럼 자리가 한 칸 밀리는 경우
    // 자기 자신이 점유자로 잡혀 멀쩡한 승계가 «충돌»로 오판된다.
    const vacating = new Set(targets.map((s) => s.id));
    const busyAt = (d, t, exceptId) => DB.slots.find((s) => s.classId === r.classId && s.date === d && s.time === t
      && s.status !== "canceled" && s.id !== exceptId && !vacating.has(s.id));
    const moves = [], drops = [], keeps = [];
    let creates = 0, newDates = [];
    if (mode === "time") {
      targets.forEach((s) => {
        if (s.time === time) { keeps.push({ slot: s, why: "same" }); return; }
        if (busyAt(s.date, time, s.id)) { keeps.push({ slot: s, why: "busy" }); return; } // 자리를 뺏지 않는다 — 그대로 둔다
        moves.push({ slot: s, date: s.date, time });
      });
      newDates = targets.map((s) => s.date);
    } else {
      // 주 단위로 옛 회차와 새 날짜를 «순서대로» 1:1 대응 (월·수 → 화·목이면 월→화, 수→목)
      const probe = { classId: r.classId, weekdays: wdays, time, skips: [], endMode: r.endMode, endDate: r.endDate };
      newDates = recurDates(probe, D, recurHorizon());
      const group = (arr, get) => arr.reduce((m, x) => { const k = weekStartOf(get(x)); (m[k] = m[k] || []).push(x); return m; }, {});
      const oldW = group(targets, (s) => s.date);
      const newW = group(newDates, (d) => d);
      const used = new Set();
      Object.keys(oldW).forEach((wk) => {
        // v3.00: 새 요일에도 그대로 있는 날짜는 제자리(월·수 → 수·금이면 수요일은 안 움직인다). 나머지만 순서대로 짝짓는다 —
        //   예전엔 월→수, 수→금으로 밀려 안 바뀐 예약에도 «옮겨졌어요»가 갔다.
        const all = newW[wk] || [], stay = new Set(oldW[wk].filter((s) => all.includes(s.date)).map((s) => s.date));
        const cand = all.filter((d) => !stay.has(d));
        let i = 0;
        oldW[wk].forEach((s) => {
          if (stay.has(s.date) && s.time === time) { stay.delete(s.date); used.add(s.date); keeps.push({ slot: s, why: "same" }); return; }
          const nd = stay.has(s.date) ? (stay.delete(s.date), s.date) : cand[i++];
          if (!nd) { drops.push({ slot: s, why: "extra" }); return; }   // 요일 수가 줄어 짝이 없는 잉여 회차
          used.add(nd);
          if (busyAt(nd, time, s.id)) { drops.push({ slot: s, why: "busy" }); return; } // 이미 회차가 있는 자리는 뺏지 않는다
          moves.push({ slot: s, date: nd, time });
        });
      });
      creates = newDates.filter((d) => !used.has(d) && !busyAt(d, time, null)).length; // 요일 수가 늘어 모자란 자리
    }
    const cnt = (list) => list.reduce((n, x) => n + openBk(x.slot.id).length, 0);
    return { mode, D, wdays: wdays.slice().sort((a, b) => a - b), time, moves, drops, keeps, creates, newDates,
      movedBk: cnt(moves), dropBk: cnt(drops), keptBk: cnt(keeps) };
  }

  // 계획을 실제로 적용한다. ①옛 규칙 닫기 ②새 규칙 ③회차 승계 ④지평선 다시 채우기 ⑤회원 통보
  function recurApplyChange(r, plan) {
    const c = cls(r.classId);
    const oldLabel = recurLabel(r);
    const kind = plan.mode === "time" ? "recur_time" : "recur_weekday";
    const newLabel = `매주 ${wdaysLabel(plan.wdays)} ${t12(plan.time)}`;
    let r2 = r;
    if (plan.mode === "weekday") {
      r2 = { id: nid("rc"), classId: r.classId, weekdays: plan.wdays.slice(), time: plan.time,
        startDate: plan.D, endMode: r.endMode, endDate: r.endDate, // 종료 조건 승계
        active: true, skips: [], // ⛔옛 skips는 승계하지 않는다 — 옛 요일 날짜라 새 요일에선 엉뚱한 날이 빠진다
        replaces: r.id, createdAt: stampOf() };
      // ① 옛 규칙은 D 직전에서 «닫는다». 지우지 않는다 — 과거 회차의 recurId 참조가 살아 있어야 한다.
      //    recurDates가 endDate 초과분을 거르므로 미래 생성은 자동으로 멈춘다.
      r.endMode = "date"; r.endDate = addDays(plan.D, -1); r.replacedBy = r2.id;
      DB.recurs.push(r2);
    } else {
      r.time = plan.time;
    }
    plan.keeps.filter((k) => k.why === "same").forEach((k) => (k.slot.recurId = r2.id)); // 날짜·시간이 그대로인 수업 — 주인만 새 규칙으로, 알림 없음
    const chgT = clsTeachers(c, plan.moves.concat(plan.drops).map((x) => x.slot));
    // ③ 승계 — id 유지, date/time만 교체, 주인을 새 규칙으로 옮긴다
    const mv = {}; // 회원마다 한 건 — 옮겨진 자기 예약만 «전 → 후»로
    plan.moves.forEach((m) => {
      const was = `${dlabel(m.slot.date)} ${t12(m.slot.time)}`;
      m.slot.date = m.date; m.slot.time = m.time; m.slot.recurId = r2.id;
      openBk(m.slot.id).forEach((b) => (mv[b.memberId] = mv[b.memberId] || []).push({ slotId: m.slot.id, t: `${was} → <b>${dlabel(m.date)} ${t12(m.time)}</b>${b.status === "waitlisted" ? " (대기)" : ""}` }));
    });
    Object.keys(mv).forEach((mid) => alertPush(mid, kind, mv[mid].length > 1 ? `${ttl(c.title)} 예약 ${mv[mid].length}건이 옮겨졌어요` : `${ttl(c.title)} 예약이 옮겨졌어요`,
      mv[mid].map((x) => x.t).join("<br>"), { slotId: mv[mid][0].slotId, classId: c.id }));
    // 짝이 없거나 자리가 막힌 회차는 취소 + 통보 (후차감 모델이라 «차감 없음»은 코드상 사실)
    plan.drops.forEach((d) => {
      const s = d.slot;
      releaseBks(DB.bookings.filter((b) => b.slotId === s.id), { by: "center", reason: kind, noPromote: true, quiet: true }).forEach((b) => {
        alertPush(b.memberId, kind, `${ttl(c.title)} 수업 일정이 바뀌었어요`,
          `<b>${esc(oldLabel)}</b> → <b>${esc(newLabel)}</b>${joP(newLabel, "으로")} 바뀌었어요.<br><b>${dlabel(s.date)} ${t12(s.time)}</b> 예약은 취소됐어요. <b>차감은 없어요.</b><br>바뀐 시간으로 다시 예약해 주세요.`,
          { slotId: s.id, classId: c.id });
      });
      s.status = "canceled"; s.cancelReason = plan.mode === "time" ? "시간 변경" : "요일 변경";
      DB.notices.filter((x) => x.slotId === s.id && !x.resolved).forEach((x) => (x.resolved = true));
    });
    // ④ 지평선 다시 채우기
    const made = recurGenerate(r2).made;
    clsTell(chgT, kind, `${ttl(c.title)} 요일·시간이 바뀌었어요`, `<b>${esc(oldLabel)}</b> → <b>${esc(newLabel)}</b> · ${dTie(plan.D)}부터${plan.movedBk ? ` · 예약 ${plan.movedBk}건은 함께 옮겨졌어요` : ""}${plan.dropBk ? ` · 예약 ${plan.dropBk}건은 취소됐어요` : ""}`, c, "#/t/schedule");
    return { r2, made, moved: plan.moves.length, dropped: plan.drops.length, kept: plan.keeps.filter((k) => k.why === "busy").length,
      movedBk: plan.movedBk, dropBk: plan.dropBk, newLabel, oldLabel };
  }

  // ── v2.64 「요일·시간 변경」 모달 상태·미리보기 ──
  // 입력이 바뀔 때마다 #se-body만 다시 그린다(전체 render()를 부르면 열린 모달이 통째로 날아간다).
  let seUI = null;
  const seD = () => (seUI.when === "date" ? (seUI.date || nextWeekStart()) : nextWeekStart());
  function seSync() {
    if (!seUI) return;
    const t = document.getElementById("se-time");
    if (t && t.value) seUI.time = t.value;
    const d = document.getElementById("se-when-date");
    if (d && d.value) seUI.date = d.value;
  }
  function seRefresh() {
    const b = document.getElementById("se-body");
    if (b) b.innerHTML = seBodyHtml();
  }
  function seBodyHtml() {
    const sl = slot(seUI.slotId);
    const r = recurOf(sl);
    if (!sl || !r) return "";
    const D = seD();
    const bad = D <= DB.TODAY;
    const plan = recurChangePlan(r, seUI.wdays, seUI.time, D);
    const newLabel = `매주 ${wdaysLabel(seUI.wdays)} ${t12(seUI.time)}`;
    const holis = plan.newDates.filter(isHoli);
    const blocked = plan.keeps.filter((k) => k.why === "busy").length;
    return `
      <div class="field mt12"><label>요일</label>
        <div class="chips" id="se-wdays">${[1, 2, 3, 4, 5, 6, 0].map((d) => `<button class="chip${seUI.wdays.includes(d) ? " on" : ""}" data-v="${d}" aria-pressed="${seUI.wdays.includes(d)}" onclick="App.seWday(${d})">${DOW[d]}</button>`).join("")}</div>
        <div class="hint">고른 요일마다 아래 시간에 수업이 열려요.</div></div>
      <div class="field"><label>시간</label>${spHtml("setime", { noDate: true, date: "", time: seUI.time, timeIn: "se-time", onChange: "seTouch()" })}</div>
      <div class="field"><label>언제부터 적용할까요?</label>
        <div class="seg" id="se-when">
          <button class="${seUI.when === "next" ? "on" : ""}" onclick="App.seWhen('next')">다음 주부터 ${dlabel(nextWeekStart())}</button>
          <button class="${seUI.when === "date" ? "on" : ""}" onclick="App.seWhen('date')">날짜 지정</button></div>
        ${seUI.when === "date" ? `<div class="mt8">${dpHtml("se-when", { value: seUI.date, min: addDays(DB.TODAY, 1), inputId: "se-when-date", onChange: "seTouch()", label: "적용 시작일" })}</div>` : ""}
        <div class="hint">이번 주 예약자가 당일 통보를 받지 않게 <b>다음 주부터</b>가 기본이에요.</div></div>
      <div class="sec-title">이렇게 바뀌어요</div>
      <div class="card flat se-prev">
        <div class="se-row"><span class="se-k">${dTie(addDays(D, -1))}까지</span><span class="se-v">${recurLabel(r)}</span><span class="badge b-gray">그대로</span></div>
        <div class="se-row"><span class="se-k">${dTie(D)}부터</span><span class="se-v"><b>${newLabel}</b></span>${plan.mode === "time" ? `<span class="badge b-gray">시간만</span>` : `<span class="badge b-blue">요일 변경</span>`}</div>
        <div class="divider"></div>
        <ul class="se-list">
          <li>옮겨지는 수업 <b>${plan.moves.length}개</b></li>
          <li${plan.movedBk ? "" : ' class="muted"'}>${plan.movedBk ? `예약 <b>${plan.movedBk}건</b>은 새 일정으로 함께 옮겨져요` : "옮겨지는 예약은 없어요"}</li>
          ${plan.keeps.some((k) => k.why === "same") ? `<li class="muted">날짜·시간이 그대로인 수업 ${plan.keeps.filter((k) => k.why === "same").length}개는 안 바뀌어요</li>` : ""}
          ${plan.creates ? `<li>새로 만드는 수업 <b>${plan.creates}개</b></li>` : ""}
          ${plan.drops.length ? `<li class="se-warn">옮길 수 없는 수업 <b>${plan.drops.length}개</b>는 취소돼요${plan.dropBk ? ` · <b>예약 ${plan.dropBk}건이 취소</b>되고 회원에게 알림이 가요 (차감 없음)` : " (예약 없음)"}</li>` : ""}
          ${blocked ? `<li class="se-warn">같은 시간에 다른 수업이 있는 <b>${blocked}개</b>는 자리를 뺏지 않고 그대로 둬요</li>` : ""}
        </ul>
        ${holis.length ? `<div class="hint mt8">새 일정에 공휴일이 ${holis.length}일 있어요 (${holis.slice(0, 3).map((d) => `${dlabel(d)} ${esc(holiName(d))}`).join(" · ")}${holis.length > 3 ? ` 외 ${holis.length - 3}일` : ""}). <b>자동으로 빼지 않아요.</b> 쉬려면 반복 설정에서 골라 주세요.</div>` : ""}
      </div>
      ${bad ? `<div class="banner warn">${icb("alert")}<span>적용 시점은 내일 이후로 골라 주세요.</span></div>` : ""}
      <div class="btn-row"><button class="btn ghost" onclick="App.closeModal()">돌아가기</button>
        <button class="btn ghost" onclick="App.slotMoveOneAsk('${sl.id}','${seUI.role}')">이 수업만</button>
        <button class="btn primary" onclick="App.seGo('${seUI.role}')">요일·시간 변경</button></div>`;
  }

  // ── 모션 유틸 (Apple 스프링: damping ratio + response, 인터럽터블) ──
  const REDUCE = window.matchMedia("(prefers-reduced-motion: reduce)");
  // ═══════════════════════════════════════════════════════════════════════════════
  // [구역 12] UI 기반 — 모션·시트·모달·토스트
  //   이식 시 이 구역은 대상 프레임워크 컴포넌트로 대체된다(도메인 로직 없음).
  // ═══════════════════════════════════════════════════════════════════════════════
  function spring(opts) {
    const ratio = opts.damping == null ? 1 : opts.damping;
    const w0 = (2 * Math.PI) / (opts.response || 0.35);
    let x = opts.from, v = opts.velocity || 0;
    const target = opts.to;
    let raf, last = performance.now(), stopped = false, first = true;
    function frame(now) {
      if (stopped) return;
      // v2.83: 창을 만드는 무거운 첫 그리기 시간까지 한 걸음에 넣으면 첫 프레임에 280px 이 튀었다 — 첫 걸음은 한 프레임 길이로
      // v2.85: 첫 걸음을 1/60 로 박아 두면 120Hz 화면(아이폰 프로모션)에선 첫 프레임만 두 배로 튀었다(103px→56px).
      // 멈춰 있다 출발하면 첫 프레임은 시각만 재고(그 프레임 시작 시각) 다음 프레임부터 실제 화면 간격으로 움직인다. 손가락을 놓으며 이어지는 출발(속도 있음)은 그대로.
      if (first && !v) { first = false; last = now; raf = requestAnimationFrame(frame); return; }
      const dt = first ? 1 / 60 : Math.min((now - last) / 1000, 1 / 30);
      first = false;
      last = now;
      v += (-w0 * w0 * (x - target) - 2 * ratio * w0 * v) * dt;
      x += v * dt;
      if (Math.abs(x - target) < 0.5 && Math.abs(v) < 20) {
        stopped = true; x = target; opts.onUpdate(x);
        opts.onDone && opts.onDone();
        return;
      }
      opts.onUpdate(x);
      raf = requestAnimationFrame(frame);
    }
    raf = requestAnimationFrame(frame);
    return {
      stop() { stopped = true; cancelAnimationFrame(raf); },
      get value() { return x; },
      get velocity() { return v; },
    };
  }
  const project = (v, rate = 0.998) => ((v / 1000) * rate) / (1 - rate);
  const rubberband = (over, dim, c = 0.55) => (over * dim * c) / (dim + c * over);

  // ── 토스트 · 모달(바텀 시트) ──
  let toastTimer = null;
  function toast(msg, ms) { // ms = 여러 문장이라 읽을 시간이 더 필요한 안내
    document.querySelectorAll(".toast").forEach((el) => el.remove());
    const el = document.createElement("div");
    el.className = "toast";
    el.dataset.at = String(Date.now()); // v2.71: 화면이 바뀌면 이전 화면의 토스트는 닫는다(이동 직전에 띄운 것은 남긴다)
    el.textContent = msg;
    document.querySelector(".shell").appendChild(el);
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.classList.add("out");
      setTimeout(() => el.remove(), 240);
    }, ms || 2600);
  }
  let sheetCtl = null;
  function modal(html) {
    closeModal(true);
    const wrap = document.createElement("div");
    wrap.className = "modal-wrap";
    wrap.innerHTML = `<div class="modal-dim"></div><div class="modal" role="dialog" aria-modal="true"><div class="grabber" aria-hidden="true"></div><div class="modal-body">${html}</div></div>`;
    document.querySelector(".shell").appendChild(wrap);
    // v2.67: 390px 에서 시트를 연 채 배경이 그대로 미끄러졌다(scrollY 0→400).
    // 스크롤 위치를 기억했다가 닫을 때 그대로 되돌린다 — position:fixed 로 잠그면 위치가 튄다.
    // ⛔.modal-body 스크롤(v2.66 주의)과 무관하다. 여기서 잠그는 건 «배경»뿐이다.
    if (!document.body.classList.contains("modal-open")) {
      modalScrollY = window.scrollY;
      document.documentElement.classList.add("modal-open");
      document.body.classList.add("modal-open");
    }
    const sheet = wrap.querySelector(".modal");
    const dim = wrap.querySelector(".modal-dim");
    dim.addEventListener("click", () => closeModal());
    const H = sheet.getBoundingClientRect().height + 100;
    const ctl = { wrap, sheet, dim, H, y: H, anim: null };
    ctl.set = (y) => {
      ctl.y = y;
      const vis = y < 0 ? -rubberband(-y, H) : y;
      sheet.style.transform = `translateY(${vis}px)`;
      dim.style.opacity = Math.max(0, Math.min(1, 1 - y / H));
    };
    sheetCtl = ctl;
    if (REDUCE.matches) {
      ctl.set(0);
      wrap.style.opacity = "0";
      requestAnimationFrame(() => { wrap.style.transition = "opacity .2s ease"; wrap.style.opacity = "1"; });
    } else {
      ctl.set(H);
      ctl.anim = spring({ from: H, to: 0, damping: 0.85, response: 0.36, onUpdate: ctl.set, onDone: () => (ctl.anim = null) });
    }
    attachSheetDrag(ctl);
    // v2.58: 키보드 접근 — 시트에 포커스를 옮겨 ESC·탭 이동이 시트 안에서 시작되게 한다
    sheet.tabIndex = -1;
    setTimeout(() => { if (sheetCtl === ctl) sheet.focus({ preventScroll: true }); }, 30);
  }
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && sheetCtl) closeModal(); });
  function attachSheetDrag(ctl) {
    let drag = null;
    ctl.sheet.addEventListener("pointerdown", (e) => {
      if (e.target.closest("input, textarea, button, a, label, .pd-list, .sel")) return; // label=체크 줄(v3.06: 붙잡으면 PC 마우스로 글자를 눌러도 체크가 안 됐다)
      // .pd-list=push 미리보기 스크롤 영역 (v2.9)
      // v2.66: 본문이 화면보다 길어 스크롤이 생긴 모달에선 본문 드래그를 «스크롤»로 양보한다(그래버로는 계속 내려 닫을 수 있다).
      const body = e.target.closest(".modal-body");
      if (body && body.scrollHeight > body.clientHeight + 1) return;
      if (ctl.anim) { ctl.anim.stop(); ctl.anim = null; }
      drag = { startY: e.clientY, baseY: ctl.y, moved: false, hist: [[performance.now(), ctl.y]] };
      ctl.sheet.setPointerCapture(e.pointerId);
    });
    ctl.sheet.addEventListener("pointermove", (e) => {
      if (!drag) return;
      const dy = e.clientY - drag.startY;
      if (!drag.moved && Math.abs(dy) < 8) return;
      drag.moved = true;
      ctl.set(drag.baseY + dy);
      const now = performance.now();
      drag.hist.push([now, ctl.y]);
      while (drag.hist.length > 2 && now - drag.hist[0][0] > 100) drag.hist.shift();
    });
    const release = () => {
      if (!drag) return;
      const d = drag; drag = null;
      if (!d.moved) return;
      const [t0, y0] = d.hist[0], [t1, y1] = d.hist[d.hist.length - 1];
      const v = t1 > t0 ? ((y1 - y0) / (t1 - t0)) * 1000 : 0;
      if (ctl.y + project(v) > ctl.H * 0.42 && ctl.y > 0) {
        sheetCtl = null; unlockBg(); sheetBack(ctl); // 끌어서 닫아도 뒤 화면 잠금을 푼다
        if (REDUCE.matches) { ctl.wrap.remove(); return; }
        ctl.anim = spring({ from: ctl.y, to: ctl.H, velocity: v, damping: 1, response: 0.28, onUpdate: ctl.set, onDone: () => ctl.wrap.remove() });
      } else {
        if (REDUCE.matches) { ctl.set(0); return; }
        ctl.anim = spring({ from: ctl.y, to: 0, velocity: v, damping: Math.abs(v) > 40 ? 0.8 : 1, response: 0.34, onUpdate: ctl.set, onDone: () => (ctl.anim = null) });
      }
    };
    ctl.sheet.addEventListener("pointerup", release);
    ctl.sheet.addEventListener("pointercancel", release);
  }
  let modalScrollY = 0;
  // v3.07: 창을 연 칸으로 초점을 돌려준다(modal() 뒤에 sheetCtl.back = 선택자)
  const sheetBack = (ctl) => { const el = ctl && ctl.back && document.querySelector(ctl.back); if (el) el.focus({ preventScroll: true }); };
  function unlockBg() {
    if (!document.body.classList.contains("modal-open")) return;
    document.documentElement.classList.remove("modal-open");
    document.body.classList.remove("modal-open");
  }
  function closeModal(instant) {
    const ctl = sheetCtl;
    sheetCtl = null;
    unlockBg(); // v2.67 — 닫을 땐 언제나 푼다(해시 이동·즉시 닫기 포함)
    document.querySelectorAll(".modal-wrap").forEach((el) => { if (!ctl || el !== ctl.wrap) el.remove(); });
    if (!ctl) return;
    ctl.anim && ctl.anim.stop();
    ctl.wrap.style.pointerEvents = "none"; // v2.58: 닫히는 애니메이션 중 버튼 재클릭(이중 실행) 차단
    if (instant) { ctl.wrap.remove(); return; }
    sheetBack(ctl);
    if (REDUCE.matches) {
      ctl.wrap.style.transition = "opacity .18s ease";
      ctl.wrap.style.opacity = "0";
      setTimeout(() => ctl.wrap.remove(), 180);
      return;
    }
    spring({ from: ctl.y, to: ctl.H, damping: 1, response: 0.3, onUpdate: ctl.set, onDone: () => ctl.wrap.remove() });
  }

  // ── 상태 라벨 (라벨은 상태에서 파생 — 화면 간 비동기 원천 차단) ──
  // ══ v2.29: 상태 배지 4계열 ══
  // 배지는 계열 단어(대기·확정·종료·문제) 하나만 담고, 세부 사유는 행 안 보조 텍스트로 내린다.
  // 초록은 «앞으로 유효한» 것에만 — 정상 종결도 과거면 회색으로 내린다.
  // r.label 원문은 정산·감사 기록의 근거라 지우지 않고 보조 텍스트로 자리만 옮긴다.
  // ═══════════════════════════════════════════════════════════════════════════════
  // [구역 13] 배지·알림 문구 SSOT
  //   ⛔배지 문구를 화면에서 새로 만들지 마라 — 전부 여기서 파생한다.
  // ═══════════════════════════════════════════════════════════════════════════════
  // v2.74: 배지 말 — «대기»는 예약 대기만, «확정»→«예약됨», «문제» 없음. 칸마다 상태를 그대로 말한다(label 인자).
  const ST4 = { wait: ["기다림", "b-warn"], ok: ["예약됨", "b-green"], end: ["끝남", "b-gray"], bad: ["확인 필요", "b-danger"] };

  const st4 = (tier, sub, label) => ({ tier, label: label || ST4[tier][0], badge: ST4[tier][1], sub: sub || "" });
  function bkBadge(b, ended) {
    if (ended && slot(b.slotId) && inClass(slot(b.slotId))) return st4("ok", `지금 수업 중이에요 · ${endT(slot(b.slotId))}까지`, "수업 중");
    if (ended) return st4("wait", "수업이 끝났어요 · 선생님 수업 끝 보고를 기다리는 중", "보고 기다림");
    // v2.58: 자동확정 시한 안내는 «보고 시점 스냅샷»(실제 판정 기준)으로 — 정책을 바꿔도 진행 중 건의 안내가 어긋나지 않게
    const rp0 = b.status === "confirm_wait" ? DB.reports.find((x) => x.bookingId === b.id && x.status === "pending") : null;
    const auto = rp0 ? autoConfirmHoursOf(rp0) : DB.policy.autoConfirmHours;
    switch (b.status) {
      case "booked": return st4("ok", bkFrozenKeep(b) ? "정지 중에도 진행하는 수업이에요" : b.promoted ? "대기에서 자리가 나 예약됐어요" : "");
      case "waitlisted": if (offerOn(b)) return st4("wait", `자리가 나 회원 답을 기다려요 · ${offerT(b)}까지`, "답 기다림");
        return st4("wait", DB.policy.waitlistPromote === "auto" ? noFreeCancel(b, slotOf(b.slotId)) ? "자리가 나면 예약할지 먼저 물어봐요" : `자리가 나면 자동으로 예약돼요` : "자리가 나면 센터가 예약으로 올려 줘요", `대기 ${b.pos}번`);
      case "confirm_wait": return st4("wait", `수강 확인이 필요해요${auto ? ` · 응답이 없으면 보고 ${auto}시간 뒤 자동 확인돼요` : ""}`, "확인 기다림");
      case "noshow_wait": {
        const r = DB.reports.find((x) => x.bookingId === b.id && x.status === "noshow_wait");
        return st4("bad", `결석(노쇼)으로 보고됐어요${r ? nsLate(b) ? " · 이의 기간이 지나 곧 1회 차감돼요" : ` · ${dTie(noshowDeadline(r))}까지 이의가 없으면 1회 차감돼요` : ""}`, "결석(노쇼)");
      }
      case "disputed": return st4("wait", "이의가 접수됐어요 · 센터 판단을 기다리는 중", "이의");
      case "noshow_final": return st4("bad", "결석(노쇼) 처리 · 1회 차감됐어요", "결석(노쇼)");
      case "forfeited": return st4("bad", b.forfeitFailed ? "취소 기한이 지났지만 잔여 0회라 차감 없이 종결 · 센터 예외처리" : "취소 기한이 지나 1회 차감됐어요", "늦은 취소");
      case "restored": return st4("end", b.restoreKind === "none" ? "이의가 받아들여져 차감 없이 종결됐어요" : "이의가 받아들여져 1회 복원됐어요", "이의 받아들임");
      case "confirmed": return st4("end", "수강 확인 완료 · 1회 차감", "받았어요");
      case "canceled": return st4("end", cancelSub(b), b.cancelReason === "recur_skip" ? "쉬어요" : "취소됨");
      case "class_closed": return st4("end", `수업이 끝났어요 · 남은 횟수는 그대로${b.closeReason ? ` · 이유: ${esc(b.closeReason)}` : ""}`, "수업 끝");
      default: return st4("end", "");
    }
  }
  // ══ v2.30: 취소 «행위자»(cancelBy)와 «사유»(cancelReason)를 분리 ══
  // cancelBy에 noshow·noshow_waived 같은 사유가 섞여 있었고, 회원 화면은 셋 다 «취소됨»으로 뭉갰다.
  // cancelBy: member | center | system · cancelReason: 아래 코드. 배지 보조 텍스트도 사유별로 갈린다.
  const CANCEL_REASON = {
    center_cancel: "센터가 취소했어요 · 차감 없음",
    noshow_no_deduct: "결석(노쇼)으로 보고됐지만 센터 정책상 차감 없이 종결됐어요",
    noshow_waived: "이의가 받아들여져 결석(노쇼)이 취소됐어요 · 차감 없음",
    dispute_waived: "이의가 받아들여져 차감 없이 종결됐어요",
    waitlist_ineligible: "대기 순번이 됐지만 쓸 수 있는 멤버십이 없어 대기가 종료됐어요",
    waitlist_full: "대기 순번이 됐지만 남은 횟수를 모두 예약해서 대기가 끝났어요",
    pass_ended: "멤버십을 쓸 수 없게 돼 대기가 끝났어요",
    pass_corrected: "멤버십이 정정돼 이 예약은 취소됐어요 · 차감 없음",
    pass_terminated: "멤버십이 해지돼 이 예약은 취소됐어요 · 차감 없음",
    freeze: "멤버십을 일시정지해서 취소됐어요 · 차감 없음",
    waitlist_expired: "자리가 나지 않아 대기가 끝났어요",
    recur_skip: "선생님 사정으로 쉬어요 · 횟수 그대로",
    // v2.64: 반복 요일·시간 변경으로 자리를 못 옮긴 예약. 후차감 모델이라 «차감 없음»은 코드상 사실이다.
    recur_weekday: "수업 요일이 바뀌어 이 예약은 취소됐어요 · 차감 없음",
    recur_time: "수업 시간이 바뀌어 이 예약은 취소됐어요 · 차감 없음",
    // v2.65: 환불·담당 교체로 정리된 예약. 후차감 모델이라 «차감 없음»은 코드상 사실이다.
    refund: "멤버십 환불로 이 예약은 취소됐어요 · 차감 없음",
    teacher_change_declined: "담당 선생님 변경에 동의하지 않아 이 예약은 취소됐어요 · 차감 없음",
    sub_declined: "대강에 동의하지 않아 이 수업 예약은 취소됐어요 · 차감 없음",
    sub_expired: "대강에 답이 없어 이 수업 예약은 취소됐어요 · 차감 없음",
    teacher_change_expired: "담당 선생님 변경에 답이 없어 이 예약은 취소됐어요 · 차감 없음",
    offer_no: "자리가 났지만 예약하지 않았어요",
    offer_late: "자리가 났을 때 답이 없어 대기가 끝났어요",
  };
  const cancelSub = (b) => CANCEL_REASON[b.cancelReason] || (b.cancelBy === "center" ? CANCEL_REASON.center_cancel : "직접 취소했어요 · 차감 없음");

  // ══ v2.64 회원 알림 레코드 ══
  // 지금까지 반복 변경 통보는 «센터 화면 토스트 문구»뿐이었다 — 회원 쪽엔 아무 기록도 안 남았다.
  // 여기서 만드는 레코드가 회원 «알림»(#/m/alerts)의 원본이다.
  // ⛔수락·거절·동의 같은 필드를 만들지 마라. 회원이 답할 것이 없는 «통보»가 정해진 모델이다.
  // body는 이 함수에 넣기 전에 이미 안전한 HTML로 조립한다(회원·수업명 등 자유 입력은 esc 통과).
  function alertPush(memberId, kind, title, body, extra) {
    if (!memberId) return null;
    // 같은 회차·같은 내용의 통보를 두 번 쌓지 않는다(한 회차에 같은 회원 예약 행이 둘일 때)
    if ((DB.alerts || []).some((x) => x.memberId === memberId && x.kind === kind && x.body === body && x.at === stampOf()
      && x.slotId === (extra || {}).slotId)) return null; // 같은 순간 두 번만 막는다 — 나중에 같은 일이 또 생기면 또 알린다
    const a = Object.assign({ id: nid("al"), memberId, kind, title, body, at: stampOf(), seen: false }, extra || {});
    (DB.alerts = DB.alerts || []).push(a);
    return a;
  }
  const myAlerts = () => (DB.alerts || []).filter((a) => a.memberId === DB.me.member).slice().reverse();
  const myUnseenAlerts = () => myAlerts().filter((a) => !a.seen);
  // v2.74 센터: 쉬기·그만하기·센터 취소 통보 — 회원이 «확인했어요»를 누를 때까지 «확인이 필요한 일»에 남는다
  const myOffNotices = () => myAlerts().filter((a) => a.needAck && OFF_KINDS.includes(a.kind) && !a.ack);
  const offNoticeRow = (a) => `<div class="todo-row off-row" data-off="${a.id}"><span class="ic">${IC[ALERT_IC[a.kind] || "alert"]}</span>
    <span class="tr-t"><b>${a.title}</b><span class="off-body">${a.body}</span>
    <span class="off-acts"><button type="button" class="btn sm primary" onclick="App.offAck('${a.id}')">확인했어요</button>
    <a class="btn sm ghost" href="#/m/book">다른 수업 예약하기 ›</a></span></span></div>`;
  // 수업 그만하기는 예약한 수업마다 알림이 하나씩 생긴다 — 홈에선 같은 수업 것을 한 줄로 묶어 보여 준다(확인도 한 번에)
  function offNoticeGroups() {
    const out = [], byCls = {};
    myOffNotices().slice().sort((x, y) => { const a = slot(x.slotId), b = slot(y.slotId); return ((a && a.date + a.time) || "").localeCompare((b && b.date + b.time) || ""); })
      .forEach((a) => {
        if (a.kind === "class_closed" && a.classId) {
          if (!byCls[a.classId]) { byCls[a.classId] = { kind: a.kind, title: a.title, list: [] }; out.push(byCls[a.classId]); }
          byCls[a.classId].list.push(a);
        } else out.push({ kind: a.kind, title: a.title, list: [a] });
      });
    out.forEach((g) => { g.ids = g.list.map((a) => a.id).join(","); });
    return out;
  }
  function offGroupRow(g) {
    if (g.list.length === 1) return offNoticeRow(g.list[0]);
    const a0 = g.list[0], c = cls(a0.classId);
    const when = g.list.map((a) => { const sl = slot(a.slotId); return sl ? `${dlabel(sl.date)} ${t12(sl.time)}` : ""; }).filter(Boolean).join(" · ");
    return `<div class="todo-row off-row" data-off="${g.ids}"><span class="ic">${IC[ALERT_IC[a0.kind] || "alert"]}</span>
    <span class="tr-t"><b>${g.title}</b><span class="off-body">예약한 수업 ${g.list.length}개가 열리지 않아요 · <b>남은 횟수는 그대로</b><br>${when}${c && c.closedReason ? `<br>이유: ${esc(c.closedReason)}` : ""}</span>
    <span class="off-acts"><button type="button" class="btn sm primary" onclick="App.offAck('${g.ids}')">확인했어요</button>
    <a class="btn sm ghost" href="#/m/book">다른 수업 예약하기 ›</a></span></span></div>`;
  }
  const ALERT_IC = { sub_ask: "users", sub_wait: "users", leave_done: "users", recur_weekday: "cal", recur_time: "clock", recur_skip: "alert",
    refund: "won", freeze: "pause", freeze_end: "unlock", sub_teacher: "users", teacher_change: "users", assign: "users",
    // v2.65: «회원에게 알림이 갔어요»라고 말만 하던 토스트 지점을 실제 레코드로 승격한 것들
    class_closed: "ban", center_cancel: "ban", waitlist_promoted: "calCheck", booking_confirmed: "calCheck", prop_canceled: "mail",
    
    bk_new: "calCheck", bk_cancel: "ban", bk_move: "clock", bk_out: "clock", asg_new: "users", asg_out: "users", handover: "users", cls_new: "users", cls_out: "users", cls_ok: "users", tch_yes: "users", cls_closed: "ban",
    sub_in: "users", sub_out: "users", sub_ask: "users", sub_undo: "users", sub_back: "users", sub_closed: "ban", slot_off: "cal", slot_move: "clock", slot_new: "cal",
    req_ok: "calCheck", req_no: "mail", req_closed: "mail", req_moved: "mail", req_hold: "mail", prop_yes: "calCheck", prop_no: "mail", offer: "clock", offer_late: "clock", waitlist_out: "clock",
    dispute_done: "clip", auto_done: "clip", auto_undo: "clip", attend_done: "clip", short_done: "clip", noshow: "alert", noshow_due: "alert", noshow_done: "alert", teacher_off: "cal" };

  // ══ v2.36: 회원이 보내는 «시간 얘기»는 2종 ══
  //   kind "request" = 일정 요청 (시간표 없는 수업의 첫 시간 잡기, v2.35 용어)
  //   kind "change"  = 일정 변경 요청 (이미 확정된 1:1 예약의 시간을 옮겨 달라고 하기 — 신설)
  // 옛 데이터엔 kind가 없어 request로 본다. 방향 표기: 회원→선생님=요청 / 선생님→회원=제안.
  const isArrReq = (a) => (a.kind || "request") === "request";
  const mArrs = () => DB.arranges.filter(isArrReq);            // 일정 요청만
  const mChgs = () => DB.arranges.filter((a) => a.kind === "change"); // 일정 변경 요청만
  const optsLabel = (n) => negoOpts(n).map((o) => `${dlabel(o.date)} ${t12(o.time)}`).join(" · ");
  // 일정 요청(회원발) — 상태 표현으로서의 «조율 대기»·«선생님 확인 중»은 폐기, «수락 대기»로 통일
  function arrBadge(a) {
    const st = negoState(a); // v2.30: 만료는 제안과 같은 공통 파생 규칙
    const chg = a.kind === "change"; // v2.36: 변경 요청은 «원래 예약이 어떻게 되는지»를 항상 함께 적는다
    if (st === "accepted") return st4("ok", chg ? `선생님이 좋다고 해 ${dlabel(a.date)} ${t12(a.time)}${joP(t12(a.time), "으로")} 옮겨졌어요` : "선생님이 좋다고 했어요");
    if (st === "declined") return st4("end", `선생님이 안 된다고 했어요${a.declineReason ? ` · 사유: ${esc(a.declineReason)}` : ""}${chg ? " · 원래 예약은 그대로예요" : ""}`);
    if (st === "canceled" && a.canceledBy === "system") return st4("end", NEGO_CLOSE[a.closeReason] || "더 답할 일이 없어 닫혔어요");
    if (st === "canceled") return st4("end", chg ? "변경 요청을 취소했어요" : "요청을 취소했어요");
    if (st === "expired") return st4("end", chg ? "희망하신 시간이 모두 지나 종료됐어요 · 원래 예약은 그대로예요" : "희망하신 시간이 지나 요청이 만료됐어요");
    if (arrHeld(a)) return st4("wait", "담당 선생님 배정 중 · 정해지면 그 선생님에게 전달돼요");
    return st4("wait", chg ? "선생님 답을 기다리는 중" : "선생님 답 기다림"); // v2.76: 희망 시간은 카드 둘째 줄이 이미 말한다(반복 삭제)
  }
  // ══ v2.36: 회원 «내 예약» 상태 배지 = 4종만 ══
  // 답변 필요(내가 눌러야 넘어감) / 확정 / 대기 중(상대·센터를 기다림) / 종료. 같은 뜻에 다른 단어를 쓰지 않는다.
  // 세부 사유는 기존 bkBadge·arrBadge의 보조 텍스트를 그대로 재사용한다(문구 SSOT 유지).
  // v2.74: 회원 배지 = «예약됨 · 대기 N번 · 확인 필요 · 끝남» (+ 쉬기·그만하기 통보는 «쉬어요»·«수업 끝»)
  const M4 = { need: ["확인 필요", "b-rose"], ok: ["예약됨", "b-green"], wait: ["기다림", "b-warn"], end: ["끝남", "b-gray"] };
  const m4 = (key, sub, danger, label) => ({ tier: key === "end" ? "end" : key === "ok" ? "ok" : danger ? "bad" : "wait", label: label || M4[key][0], badge: danger ? "b-danger" : M4[key][1], sub: sub || "" });
  function mBkBadge(b, endedRow) {
    const bd = bkBadge(b, endedRow); // 보조 텍스트는 그대로 — 라벨만 4종 어휘로 바꾼다
    if (endedRow) return m4(bd.tier === "ok" ? "ok" : "wait", bd.sub, false, bd.label);
    if (b.status === "confirm_wait") return m4("need", bd.sub);
    // v2.74: 결석(노쇼)은 회원이 할 일이 아니다 — 출석했을 때만 이의. «확인 필요» 배지·할 일 숫자에서 뺀다.
    if (b.status === "noshow_wait") return m4("end", bd.sub, true, "결석(노쇼)");
    if (b.status === "booked") return m4("ok", bd.sub);
    if (offerOn(b)) return m4("need", `자리가 났어요 · ${offerT(b)}까지 답해 주세요`, false, "답 필요");
    if (b.status === "waitlisted") return m4("wait", bd.sub, false, `대기 ${b.pos}번`);
    if (b.status === "disputed") return m4("wait", bd.sub, false, "이의");
    if (["forfeited", "noshow_final"].includes(b.status)) return m4("end", bd.sub, true);
    if (b.status === "class_closed") return m4("end", bd.sub, false, "수업 끝");
    if (b.status === "canceled" && b.cancelReason === "recur_skip") return m4("end", bd.sub, false, "쉬어요");
    return m4("end", bd.sub);
  }
  // v3.00: 자리가 났어요 — 홈·내 예약·수업 상세가 같은 줄을 쓴다
  const offerRow = (b) => { const s = slot(b.slotId);
    return `<div class="todo-row off-row" data-offer="${b.id}"><span class="ic">${IC.clock}</span><span class="tr-t"><b>자리가 났어요 · 예약할까요?</b>
      <span class="off-body">${sLine(s)}<br>${offerT(b)}까지 답이 없으면 다음 분에게 넘어가요.<br>${offerWarn(b)}.</span>
      <span class="off-acts"><button type="button" class="btn sm primary" onclick="App.offerYes('${b.id}')">예약할게요</button><button type="button" class="btn sm ghost" onclick="App.offerNo('${b.id}')">안 할게요</button></span></span></div>`; };
  const myOffers = () => myBk().filter(offerOn);
  const mArrBadge = (a) => { const bd = arrBadge(a); return m4(negoState(a) === "pending" ? "wait" : negoState(a) === "accepted" ? "ok" : "end", mHeld(a) ? HELD_T : bd.sub); };
  const mPropBadge = (p) => { const st = negoState(p); return m4(st === "pending" ? "need" : st === "accepted" ? "ok" : "end"); };
  // 회원이 읽는 문장이라 주어를 회원으로 맞춘다 — 선생님 화면의 «거절됨/철회함»을 그대로 쓰면 누가 한 일인지 헷갈린다.
  const M_PROP_SUB = { accepted: "좋다고 해서 예약이 잡혔어요", declined: "안 된다고 했어요", canceled: "선생님이 제안을 철회했어요", expired: "답하지 않아 기한이 지났어요" };
  // 완료 보고·수강 확인 12종 → 4계열. 사유는 rpSub로 내린다.
  function rpSub(r) {
    const auto = r.status === "pending" ? autoConfirmHoursOf(r) : DB.policy.autoConfirmHours; // v2.58: 보고 시점 스냅샷
    switch (r.status) {
      // v2.58: 출석 체크 차감이 실패한 건(잔여 0회)은 «처리 보류» 사유가 먼저 보여야 한다
      case "pending": return `${(r.label || "").startsWith("이의 확인 중") ? `${esc(r.label)} · ` : ""}${DB.policy.methodApp ? "회원 폰으로 확인 요청이 갔어요" : "회원이 현장 QR을 스캔하면 확인돼요"} · ${auto ? `응답이 없으면 보고 ${auto}시간 뒤 자동 확인` : "자동 확인 없이 센터가 직접 처리"}`;
      case "confirmed": return `${t12text(r.at)}${r.method ? ` · 수단: ${methodLabel(r.method)}` : ""}`;
      case "auto": return `회원이 응답하지 않아 자동 확인됐어요 · 수단: ${methodLabel(r.method || "auto")}`;
      case "noshow_wait": return `${dTie(noshowDeadline(r))}까지 이의가 없으면 자동 확인되고 횟수가 차감돼요${r.noshowMemo ? ` · 선생님 메모: ${esc(r.noshowMemo)}` : ""}`;
      case "disputed": return `${t12text(r.at)} · 센터가 회원·선생님 말을 보고 정해요`; // v2.77: 말은 아래 두 칸(dispVoicesHtml)에
      // v2.59: 차감 없음 정책으로 종결된 노쇼 — «기록» 탭에만 남는 종결 행
      case "noshow_no_deduct": return `${t12text(r.at)} · 센터 정책에 따라 결석(노쇼)은 차감 없이 종결됐어요`;
      case "noshow_final": return r.autoFinal ? "이의 없이 자동 확인 · 1회 차감"
        : (r.label || "").indexOf("받아들이지 않음") >= 0 ? "센터가 이의를 받아들이지 않았어요 · 1회 차감" : "센터가 결석(노쇼)으로 확정했어요 · 1회 차감";
      default: return r.label || "";
    }
  }
  function rpBadge(r) {
    if (r.status === "disputed" || r.status === "noshow_final") return st4("bad", rpSub(r), r.status === "disputed" ? "이의" : "결석(노쇼)");
    if (r.status === "pending" || r.status === "noshow_wait") return st4("wait", rpSub(r), r.status === "pending" ? "확인 기다림" : "결석(노쇼)");
    if ((r.label || "").indexOf("받아들이지 않음") >= 0 && r.deducted) return st4("bad", rpSub(r), "이의 안 받아들임");
    return st4("end", rpSub(r));
  }
  // 보조 텍스트 렌더 — «문제» 계열만 빨강, 나머지는 --text-muted
  const subHtml = (bd) => (bd.sub ? `<div class="row-sub${bd.tier === "bad" ? " bad" : ""}">${bd.sub}</div>` : "");
  // ══ v2.77: 이의 한 건에 회원 말·선생님 말을 나란히 — 판단은 지금처럼 센터만 ══
  //   r.disputeReason = 회원이 이의 낼 때 적은 말 · r.teacherNote/teacherNoteAt = 선생님 «내 의견 보내기»(한 번, 고쳐 보내기 가능)
  //   r.centerNote = 센터가 판단할 때 남긴 한마디(선택). [SERVER] 선생님 의견은 그 수업 진행자 본인만 쓸 수 있다(rMine 과 같은 판정).
  const rpDescOf = (r) => (r.slotId ? slotDesc(slot(r.slotId)) : esc(r.desc || ""));
  function dispVoicesHtml(r, role) {
    const t = rTeacher(r);
    const tLabel = t ? `${esc(tName(t))} 선생님` : "선생님";
    const tv = r.teacherNote
      ? `<p class="dv-q">"${esc(r.teacherNote)}"</p><span class="dv-at">${t12text(r.teacherNoteAt)}</span>`
      : `<p class="dv-none">${role === "t" ? "아직 보내지 않았어요" : "아직 의견이 없어요"}</p>`;
    return `<div class="dv-grid">
      <div class="dv"><span class="dv-h">회원 · ${esc(r.member)}</span>${r.disputeReason ? `<p class="dv-q">"${esc(r.disputeReason)}"</p>` : `<p class="dv-none">적은 말 없이 이의를 냈어요</p>`}</div>
      <div class="dv"><span class="dv-h">${role === "t" ? "내 의견" : tLabel}</span>${tv}</div></div>
      ${r.centerNote ? `<div class="dv-center"><span class="dv-h">센터 한마디</span><p class="dv-q">"${esc(r.centerNote)}"</p></div>` : ""}`;
  }
  // 선생님이 의견을 낼 수 있는 이의 — 센터가 아직 판단 전이고, 내가 진행한 수업
  const tDispOpen = () => DB.reports.filter((r) => r.status === "disputed" && rMine(r));
  // 확정 후 이의제기 가능 기간
  function disputeOpen(b) {
    if (["confirm_wait", "noshow_wait"].includes(b.status)) return !nsLate(b);
    if (b.status !== "confirmed") return false;
    // v2.58: 센터가 이미 기각한 건은 같은 회차로 다시 이의를 걸 수 없다(무한 보류 루프 방지)
    if (DB.reports.some((r) => r.bookingId === b.id && r.disputeRejected)) return false;
    if (!DB.reports.some((r) => r.bookingId === b.id)) return false; // v2.77: 보고 기록 없는 예약엔 «이의» 버튼을 안 띄운다(눌러도 «보고 기록이 없어요»로 끝나던 길)
    const s = slot(b.slotId);
    return s && addDays(s.date, DB.policy.disputeDays) >= DB.TODAY;
  }

  // ══ v2.30: 일정 협상 단일 모델 (schedule_negotiations) ══
  // 회원발 «일정 요청»(initiator=member·kind=request)과 선생님발 «제안»(initiator=teacher·kind=change/slot/alt)은
  // 같은 개념이라 DB.negos 한 테이블에 있다. DB.arranges/DB.proposals는 initiator로 나눈 호환 뷰(data.js).
  //   ① 만료 = 저장값이 아니라 공통 파생 — 일정 요청에만 만료가 없어 지난 희망일이 영원히 인박스에 남던 비대칭 해소.
  //   ② canceled는 canceledBy로 행위자를 구분 — 같은 값이 «회원 취소»·«선생님 철회»를 뜻하던 어휘 충돌 해소.
  //   ③ 거절 사유 필드도 declineReason 하나로 통일(옛 arranges.reason 폐기).
  //   ④ 폐강 cleanup은 negoCloseClass 한 곳에서 양쪽을 함께 처리.
  const negoAt = (n) => new Date(`${n.date}T${n.time}:00+09:00`);
  // v2.36: «일정 변경 요청»은 희망 일시를 최대 3개까지 보낼 수 있다 — 마지막 후보까지 지나야 만료다.
  // opts가 없는 건(기존 1개짜리)은 date·time 하나짜리로 본다 — 옛 데이터와 결과가 같다.
  const negoOpts = (n) => (n.opts && n.opts.length ? n.opts : [{ date: n.date, time: n.time }]);
  const negoLastAt = (n) => negoOpts(n).map((o) => new Date(`${o.date}T${o.time}:00+09:00`)).sort((a, b) => b - a)[0];
  const negoState = (n) => (n.status === "pending" && negoLastAt(n) <= NOW ? "expired" : n.status);
  const negoParent = (n) => (n.parentId ? DB.negos.find((x) => x.id === n.parentId) : null);
  const negoPendingOfClass = (cid) => DB.negos.filter((n) => n.classId === cid && negoState(n) === "pending");
  // 폐강 시 대기 중인 협상 전건 자동 거절 — 예전엔 일정 요청만 처리하고 제안은 pending으로 남았다.
  //   told = 이 수업이 끝났다는 알림을 방금 받은 회원 — 요청이 닫혔다는 소식을 또 보내지 않는다
  function negoCloseClass(cid, reason, told) {
    // 저장 상태 기준 — 만료로 파생 표시되던 잔재까지 함께 종결시킨다(스위퍼가 없는 시험판 대응).
    DB.negos.filter((n) => n.classId === cid && n.status === "pending")
      .forEach((n) => {
        const live = negoState(n) === "pending";
        n.status = "declined"; n.declineReason = "수업 그만하기: " + reason;
        if (!live) return;
        n.seen = true; // 아래 알림이 대신 알린다
        if (!(told && told.has(n.memberId))) { if (told) told.add(n.memberId);
          alertPush(n.memberId, "req_closed", `${ttl(clsTitle(cid))} 수업이 끝났어요`, `${n.initiator === "member" ? "보낸 요청" : "받은 제안"}도 함께 닫혔어요 · 이유: ${esc(reason)}`, { classId: cid, negoId: n.id }); }
        if (n.kind === "teacher_change") tTell(n.teacherId, "sub_closed", `<b>${ttl(clsTitle(cid))}</b> · ${esc(memberName(n.memberId))}님`, { one: "수업이 끝나 맡기로 한 일이 취소됐어요", many: () => "수업이 끝나 맡기로 한 일이 취소됐어요", go: "#/t/schedule", cid: classCenter(cls(cid)) });
      });
  }
  const propAt = negoAt;
  const propState = negoState;
  const PROP_KIND = { change: ["시간 제안", "b-rose"], slot: ["시간 제안", "b-blue"], alt: ["시간 제안", "b-warn"],
    teacher_change: ["담당 선생님 변경", "b-warn"] };

  // ══════════ v2.65 ⭐ 1:1 회원 동의 = negos 에 kind 하나 추가 ══════════
  // **1:1은 회원 동의를 받고, 그룹은 통보로 충분하다.** 대강·담당 교체 양쪽에 같이 적용한다.
  // DB.negos 는 «한쪽이 제안 → 상대가 수락/거절 → 수락 전엔 아무것도 확정 안 됨»이 이미 완성된 구현체다.
  //   → 알림 시스템을 새로 만들지 않고도 1:1 동의가 회원 화면에 즉시 뜬다.
  // ⛔침묵을 동의로 처리하지 않는다(노쇼 자동확정의 «무응답 = 동의» 패턴을 여기 쓰지 마라).
  //   대신 회차 시작·적용일까지 답이 없으면 선생님이 헛걸음하므로 «자동 취소»로 닫는다(sweepTeacherChange).
  //   subKind: "sub"(대강 — 그 회차만) | "class"(담당 교체 — 앞으로 전부)
  const tchNegos = () => DB.negos.filter((n) => n.kind === "teacher_change");
  const myTchNegos = () => tchNegos().filter((n) => n.memberId === DB.me.member);
  const myTchPending = () => myTchNegos().filter((n) => negoState(n) === "pending");
  // 그 회차에 걸린 «대강 동의 대기» — 있으면 아직 대강이 확정되지 않았다(slot.teacherId 는 아직 안 박혔다).
  const tchPendingOfSlot = (slotId) => tchNegos().find((n) => n.subKind === "sub" && n.slotId === slotId && negoState(n) === "pending") || null;
  const tchPendingOfClass = (classId) => tchNegos().filter((n) => n.subKind === "class" && n.classId === classId && negoState(n) === "pending");
  const isPrivateCls = (c) => !!c && c.kind === "private";
  // 동의가 끝나 «처리해야 하는데 아직 안 닫힌» 건 — 거절·무응답. 센터 «해야 할 일»에 올린다.
  const tchNeedsClose = () => tchNegos().filter((n) => !n.closedAt && (n.status === "declined" || negoState(n) === "expired"));

  const PROP_ST = { pending: ["답 기다림", "b-warn"], accepted: ["좋다고 함 · 예약됨", "b-green"], declined: ["안 된다고 함", "b-gray"], canceled: ["철회함", "b-gray"], expired: ["기한 만료", "b-gray"] };
  // v2.77 (선생님): 선생님이 보낸 제안의 결과는 «회원이 …» — 받은 요청의 «내가 …»(ARR_ST)와 한 글자 차이로 헷갈리지 않게
  const T_PROP_ST = { accepted: "회원이 좋다고 함 · 예약됨", declined: "회원이 안 된다고 함", canceled: "내가 철회함", expired: "기한 만료" };
  const myProps = () => DB.proposals.filter((p) => p.memberId === DB.me.member);
  const myPendingProps = () => myProps().filter((p) => propState(p) === "pending");
  const tSentProps = () => DB.proposals.filter((p) => p.teacherId === DB.me.teacher);
  // v2.36: 변경 요청은 회원·선생님 양방향이라 협상 전체를 본다 — 한쪽이 보낸 게 대기 중이면 반대쪽도 새로 못 보낸다.
  const changeInFlight = (bkId) => DB.negos.find((p) => p.bookingId === bkId && p.kind === "change" && negoState(p) === "pending");
  const pendingChangeFor = (bkId) => !!changeInFlight(bkId);
  // v2.65 담당 변경 동의 아이템 — 일정 제안(propItemHtml)과 같은 tl-item 문법. 시간이 아니라 «사람»이 바뀐다.
  function tchItemHtml(n) {
    const c = cls(n.classId);
    const st = negoState(n);
    const [sl, sb] = PROP_ST[st];
    const s = n.slotId ? slot(n.slotId) : null;
    return `<div class="tl-item"><span class="grow">${faceHead(av("t", n.teacherId, "m"), `<b>${esc(centerNameOf(c ? classCenter(c) : DB.center.id))}</b> · ${esc(c ? c.title : "")}
      <span class="badge b-warn">${n.subKind === "sub" ? "대강 동의" : "담당 변경 동의"}</span>`)}
      <div class="pp-shift"><span class="old">${nbT(esc((teacher(n.fromTeacherId) || {}).name || ""))}</span><span class="arw">→</span><span class="new">${nbT(esc((teacher(n.teacherId) || {}).name || ""))}</span></div>
      <div class="muted small mt4">${n.subKind === "sub" && s ? `${dlabel(s.date)} ${t12(s.time)} 이 수업만` : `${dTie(n.date)}부터 앞으로 전부`}${n.memo ? ` · "${esc(n.memo)}"` : ""}</div>
      ${st === "pending" ? `<div class="mt4"><span class="badge b-rose">답변 필요</span></div>
        <div class="muted small">${n.subKind === "sub" ? "동의하지 않으면 이 수업 예약이 취소돼요. 횟수는 깎이지 않아요." : "동의하지 않으면 앞으로 예약이 취소돼요. 멤버십은 그대로 남아요."}</div>
        <div class="btn-row"><button class="btn sm primary" onclick="App.tchMemberAccept('${n.id}')">동의</button>
        <button class="btn sm ghost" onclick="App.tchMemberDeclineAsk('${n.id}')">동의하지 않기</button></div>`
      : `<div class="mt4"><span class="badge ${sb}">${st === "expired" ? "무응답으로 종료" : sl}</span>${n.declineReason ? ` <span class="muted small">사유: ${esc(n.declineReason)}</span>` : ""}</div>`}
    </span></div>`;
  }
  // 인박스 공통 아이템 — side: "m"(회원 받은 제안) | "t"(선생님 보낸 제안). 구성·스타일=일정 요청함(tl-item)과 통일.
  // v3.00: 좋다고 해 잡힌 예약이 그 뒤 취소됐으면 «예약이 잡혔어요»라고 하지 않는다
  const propNow = (p) => { if (p.status !== "accepted") return ""; const b = DB.bookings.find((x) => (p.bookingId ? x.id === p.bookingId : x.fromNego === p.id));
    return b && ["canceled", "class_closed", "forfeited"].includes(b.status) ? "좋다고 했지만 그 예약은 나중에 취소됐어요" : ""; };
  function propItemHtml(p, side) {
    const c = cls(p.classId);
    const st = propState(p);
    // v2.71: 회원에겐 «새 일정 제안 / 대안 시간 제안 / 일정 변경 제안» 세 이름 대신 «선생님이 시간을 제안했어요» 하나
    const [kl, kb] = side === "m" && p.kind !== "teacher_change" ? ["시간 제안", "b-blue"] : PROP_KIND[p.kind];
    const [sl, sb] = PROP_ST[st];
    const who = side === "m" ? (p.kind === "teacher_change" ? nbT(esc(tName(p.teacherId))) : `<span class="nb">${esc(tName(p.teacherId))} 선생님이</span> 시간을 제안했어요`) : `${esc(memberName(p.memberId))} 회원`;
    const arr = negoParent(p);
    const sysEnd = st === "canceled" && p.canceledBy === "system" ? NEGO_CLOSE[p.closeReason] || "더 답할 일이 없어 닫혔어요" : "";
    return `<div class="tl-item"><span class="grow">${faceHead(side === "m" ? av("t", p.teacherId, "m") : av("m", p.memberId, "m"), `<b>${who}</b> <span class="badge ${kb}">${kl}</span>`,
        seg([c ? ttl(c.title) : "", side === "t" && c && tCtrOn(classCenter(c)) ? esc(centerNameOf(classCenter(c))) : ""]))}<div class="pp-shift">${p.kind === "change" ? `<span class="old">${p.origDesc || "기존 일정"}</span><span class="arw">→</span>`
        : arr ? `<span class="old">희망 ${dlabel(arr.date)} ${t12(arr.time)}</span><span class="arw">→</span>` : ""}<span class="new">${dlabel(p.date)} ${t12(p.time)}</span></div>
      ${p.note ? `<div class="muted small mt4">"${esc(p.note)}"</div>` : ""}
      <div class="muted small">${t12text(p.at)} 제안</div>
      ${st === "pending" && side === "m" ? `<div class="mt4"><span class="badge b-rose">답변 필요</span></div>
        <div class="btn-row">
        <button class="btn sm primary" onclick="App.propAccept('${p.id}')">좋아요</button>
        <button class="btn sm ghost" onclick="App.propDeclineAsk('${p.id}')">안 돼요</button></div>
        <div class="muted small mt4">${p.kind === "change" ? `좋아요를 누르면 예약이 ${dlabel(p.date)} ${t12(p.time)}${joP(t12(p.time), "으로")} 바뀌어요` : `좋아요를 누르면 ${dlabel(p.date)} ${t12(p.time)}에 예약돼요`}</div>`
      : st === "pending" ? `<div class="mt4"><span class="badge ${sb}">회원 ${sl}</span></div>
        <div class="btn-row"><button class="btn sm ghost" onclick="App.propCancelAsk('${p.id}')">제안 철회</button></div>`
      : `<div class="mt4">${side === "m" ? `<span class="badge ${propNow(p) ? "b-gray" : mPropBadge(p).badge}">${propNow(p) ? "취소됨" : mPropBadge(p).label}</span> <span class="muted small">${sysEnd || propNow(p) || M_PROP_SUB[st] || ""}</span>` : `<span class="badge ${sb}${T_PROP_ST[st] ? " say" : ""}">${sysEnd || (propNow(p) && "좋다고 함 · 나중에 취소됨") || T_PROP_ST[st] || sl}</span>${st === "expired" ? ` <span class="muted small">제안한 시간이 지나 자동으로 종료됐어요</span>` : ""}`}${st === "declined" && p.declineReason ? ` <span class="muted small">사유: ${esc(p.declineReason)}</span>` : ""}</div>`}
    </span></div>`;
  }

  // v2.36: 변경 요청 폼이 열려 있는 동안의 맥락(수업·기존 회차) — 겹침 미리보기에서 쓴다.
  let mchCtx = null;
  const mchRead = () => [0, 1, 2].map((i) => ({
    date: (document.getElementById("mc-d" + i) || { value: "" }).value,
    time: (document.getElementById("mc-t" + i) || { value: "" }).value,
  })).filter((o) => o.date && o.time);

  // ── v2.25 공통 라인 아이콘(선생님·센터 화면을 회원 화면과 같은 디자인 시스템으로) ──
  // 장식용 이모지를 전부 대체 — stroke=currentColor라 배너·탭·버튼의 색을 그대로 따라간다.
  const svgIc = (d, extra) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}${extra || ""}</svg>`;
  const IC = {
    search: svgIc(`<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>`),
    home: svgIc(`<path d="M3.5 10.5 12 3.5l8.5 7"/><path d="M5.5 9.5V20a.8.8 0 0 0 .8.8h11.4a.8.8 0 0 0 .8-.8V9.5"/><path d="M9.8 20.5v-5.6a.8.8 0 0 1 .8-.8h2.8a.8.8 0 0 1 .8.8v5.6"/>`),
    cal: svgIc(`<rect x="3.5" y="5" width="17" height="16" rx="2.5"/><path d="M3.5 10h17M8 2.8v4M16 2.8v4"/>`),
    calCheck: svgIc(`<rect x="3.5" y="5" width="17" height="16" rx="2.5"/><path d="M3.5 10h17M8 2.8v4M16 2.8v4"/><path d="m9.5 15.5 2 2 3.5-3.8"/>`),
    today: svgIc(`<rect x="3.5" y="5" width="17" height="16" rx="2.5"/><path d="M3.5 10h17M8 2.8v4M16 2.8v4"/><circle cx="12" cy="15.5" r="2.1"/>`),
    mail: svgIc(`<rect x="3" y="5.5" width="18" height="13" rx="2.5"/><path d="m3.8 7.2 7.3 5.3a1.5 1.5 0 0 0 1.8 0l7.3-5.3"/>`),
    clip: svgIc(`<path d="M9 4.5h6M8.5 3h7a1 1 0 0 1 1 1v1.5h1.8a1.7 1.7 0 0 1 1.7 1.7V19a1.7 1.7 0 0 1-1.7 1.7H5.7A1.7 1.7 0 0 1 4 19V7.2a1.7 1.7 0 0 1 1.7-1.7h1.8V4a1 1 0 0 1 1-1Z"/><path d="m9 13.4 2 2 4-4.4"/>`),
    alert: svgIc(`<path d="M12 4.2 2.9 19.3h18.2Z"/><path d="M12 10v4"/><circle cx="12" cy="16.9" r=".9" fill="currentColor" stroke="none"/>`),
    info: svgIc(`<circle cx="12" cy="12" r="8.7"/><path d="M12 11.2v5.1"/><circle cx="12" cy="8.1" r=".95" fill="currentColor" stroke="none"/>`),
    ban: svgIc(`<circle cx="12" cy="12" r="8.7"/><path d="m6.2 6.2 11.6 11.6"/>`),
    bell: svgIc(`<path d="M18 9.5a6 6 0 1 0-12 0c0 5-2 6.5-2 6.5h16s-2-1.5-2-6.5Z"/><path d="M13.7 19.4a2 2 0 0 1-3.4 0"/>`),
    lock: svgIc(`<rect x="4.5" y="10.5" width="15" height="10" rx="2.3"/><path d="M8 10.5V7.7a4 4 0 0 1 8 0v2.8"/>`),
    unlock: svgIc(`<rect x="4.5" y="10.5" width="15" height="10" rx="2.3"/><path d="M8 10.5V7.7a4 4 0 0 1 7.6-1.8"/>`),
    clock: svgIc(`<circle cx="12" cy="12" r="8.7"/><path d="M12 6.9V12l3.3 2"/>`),
    bolt: svgIc(`<path d="M13.2 2.8 4.8 13.4h6L10.8 21.2l8.4-10.6h-6Z"/>`),
    users: svgIc(`<circle cx="9.2" cy="8.4" r="3.5"/><path d="M2.9 19.8a6.4 6.4 0 0 1 12.6 0"/><path d="M16.3 5.3a3.5 3.5 0 0 1 0 6.6M17.6 14.4a6.4 6.4 0 0 1 3.6 5.4"/>`),
    won: svgIc(`<circle cx="12" cy="12" r="8.7"/><path d="M7.6 9.1 9.5 15l2.5-4.6 2.5 4.6 1.9-5.9M7 11.4h10"/>`),
    ticket: svgIc(`<path d="M3.5 9V7a1.5 1.5 0 0 1 1.5-1.5h14A1.5 1.5 0 0 1 20.5 7v2a2.5 2.5 0 0 0 0 5v2a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 16v-2a2.5 2.5 0 0 0 0-5Z"/><path d="M14 6v2.4M14 11v2M14 15.6V18" stroke-dasharray="0.1 3.2"/>`),
    receipt: svgIc(`<path d="M5.5 3.5h13V20.6l-2.2-1.4-2.2 1.4-2.1-1.4-2.1 1.4-2.2-1.4-2.2 1.4Z"/><path d="M9 8.2h6M9 11.8h6M9 15.4h3.6"/>`),
    gear: svgIc(`<circle cx="12" cy="12" r="3.1"/><path d="M19.6 14.2a1.5 1.5 0 0 0 .3 1.7l.1.1a1.8 1.8 0 1 1-2.6 2.6l-.1-.1a1.5 1.5 0 0 0-2.6 1.1v.2a1.8 1.8 0 1 1-3.6 0v-.1a1.5 1.5 0 0 0-2.6-1.1l-.1.1a1.8 1.8 0 1 1-2.6-2.6l.1-.1a1.5 1.5 0 0 0-1.1-2.6h-.2a1.8 1.8 0 1 1 0-3.6h.1a1.5 1.5 0 0 0 1.1-2.6l-.1-.1a1.8 1.8 0 1 1 2.6-2.6l.1.1a1.5 1.5 0 0 0 2.6-1.1v-.2a1.8 1.8 0 1 1 3.6 0v.1a1.5 1.5 0 0 0 2.6 1.1l.1-.1a1.8 1.8 0 1 1 2.6 2.6l-.1.1a1.5 1.5 0 0 0 1.1 2.6h.2a1.8 1.8 0 1 1 0 3.6h-.1a1.5 1.5 0 0 0-1.4.9Z"/>`),
    down: svgIc(`<path d="M12 3.8v11.4M7.4 10.9 12 15.5l4.6-4.6"/><path d="M4.5 18.4v.9a1.5 1.5 0 0 0 1.5 1.5h12a1.5 1.5 0 0 0 1.5-1.5v-.9"/>`),
    link: svgIc(`<path d="M10 13.6a3.8 3.8 0 0 0 5.7.4l2.6-2.6a3.8 3.8 0 0 0-5.4-5.4l-1.5 1.5"/><path d="M14 10.4a3.8 3.8 0 0 0-5.7-.4l-2.6 2.6a3.8 3.8 0 0 0 5.4 5.4l1.5-1.5"/>`),
    pause: svgIc(`<rect x="6.5" y="4.5" width="4" height="15" rx="1.4"/><rect x="13.5" y="4.5" width="4" height="15" rx="1.4"/>`),
    gift: svgIc(`<rect x="3.4" y="8.6" width="17.2" height="4.2" rx="1.2"/><path d="M4.8 12.8v6.4a1.4 1.4 0 0 0 1.4 1.4h11.6a1.4 1.4 0 0 0 1.4-1.4v-6.4M12 8.6v12"/><path d="M12 8.6S10.8 3.4 8.3 3.4a2.3 2.3 0 0 0 0 5.2Zm0 0s1.2-5.2 3.7-5.2a2.3 2.3 0 0 1 0 5.2Z"/>`),
    phone: svgIc(`<rect x="6.5" y="2.6" width="11" height="18.8" rx="2.6"/><path d="M10.6 18.6h2.8"/>`),
    fwd: svgIc(`<path d="M4 6.2 11 12l-7 5.8Z"/><path d="M12.8 6.2 19.8 12l-7 5.8Z"/>`),
    empty: svgIc(`<rect x="3.5" y="5" width="17" height="16" rx="2.5"/><path d="M3.5 10h17M8 2.8v4M16 2.8v4"/><path d="M9.4 15.4h5.2"/>`),
  };
  IC.check = svgIc(`<path d="m5 12.5 4.5 4.5L19 7.5"/>`); // v2.77 «이 시간 비어 있어요»
  IC.plus = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>`;
  const icb = (k) => `<span class="ic">${IC[k]}</span>`;      // 배너 앞 아이콘
  const ici = (k) => `<span class="ic-inline">${IC[k]}</span>`; // 버튼·문장 안 아이콘

  // ── 셸 렌더 ──
  const ROLE_LABEL = { m: "회원", t: "선생님", c: "센터" };
  const TABS = {
    // v2.41: «멤버십» 탭 제거 — 홈 «내 멤버십» 섹션과 카드·구매 버튼이 완전 중복이었다.
    // v2.46: 예약 탭 진입 = «내 예약» 세그(#/m/book/mine) — 해야 할 일·다가오는 예약이 먼저 보인다.
    m: [["#/m/home", "홈"], ["#/m/book/mine", "예약"], ["#/m/history", "내역"]],
    // v2.36: «요청» 탭 제거 → «일정» 탭 안 세그먼트로 흡수. 모바일에서 5칸은 이미 빡빡했다.
    // v2.82: «설정» 탭 신설 — 내 수업 관리·알림·내 정보·소속 센터를 한 곳에. 탭 이름이 전부 두 글자라 360 폭에도 한 줄.
    t: [["#/t/home", "오늘"], ["#/t/schedule", "일정"], ["#/t/report", "보고"], ["#/t/earnings", "정산"], ["#/t/settings", "설정"]],
    // v2.43: «예약» 탭 제거 → «수업» 탭 안 세그먼트로 흡수(선생님 v2.36과 같은 패턴). 5칸→4칸.
    c: [["#/c/home", "홈"], ["#/c/classes", "수업"], ["#/c/settlement", "정산"], ["#/c/policy", "설정"]],
  };
  // v2.82: 탭 밖 경로 중 «설정» 탭 소속인 것 — 수업 상세(내 수업에서 들어감)는 설정 탭이 켜진다
  const TAB_OWNER = { "#/m/alerts": "#/m/home", "#/t/alerts": "#/t/home", "#/c/alerts": "#/c/home", "#/t/class": "#/t/settings", "#/t/members": "#/t/home", "#/m/teacher": "#/m/home", "#/c/assign": "#/c/home", "#/c/find": "#/c/home", "#/c/review": "#/c/home", "#/c/short": "#/c/home", "#/c/leave": "#/c/policy", "#/t/leave": "#/t/settings",
    // v3.14: 선생님도 수업 만들기·시간 겹친 수업·수업 상세·시간 제안은 일정이 켜진다
    "#/t/create": "#/t/schedule", "#/t/overlaps": "#/t/schedule", "#/t/slot": "#/t/schedule", "#/t/propose": "#/t/schedule",
    // v3.11: 센터 화면은 어디든 메뉴 한 칸이 켜진다. 선생님 관리=설정, 할 일·기록에서 들어가는 곳=홈, 수업 만들기·상세=수업
    "#/c/teachers": "#/c/policy", "#/c/teacher": "#/c/policy", "#/c/confirms": "#/c/home", "#/c/unreported": "#/c/home", "#/c/overlaps": "#/c/home", "#/c/pass": "#/c/home", "#/c/slot": "#/c/classes", "#/c/create": "#/c/classes", "#/c/class": "#/c/classes" };
  const tabOwner = (cur) => TAB_OWNER[cur] || cur;
  // v2.10: 회원 탭 라인 아이콘 → v2.25 선생님·센터 탭도 같은 아이콘 체계로 통일(라벨 기준 공용 맵)
  const TAB_SVG = {
    "홈": IC.home, "예약": IC.calCheck,   // v2.41: «멤버십» 탭 제거로 그 아이콘도 함께 삭제
    "내역": IC.receipt, "오늘": IC.today, "일정": IC.cal, "요청": IC.mail, "보고": IC.clip,
    "정산": IC.won, "수업": IC.bolt, "설정": IC.gear,   // v2.39: users(사람)=회원 관리로 오독 → 세트 안 미사용 bolt로 교체
  };
  // v2.13: 회원 «수업 확인 요청» — pending 보고가 실존하는 내 confirm_wait 예약 (푸시 대신 로그인 배지 시뮬레이션)
  const myConfirmWait = () => myBk().filter((b) => b.status === "confirm_wait" && DB.reports.some((r) => r.bookingId === b.id && r.status === "pending"));
  // ═══════════════════════════════════════════════════════════════════════════════
  // [구역 14] 공통 셸 · 탭 · 해야 할 일
  //   3역할 공통 레이아웃. todoItems 가 역할별 «다음 행동»을 만든다.
  // ═══════════════════════════════════════════════════════════════════════════════
  function shell(role, title, body, opts = {}) {
    const tabs = TABS[role] || [];
    const cur = tabOwner(location.hash.split("/").slice(0, 3).join("/"));
    // v2.29: 홈 탭 배지 = 그 역할 홈의 «해야 할 일» N. 다른 계산식 금지 — 3역할 공통.
    // v2.44: 회원만 예외 — «해야 할 일» 블록이 예약 탭으로 이사해서 배지도 같이 간다(배지=블록 위치, 계산식은 동일).
    const mAlerts = todoN(role);
    const todoTab = role === "m" ? "#/m/book/mine" : tabs.length ? tabs[0][0] : "";
    // v2.36: «요청»이 탭에서 사라진 대신, 선생님 «일정» 탭에 «답변 대기 건수»를 단다.
    // 홈 배지(전체 과업 N)만으로는 «답할 요청이 몇 건인지»를 탭바에서 알 수 없어졌기 때문 — 흡수의 대가를 여기서 메운다.
    // v2.71: 선생님 «보고» 탭에도 숫자 — 보고할 끝난 수업이 있어도 탭에 표시가 없었다
    const tabBadge = (h) => (h === todoTab ? mAlerts : role === "t" && h === "#/t/schedule" ? tPendingArrs().length : role === "t" && h === "#/t/report" ? tReportNeedN()
      : role === "t" && h === "#/t/settings" ? myCenterInvites().length : 0); // v2.82: 받은 소속 초대 — 수락·거절하면 바로 0
    return `
      <header class="hd${opts.hero ? " on-hero over" : ""}"><div class="hd-in">
        ${opts.back ? `<button class="hd-back" onclick="${opts.backTo ? `location.hash='${opts.backTo}'` : "App.back()"}" aria-label="뒤로">‹</button>` : ""}
        <div class="hd-title${opts.center ? " center" : ""}">${esc(title)}</div>
        ${opts.right || ""}
        <button class="hd-role" onclick="location.hash='#/'">역할: <b>${ROLE_LABEL[role] || "-"}</b></button>
      </div></header>
      <main class="screen${tabs.length ? "" : " no-tab"}">${body}</main>
      ${tabs.length ? `<nav class="tabbar">${tabs.map(([h, l]) =>
        `<a class="tab${h.startsWith(cur) && cur !== "#" ? " on" : ""}" href="${h}"><span class="ic">${TAB_SVG[l] || ""}${tabBadge(h) ? `<i class="tab-dot" aria-label="${h === todoTab ? "해야 할 일" : h === "#/t/settings" ? "받은 소속 초대" : "답변 기다리는 요청"} ${tabBadge(h)}건">${tabBadge(h)}</i>` : ""}</span>${l}</a>`).join("")}</nav>` : ""}`;
  }

  // ══ v2.29 «해야 할 일» 블록 — 3역할 공통 컴포넌트 ══
  // 홈 상단의 카드·배너·경고를 이 블록 1개로 대체한다. 한 화면에 «강조 블록»은 1개, 나머지는 전부 같은
  // 문법의 요약 행이다. 배너를 항목마다 다른 색·아이콘으로 쌓던 것이 산만해 보이는 원인이었다.
  // 탭바 홈 배지 = 이 블록의 N.
  // 우선순위: 1 마감 임박한 «문제» / 2 수강 확인 대기 / 3 기타 «문제» / 4 내 답변이 필요한 «대기» / 5 나머지
  // 회원 일정 요청 답변(수락·거절) 도착 알림 — 예약 탭 «내 예약»을 열면 확인 처리된다
  const mArrAnswered = () => DB.arranges.filter((a) => a.memberId === DB.me.member && !a.seen && ["accepted", "declined"].includes(a.status));
  const markArrSeen = () => mArrAnswered().forEach((a) => { a.seen = true; (DB.alerts || []).forEach((x) => { if (x.negoId === a.id && x.memberId === a.memberId) x.seen = true; }); });
  // 홈 «새 소식» 한 줄 — 할 일 줄에 이미 있는 것(쉬기 확인·담당 확인·결석·대기 자리·요청 답)은 두 번 세지 않는다
  const newsRow = (role, list) => ({ n: list.length, tier: "wait", rank: role === "m" ? 5 : 0, icon: "bell", key: "alerts", info: true, text: list.length ? (list.length > 1 ? "새 알림 · " : "") + plainT((list.find((a) => /cancel|closed|_off$/.test(a.kind)) || list[0]).title) : "", go: `#/${role}/alerts` });
  // 완료 보고가 필요한 종료 회차 — 시각이 지났고 아직 보고 안 된 좌석이 남아 있는 회차
  const slotNeedsReport = (s) => isOver(s) && s.status !== "canceled" && DB.bookings.some((b) => b.slotId === s.id && b.status === "booked");
  // v2.74 (센터): 이 센터의 지난 수업 중 선생님 «수업 끝 보고»가 아직 없는 것
  const cUnreported = () => DB.slots.filter((s) => { const c = cls(s.classId); return c && classCenter(c) === DB.center.id && slotNeedsReport(s); })
    .sort((a, b) => slotAt(b) - slotAt(a));
  // v2.74 (센터): 보고 안 된 지난 수업이 «종료 · 확정»으로 보이던 것 — 수업 상태를 사실대로 하나로 말한다.
  const slotStateBadge = (s) => s.status === "canceled"
    ? `<span class="badge b-gray">${/쉬기|휴무/.test(s.cancelReason || "") ? "쉬어요" : s.cancelReason === "수업 그만하기" ? "수업 끝" : "취소됨"}</span>`
    : slotNeedsReport(s) ? `<span class="badge b-warn">보고 기다림</span>`
    : inClass(s) ? `<span class="badge b-green">수업 중</span>`
    : s.status === "done" || isPast(s) ? `<span class="badge b-gray">끝남</span>` : `<span class="badge b-green">예정</span>`;
  // v2.77 (센터): 달 중간에 보내도 «다 보냈어요»로 끝나던 것 — 이번 달이 며칠 남았는지 같이 말한다
  const monthDaysLeft = (ym) => {
    if (ym !== DB.TODAY.slice(0, 7)) return 0;
    const [y, m] = ym.split("-").map(Number);
    const last = new Date(y, m, 0).getDate();
    return last - Number(DB.TODAY.slice(8, 10));
  };
  const midMonthHtml = (ym, n) => { const left = monthDaysLeft(ym); const m = Number(ym.slice(5));
    return left > 0 ? `<div class="banner">${icb("cal")}<span>아직 ${m}월이 <b>${left}일</b> 남았어요. 지금까지 확정된 <b>${n}회</b>만 보내요. 남은 수업은 확정되면 다시 보내면 돼요.</span></div>` : ""; };
  // v3.01: 정산 보내기 창의 «자동 확인 N회»는 보내는 그 달 것만 센다(예전엔 지난달까지 더해 보였다). 아직 안 본 것이 있을 때만 «확인하기»
  const autoWarnTag = (tid, ym) => { const l = cSlines().filter((x) => x.teacherId === tid && x.status !== "removed" && isLesson(x) && x.auto && (slineDate(x) || "").slice(0, 7) === ym);
    const left = cConfirmNeed().auto.filter((r) => rTeacher(r) === tid && (rpDate(r) || "").slice(0, 7) === ym).length;
    return l.length ? ` <span class="badge b-warn say">자동 확인 ${l.length}회 포함</span>${left ? ` <button type="button" class="t-link" onclick="App.cConfGo('auto')">확인하기 ›</button>` : ""}` : ""; };
  const cAutoWarns = () => (DB.policy.autoConfirmHours > 0
    ? activeTeachers().map((t) => ({ t, ...autoStats(t.id) })).filter((x) => x.total && x.rate >= DB.policy.autoWarnRate) : []);
  // v2.58: 보고 행의 담당 선생님 — 노쇼 행은 teacherId, 일반 행은 회차→수업, 시드 요약 행(둘 다 없음)은 현재 선생님 것으로 본다
  // v2.66: 보고의 주인도 «실제 진행자» 기준 — 대강 회차의 확인 대기가 넘긴 선생님에게 잡히던 문제.
  const rTeacher = (r) => r.teacherId || (r.slotId && slotTeacher(slot(r.slotId))) || null;
  const rMine = (r) => { const t = rTeacher(r); return !t || t === DB.me.teacher; };
  function todoItems(role) {
    const out = [];
    const add = (o) => { if (o.n > 0) out.push(o); };
    if (role === "m") {
      myOffers().forEach((b) => add({ n: 1, tier: "bad", rank: -1, icon: "clock", key: "offer_" + b.id, html: offerRow(b), text: "자리가 났어요 · 예약할까요?", go: "#/m/book/mine" })); 
      // 마감이 이틀 안인 결석은 한 건씩 «해야 할 일»로(v3.02) — 놓치면 차감이 확정된다. 이의를 내거나 «결석이 맞아요»를 누르면 내려간다.
      const nsAll = myBk().filter((b) => b.status === "noshow_wait"), due = nsAll.filter((b) => { const r = nsReport(b); return nsDue(r) && !r.dueAck; }), ns = nsAll.filter((b) => !due.includes(b));
      due.forEach((b) => add({ n: 1, tier: "wait", rank: 0, icon: "alert", key: "nsdue_" + b.id, html: nsDueRow(b, nsReport(b)), text: "결석 이의 마감이 가까워요", go: "#/m/book/mine" }));
      // v2.74: 쉬기·그만하기·센터 취소 — «확인했어요»를 누를 때까지 한 건씩 남는다(내가 누를 것 = 해야 할 일)
      offNoticeGroups().forEach((g) => add({ n: 1, tier: "bad", rank: 0, icon: "alert", key: "off_" + g.ids, html: offGroupRow(g), text: g.title, go: "#/m/book/mine" }));
      // v2.94: 담당이 정해졌어요·바뀌었어요 — «확인했어요»까지 홈에만 남는다(home: 예약 탭 숫자·예약 화면 요약에는 세지 않는다. 거기엔 이 줄이 없다) → v3.01 예약 화면 «해야 할 일»에도 같은 줄을 그린다. 홈 제목 = 아래 메뉴 = 예약 화면 숫자
      const asgNs = myAsgNotices(), asgNew = new Set(asgNs.flatMap((g) => g.ps.map((p) => p.id)));
      asgNs.forEach((g) => add({ n: 1, tier: "wait", rank: 1, icon: "users", key: "asg_" + g.ids, html: asgNoticeRow(g) }));
      if (!mPendBig()) mPendPasses().forEach((p) => add({ n: 1, tier: "wait", rank: 6, icon: "users", key: "pend_" + p.id, info: true }));
      // v2.74: 그 전까지 결석(노쇼)은 회원이 할 일이 아니다(출석했을 때만 이의) — «기다리는 일»에 둔다.
      add({ n: ns.length, tier: "wait", rank: 3, icon: "alert", key: "noshow", info: true,
        text: "결석(노쇼)으로 처리된 수업 · 출석했다면 이의를 낼 수 있어요", go: "#/m/book/mine", land: ["past", "noshow"] });
      add({ n: myBk().filter((b) => b.status === "confirm_wait").length, tier: "wait", rank: 2, icon: "clip", key: "confirm",
        text: "수강 확인이 필요해요", go: myConfirmWait().length ? "#/m/confirms" : "#/m/book/mine" });
      // v2.36: «받은 제안» 화면을 없애고 「예약 내역」 «답변 필요» 섹션 하나로 모았다 — 진입점도 그리로 통일.
      add({ n: myPendingProps().length, tier: "wait", rank: 4, icon: "mail", key: "props",
        text: "선생님이 보낸 시간 제안에 답해 주세요", go: "#/m/book/mine", land: [null, "props"] });
      // v2.65: 1:1 대강·담당 교체 동의 — 침묵을 동의로 치지 않으므로 «답변이 필요한 일»로 올린다(info 아님)
      add({ n: myTchPending().length, tier: "bad", rank: 2, icon: "users", key: "tchg",
        text: "담당 선생님 변경에 동의가 필요해요", go: "#/m/book/mine", land: [null, "tchg"] });
      // v2.59: «답변 도착»은 읽으면 끝나는 정보성 — «해야 할 일» 목록엔 남기되 «확인·답변이 필요한 일» 집계에선 뺀다
      add({ n: mArrAnswered().length, tier: "wait", rank: 4, icon: "cal", key: "arrans", info: true,
        text: "보낸 요청에 답변이 왔어요", go: "#/m/book/mine", land: ["past", "arrans"] });
      // v3.01: 대기 중인 수업 — 어느 수업 몇 번째인지 홈에서 바로(누르면 그 수업)
      myUpcoming().filter((b) => b.status === "waitlisted" && !offerOn(b)).forEach((b) => add({ n: 1, tier: "wait", rank: 5, icon: "clock", key: "wait_" + b.id, info: true }));
      // v2.64: 반복 일정 변경 통보 — 읽으면 끝나는 정보성이라 «확인·답변이 필요한 일» 집계에선 뺀다(info)
      const sentP = DB.arranges.filter((a) => a.memberId === DB.me.member && negoState(a) === "pending"), heldN = sentP.filter(mHeld).length;
      add({ n: heldN, tier: "wait", rank: 5, icon: "mail", key: "held", info: true, text: "담당 선생님이 정해지면 전달될 요청이 있어요", go: "#/m/book/mine", land: ["act", "held"] }); // v3.00: 받을 선생님이 없는 동안은 «답을 기다린다»고 하지 않는다
      add({ n: sentP.length - heldN, tier: "wait", rank: 5, icon: "mail", key: "sent", info: true,
        text: "선생님 답을 기다리는 요청이 있어요", go: "#/m/book/mine", land: ["act", "sent"] });
      add(newsRow("m", alertRows("m").filter((a) => !a.seen).filter((a) => !(a.needAck && OFF_KINDS.includes(a.kind)) && !(a.kind === "assign" && asgNew.has(a.passId))
        && !["noshow", "noshow_due", "offer", "sub_ask"].includes(a.kind) && !(a.negoId && mArrAnswered().some((n) => n.id === a.negoId)))));
    } else if (role === "t") {
      tAlertsOpen().forEach((a) => add({ n: 1, tier: "wait", rank: 0, icon: "bell", key: "ta_" + a.id, text: a.title, go: a.go })); 
      add(newsRow("t", alertsOf("t").filter((a) => (a.info || tAlertPassed(a)) && !a.seen && !a.ack)));
      add({ n: tPendingArrs().length, tier: "wait", rank: 4, icon: "mail", key: "arrs",
        text: "회원이 보낸 요청에 답해야 해요", go: "#/t/inbox" });
      // v2.71: 선생님이 할 게 없는 «기다리는 일»이라 info — «해야 할 일» 숫자에서 빼고 아래 «진행 중»으로 내린다
      add({ n: DB.reports.filter((r) => r.status === "pending" && rMine(r)).length, tier: "wait", rank: 4, icon: "clip", key: "pending", info: true,
        text: "회원 확인을 기다리는 수업이 있어요", go: "#/t/report", land: ["prog", null] });
      add({ n: tSlots().filter(slotNeedsReport).length, tier: "wait", rank: 4, icon: "today", key: "needrep",
        text: "수업 끝 보고가 필요한 수업이 있어요", go: "#/t/report", land: ["need", "rep"] });
      // v2.77: 회원 이의 — 센터가 판단하기 전에 내 의견을 보낼 수 있다(보낸 뒤엔 할 일에서 빠짐)
      add({ n: tDispOpen().filter((r) => !r.teacherNote).length, tier: "bad", rank: 3, icon: "alert", key: "tdisp",
        text: "회원이 이의를 냈어요 · 내 의견 보내기", go: "#/t/report", land: ["need", "disp"] });
      // 강행 허용은 유지하되 실수로 남은 겹침이 조용히 묻히지 않게 «문제»로 올린다
      add({ n: ovPairs("t").length, tier: "bad", rank: 3, icon: "clock", key: "overlap",
        text: "시간이 겹친 수업이 있어요", go: "#/t/overlaps" });
      // v2.86: 받은 소속 초대는 «설정» 탭 배지·«소속 센터» 줄 배지로만 알린다(홈 줄은 중복이라 뺌 — 의도: 입구 하나)
      // v2.66: 대강은 «내 소득이 오가는» 변경인데 당사자에게 알릴 채널이 없었다.
      // ⛔DB.alerts 는 회원 통보 전용이다(v2.64 주의) — 스키마를 늘리지 않고 지금 상태에서 파생한다.
      // v2.77 (선생님): 날짜를 줄에 바로 — 다음 주 대강을 찾으려 일정에서 한 주 넘기던 것. 누르면 그 수업으로.
      const subs = tSubIn().slice().sort((a, b) => slotAt(a) - slotAt(b));
      add({ n: subs.length, tier: "wait", rank: 4, icon: "users", key: "subin", info: true,
        text: subs.length ? `대강으로 맡은 수업 · ${dlabel(subs[0].date)} ${t12(subs[0].time)} ${clsTitle(subs[0].classId)}${subs.length > 1 ? ` 외 ${subs.length - 1}개` : ""}` : "",
        go: subs.length === 1 ? `#/t/slot/${subs[0].id}` : "#/t/schedule" });
      add({ n: tSubOut().length, tier: "wait", rank: 4, icon: "users", key: "subout", info: true,
        text: "내 수업이 대강으로 넘어갔어요", go: "#/t/schedule" });
    } else if (role === "c") {
      // v2.77: 선생님이 쉰 회차 — 센터는 «확인했어요»만 누르면 된다(승인 절차 없음)
      cOffAlerts().forEach((a) => add({ n: 1, tier: "wait", rank: 0, icon: "cal", key: "coff_" + a.id, text: a.title, go: "#/c/classes" }));
      add(newsRow("c", alertsOf("c").filter((a) => a.info && !a.seen)));
      // v2.76: «이의» + «자동 확인 비율» 두 줄(같은 화면으로 감)을 «살펴볼 수강 확인 N건» 한 줄로 — 안에서 «이의 / 자동 확인» 칩
      const cn = cConfirmNeed();
      add({ n: cn.disp.length + cn.auto.length, tier: cn.disp.length ? "bad" : "wait", rank: 1, icon: "clip", key: "confirms",
        text: "살펴볼 수강 확인", go: "#/c/confirms" });
      // 겹침은 막지 않되 «해야 할 일»에 «문제»로 올려 눈에 띄게 한다
      add({ n: ovPairs("c").length, tier: "bad", rank: 3, icon: "clock", key: "overlap",
        text: "시간이 겹친 수업이 있어요", go: "#/c/overlaps" });
      // v2.74 (센터): «선생님 답을 기다리는 예약 요청»은 센터가 할 게 없어 뺐다. 대신 보고 안 된 지난 수업을 센터가 볼 수 있게.
      add({ n: cUnreported().length, tier: "wait", rank: 2, icon: "today", key: "unreported",
        text: "보고 안 된 수업", go: "#/c/unreported" });
      // v2.65: 1:1 동의가 거절·무응답으로 닫힌 건 — 회차·예약이 취소됐으니 센터가 후속 조치를 해야 한다
      // v3.00: 24시간 안에 답이 없으면 저절로 취소되는 수업은 맨 위로 — 센터가 전화로 물어볼 수 있게
      const tp = tchPendingAll().sort((a, b) => negoAt(a) - negoAt(b)), hot = tp.filter((n) => negoAt(n) - NOW <= MS_DAY), cold = tp.filter((n) => !hot.includes(n));
      hot.slice(0, 3).forEach((n) => add({ n: 1, tier: "bad", rank: -1, icon: "clock", key: "tchg_" + n.id, text: "답이 없으면 취소되는 수업", go: n.slotId ? `#/c/slot/${n.slotId}` : `#/c/class/${n.classId}` }));
      add({ n: hot.length - 3, tier: "bad", rank: -1, icon: "clock", key: "tchghot", text: "답이 없으면 곧 취소되는 수업이 더 있어요", go: "#/c/classes/manage" });
      add({ n: cold.length, tier: "wait", rank: 4, icon: "users", key: "tchgc", info: true,
        text: "대강·담당 변경 답을 기다리는 1:1 회원", go: cold.length === 1 ? (cold[0].slotId ? `#/c/slot/${cold[0].slotId}` : `#/c/class/${cold[0].classId}`) : "#/c/classes/manage" });
      // v2.83: 담당 없는 1:1 멤버십 — 예약이 막혀 있으니 센터가 정해야 한다
      add({ n: cUnassignedRest().length, tier: "bad", rank: 2, icon: "users", key: "assign",
        text: "담당을 정해 주세요 (1:1 레슨 회원)", go: "#/c/assign" });
      // v2.84: 정정으로 범위 밖이 된 예약(자동 취소 안 함) · 퇴사 정리(본인 퇴사 신청·넘길 사람 없는 예약) · 퇴사 예정
      add({ n: cReviewBks().length, tier: "bad", rank: 2, icon: "cal", key: "review", text: "정리 필요 예약", go: "#/c/review" });
      add({ n: cFreezeBks().length, tier: "wait", rank: 2, icon: "pause", key: "fzbk", text: "일시정지로 취소한 예약", go: "#/c/review/freeze" }); 
      add({ n: cShortReps().length, tier: "bad", rank: 2, icon: "clip", key: "short", text: "횟수가 모자란 수업", go: "#/c/short" }); 
      // v3.01: 퇴사 1건 = 한 줄. 딸린 회원·예약·멈춘 반복은 이 줄 안에 숫자로만 적고 다른 줄(담당 없는 회원·멈춘 반복)에서는 뺀다
      leavesOpen().forEach((l) => { const w = leaveLeft(l), t = tName(l.teacherId);
        add({ n: 1, tier: "bad", rank: 0, icon: "users", key: "leave_" + l.id, go: `#/c/leave/${l.affilId}`, text: l.status === "planned" ? `${t} 선생님 퇴사 신청` : `${t} 선생님 퇴사 정리`,
          sub: l.status === "planned" ? `${dTie(l.date)}까지 근무 · 넘길 선생님을 정해 주세요` : [w.mem ? `회원 ${w.mem}` : "", w.bk ? `예약 ${w.bk}` : "", w.rc ? `반복 ${w.rc}` : ""].filter(Boolean).join(" · ") || "본인이 퇴사했어요 · 확인만 해 주세요" }); });
      { const su = settleUnsent();
        add({ n: su ? 1 : 0, tier: "wait", rank: 3, icon: "won", key: "settle", text: su ? `${su.m}월 정산 보내기` : "", sub: su ? `아직 안 보낸 수업 ${su.n}회` : "", act: su ? `App.csOpen('${su.sel}')` : "", go: "#/c/settlement" }); }
      {        const lp = leavesPlanned();
        add({ n: lp.length, tier: "wait", rank: 4, icon: "cal", key: "leaveplan", info: true, text: lp[0] ? `퇴사 예정 · ${tName(lp[0].teacherId)} 선생님 ${dTie(lp[0].date)}까지${lp.length > 1 ? ` 외 ${lp.length - 1}명` : ""}` : "", go: lp[0] ? `#/c/leave/${lp[0].affilId}` : "#/c/teachers" }); }
      // v2.65 퇴사자 담당 수업의 반복은 자동 일시정지되고 «담당을 정해 주세요»로 올라온다
      add({ n: orphanRest().length, tier: "bad", rank: 3, icon: "users", key: "orphan",
        text: "담당 선생님이 없어 멈춘 반복 수업이 있어요", go: "#/c/classes/manage" });
    }
    return out.sort((a, b) => a.rank - b.rank);
  }
  // v2.71: 배지·제목의 N = «내가 눌러야 넘어가는 일»만(info 제외). 회원 «예약하기» 요약(mTodoHintHtml)과 같은 규칙.
  const todoN = (role) => todoItems(role).filter((x) => !x.info).reduce((a, x) => a + x.n, 0);
  // ══ 홈 공통 조각 ══ 세 역할 홈이 같은 모양을 쓴다: 얼굴 + 짧은 말 + 바로 누르는 버튼.
  //   할 일의 종류와 개수와 가는 곳은 todoItems 가 정한다. 여기서는 짧은 말과 얼굴만 붙인다.
  IC.go = svgIc(`<path d="m9 5.5 6.5 6.5L9 18.5"/>`);
  const hmT = (id) => av("t", id, "x"), hmM = (id) => av("m", id, "x");
  const hmUniq = (l) => [...new Set(l.filter(Boolean))];
  const hmFaces = (h, max) => (h.length ? `<span class="n-fs n${Math.min(h.length, max)}">${h.slice(0, max).join("")}</span>` : "");
  const hmAp = (t) => t12(t).split(" ");
  const hmGo = (x) => x.act || (x.land ? `App.goLand('${x.go}','${x.land[0] || ""}','${x.land[1] || ""}')` : `location.hash='${x.go}'`);
  const hmWhen = (s) => `${dlabel(s.date).replace(/^\d{4}\. (\d+)\. (\d+)/, "$1/$2")} ${t12(s.time)}`;
  const hmLeft = (s) => (inClass(s) ? "수업 중" : (s.date === DB.TODAY && inMin(s)) || dayWord(s.date));
  // 할 일 한 건 → {t 짧은 말, n, u 단위, v 버튼 말, f 얼굴, bad, info, ev: 설명과 버튼이 함께 필요한 일(acts)}
  function hmItem(role, x) {
    const i = x.key.indexOf("_"), pre = i < 0 ? x.key : x.key.slice(0, i), id = i < 0 ? "" : x.key.slice(i + 1);
    const o = { key: x.key, ic: x.icon, n: x.n, u: "건", v: "보기", f: [], bad: x.tier === "bad", info: !!x.info, act: hmGo(x), t: esc(x.text) };
    const ev = (t, sub, acts, f) => Object.assign(o, { ev: true, t, sub, acts, f: f || [] });
    const face = (ids, fn) => hmUniq(ids).map(fn);
    if (role === "m") {
      if (pre === "offer") { const b = myOffers().find((y) => y.id === id), s = slot(b.slotId);
        return ev("자리가 났어요", `${hmWhen(s)} ${ttl(clsTitle(s.classId))}<br><b>${offerT(b)}까지</b> ${offerWarn(b).replace("무료 취소 시간이 지나 ", "")}.`, [["예약하기", `App.offerYes('${b.id}')`], ["안 할래요", `App.offerNo('${b.id}')`]], [hmT(slotTeacher(s))]); }
      if (pre === "nsdue") { const b = myBk().find((y) => y.id === id), r = nsReport(b), s = slot(b.slotId);
        return ev(`결석 이의 ${dTie(noshowDeadline(r)).replace(/^\d{4}\.\s(\d+)\.\s(\d+)/, "$1/$2")}까지`, `${hmWhen(s)} ${ttl(clsTitle(s.classId))}<br>이의 없으면 1회 빠져요.`, [["이의 내기", `App.askDispute('${b.id}')`], ["결석 맞아요", `App.nsDueAck('${r.id}')`]], [hmT(slotTeacher(s))]); }
      if (pre === "off") { const g = offNoticeGroups().find((y) => y.ids === id), s = slot(g.list[0].slotId);
        return ev(g.title, `${s ? `${hmWhen(s)}${g.list.length > 1 ? ` 외 ${g.list.length - 1}개` : ""} · ` : ""}횟수는 그대로`, [["확인", `App.offAck('${g.ids}')`], ["다른 수업", "location.hash='#/m/book'"]], s && s.classId ? [hmT(slotTeacher(s))] : []); }
      if (pre === "asg") { const g = myAsgNotices().find((y) => y.ids === id), bl = asgBkLines(g).map((l) => l.replace("이미 잡힌 ", "").replace("동의하시면", "동의하면").replace("수업 전까지 동의하지 않으면 취소되고, 횟수는 그대로예요.", "답 없으면 취소돼요.")); // 자세한 글은 알림과 담당 변경 화면에 있다
        return ev(`${esc(tName(g.tid))} 선생님이 담당해요`, `${g.kind === "changed" ? `전 담당 ${esc(tName(g.prevTid))} 선생님` : asgPassNames(g.ps)}${bl.length ? `<br>${bl.join("<br>")}` : ""}`, [["확인", `App.asgAck('${g.ids}')`], ["선생님 보기", `location.hash='#/m/teacher/${g.ps[0].id}'`]], [hmT(g.tid)]); }
      if (pre === "wait") { const b = myBk().find((y) => y.id === id), s = slot(b.slotId);
        return Object.assign(o, { t: `대기 ${b.pos}번`, sub: `${dlabel(s.date)} ${hmAp(s.time)[1]}`, n: 0, act: `location.hash='#/m/slot/${s.id}'` }); }
      if (pre === "pend") return Object.assign(o, { t: "담당 배정 중", n: 0, act: `location.hash='#/m/teacher/${id}'` });
      const T = { confirm: ["수강 확인", "확인"], props: ["시간 제안", "답하기"], tchg: ["담당 변경", "답하기"], noshow: ["결석 처리"], arrans: ["답 도착"], held: ["전달 전 요청"], sent: ["답 기다림"], alerts: ["새 알림"] }[x.key];
      o.t = T[0]; o.v = T[1] || "보기";
      if (x.key === "noshow") o.sub = "이의 가능";
      if (x.key === "held") o.sub = "담당 배정 뒤 보내요";
      if (x.key === "confirm") o.f = face(myConfirmWait().map((b) => slotTeacher(slot(b.slotId))), hmT);
      if (x.key === "props") o.f = face(myPendingProps().map((p) => p.teacherId || (cls(p.classId) || {}).teacherId), hmT);
      if (x.key === "tchg") o.f = face(myTchPending().map((n) => n.teacherId), hmT);
    } else if (role === "t") {
      if (pre === "ta") { const a = tAlertsOpen().find((y) => y.id === id), p = a.pid && pass(a.pid), first = !!p && assigneeOf(p) === DB.me.teacher;
        return ev(a.title.replace(/^(새 담당 회원) · .*/, "$1"), a.body, [...(first ? [["첫 수업 잡기", `App.tFirstBook('${a.id}')`]] : []), ["확인", `App.tAlertAck('${a.id}')`]], p ? [hmM(p.memberId)] : []); }
      const T = { tdisp: ["회원 이의", "의견 쓰기"], arrs: ["회원 요청", "답하기"], needrep: ["밀린 보고", "보고"], overlap: ["시간 겹침"], pending: ["회원 확인 전"], subin: ["대강 맡음"], subout: ["대강 넘김"], alerts: ["새 알림"] }[x.key];
      o.t = T[0]; o.v = T[1] || "보기";
      if (x.key === "tdisp") o.f = face(tDispOpen().filter((r) => !r.teacherNote).map(rpMid), hmM);
      if (x.key === "arrs") o.f = face(tPendingArrs().map((a) => a.memberId), hmM);
      if (x.key === "needrep") o.f = face(tSlots().filter((s) => slotNeedsReport(s) && !tTodayRow(s)).flatMap((s) => seatBk(s.id).map((b) => b.memberId)), hmM);
    } else {
      if (pre === "coff") { const a = cOffAlerts().find((y) => y.id === id);
        return ev(a.title, a.body, [["확인", `App.cOffAck('${a.id}')`], [a.goLabel || "수업 보기", `location.hash='${a.go || "#/c/classes"}'`]], a.teacherId ? [hmT(a.teacherId)] : []); }
      if (pre === "tchg") { const n = tchPendingAll().find((y) => y.id === id), tel = String((member(n.memberId) || {}).phone || "").replace(/[^0-9+]/g, ""), sub = n.subKind === "sub";
        return ev(`${esc(memberName(n.memberId))}님 답이 없어요`, `${sub ? `${dayWord(n.date)} ${t12(n.time)}` : `${dTie(n.date)}부터`} ${esc(tName(n.teacherId))} 선생님으로 변경<br>${sub ? "수업 전까지" : "그때까지"} 답이 없으면 취소돼요.`, [...(tel ? [["전화", `location.href='tel:${tel}'`]] : []), ["수업 보기", hmGo(x)]], [hmM(n.memberId)]); }
      if (pre === "leave") { const l = leavesOpen().find((y) => y.id === id);
        return ev(esc(x.text), esc(x.sub), [[l.status === "planned" ? "넘길 선생님 정하기" : "정리하기", hmGo(x)]], [hmT(l.teacherId)]); }
      const T = { confirms: ["수강 확인"], overlap: ["시간 겹침"], unreported: ["보고 안 됨"], assign: ["담당 배정", "명"], review: ["예약 정리"], fzbk: ["일시정지 취소"], short: ["횟수 모자람"], orphan: ["멈춘 반복 수업"], tchghot: ["곧 취소될 수업"], tchgc: ["담당 변경 답 전", "명"], leaveplan: ["퇴사 예정", "명"], alerts: ["새 알림"], settle: ["정산", "회"] }[x.key];
      o.t = T[0]; o.u = T[1] || "건";
      if (x.key === "settle") { const su = settleUnsent(); o.t = `${su.m}월 정산`; o.n = su.n; }
      if (x.key === "confirms") { const cn = cConfirmNeed(); o.f = face([...cn.disp, ...cn.auto].map(rpMid), hmM); if (cn.disp.length) o.sub = `이의 ${cn.disp.length}`; }
      if (x.key === "assign") o.f = face(cUnassignedRest().map((p) => p.memberId), hmM);
      if (x.key === "leaveplan") o.sub = `${dlabel(leavesPlanned()[0].date)}까지`;
    }
    return o;
  }
  // 줄 순서. 회원 = 놓치면 손해가 나는 마감 순. 선생님과 센터 = 설명이 붙은 급한 일, 급한 일, 나머지, 확인만 하면 되는 소식
  const HM_RK = ["offer", "nsdue", "off", "confirm", "tchg", "props", "asg"];
  const hmRank = (role, o) => (role === "m" ? HM_RK.indexOf(o.key.split("_")[0]) : o.ev ? (o.bad ? 0 : 3) : o.bad ? 1 : 2);
  const hmList = (role) => { const l = todoItems(role).map((x) => hmItem(role, x));
    return { need: l.filter((x) => !x.info).sort((a, b) => hmRank(role, a) - hmRank(role, b)), wait: l.filter((x) => x.info) }; };
  const hmIco = (o) => (o.f.length ? hmFaces(o.f, 3) : `<span class="n-ic">${IC[o.ic]}</span>`);
  const hmEv = (o) => `<div class="n-ev" data-k="${o.key}">${o.f.length ? hmFaces(o.f, 1) : `<span class="n-ic">${IC[o.ic]}</span>`}<div class="n-evt"><b>${o.t}</b><p>${o.sub}</p></div>
    <div class="n-acts">${o.acts.map(([l, a], i) => `<button type="button" class="n-b ${i ? "gh" : o.acts.length === 1 && !o.bad ? "sf" : "pk"}" onclick="${a}">${l}</button>`).join("")}</div></div>`;
  const hmRow = (o) => (o.ev ? hmEv(o) : `<button type="button" class="n-row${o.bad ? " bad" : ""}" data-k="${o.key}" onclick="${o.act}">${hmIco(o)}<b class="n-l">${o.t} <em>${o.n}</em></b><span class="n-b ${o.bad ? "rd" : "sf"}">${o.v}</span></button>`);
  const hmNeed = (need) => (need.length ? `<div class="n-rows">${need.map(hmRow).join("")}</div>` : "");
  const hmWait = (l) => (!l.length ? "" : `<div class="n-w"><h2>기다리는 중</h2><div class="n-chips">${l.map((o) => `<button type="button" class="n-chip" data-k="${o.key}" onclick="${o.act}"><span class="n-ic s">${IC[o.ic]}</span><span class="n-ct">${o.t}${o.sub ? `<small>${o.sub}</small>` : ""}</span>${o.n ? `<b>${o.n}</b>` : ""}</button>`).join("")}</div></div>`);
  // 맨 위 «다음 수업» 카드. pics = [{url, name}]. 사진이 하나도 없으면 사진 칸을 빼고 글자를 전체 폭으로 쓰고, 첫 글자는 오른쪽 위 작은 동그라미로 둔다.
  //   주소는 있는데 못 불러온 사진도 없는 것으로 친다(App.hmPhFail).
  const hmPhBad = new Set();
  const hmFace0 = (x) => avHtml("", x.name, "x");
  function hmHero(go, s, lines, pics) {
    const [a, t] = hmAp(s.time), url = (x) => (x.url && !hmPhBad.has(x.url) ? x.url : ""), has = pics.some(url);
    const four = pics.slice(0, 4).some(url) ? pics.slice(0, 4) : pics.slice().sort((x, y) => !!url(y) - !!url(x)).slice(0, 4), n = four.length;
    const ph = has ? `<span class="n-ph g${n}" aria-hidden="true">${four.map((x) => (url(x) ? `<img src="${esc(x.url)}" alt="" draggable="false" onerror="App.hmPhFail(this)">` : `<i>${esc(firstCh(x.name))}</i>`)).join("")}</span>`
      : `<span class="n-np">${n ? hmFaces(pics.map(hmFace0), 3) : avIcon("users", "x")}</span>`;
    return `<button type="button" class="n-hero${has ? "" : " np"}" onclick="${go}"><span class="n-hb"><span class="n-left">${hmLeft(s)}</span><span class="n-time"><small>${a}</small>${t}</span>${lines}</span>${ph}</button>`;
  }
  const hmNoHero = (t) => `<div class="n-hero em"><span class="n-ic l">${IC.cal}</span><b class="n-h">${t}</b></div>`;
  // 수업 한 개의 얼굴, 이름, 무엇
  const hmSeat = (s, max) => { const ids = seatBk(s.id).map((b) => b.memberId); return ids.length ? hmFaces(ids.map(hmM), max || 2) : `<span class="n-fs">${avIcon("users", "x")}</span>`; };
  const hmWho = (s) => { const c = cls(s.classId) || {}; return isPrivateCls(c) ? slotWho(s) : ttl(c.title); };
  const hmWhat = (s) => { const c = cls(s.classId) || {}, bs = seatBk(s.id); if (!isPrivateCls(c)) return `${bs.length}/${c.capacity}명`;
    const m = bs.length === 1 && /(\d+)회 중 (\d+)/.exec(lessonNth(bs[0])); return `${ttl(c.title)}${m ? ` · ${m[2]}/${m[1]}회` : ""}`; };

  // ══ 랜딩 ══
  // v2.67: 선생님 권한이 없는 계정이 #/t/* 로 들어왔을 때 — 멎는 대신 «왜 못 여는지»를 말한다.
  function vNoTeacherRole() {
    return `<div class="screen"><div class="hd"><b>선생님 화면</b></div>
      <div class="card"><h3>이 계정에는 선생님 권한이 없어요</h3>
      <p>센터에서 <b>선생님으로 초대</b>를 보내고 그 초대를 수락하면 이 화면이 열려요.</p>
      <p class="muted small">초대를 이미 받았다면 회원 화면의 알림에서 확인할 수 있어요.</p>
      <div class="btn-row"><button class="btn ghost" onclick="location.hash='#/'">역할 고르기</button>
      <button class="btn primary" onclick="location.hash='#/m/alerts'">알림 보러 가기</button></div></div></div>`;
  }
  // ═══════════════════════════════════════════════════════════════════════════════
  // [구역 15] 화면 — 회원(vM*)
  //   모바일 390 기준. 예약·내 예약·수강확인·기록·알림.
  // ═══════════════════════════════════════════════════════════════════════════════
  function vLanding() {
    return `<main class="screen no-tab landing">
      <div class="badge b-rose">${esc(DB.center.name)}</div>
      <h1 class="mt12">니짐내짐 <b>레슨 관리</b><br>어떤 화면으로 볼까요?</h1>
      <p class="sub">PT·그룹수업의 예약 → 수강 확인 → 정산.<br>체험용 데이터로 동작해요. 새로고침하면 처음 상태로 돌아가요.</p>
      <button class="role-card" onclick="location.hash='#/m/home'">
        <span class="em">🙋</span><span><span class="rt">회원</span><span class="rd">예약 · 대기 · 취소 · 수강 확인</span></span><span class="arrow">›</span></button>
      <button class="role-card" onclick="location.hash='#/t/home'">
        <span class="em">💪</span><span><span class="rt">선생님</span><span class="rd">수업 개설·관리 · 일정·요청 · 수업 끝 보고 · 정산</span></span><span class="arrow">›</span></button>
      <button class="role-card" onclick="location.hash='#/c/home'">
        <span class="em">🏢</span><span><span class="rt">센터 (사장·관리자)</span><span class="rd">수업 개설 · 수업 그만하기 · 정책 · 예약 · 정산</span></span><span class="arrow">›</span></button>
      <div class="demo-box"><span class="demo-cap">시연용이에요. 선생님과 수업이 아직 없는 센터를 보여줘요</span><button type="button" class="btn sm demo" onclick="App.demoNewCenter()">처음 연 센터 홈 보기</button></div>
      ${calFlagsCardHtml()}
    </main>`;
  }

  // ══ 회원 ══
  // v2.14: 실서비스 «내 멤버십» 카드 문법 — 시설명+핑크 원형 화살표 / 프로그램명 / 멤버십 라벨 /
  // 큰 잔여 숫자+작은 단위 / 회색 보조줄. 여러 장이면 페이징 캐러셀(이웃 카드 가장자리 노출).
  const myPasses = () => DB.passes.filter((p) => p.memberId === DB.me.member || (p.shared && (p.companions || []).includes(DB.me.member))); // v2.72: 동반자로 쓰는 공유 멤버십도 내 지갑에
  // v2.76: 홈 «내 멤버십» 카드(mpCard·mpCarousel·mpExtraHtml·MP_ARROW)는 없앴다. 탭이 같은 정보를 보여 준다.
  // v2.24: «다가오는 예약»은 일시 오름차순 — 목록의 존재 이유가 "다음 수업이 언제냐"라서.
  // v2.24: 이미 끝난 회차는 여기서 제외(myEnded로 분리) — 예정 목록에 취소 버튼을 달고 남으면 오조작 차감 분쟁.
  const bkAt = (b) => slotAt(slot(b.slotId));
  const upcomingBase = () => myBk().filter((b) => {
    if (!["booked", "waitlisted"].includes(b.status)) return false;
    const s = slot(b.slotId);
    return s && s.status !== "canceled";
  });
  function myUpcoming() {
    return upcomingBase().filter((b) => !isPast(slot(b.slotId))).sort((a, b) => bkAt(a) - bkAt(b));
  }
  // v2.72: 내가 구매자인 공유 멤버십으로 «다른 사람»이 잡은 다가오는 예약
  function companionUpcoming() {
    const mine = new Set(DB.passes.filter((p) => p.shared && p.memberId === DB.me.member).map((p) => p.id));
    return DB.bookings.filter((b) => b.memberId !== DB.me.member && mine.has(b.passId) && ["booked", "waitlisted"].includes(b.status) && (() => { const s = slot(b.slotId); return s && s.status !== "canceled" && !isPast(s); })())
      .sort((a, b) => bkAt(a) - bkAt(b));
  }
  // 수업 시각이 지났는데 아직 선생님 완료 보고 전인 내 회차 — «수업 종료 · 보고 대기» (취소 불가)
  function myEnded() {
    return upcomingBase().filter((b) => isPast(slot(b.slotId))).sort((a, b) => bkAt(b) - bkAt(a));
  }
  // ── v2.53: 확인수단 정책 — methodApp=끔이면 회원 원탭 확인 미노출·QR 안내로 대체. ──
  // QR 랜딩(#/m/qr/:token)·qrConfirm은 이 게이트와 무관 — QR도 회원 폰에서 확정되는 구조라서다.
  const QR_ONLY_MSG = "이 센터는 현장에서 QR로만 수강 확인을 받아요. 수업 현장에서 선생님이 띄운 QR을 내 폰으로 스캔하면 확인돼요.";
  const qrOnlyNote = (extra) => `<div class="qr-only${extra ? " " + extra : ""}">${QR_ONLY_MSG}</div>`;
  // ── v2.46: 수강 확인 카드는 «내 예약» 세그 본문 최상단에 산다 — «강조 블록 1개»(v2.29) 자리. ──
  // 확인 카드는 pending 보고가 실존하는 confirm_wait 예약에만 (v2.13: 원탭 확인 카드)
  // 카드가 대신하는 confirm_wait 행은 «답변 필요» 목록에서 뺀다(중복 금지, mBookingsBody).
  // 3건+ 스태킹(#/m/confirms 건별 확인)은 v2.23 문법 그대로(변경 금지).
  function mConfirmCardHtml() {
    const confirmWait = myConfirmWait();
    const auto = DB.policy.autoConfirmHours;
    return !confirmWait.length ? "" : confirmWait.length >= 3 ? (() => {
      const s0 = slot(confirmWait[0].slotId); const c0 = cls(s0.classId);
      return `<div class="card confirm-req" onclick="location.hash='#/m/confirms'" style="cursor:pointer">
        <div class="row"><span class="grow"><span class="badge b-rose say">수강 확인 요청 ${confirmWait.length}건</span></span><span class="muted small">선생님 수업 끝 보고</span></div>
        <b class="mt8" style="display:block;font-size:var(--fs-body,15px)">확인을 기다리는 수업이 ${confirmWait.length}건 있어요</b>
        <div class="muted small mt4">${ttl(c0.title)} · ${dlabel(s0.date)} ${t12(s0.time)} 외 ${confirmWait.length - 1}건</div>
        <button class="btn primary mt12" onclick="location.hash='#/m/confirms'">한 건씩 확인하기</button>
        <div class="muted small mt8" style="text-align:center">${DB.policy.methodApp ? "확인하면 멤버십이 차감돼서, 한 건씩만 확인할 수 있어요" : "이 센터는 현장에서 QR로만 수강 확인을 받아요"}</div>
      </div>`;
    })() : confirmWait.map((b) => {
      const s = slotOf(b.slotId); const c = cls(s.classId) || { title: "(삭제된 수업)" }; 
      const rp0 = DB.reports.find((x) => x.bookingId === b.id && x.status === "pending");
      const auto = rp0 ? autoConfirmHoursOf(rp0) : DB.policy.autoConfirmHours; // v2.58: 보고 시점 스냅샷
      return `<div class="card confirm-req">
        <div class="row"><span class="grow"><span class="badge b-rose">수강 확인 요청</span></span><span class="muted small">선생님 수업 끝 보고</span></div>
        <div class="fp-row mt8">${av("t", s.id ? slotTeacher(s) : null, "m")}<span class="grow"><b>${ttl(c.title)}</b>
        <div class="muted small">${seg([`${dlabel(s.date)} ${t12(s.time)}`, `${slotTeacherName(s)} 선생님${subTag(s)}`])}</div></span></div>
        ${DB.policy.methodApp
          ? `<button class="btn primary mt12" onclick="App.confirmAttendAsk('${b.id}')">받았어요 (수강 확인)</button>`
          : qrOnlyNote("mt12")}
        <button class="btn ghost mt8" onclick="location.hash='#/m/confirm/${b.id}'">자세히 보기</button>
        ${/* v2.76: 큰 버튼 아래 작은 글 2줄(차감·이의·자동 확인)은 «자세히 보기» 화면에 이미 있다 — 카드에서는 뺐다 */ ""}
      </div>`;
    }).join("");
  }
  // v2.46: «다가오는 예약» 요약 블록(mUpcomingHtml)은 삭제 — «내 예약»의 «확정 예약» 카테고리가
  // 같은 데이터의 상위집합(멤버십·취소·변경 액션 포함)이라 요약을 따로 두면 v2.44의 중복이 되살아난다.
  // v2.44: 홈 = «내 멤버십»만 — 실서비스 «내 멤버십» 화면에 그대로 끼워넣는 구조.
  // v2.71: 카드 순서 = 쓸 수 있는 것(만료 임박순) → 못 쓰는 것. 새로 산 카드가 만료·소진 카드 뒤 9번째에 붙던 문제.
  const mpOrder = (ps) => ps.slice().sort((a, b) => {
    const aa = passState(a) === "active" ? 0 : 1, bb = passState(b) === "active" ? 0 : 1;
    if (aa !== bb) return aa - bb;
    const ea = a.expiresAt || "9999", eb = b.expiresAt || "9999";
    return ea.localeCompare(eb);
  });
  // v2.71: PT(일정 맞춤) 수업을 들을 수 있는 회원에게 홈에서 바로 시간 요청으로 가는 길
  // v2.99: 목록에 «내가 듣는 수업»으로 보일지 — 남은 횟수를 모두 예약한 것뿐이면 숨기지 않고 보여 준다(누르면 이유를 말한다)
  const canSee = (c) => { const g = bookGuard(c, DB.me.member); return g.ok || !!g.full; };
  const myArrangedClasses = () => DB.classes.filter((c) => c.status !== "closed" && c.schedule === "arranged" && myCenterClass(c) && canSee(c));
  // 이번 주 7일. 점 = 내 예약이 있는 날, 빈 점 = 대기만 있는 날
  function hmWeek() {
    const st = mbWeekStart(DB.TODAY), ds = Array.from({ length: 7 }, (_, i) => addDays(st, i)), bk = myBk().filter((b) => [...SEAT, "waitlisted"].includes(b.status));
    return `<div class="n-week">${ds.map((d) => { const l = bk.filter((b) => { const s = slot(b.slotId); return s && s.date === d && s.status !== "canceled"; }), dt = new Date(d + "T12:00:00+09:00");
      return `<button type="button" class="n-d${d === DB.TODAY ? " on" : ""}${d < DB.TODAY ? " past" : ""}${l.length && l.every((b) => b.status === "waitlisted") ? " wt" : ""}" aria-label="${dlabel(d)} 수업 ${l.length}개" onclick="location.hash='#/m/book/mine'"><span class="dw">${DOW[dt.getUTCDay()]}</span><span class="dn">${dt.getUTCDate()}</span><span class="df">${l.length ? "<i></i>" : ""}</span></button>`; }).join("")}</div>`;
  }
  function vMHome() {
    const ps = mpOrder(myPasses()), L = hmList("m"), big = mPendBig(), nb = myUpcoming().find((b) => b.status === "booked"), s = ps.length && nb ? slot(nb.slotId) : null;
    const arr = myArrangedClasses(), first = big ? null : mFirstLesson();
    const arrB = arr.length ? `<a class="n-cta" href="${arr.length === 1 ? `#/m/class/${arr[0].id}` : "#/m/book"}">${IC.users}<span>${arr.every(isPrivateCls) ? "1:1 예약" : "시간 맞춰 예약"}</span></a>` : "";
    const bookB = (pk) => (ps.length ? `<a class="n-cta${pk}" href="#/m/book">${IC.cal}<span>${arr.length ? "시간표 예약" : "수업 예약"}</span></a>` : "");
    const cta = big ? `<a class="n-cta" href="#/m/book">${IC.cal}<span>시간표 보기</span></a>`
      : first ? `<a class="n-cta pk w" href="${first.href}">${hmT(first.t.id)}<span>${esc(first.t.name)} 선생님과 ${first.changed ? "시간" : "첫 수업"} 잡기</span></a>${bookB("")}${arrB}` : bookB(" pk") + arrB;
    let hero = "";
    if (s) {
      const gone = mSlotGone(s), chg = changeInFlight(nb.id), was = myAsgNotices().some((g) => g.kind === "changed" && g.prevTid === slotTeacher(s)), t = teacher(slotTeacher(s)) || {};
      const tag = [subTag(s), was ? `<span class="n-tag">바뀌기 전 예약</span>` : "", chg ? `<span class="n-tag">${mHeld(chg) ? "변경 요청 배정 중" : chg.initiator === "member" ? "변경 답 기다림" : "시간 제안 받음"}</span>` : ""].join("");
      hero = hmHero(`location.hash='#/m/slot/${s.id}'`, s, `<b class="n-h2">${ttl(clsTitle(s.classId))}</b><small>${gone ? "선생님 새로 정하는 중" : `${slotTeacherName(s)} 선생님`}</small>${isMultiCenterMember() ? `<small>${esc(centerNameOf(slotCenter(s)))}</small>` : ""}${tag}`, gone ? [] : [{ url: tProf(t).photo, name: t.name }]);
    }
    const pend = big ? `<button type="button" class="n-hero em" data-k="pend" onclick="location.hash='#/m/teacher/${mPendPasses()[0].id}'"><span class="n-ic l">${IC.users}</span><span><b class="n-h">담당 선생님 배정 중</b><small>정해지면 알려드려요</small></span></button>` : "";
    return shell("m", "니짐내짐 레슨", `<div class="hm n-m${L.need.some((o) => o.ev) ? " n-busy" : ""}">${pend}${hero || (big ? "" : hmNoHero("잡힌 수업이 없어요"))}${hmWeek()}${hmNeed(L.need)}${cta ? `<div class="n-ctas">${cta}</div>` : ""}${hmWait(L.wait)}</div>
      ${(() => { // 체험용: 공유 멤버십의 동반자 앱으로 바꿔 본다(실서비스엔 없다. 각자 자기 계정으로 로그인)
        const own = DB.passes.find((p) => p.shared && p.memberId === DB.me.member && (p.companions || []).length);
        const asComp = DB.passes.find((p) => p.shared && (p.companions || []).includes(DB.me.member));
        if (own) return `<div class="demo-box"><span class="demo-cap">시연용이에요. 실서비스에선 ${esc(memberName(own.companions[0]))}님이 자기 계정으로 로그인해요</span><button type="button" class="btn sm demo" onclick="App.asMember('${own.companions[0]}')">${ici("phone")}${esc(memberName(own.companions[0]))}님(동반자) 앱으로 보기</button></div>`;
        if (asComp) return `<div class="demo-box"><span class="demo-cap">시연용이에요. 지금 ${esc(memberName(DB.me.member))}님(동반자) 앱이에요</span><button type="button" class="btn sm demo" onclick="App.asMember('${asComp.memberId}')">${ici("phone")}${esc(memberName(asComp.memberId))}님(구매자) 앱으로 돌아가기</button></div>`;
        return ""; })()}
      ${mEntryDemoHtml(ps)}`, { right: bellHtml("m") });
  }
  // v2.76 시뮬레이션: 실제 니짐 앱 «멤버십» 탭 카드 아래 «예약하기»(예약 멤버십일 때만 — 출입 멤버십은 «입장하기» 그대로)를 누른 흐름.
  //   실서비스엔 이 상자가 없다 — 실제 앱이 #/m/enter?pass=<멤버십 id>&center=<센터 id> 로 열어 준다(`docs/07_existing_service.md` 2장).
  function mEntryDemoHtml(ps) {
    const usable = ps.filter((p) => passState(p) === "active");
    if (!usable.length) return "";
    return `<div class="demo-box entry-demo"><span class="demo-cap">시연용이에요. 실서비스에선 니짐 앱 멤버십 탭의 카드 아래 예약하기를 눌러 여기로 들어와요</span>
      ${usable.map((p) => `<button type="button" class="btn sm demo" onclick="location.hash='${mEntryHash(p)}'">${ici("cal")}${esc(p.name)} · 예약하기 누름</button>`).join("")}
      <span class="demo-links"><a href="#/m/enter">멤버십 값 없이 들어오기</a><a href="#/m/enter?pass=ps_none&center=${esc(DB.center.id)}">틀린 멤버십 값으로 들어오기</a></span></div>`;
  }
  // v2.81: 회원 «수업 멤버십 구매» 화면(shopCard·vMShop·vMShopDetail)은 삭제 — 실제 니짐 앱에 이미 있는 화면. #/m/shop 은 홈으로.
  // v2.11: 회원 «수업 예약» — 주간 캘린더 스트립 + 날짜별 회차 리스트 혼합.
  // 일정 요청(arranged) 수업은 날짜 필터에 묻히지 않게 캘린더 아래 상시 섹션.
  let mBookSel = null; // 선택 날짜 — 화면 이탈 시 초기화(render)
  const MB_MINE = ["booked", "waitlisted", "confirm_wait"]; // 캘린더 «내 예약» 점 판정
  function mbWeekStart(d) { const dt = new Date(d + "T12:00:00+09:00"); return addDays(d, -((dt.getUTCDay() + 6) % 7)); }
  // v2.34: «예약 가능 회원 = 회원 지정»(eligibility "list") 수업은 지정 회원에게만 목록에 보인다.
  // 대체 경로(②신청받기 + 회원 지정)로 만든 «전용 반복»이 남의 캘린더에 뜨면 전용 슬롯이 아니게 된다.
  // bookGuard는 «예약»만 막지 «보이는 것»은 막지 않아서 여기서 한 겹 더 거른다. list 외 모드(pass·both)는 종전대로.
  // v2.67 🔴: 노출 조건에 «내 소속 센터»가 없어 ct3 수업을 직접 URL 로 열고 예약까지 됐다.
  // ⛔myMemberCenters() 의 «소속이 없으면 현재 센터» 폴백을 없애지 마라 — 옛 회원 화면이 통째로 빈다.
  const myCenterClass = (c) => !!c && myMemberCenters().includes(classCenter(c));
  const mbElig = (c) => myCenterClass(c) && (c.eligibility !== "list" || (c.memberIds || []).includes(DB.me.member));
  // 그날 회원에게 보이는 회차 — 고정 스케줄은 자격 범위 안의 것, 일정 요청(adhoc) 회차는 내 예약분만 (남의 1:1 일정 비공개)
  function mbSlotsOn(date) {
    return dayList(DB.slots, date).filter((s) => { // v2.67: 전날에서 이어지는 회차도 그 날 화면에 있다
      if (s.status === "canceled") return false;
      const c = cls(s.classId);
      if (!c || c.status === "closed") return false;
      if (c.schedule === "fixed") return mbElig(c);
      return DB.bookings.some((b) => b.slotId === s.id && b.memberId === DB.me.member && [...SEAT, "waitlisted"].includes(b.status));
    });
  }
  const mbBookable = (s) => { const c = cls(s.classId); return !!c && c.status !== "closed" && c.schedule === "fixed" && mbElig(c) && s.status === "scheduled" && !isPast(s); };
  const mbMineOn = (date) => DB.bookings.some((b) => {
    if (b.memberId !== DB.me.member || !MB_MINE.includes(b.status)) return false;
    const s = slot(b.slotId);
    return s && s.status !== "canceled" && s.date === date;
  });
  // ══ v2.30: 캘린더 유틸 통합 ══
  // «가장 가까운 날» 로직이 3벌(회원 예약·센터 예약·정산), 월 이동이 2벌(cbMonth≡csMonth) 복붙돼 있었다.
  // 규칙을 고칠 때 일부만 고치는 드리프트가 나기 쉬워 한 곳으로 모은다.
  const nearestDate = (dates, sel) => {
    const ds = [...new Set(dates.filter(Boolean))].sort();
    return ds.find((d) => d > sel) || ds.slice().reverse().find((d) => d < sel) || null;
  };
  const shiftMonth = (ym, delta) => {
    const [y, m] = ym.split("-").map(Number);
    const t = m - 1 + delta, ny = y + Math.floor(t / 12), nm = ((t % 12) + 12) % 12 + 1;
    return `${ny}-${String(nm).padStart(2, "0")}`;
  };
  // 월 이동 후 선택 날짜 — 이번 달로 돌아오면 «오늘», 다른 달이면 1일
  const monthSel = (cur, delta) => { const ym = shiftMonth(cur.slice(0, 7), delta); return ym === DB.TODAY.slice(0, 7) ? DB.TODAY : `${ym}-01`; };
  const mbNearest = (sel) => nearestDate(DB.slots.filter(mbBookable).map((s) => s.date), sel);
  // v2.21: 월간 그리드 셀 — 센터 예약(vCBookings)·정산(vCSettlement) 캘린더 공용 (월요일 시작)
  function monthCells(ym) {
    const [y, m] = ym.split("-").map(Number);
    const dim = new Date(y, m, 0).getDate();
    const lead = (new Date(`${ym}-01T12:00:00+09:00`).getUTCDay() + 6) % 7;
    const cells = [...Array(lead).fill(null), ...Array.from({ length: dim }, (_, i) => `${ym}-${String(i + 1).padStart(2, "0")}`)];
    while (cells.length % 7) cells.push(null);
    return cells;
  }
  // v2.20: 월 이동 시트 — 회원(mbGoto)·센터(cbGoto)·정산(csGoto) 캘린더 공용. 회차가 있는 달+다음 달 노출
  // v2.40: opts.months=목록 직접 지정(정산은 회차가 아니라 «정산 내역»이 있는 달), opts.maxYm=상한.
  //   상한이 있으면 «다음 달» 한 칸을 덧붙이지 않는다 — 정산에 미래 달은 존재할 수 없다.
  function monthSheet(cur, gotoFn, opts) {
    const o = opts || {};
    const months = [...new Set([...(o.months || DB.slots.map((s) => s.date.slice(0, 7))), DB.TODAY.slice(0, 7)])].sort();
    if (!o.maxYm) {
      const [ly, lm] = months[months.length - 1].split("-").map(Number);
      months.push(`${lm === 12 ? ly + 1 : ly}-${String((lm % 12) + 1).padStart(2, "0")}`);
    }
    const list = o.maxYm ? months.filter((ym) => ym <= o.maxYm) : months;
    modal(`<h3>월 이동</h3>${list.map((ym) => {
      const [y, m] = ym.split("-").map(Number);
      const target = ym === DB.TODAY.slice(0, 7) ? DB.TODAY : `${ym}-01`;
      return `<button class="btn ${ym === cur ? "primary" : "ghost"} mt8" onclick="App.${gotoFn}('${target}')">${y}년 ${m}월${ym === DB.TODAY.slice(0, 7) ? ' <span class="mn-now">이번 달</span>' : ""}</button>`;
    }).join("")}`);
  }
  // ══ v2.40: 정산 계열 월 이동 — 센터 «정산»과 선생님 «내 정산»이 같은 컨트롤을 쓴다 ══
  // 새 문법을 만들지 않는다: 선생님 «내 정산»(v2.30)이 이미 쓰던 .mb-cal/.mb-head 헤더를 그대로 뽑아
  // 두 화면이 한 함수를 호출하게 한다. 한쪽만 고쳐지는 드리프트(같은 코드를 두 벌 둔 문제)를 막는다.
  // 예약 캘린더와 다른 점은 «미래 달 상한» 하나뿐 — 정산은 지난 달 조회용이라 이번 달을 넘지 못한다.
  const capYm = () => DB.TODAY.slice(0, 7);
  const monthSelCapped = (cur, delta) => {
    const ym = shiftMonth(cur.slice(0, 7), delta);
    if (ym > capYm()) return cur;  // 미래 달 차단 — 선택을 그대로 유지
    return ym === DB.TODAY.slice(0, 7) ? DB.TODAY : `${ym}-01`;
  };
  // 정산 내역(라인·노쇼 보상)이 실제로 있는 달 — 없는 달만 늘어놓지 않게. teacherId 지정 시 그 선생님 기준.
  //   v2.99 atC = 센터 화면(우리 센터 것만). 선생님 «내 정산»은 내 것 전부.
  function settleMonths(teacherId, atC) {
    const tOk = (tid) => !teacherId || tid === teacherId;
    const ds = [
      ...(atC ? cSlines() : DB.slines).filter((l) => l.status !== "removed" && tOk(l.teacherId)).map(slineDate),
      ...DB.reports.filter((r) => r.status === "noshow_final" && tOk(noshowTeacher(r)) && (!atC || rpHere(r))).map(rpDate),
    ];
    return [...new Set(ds.filter(Boolean).map((d) => d.slice(0, 7)))].filter((ym) => ym <= capYm());
  }
  // 월 이동 헤더 (센터 정산 · 선생님 내 정산 공용)
  function monthNav(sel, prefix) {
    const ym = sel.slice(0, 7);
    const [y, m] = ym.split("-").map(Number);
    const atMax = ym >= capYm();
    const isNow = ym === DB.TODAY.slice(0, 7);
    return `<div class="card mb-cal te-cal"><div class="mb-head">
      <button class="mb-nav" onclick="App.${prefix}Month(-1)" aria-label="이전 달">‹</button>
      <button class="mb-month" onclick="App.${prefix}MonthSheet()">${y}년 ${m}월${isNow ? ' <span class="mn-now">이번 달</span>' : ""} <span class="car">▾</span></button>
      <button class="mb-nav" onclick="App.${prefix}Month(1)" aria-label="다음 달"${atMax ? ' disabled aria-disabled="true" title="이번 달까지만 볼 수 있어요"' : ""}>›</button>
    </div></div>`;
  }
  // v2.25: 예약 탭 최상단 세그먼트. v2.37: «내 예약» = 옛 「예약 내역」과
  // 같은 렌더(mBookingsBody) — 4섹션·액션 버튼 그대로. 예약 목록 진입은 이 세그먼트 하나뿐이다.
  // v2.46: [내 예약(기본) | 예약하기] — 라벨을 일 이름으로(«캘린더»는 위젯 이름이었다), 내 것이 먼저.
  let mBookTab = "mine";
  let mJustBooked = null; // v2.74: 방금 예약·대기한 건 — «다가오는 예약» 맨 위 «방금 예약» 배지
  let mFamOpen = false; // v2.76: «가족 예약 N건» 펼침 — 내 예약 화면 안에서만
  let mLandCat = null; // v2.71: 일정 요청을 보낸 직후 «내 예약»이 어느 묶음으로 열릴지(한 번만 쓰고 비운다)
  function vMBookSeg() {
    return `<div class="seg book-seg" role="tablist">
      <button role="tab" aria-selected="${mBookTab === "mine"}" class="${mBookTab === "mine" ? "on" : ""}" onclick="App.mbTab('mine')">내 예약</button>
      <button role="tab" aria-selected="${mBookTab === "cal"}" class="${mBookTab === "cal" ? "on" : ""}" onclick="App.mbTab('cal')">예약하기</button>
    </div>`;
  }
  // «예약하기» 세그 상단 요약 1행 — 해야 할 일이 있을 때만. 전체 블록을 얹지 않는다(내용은 «내 예약»에 있다).
  function mTodoRowHtml() {
    // v2.59: 여기 N은 «내가 눌러야 넘어가는 일»의 수 — 정보성(info) 항목은 세지 않는다
    const items = todoItems("m").filter((x) => !x.info);
    if (!items.length) return "";
    const n = items.reduce((a, x) => a + x.n, 0);
    const bad = items.some((x) => x.tier === "bad");
    return `<button type="button" class="todo-row${bad ? " bad" : ""}" onclick="App.mbTab('mine')">
      <span class="ic">${IC[bad ? "alert" : "clip"]}</span><span class="tr-t">확인이나 답변이 필요한 일이 있어요</span><span class="tr-n">${n}건</span><span class="chev" aria-hidden="true">›</span></button>`;
  }
  // ══ v2.76: 실제 니짐 앱 «멤버십» 탭 «예약하기» 입구 ══
  // 주소: #/m/enter?pass=<멤버십 id>&center=<센터 id> — 맞는 값이면 그 멤버십을 고른 상태로 예약 화면(#/m/book),
  //   값이 없거나 틀리면(남의 것·끝난 것·센터 불일치) 오류 화면 없이 «어떤 멤버십으로 예약할까요?»(#/m/book/pick)로 떨어진다.
  // [SERVER] 실서비스: 로그인은 실제 앱 세션을 그대로 이어받고, pass 는 «이 회원의 예약 가능 멤버십인가»를 서버가 다시 확인한다(`docs/07_existing_service.md` 2장).
  let rptDraft = null;    // v2.77 (선생님): 수업 끝 보고 1단계 고른 값(참석/결석) — 결석 확인 창을 거쳐 그대로 제출
  const NOSHOW_MEMOS = ["연락 없이 안 옴", "미리 연락함", "늦게 와서 못 함"];
  let arrAcceptGo = null; // v2.77 (선생님): 요청 «좋아요» 확인 창 → 실제 예약 만들기
  let tJustDone = null;   // v2.77 (선생님): 방금 답한 요청 — «처리됨» 맨 위에 «방금» 표시
  let mPassSel = null;   // 예약 화면에서 고른 멤버십 — 예약 탭·회차·수업 상세 안에서만 유지(UI_STATE)
  let mPassMiss = null;  // 고르기 화면으로 온 이유: "none"(값 없음) | "wrong"(쓸 수 없는 값)
  const mEntryHash = (p) => `#/m/enter?pass=${encodeURIComponent(p.id)}&center=${encodeURIComponent(passCenter(p))}`;
  const mBookablePasses = () => mpOrder(myPasses()).filter((p) => passState(p) === "active");
  const mSelPass = () => (mPassSel ? mBookablePasses().find((p) => p.id === mPassSel) || null : null);
  const passFits = (p, c, d) => !!p && !!c && eligiblePasses(c, DB.me.member, d).some((x) => x.id === p.id);
  function vMEnter(q) {
    const sp = new URLSearchParams(q || "");
    const pid = sp.get("pass"), cid = sp.get("center");
    const p = pid ? mBookablePasses().find((x) => x.id === pid) : null;
    // v2.77 회원: 수업이 아직 안 정해진 멤버십 — 빈 시간표 대신 «아직 예약할 수 없어요» 한 줄
    if (p && passNoClass(p)) { mPassSel = null; mPassMiss = "noclass:" + p.id; history.replaceState(null, "", "#/m/book/pick"); return vMPassPick(); }
    if (p && (!cid || cid === passCenter(p))) {
      mPassSel = p.id; mPassMiss = null; mBookTab = "cal";
      history.replaceState(null, "", "#/m/book");
      return vMBook();
    }
    mPassSel = null; mPassMiss = pid || cid ? "wrong" : "none";
    history.replaceState(null, "", "#/m/book/pick");
    return vMPassPick();
  }
  const passNoClass = (p) => passScopeLabel(p) === "지정된 수업 없음";
  const iga = (w) => { const ch = String(w).trim().slice(-1).charCodeAt(0); return ch >= 0xac00 && ch <= 0xd7a3 && (ch - 0xac00) % 28 ? "이" : "가"; };
  const noClassLine = (p) => { const n = centerNameOf(passCenter(p)); return `아직 예약할 수 없어요 · ${esc(n)}${iga(n)} 수업을 준비 중이에요`; };
  function vMPassPick() {
    const list = mBookablePasses();
    const ncId = String(mPassMiss || "").startsWith("noclass:") ? mPassMiss.slice(8) : null;
    const ncPass = ncId ? pass(ncId) : null;
    const row = (p) => passNoClass(p) ? `<div class="card pass-choice pass-wait"><b>${esc(passDisplayName(p))}</b>
        <div class="muted small mt4">${esc(centerNameOf(passCenter(p)))} · ${passLine(p)}</div>
        <div class="small mt4"><b>${noClassLine(p)}</b></div>
        <div class="muted small">수업이 정해지면 여기서 바로 예약할 수 있어요. 궁금하면 센터에 물어봐 주세요.</div></div>`
      : `<button type="button" class="card card-tap pass-choice" onclick="App.mPassPick('${p.id}')">
      <div class="row"><span class="grow"><b>${esc(passDisplayName(p))}</b>
        <div class="muted small mt4">${esc(centerNameOf(passCenter(p)))} · ${passLine(p)}</div>
        <div class="muted small">들을 수 있는 수업: ${esc(passScopeLabel(p))}</div></span>
      <span class="chev" aria-hidden="true">›</span></div></button>`;
    return shell("m", "예약", `
      <div class="sec-title" style="margin-top:4px">어떤 멤버십으로 예약할까요?</div>
      ${mPassMiss === "wrong" ? `<p class="muted small" style="margin:-4px 0 10px">받은 멤버십 정보로는 예약할 멤버십을 찾지 못했어요. 아래에서 골라 주세요.</p>` : ""}
      ${ncPass ? `<div class="banner">${icb("info")}<span><b>${esc(passDisplayName(ncPass))}</b><br>${noClassLine(ncPass)}. 다른 멤버십으로 예약하려면 아래에서 골라 주세요.</span></div>` : ""}
      ${list.length ? `<div class="cards">${list.map(row).join("")}</div>
        <button type="button" class="btn ghost mt12" onclick="App.mPassPick('')">멤버십 상관없이 시간표 보기</button>`
        : `<div class="card flat mb-empty"><div class="em">${IC.empty}</div><p class="muted mt8">지금 예약에 쓸 수 있는 멤버십이 없어요.</p></div>`}`);
  }
  function mPassSelHtml(sp) {
    return `<div class="card pass-sel"><div class="row"><span class="grow"><span class="muted small">이 멤버십으로 예약해요</span>
      <b class="ps-name">${esc(passDisplayName(sp))}</b>
      <div class="muted small">${esc(centerNameOf(passCenter(sp)))} · ${passLine(sp)}</div>
      ${isLessonPass(sp) ? (() => { const t = teacher(assigneeOf(sp));
        return `<button type="button" class="ps-asg" onclick="location.hash='#/m/teacher/${sp.id}'"><span>${t ? `담당 <b>${esc(t.name)} 선생님</b>` : `<b>담당 선생님 배정 중</b>`}</span><span class="chev" aria-hidden="true">›</span></button>`; })() : ""}</span>
      <button type="button" class="btn sm ghost" onclick="location.hash='#/m/book/pick'">바꾸기</button></div></div>`;
  }
  const mbAvailOn = (d, selP) => DB.slots.some((s) => s.date === d && mbBookable(s) && (!selP || passFits(selP, cls(s.classId), s.date)));
  function vMBook() {
    if (mBookTab === "mine") return shell("m", "예약", (() => { const b = mBookingsBody(); return vMBookSeg() + b.top + (calOn("m") ? mCalHtml() : "") + b.list; })()); // v2.78 달력(끄면 v2.77 그대로)
    // v2.77 회원: 처음 열 때 «오늘 이후 예약할 수 있는 수업이 있는 첫날» — 오늘 남은 게 지난 회차뿐이면 다음 날로
    const sel = mBookSel || (mBookSel = DB.slots.filter((x) => mbBookable(x) && !isPast(x) && x.date >= DB.TODAY).map((x) => x.date).sort()[0] || DB.TODAY);
    const days = Array.from({ length: 7 }, (_, i) => addDays(mbWeekStart(sel), i));
    const selDt = new Date(sel + "T12:00:00+09:00");
    const list0 = mbSlotsOn(sel);
    // v2.71: 지난 회차는 흐리게 맨 아래로 — «예약 가능한 수업» 제목 바로 아래 지난 회차가 먼저 보이던 문제
    const list = list0.slice().sort((a, b) => ((isPast(a) || a.status !== "scheduled") ? 1 : 0) - ((isPast(b) || b.status !== "scheduled") ? 1 : 0));
    const selP = mSelPass();
    const arranged = DB.classes.filter((c) => c.status !== "closed" && c.schedule === "arranged" && myCenterClass(c) && (!selP || passFits(selP, c)));
    // v2.71: 일정 맞춤(PT) 수업을 들을 수 있는 회원에겐 그 칸을 달력 «위»에 둔다 — 달력에 내 수업이 없어 나가던 문제
    const arrMine = arranged.some(canSee);
    const near = list.length ? null : mbNearest(sel);
    const item = (s) => {
      const c = cls(s.classId);
      const n = seatHeld(s.id), w = waitBk(s.id).length, full = n >= c.capacity;
      const mine = DB.bookings.find((b) => b.slotId === s.id && b.memberId === DB.me.member && [...SEAT, "waitlisted"].includes(b.status));
      const past = isPast(s) || s.status !== "scheduled";
      const g = mine || past ? null : bookGuard(c, DB.me.member, { date: s.date, passId: selP && passFits(selP, c, s.date) ? selP.id : null }); // v2.71: 못 듣는 수업은 흐리게 + 이유 한 줄
      const cant = (g && !g.ok) || (!mine && !past && selP && !passFits(selP, c, s.date)); // v2.76: 고른 멤버십으로 못 듣는 수업도 흐리게
      // v2.29: 우측 버튼(예약/마감/종료)은 전부 «상세로 이동»이라 셰브론으로 통일.
      // 가용 상태는 이미 부제 한 줄(지난 회차 / 정원 마감 / 잔여 N자리)이 말하고 있다.
      const md = mine ? mBkBadge(mine) : null; // v2.59: 회원 화면 배지는 4종(mBkBadge) 하나로 — 캘린더만 12종을 쓰던 어휘 이탈 해소
      return `<div class="slot mb-item tapable${past || cant ? " dim" : ""}" role="button" tabindex="0" onclick="location.hash='#/m/slot/${s.id}'">
        <span class="mb-main">
          ${mSlotAv(s, "m")}
          <span class="grow"><span class="t"><span class="fp-time">${t12(s.time)}</span>${ttl(c.title)}</span>
            <div class="muted small">${mSlotT(s, `${slotTeacherName(s)} 선생님${subTag(s)}`)} · ${c.duration}분 · ${mSlotGone(s) ? `<span class="nb">` : "<span>"}${past ? "지난 수업" : mine ? "내 예약" : full ? `정원 마감${w ? ` · 대기 ${w}명` : ""}` : `잔여 ${c.capacity - n}자리`}</span></div>
            ${cant ? `<div class="muted small">${g && g.full ? "남은 횟수를 모두 예약했어요" : "이 멤버십으론 못 들어요"}</div>` : ""}
            <div class="mt4 mb-badges"><span class="badge ${c.kind === "private" ? "b-rose" : "b-blue"}">${c.kind === "private" ? "개인 1:1" : `그룹 · 정원 ${c.capacity}명`}</span>${md ? `<span class="badge ${md.badge}">${md.label}</span>` : ""}</div></span>
        </span>
        <span class="chev" aria-hidden="true">›</span></div>`;
    };
    const arrangedHtml = `<div class="sec-title" id="mb-arr">선생님과 시간 정해서 하는 수업<br><span class="muted small" style="font-weight:var(--fw-bold,600)">날짜와 상관없이 원하는 시간을 요청해요</span></div>
      ${arranged.length ? arranged.map((c) => {
        const pend = mArrs().filter((a) => a.memberId === DB.me.member && a.classId === c.id && negoState(a) === "pending").length;
        const g0 = bookGuard(c, DB.me.member), ok = g0.ok;
        return `<button class="card card-tap${ok ? "" : " dim"}" onclick="location.hash='#/m/class/${c.id}'">
        <div class="row fp-row">${mClsGone(c) ? avIcon("users", "m") : av("t", c.teacherId, "m")}<span class="grow"><b>${ttl(c.title)}</b>
          <div class="muted small mt4">${mClsGone(c) ? T_NEW : `${esc(tName(c.teacherId))} 선생님`} · ${c.duration}분</div>
          <div class="mt8${pend ? " mb-badges" : ""}"><span class="badge ${c.kind === "private" ? "b-rose" : "b-blue"}">${c.kind === "private" ? "개인 1:1" : `그룹 · 정원 ${c.capacity}명`}</span>${pend ? `<span class="badge b-warn">답 기다림 ${pend}건</span>` : ""}${ok ? "" : ` <span class="badge b-gray">${g0.full ? "남은 횟수를 모두 예약했어요" : "이 멤버십으론 못 들어요"}</span>`}</div></span>
        <span class="arrow" style="color:var(--text-disabled)">›</span></div></button>`;
      }).join("") : `<div class="card flat"><p class="muted">선생님과 시간을 정해서 하는 수업이 없어요.</p></div>`}`;
    // v2.85: 휴대폰 첫 화면에 «달력 + 그 날 첫 수업»이 보이게 — 담당 선생님·일정 맞춤 칸은 목록 아래로 내리고,
    //   일정 맞춤 수업이 있는 회원이 못 보고 나가던 문제(v2.71)는 달력 위 한 줄 바로가기로 지킨다(누르면 그 칸으로 내려감).
    const arrN = arranged.filter(canSee).length;
    const topRows = mTodoRowHtml() + (arrMine ? `<button type="button" class="todo-row" onclick="App.mbToArr()">
      <span class="ic">${IC.users}</span><span class="tr-t">선생님과 시간 정해서 하는 수업</span><span class="tr-n">${arrN}개</span><span class="chev" aria-hidden="true">›</span></button>` : "") + (mPendBig() ? asgPendWhyRow() : selP ? "" : mTeacherTodoRows());
    return shell("m", "예약", `
      ${vMBookSeg()}
      ${selP ? mPassSelHtml(selP) : ""}
      ${topRows ? `<div class="card flat todo-card bk-top">${topRows}</div>` : ""}
      ${arrMine ? `<div class="sec-title">시간표에서 고르는 수업</div>` : ""}
      ${calOn("m") ? calMonthHtml({ fn: "mb", sel, count: (d) => mbSlotsOn(d).length, dots: (d) => [...(mbMineOn(d) ? ["mine"] : []), ...(mbAvailOn(d, selP) ? ["av"] : [])],
          legend: `<span><i class="av"></i>예약 가능한 수업</span><span><i class="mine"></i>내 예약</span>` }) : `<div class="card mb-cal">
        <div class="mb-head">
          <button class="mb-nav" onclick="App.mbWeek(-1)" aria-label="이전 주">‹</button>
          <button class="mb-month" onclick="App.mbMonthSheet()">${selDt.getUTCFullYear()}년 ${selDt.getUTCMonth() + 1}월 <span class="car">▾</span></button>
          <button class="mb-nav" onclick="App.mbWeek(1)" aria-label="다음 주">›</button>
        </div>
        <div class="mb-strip">${days.map((d) => {
          const dt = new Date(d + "T12:00:00+09:00");
          const avail = mbAvailOn(d, selP);
          return `<button type="button" class="mb-day${d === sel ? " on" : ""}${d === DB.TODAY ? " today" : ""}${d < DB.TODAY ? " past" : ""}" onclick="App.mbDay('${d}')">
            <span class="dw">${DOW[dt.getUTCDay()]}</span><span class="dn">${dt.getUTCDate()}</span>
            <span class="mb-dots">${mbMineOn(d) ? `<i class="mine"></i>` : ""}${avail ? `<i class="av"></i>` : ""}</span></button>`;
        }).join("")}</div>
        <div class="mb-legend"><span><i class="av"></i>예약 가능한 수업</span><span><i class="mine"></i>내 예약</span></div>
      </div>`}
      <div class="sec-title">${dlabel(sel)} 수업</div>
      ${list.length ? `<div class="card flat">${list.map(item).join("")}</div>`
        : `<div class="card flat mb-empty"><div class="em">${IC.empty}</div>
            <p class="muted mt8">이 날은 예약할 수 있는 수업이 없어요.</p>
            ${near ? `<button class="btn ghost mt12" onclick="App.mbDay('${near}')">가장 가까운 수업일 ${dlabel(near)}로 이동</button>` : ""}</div>`}
      ${arrangedHtml}`);
  }
  // v2.33: 조율 신청 화면의 «그 날 선생님 일정» — 시간 구간만 적는다.
  // 다른 회원 이름·수업명은 절대 노출하지 않고, 아직 수락 안 된 조율 요청도 넣지 않는다(확정 일정이 아님).
  function arrDayHtml(c, d) {
    if (!c || !d) return "";
    const L = leaveRows().find((l) => l.teacherId === c.teacherId && l.centerId === classCenter(c) && l.status === "planned"); 
    if (L && d > L.date) return `<b>${esc(tName(c.teacherId))} 선생님은 ${dTie(L.date)}까지만 수업해요.</b> 그 뒤 날짜로 보낸 요청은 새로 정해진 선생님이 답해요.`;
    const list = dayList(teacherSpanSlots(c.teacherId, d), d); 
    return list.length
      ? `${dlabel(d)} 이날 선생님이 <b>이미 수업 있는 시간</b>: ${list.map((x) => (x.date === d ? "" : "전날 ") + slotSpanLabel(x)).join(" · ")}. 이 시간은 피해서 골라 주세요.`
      : `${dlabel(d)} 이날은 선생님 일정이 비어 있어요. 원하는 시간을 골라 주세요.`;
  }
  // v2.33: 희망 시간이 그 일정과 겹치면 경고 배너. 차단하지 않는다(경고 후 강행).
  const ARR_OV_MSG = "그 시간엔 선생님 수업이 있어요. 그래도 보낼 수 있지만, 선생님이 다른 시간을 제안할 수 있어요.";
  function arrOvHtml(c, d, t) {
    if (!c || !d || !t) return "";
    return overlapSlots(c.teacherId, d, t, c.duration, []).length
      ? `<div class="banner warn">${icb("info")}<span>${ARR_OV_MSG}</span></div>` : "";
  }
  const ARR_D0 = addDays(DB.TODAY, 4), ARR_T0 = "11:00"; // 일정 요청 폼 기본값(오늘+4일) — 폼·안내 표시가 같은 값을 쓰도록
  // v2.94: 예약 요청 화면에서 고른 날짜·시간·메모 — 멤버십을 바꾸거나 보낸 요청을 취소해 화면을 다시 그려도 남는다.
  //   멤버십을 바꿨는데 그 날짜엔 못 쓰는 멤버십이면 시간을 몰래 바꾸지 않고 그대로 둔 채 알리고, 보내기를 막는다.
  let arrUI = null; // { hash, classId, date, time, note }
  function arrState(c) {
    if (!arrUI || arrUI.classId !== c.id) {
      arrUI = { hash: location.hash, classId: c.id, date: ARR_D0, time: ARR_T0, note: "" };
      const { sel, bad } = arrPass(c);
      if (bad) { arrUI.date = sel.expiresAt && sel.expiresAt >= DB.TODAY && sel.expiresAt < ARR_D0 ? sel.expiresAt : ""; arrUI.time = ""; } // 아직 고르지도 않은 기본값으로 경고하지 않는다
    }
    return arrUI;
  }
  // 이 요청에 쓸 멤버십 — 회원이 고른 것이 있으면 그것(날짜가 안 맞아도 다른 권으로 바꿔치지 않는다), 없으면 그 날짜에 쓸 수 있는 것 중 만료 임박 순.
  // 화면에 보이는 것과 보내는 것이 갈리지 않게 표시·보내기가 모두 이 함수 하나를 본다.
  function arrPass(c) {
    const st = arrUI && arrUI.classId === c.id ? arrUI : { date: "", time: "" };
    const all = eligiblePasses(c, DB.me.member);
    const pid = bookPass[`c:${c.id}`] || mPassSel;
    const free = (list) => list.find((p) => passFree(p) > 0) || list[0];
    const sel = (pid && all.find((p) => p.id === pid)) || (st.date && free(eligiblePasses(c, DB.me.member, st.date))) || free(all) || null;
    return { all, sel, bad: !!(sel && st.date && !passFits(sel, c, st.date)), full: !!sel && passFree(sel) <= 0 };
  }
  // v3.02: 이 수업(없으면 이 선생님)과 마지막으로 잡았던 요일·시간 → 앞으로 4주 안에서 선생님·나·멤버십이 모두 되는 가장 가까운 날
  function arrLast(c) {
    const at = (b) => { const s = slot(b.slotId); return s ? s.date + s.time : ""; };
    const mine = DB.bookings.filter((b) => b.memberId === DB.me.member && ["booked", "confirm_wait", "confirmed", "forfeited"].includes(b.status) && slot(b.slotId) && slot(b.slotId).status !== "canceled");
    const near = (f) => mine.filter(f).sort((x, y) => at(y).localeCompare(at(x)))[0];
    const b = near((x) => slot(x.slotId).classId === c.id) || near((x) => { const s = slot(x.slotId); return slotTeacher(s) === c.teacherId && isPrivateCls(cls(s.classId) || {}); });
    if (!b) return null;
    const s = slot(b.slotId), t = s.time;
    for (let i = 0; i <= 28; i++) {
      const d = addDays(DB.TODAY, i);
      if (calDow(d) !== calDow(s.date) || new Date(`${d}T${t}:00+09:00`) <= NOW) continue;
      if (!eligiblePasses(c, DB.me.member, d).some((p) => passFree(p) > 0) || overlapSlots(c.teacherId, d, t, c.duration, []).length || memberBusyAt(DB.me.member, d, t, c.duration, []).length) continue;
      if (mArrs().some((a) => a.classId === c.id && a.memberId === DB.me.member && negoState(a) === "pending" && a.date === d && a.time === t)) continue;
      return { d, t };
    }
    return null;
  }
  function arrLastHtml(c) {
    const L = arrLast(c); if (!L) return "";
    const on = arrUI && arrUI.date === L.d && arrUI.time === L.t;
    return `<button type="button" class="arr-last${on ? " on" : ""}" aria-pressed="${!!on}" onclick="App.arrSame('${c.id}','${L.d}','${L.t}')"><span class="grow"><span class="muted small">지난번과 같은 시간</span><b>${dlabel(L.d)} ${t12(L.t)}</b></span><span class="arr-ck">${on ? "골랐어요" : "고르기"}</span></button>`;
  }
  const arrWhen = () => `${dlabel(arrUI.date)}${arrUI.time ? ` ${t12(arrUI.time)}` : ""}`;
  function arrPassHtml(c) {
    const { all, sel, bad, full } = arrPass(c);
    if (!sel) return "";
    return passPickRow(`c:${c.id}`, sel, all.length) + (full ? `<div class="banner warn" role="alert">${icb("ban")}<span>${FULL_MSG_M}</span></div>` : "") + (bad ? `<div class="banner warn" id="arr-bad" role="alert">${icb("ban")}<span>고른 <b>${arrWhen()}</b>에는 이 멤버십을 쓸 수 없어요.
      ${sel.expiresAt && arrUI.date > sel.expiresAt ? `<b>${dTie(sel.expiresAt)}</b>까지 쓸 수 있는 멤버십이에요. ` : ""}시간을 다시 고르거나 멤버십을 바꿔 주세요.</span></div>` : "");
  }
  let mcMore = false; // v2.39: 수업 상세 «예약 가능 회차» 4주 뒤까지 펼쳤는지 — 그 화면 안에서만 유지
  // v2.58: 폐강·취소된 수업/회차 딥링크 — 조용히 다른 화면을 그리지 않고 예약 탭으로 보내며 이유를 말한다
  const mGoneToBook = (msg) => { history.replaceState(null, "", "#/m/book"); mBookTab = "cal"; toast(msg); return vMBook(); };
  function vMClass(id) {
    const c = cls(id);
    if (!c || c.status === "closed") return mGoneToBook(c ? "그만한 수업이라 열 수 없어요." : "찾을 수 없는 수업이에요.");
    if (!myCenterClass(c)) return mGoneToBook(`${esc(centerNameOf(classCenter(c)))} 수업이라 열 수 없어요. 회원님이 등록한 센터의 수업만 볼 수 있어요.`);
    const g = bookGuard(c, DB.me.member);
    if (c.schedule === "arranged") {
      const myArrs = mArrs().filter((a) => a.memberId === DB.me.member && a.classId === id && negoState(a) === "pending");
      const st = g.ok ? arrState(c) : null;
      return shell("m", c.title, `
        <div class="card"><div class="fp-row">${mClsGone(c) ? avIcon("users", "m") : av("t", c.teacherId, "m")}<b class="grow">${mClsGone(c) ? T_NEW : `${esc(tName(c.teacherId))} 선생님께 예약 요청`}</b></div>
          <p class="muted small mt12">이 수업은 고정 시간표가 없어요. 희망 일시를 보내면 <b>선생님이 좋다고 해야</b> 예약돼요.</p></div>
        ${g.ok ? `<div class="card">
          <div class="field"><label>희망 날짜·시간</label>
            <div id="arr-last">${arrLastHtml(c)}</div>
            ${spHtml("arr", { date: st.date, time: st.time, teacherId: c.teacherId, duration: c.duration, dateIn: "arr-date", timeIn: "arr-time", onChange: `arrSync('${c.id}')` })}
            <div class="hint" id="arr-day">${arrDayHtml(c, st.date)}</div></div>
          <div class="field"><label for="arr-note">메모 (선택)</label><input type="text" id="arr-note" placeholder="예: 오전이면 좋아요" value="${esc(st.note)}" oninput="App.arrNote(this.value)"></div>
          <div class="divider"></div>
          <div id="arr-pass">${arrPassHtml(c)}</div>
          <div id="arr-ov">${arrOvHtml(c, st.date, st.time)}</div>
          <button class="btn primary mt12" id="arr-go"${arrPass(c).bad || arrPass(c).full ? " disabled" : ""} onclick="App.requestArrange('${c.id}')">예약 요청 보내기</button>
        </div>
        <p class="muted small">선생님이 좋다고 하면 예약이 자동 등록되고 알림을 보내드려요. 안 된다고 하면 사유를 알려드려요.</p>`
        : `<div class="banner warn">${icb("ban")}<span>${g.msg}</span></div>`}
        ${myArrs.length ? `<div class="sec-title">보낸 요청</div><div class="card flat">${myArrs.map((a) => `
          <div class="slot"><span class="grow"><b>${dlabel(a.date)} ${t12(a.time)}</b><div class="muted small">${mHeld(a) ? HELD_T : "선생님 답을 기다리고 있어요"}</div></span>
          <span class="badge b-warn">답 기다림</span>
          <button class="btn sm ghost" onclick="App.arrangeCancel('${a.id}')">요청 취소</button></div>`).join("")}</div>` : ""}`, { back: true });
    }
    const slots = DB.slots.filter((s) => s.classId === id && s.status === "scheduled" && !isPast(s));
    // v2.39: 회차는 반복으로 계속 쌓인다. 검색 대상이 아니라 «가까운 4주치»만 먼저 보이고
    // 나머지는 «더 보기»로 편다 — 예약은 보통 가까운 날짜에서 일어나기 때문이다.
    const HORIZON = addDays(DB.TODAY, 28);
    const nearSlots = slots.filter((s) => s.date <= HORIZON);
    const laterSlots = slots.filter((s) => s.date > HORIZON);
    const shown = mcMore ? slots : nearSlots;
    return shell("m", c.title, `
      <div class="card flat fp-row">${mClsGone(c) ? avIcon("users", "m") : av("t", c.teacherId, "m")}<span class="grow"><b>${mClsGone(c) ? T_NEW : `${esc(tName(c.teacherId))} 선생님`}</b><div class="muted small">${seg([t12text(c.scheduleLabel), `정원 ${c.capacity}명`])}</div></span></div>
      ${g.ok ? "" : `<div class="banner warn">${icb("ban")}<span>${g.msg}</span></div>`}
      <div class="sec-title">예약 가능 수업 <span class="muted small" style="font-weight:var(--fw-bold,600)">누르면 상세를 확인한 뒤 예약해요</span></div>
      <div class="card flat">${shown.length ? shown.map((s) => {
        const n = seatHeld(s.id); const w = waitBk(s.id).length;
        const full = n >= c.capacity;
        return `<div class="slot"><span class="time">${t12(s.time)}</span>
          <span class="grow"><span class="t">${dlabel(s.date)}${holiTag(s.date)}</span>
            <div class="cap-bar${full ? " full" : ""}"><i style="width:${Math.min(100, (n / c.capacity) * 100)}%"></i></div>
            <div class="muted small mt4">${n}/${c.capacity}명${w ? ` · 대기 ${w}명` : ""}</div></span>
          <button class="btn sm ${full ? "ghost" : "primary"}" onclick="location.hash='#/m/slot/${s.id}'">${full ? "마감" : "예약"}</button></div>`;
      }).join("") : `<p class="muted">${slots.length ? "가까운 4주 안에는 예약 가능한 수업이 없어요." : "예약 가능한 수업이 없어요."}</p>`}</div>
      ${laterSlots.length && !mcMore ? `<button class="btn ghost mt8" onclick="App.mcMore()">4주 뒤 수업 ${laterSlots.length}개 더 보기</button>`
        : laterSlots.length ? `<p class="muted small mt8" style="text-align:center">앞으로 만들어진 수업 ${slots.length}개를 모두 보고 있어요.</p>` : ""}`, { back: true });
  }
  function vMSlot(id) {
    const s = slot(id);
    if (!s || s.status === "canceled") return mGoneToBook(s ? "취소된 수업이라 열 수 없어요." : "찾을 수 없는 수업이에요.");
    const c = cls(s.classId);
    if (!c) return mGoneToBook("연결된 수업을 찾을 수 없는 수업이에요.");
    if (!myCenterClass(c)) return mGoneToBook(`${esc(centerNameOf(classCenter(c)))} 수업이라 열 수 없어요. 회원님이 등록한 센터의 수업만 볼 수 있어요.`);
    // v3.12: 남의 1:1 일정은 비공개. 달력에서만 빠지고 주소로는 열리던 것(mbSlotsOn 과 같은 기준). 함께 쓰는 내 멤버십의 기록에서 오는 길은 연다.
    //   아무도 예약하지 않은 회차는 남의 일정이 아니라서 막지 않는다
    // [SERVER] 회차 조회 응답도 같은 기준으로 거른다 — 남의 1:1 이면 없는 수업과 같은 404
    const oneBks = c.schedule !== "fixed" ? DB.bookings.filter((b) => b.slotId === id) : [];
    if (oneBks.length && !oneBks.some((b) => b.memberId === DB.me.member || (pass(b.passId) || {}).memberId === DB.me.member)) return mGoneToBook("찾을 수 없는 수업이에요.");
    const n = seatHeld(s.id);
    const full = n >= c.capacity;
    const mine = DB.bookings.find((b) => b.slotId === id && b.memberId === DB.me.member && ACTIVE.includes(b.status));
    // v2.25: 예약 전 = 자동 선택된 수업권 + «변경», 예약 뒤 = 실제로 차감될 수업권을 고정 표기(분쟁 방지)
    const pkey = `s:${id}`;
    const cands = eligiblePasses(c, DB.me.member, s.date);
    const usePass = mine ? (mine.passId && pass(mine.passId)) : chosenPass(pkey, cands);
    const g = bookGuard(c, DB.me.member, { date: s.date, passId: !mine && usePass ? usePass.id : null });
    let action;
    if (mine) {
      const bd = mBkBadge(mine, mine.status === "booked" && isPast(s));
      // v2.24: 로즈(경고) 배너에 초록 ✅는 톤 충돌 — 금지 아이콘으로 교체.
      // v2.24: 확정·대기 회차의 취소 입구를 여기에 노출(막다른 상세 화면 해소). 지난 회차는 취소 대신 안내.
      const canCancel = ["booked", "waitlisted"].includes(mine.status) && !isPast(s);
      // v2.36: 확정된 1:1 예약이면 [변경 요청]을 취소 옆에 둔다. 그룹은 버튼 없이 «왜 안 되는지» 한 줄만.
      const canChange = canCancel && mine.status === "booked" && isPrivateClass(c);
      const pcS = canChange ? changeInFlight(mine.id) : null;
      const chgLine = canChange
        ? (pcS ? `<div class="card flat mt8"><div class="muted small">${pcS.initiator === "member"
            ? mHeld(pcS) ? `${HELD_T}<br>내 예약의 앞으로 있을 일에서 <span class="nb">취소할 수 있어요.</span>`
            : "보낸 변경 요청에 선생님이 답하기를 기다리는 중이에요. 내 예약의 앞으로 있을 일에서 취소할 수 있어요."
            : "선생님이 새 시간을 제안했어요. 내 예약에서 답해 주세요."}</div></div>`
          : `<button class="btn ghost mt8" onclick="App.mchAsk('${mine.id}')">시간 변경 요청하기</button>`)
        : canCancel && mine.status === "booked" ? `<p class="muted small mt8">${CHANGE_GROUP_HINT}</p>` : "";
      // v2.71: 내 예약을 열었는데 «중복 예약은 안 돼요» 경고가 뜨던 문제 — 예약된 사실을 초록으로 말한다
      action = offerOn(mine) ? `<div class="card flat todo-card">${offerRow(mine)}</div><a class="btn ghost mt8" href="#/m/book/mine">내 예약 보기</a>` : `<div class="banner ok">${icb("calCheck")}<span>${mine.status === "waitlisted" ? `<b>예약 대기 중이에요 · ${mine.pos}번</b> · ${dlabel(s.date)} ${t12(s.time)}` : mine.status === "booked" && isPast(s) ? `<b>${bd.label}</b> · ${dlabel(s.date)} ${t12(s.time)}` : `<b>예약돼 있어요 ✓</b> · ${dlabel(s.date)} ${t12(s.time)}`}${bd.sub ? `<br>${bd.sub}` : ""}</span></div>
        ${canCancel ? `<button class="btn danger-ghost" onclick="App.askCancel('${mine.id}')">${mine.status === "waitlisted" ? "예약 대기 취소" : "예약 취소"}</button>
        ${chgLine}
        <a class="btn ghost mt8" href="#/m/book/mine">내 예약 보기</a>`
        : `<div class="card flat"><div class="muted small">${mine.status === "confirm_wait" ? "선생님이 수업 끝 보고를 했어요. 수강 확인을 해 주세요." : inClass(s) ? "수업이 시작돼 취소할 수 없어요." : isPast(s) ? "수업 시간이 지나 취소할 수 없어요. 선생님 수업 끝 보고 뒤 수강 확인으로 넘어가요." : "이 상태에서는 취소할 수 없어요."}</div></div>
        ${mine.status === "confirm_wait" ? `<a class="btn primary" href="#/m/confirm/${mine.id}">수강 확인하러 가기</a>` : ""}
        <a class="btn ghost${mine.status === "confirm_wait" ? " mt8" : ""}" href="#/m/book/mine">내 예약 보기</a>`}`;
    } else if (isPast(s)) {
      action = `<button class="btn primary" disabled>지난 수업은 예약할 수 없어요</button>`;
    } else if (!g.ok) {
      action = `<div class="banner warn">${icb("ban")}<span>${g.msg}</span></div>${g.full && cands.some((p) => passFree(p) > 0) ? `<button class="btn ghost" onclick="App.passPick('${pkey}')">다른 멤버십으로 예약하기</button>` : ""}`;
    } else if (full) {
      // 개인(1:1) 수업은 대기 없음
      action = isPrivateClass(c) ? `<button class="btn primary" disabled>정원 마감 (1:1 수업은 대기를 받지 않아요)</button>`
        : DB.policy.waitlist
        ? `<button class="btn primary" onclick="App.joinWaitlist('${s.id}')">예약 대기 신청 (${waitBk(s.id).length + 1}번째)</button>
           <p class="muted small mt8" style="text-align:center">${DB.policy.waitlistPromote === "auto" ? "자리가 나면 순번대로 예약되고 알림을 보내드려요." : "자리가 나면 센터가 예약으로 올리고 알림을 보내드려요."} 무료 취소 시간이 지난 뒤에 자리가 나면 예약할지 먼저 물어봐요.<br>대기 신청만으로는 횟수가 차감되지 않아요. 수업 뒤 수강 확인을 할 때 차감돼요.<br>자리가 나서 예약된 뒤 취소하면 일반 예약과 같은 규정(${DB.policy.cancelMode === "conditional" ? `수업 ${DB.policy.cancelHours}시간 전까지 무료` : "취소 불가"})이에요.</p>`
        : `<button class="btn primary" disabled>정원 마감 (이 센터는 대기를 받지 않아요)</button>`;
    } else {
      action = `<button class="btn primary" onclick="App.book('${s.id}')">예약하기</button>`;
    }
    return shell("m", "수업 상세", `
      <div class="card"><b>${ttl(c.title)}</b>
        <div class="muted mt4">${dlabel(s.date)}${holiTag(s.date)} ${slotSpanLabel(s)} · ${c.duration}분</div>${mSlotTeacherHtml(s, c)}${mSlotAsgHtml(s, c, usePass)}
        <div class="mt8"><span class="badge ${mine ? "b-green" : full ? "b-danger" : "b-green"}">${mine ? "내 예약" : full ? `정원 마감${isPrivateClass(c) ? "" : ` · 대기 ${waitBk(s.id).length}명`}` : `잔여 ${c.capacity - n}자리`}</span></div>
        <div class="divider"></div>
        ${mine
          ? `<div class="pass-pick"><div class="pp-head"><span class="muted">차감될 멤버십</span></div>
             <b class="pp-name">${usePass ? esc(passDisplayName(usePass)) : "쓸 멤버십 없음"}</b>${usePass ? `<div class="muted small">${passLine(usePass)}</div>` : ""}</div>
             ${usePass && isCompanionUse(usePass, DB.me.member) ? `<div class="hint">공유 멤버십이에요. 결석(노쇼)·늦은 취소 차감은 ${esc(memberName(usePass.memberId))}님의 이 멤버십에서 깎여요.</div>` : ""}
             ${usePass ? `<div class="hint">이 멤버십으로 들을 수 있는 수업: <b>${passScopeLabel(usePass)}</b></div>` : ""}
             ${bkOver(mine) ? `<div class="banner warn mt8">${icb("ban")}<span>${SHORT_MSG_M}</span></div>` : `<div class="hint">수강 확인이 끝나면 이 멤버십에서 1회가 차감돼요.${!isPast(s) && ["booked", "waitlisted"].includes(mine.status) ? " 무료 취소하면 차감은 일어나지 않아요." : ""}</div>`}`
          : usePass ? passPickRow(pkey, usePass, cands.length) + `<div class="hint">이 멤버십으로 들을 수 있는 수업: <b>${passScopeLabel(usePass)}</b></div>`
          : `<div class="row" style="justify-content:space-between"><span class="muted">사용 멤버십</span><b>사용 가능한 멤버십 없음</b></div>`}
      </div>
      ${(() => { // v2.58: 내 예약이면 «예약 시점 스냅샷», 아니면 현재 정책 — 취소 불가 정책도 그대로 말한다
        // v2.66: 지난 회차·이미 끝난 예약에까지 «n시간 전까지 무료 취소»가 떠서 바로 아래 «지난 회차는 예약할 수 없어요»와
        // 정면으로 어긋났다. 취소가 실제로 가능한 상태에서만 규정을 말한다(상태 설명은 아래 action 이 이미 한다).
        if (isPast(s) || (mine && !["booked", "waitlisted"].includes(mine.status))) return "";
        const snap = mine && mine.policySnap ? mine.policySnap : snapPolicy();
        return snap.cancelMode !== "conditional"
          ? `<div class="banner warn">${icb("info")}<span>이 ${mine ? "예약은 예약 당시 규정상" : "센터는"} <b>취소가 불가</b>해요. 사정이 생기면 센터에 문의해 주세요.</span></div>`
          : `<div class="banner warn">${icb("info")}<span>취소는 수업 <b>${snap.cancelHours}시간 전</b>까지 무료예요. 이후 취소하면 횟수가 차감돼요.${mine ? " 예약한 뒤 센터 규정이 바뀌어도 이 예약엔 지금 규정이 적용돼요." : ""}</span></div>`; })()}
      ${action}`, { back: true });
  }
  // ══ v2.36 + v2.37: 예약 탭 «내 예약» = 회원의 예약·«시간 얘기» 단일 창구 ══
  // «받은 제안»(#/m/proposals) 화면을 없애고 여기로 흡수했다. 섹션 순서는 고정이고, 빈 섹션은 헤더째 숨긴다.
  //   ① 답변 필요 — 내가 눌러야 넘어가는 것 (선생님이 보낸 제안·변경 제안 / 수강 확인 / 노쇼 이의)
  //   ② 확정 예약 — 다가오는 확정 건 (여기서 [변경 요청]·[취소])
  //   ③ 보낸 요청 — 내가 보낸 일정 요청·일정 변경 요청 (선생님 답변 대기, 취소 가능)
  //   ④ 지난 예약 — 끝난 것·종결된 것
  // 배지는 4종만 쓴다(답변 필요/확정/대기 중/종료) — mBkBadge·mArrBadge·mPropBadge가 그 SSOT다.
  const CHANGE_GROUP_HINT = "그룹 수업은 시간 변경이 어려워요. 취소 후 다시 예약해 주세요.";
  // v2.37: 별도 「예약 내역」 화면을 없애고, 이 4섹션 본문을
  // 예약 탭 [캘린더 | 내 예약] 세그먼트가 그대로 그린다. 렌더는 이 함수 한 벌뿐 — 축소판 복제 금지.
  // v3.01: «해야 할 일»은 달력보다 위에 — 홈·아래 메뉴와 같은 todoItems 를 그대로 펼쳐 그린다(숫자를 따로 세지 않는다)
  function mBookingsBody() {
    const mine = myBk();
    const act = myUpcoming();
    const ended = myEnded();
    // v2.46: 수강 확인 대기(cw)는 최상단 강조 카드(mConfirmCardHtml)가 맡는다 — 목록엔 같은 건을 다시 넣지
    // 않는다. pending 보고가 없는 confirm_wait 잔여 건만 행으로 남긴다(카드 조건에 안 걸리는 경우).
    const cw = myConfirmWait();
    const need = mine.filter((b) => b.status === "confirm_wait" && !cw.includes(b));
    const noshowW = mine.filter((b) => b.status === "noshow_wait"); // v2.74: 할 일 아님 — «끝난·취소된 예약»에서 이의 버튼과 함께
    const waitCenter = mine.filter((b) => b.status === "disputed");
    // v2.74: 센터·선생님이 쉬기·그만하기·취소한 «앞으로의» 수업은 «지난 예약»이 아니라 «다가오는 예약»에 «쉬어요/수업 끝»으로 남긴다
    const offFuture = (b) => (b.status === "class_closed" || (b.status === "canceled" && b.cancelBy === "center")) && slot(b.slotId) && !isPast(slot(b.slotId));
    const offUp = mine.filter(offFuture);
    const past = mine.filter((b) => !offFuture(b) && (["canceled", "forfeited", "confirmed", "restored", "class_closed", "noshow_final"].includes(b.status) || (slotOf(b.slotId).status === "canceled" && b.status === "booked")));
    const props = myProps().filter((p) => negoState(p) === "pending");          // 선생님이 보낸 제안 — 내가 답할 것
    const propsDone = myProps().filter((p) => negoState(p) !== "pending");
    const sent = DB.arranges.filter((a) => a.memberId === DB.me.member && negoState(a) === "pending");
    const sentDone = DB.arranges.filter((a) => a.memberId === DB.me.member && negoState(a) !== "pending");

    // 예약 1행 — withActions: 확정 예약 섹션에서만 [변경 요청]·[취소]를 단다
    const item = (b, withActions, endedRow) => {
      // v2.67: 회차·수업 레코드가 지워져도 «기록»은 남아야 한다 — 표시만 떨어뜨린다.
      const s = slotOf(b.slotId); const c = cls(s.classId) || { title: "(삭제된 수업)", capacity: 0, duration: DEFAULT_DURATION_MIN, kind: "group" };
      const bd = mBkBadge(b, endedRow);
      const bp = b.passId && pass(b.passId);
      const priv = isPrivateClass(c);
      const canAct = withActions && ["booked", "waitlisted"].includes(b.status);
      // v2.36: 확정된 1:1 예약에만 [변경 요청]. 그룹은 버튼을 만들지 않고 «왜 안 되는지»를 한 줄로 알려 준다.
      // 이미 오가는 변경 건이 있으면 버튼 대신 안내 한 줄 — 배지 어휘는 4종을 넘기지 않는다.
      const pc = canAct && b.status === "booked" ? changeInFlight(b.id) : null;
      const chgBtn = canAct && b.status === "booked" && priv && !pc
        ? `<button class="btn sm ghost" onclick="App.mchAsk('${b.id}')">변경 요청</button>` : "";
      const chgNote = pc ? (pc.initiator === "member" ? mHeld(pc) ? HELD_T : "보낸 변경 요청에 선생님이 답하기를 기다리는 중이에요."
          : "선생님이 새 시간을 제안했어요. 위 해야 할 일에서 답해 주세요.")
        : ""; // v2.76: 그룹 예약 카드마다 붙던 «시간 변경이 어려워요» 삭제 — 버튼이 없는 것으로 충분
      // 버튼이 2개 붙으면 좁은 화면에서 본문 칸이 눌린다 — 그때만 액션을 아랫줄로 내린다(.slot2)
      const just = mJustBooked === b.id;
      return `<div class="slot${chgBtn ? " slot2" : ""}${just ? " just" : ""}"${b.status === "noshow_wait" ? ' data-land="noshow"' : ""}>${mSlotAv(s, "m")}<span class="grow"><span class="t">${ttl(c.title)}${just ? ` <span class="badge b-rose">방금 예약</span>` : ""}</span>
        <div class="muted small">${dlabel(s.date)} ${t12(s.time)} · ${mSlotT(s, nbT(slotTeacherName(s)) + subTag(s))}</div>
        <div class="muted small">${bp ? `${["confirmed", "forfeited", "noshow_final"].includes(b.status) ? "차감" : "사용"} 멤버십: ${nbP(bp.name)}` : canAct && c.id && eligiblePasses(c, b.memberId, s.date).length ? `<button type="button" class="linkish" onclick="App.mBkPassAsk('${b.id}')">쓸 멤버십을 골라 주세요 ›</button>` : "쓸 멤버십이 아직 없어요 · 센터가 정해요"}</div>${subHtml(bd)}
        ${chgNote ? `<div class="muted small mt4">${chgNote}</div>` : ""}
        </span>
        ${mOverlapBadge(b)}<span class="badge ${bd.badge}">${bd.label}</span>
        ${chgBtn}
        ${canAct ? `<button class="btn sm ghost" onclick="App.askCancel('${b.id}')">취소</button>` : ""}
        ${b.status === "confirm_wait" ? `<button class="btn sm ${DB.policy.methodApp ? "primary" : "ghost"}" onclick="location.hash='#/m/confirm/${b.id}'">${DB.policy.methodApp ? "확인" : "상세"}</button>` : ""}
        ${b.status === "noshow_wait" && !nsLate(b) ? `<button class="btn sm ghost" onclick="App.askDispute('${b.id}')">이의</button>` : ""}
        ${b.status === "confirmed" && disputeOpen(b) ? `<button class="btn sm ghost" onclick="App.askDispute('${b.id}')">이의</button>` : ""}</div>`;
    };
    // v2.72: 내 공유 멤버십으로 동반자가 잡은 예약 — 구매자도 볼 수 있고 취소할 수 있다(취소 권한 = 예약한 사람 + 구매자). 수강 확인은 실사용자 계정에서만.
    const compItem = (b) => {
      const s = slotOf(b.slotId); const c = cls(s.classId) || { title: "(삭제된 수업)" }; const bp = b.passId && pass(b.passId);
      const canAct = ["booked", "waitlisted"].includes(b.status) && !isPast(s);
      return `<div class="slot"><span class="grow"><span class="t">${ttl(c.title)} <span class="badge b-blue say">${esc(memberName(b.memberId))} 사용</span></span>
        <div class="muted small">${dlabel(s.date)} ${t12(s.time)} · ${mSlotT(s, nbT(slotTeacherName(s)))}</div>
        <div class="muted small">내 공유 멤버십: ${bp ? nbP(bp.name) : "아직 안 정해짐"} · 차감도 이 멤버십에서</div></span>
        <span class="badge ${mBkBadge(b).badge}">${mBkBadge(b).label}</span>
        ${canAct ? `<button class="btn sm ghost" onclick="App.askCancel('${b.id}')">취소</button>` : ""}</div>`;
    };
    const ans = new Set(mArrAnswered().map((a) => a.id));
    // 내가 보낸 요청 1행 — 일정 요청 / 일정 변경 요청 공통
    const sentItem = (a) => {
      const c = cls(a.classId); const chg = a.kind === "change";
      const bd = negoState(a) === "pending" ? m4("wait", mArrBadge(a).sub, false, "답 기다림") : mArrBadge(a); // v2.76: 보낸 요청은 «앞으로 있을 일» 안에 «답 기다림»으로
      const alt = negoState(a) === "declined" ? DB.proposals.find((p) => p.parentId === a.id && negoState(p) === "pending") : null;
      const held = !!c && mHeld(a), tid = c && !held && arrOwner(a); // v3.10: 받을 선생님이 없으면 옛 선생님 얼굴도 보이지 않는다
      return `<div class="slot" data-land="${ans.has(a.id) ? "arrans" : negoState(a) === "pending" ? (held ? "held" : "sent") : ""}">${held ? avIcon("users", "m") : av("t", tid || (c || {}).teacherId, "m")}<span class="grow"><span class="t">${c ? c.title : ""} <span class="badge ${chg ? "b-rose" : "b-blue"}">${chg ? "변경 요청" : "예약 요청"}</span></span>
        <div class="muted small">${chg ? `${a.origDesc || "기존 일정"} → ${optsLabel(a)} 희망` : `${dlabel(a.date)} ${t12(a.time)} 희망`}${teacher(tid) ? ` · ${nbT(esc(tName(tid)))}` : ""}</div>${subHtml(bd)}</span>
        <span class="badge ${bd.badge}">${bd.label}</span>
        ${negoState(a) === "pending" ? `<button class="btn sm ghost" onclick="App.arrangeCancel('${a.id}')">요청 취소</button>` : ""}
        ${alt ? `<button class="btn sm primary" onclick="App.scrollToNeed('m-mine')">받은 제안 보기</button>` : ""}</div>`;
    };
    // ══ v2.39: 4섹션이 한 화면에 다 펼쳐져 3,708px — «구성»은 그대로 두고 «한 번에 보는 양»만 줄인다. ══
    // v2.37 4개 묶음(답변 필요 · 확정 예약 · 보낸 요청 · 지난 예약)이 그대로 카테고리가 된다.
    // 하나를 고르면 그 묶음만 날짜순으로 나온다. 검색·기간 필터는 전 화면 공통 문법(fltHtml).
    const bkDate = (b) => (slot(b.slotId) || {}).date || "";
    const asc = (x, y) => (x.date || "").localeCompare(y.date || "");
    const desc = (x, y) => (y.date || "").localeCompare(x.date || "");
    const bkTxt = (b) => { const s0 = slot(b.slotId); const c = s0 && cls(s0.classId);
      return `${c ? c.title : ""} ${s0 ? mSlotGone(s0) ? T_NEW : slotTeacherName(s0) : c ? tName(c.teacherId) : ""} ${s0 ? dlabel(s0.date) + " " + t12(s0.time) + " " + s0.time : ""} ${b.passId && pass(b.passId) ? pass(b.passId).name : ""}`; };
    const negoTxt = (a) => { const c = cls(a.classId);
      return `${c ? c.title : ""} ${c ? mHeld(a) ? "담당 선생님 배정 중" : tName(c.teacherId) : ""} ${dlabel(a.date)} ${t12(a.time)} ${a.origDesc || ""} ${a.note || ""}`; };
    const bkIt = (b, withActions, endedRow) => ({ txt: bkTxt(b), date: bkDate(b), html: item(b, withActions, endedRow) });
    const negoIt = (a, html) => ({ txt: negoTxt(a), date: a.date || "", html });
    // v3.01: 줄 하나 = todoItems 한 건. 확인할 수업·제안은 그 자리에서 누를 수 있는 카드로 펼친다.
    const todo = todoItems("m").filter((x) => !x.info), todoSum = todo.reduce((n, x) => n + x.n, 0);
    const card = (x) => x.html ? `<div class="card flat todo-card">${x.html}</div>`
      : x.key === "confirm" ? mConfirmCardHtml() + (need.length ? `<div class="card flat">${need.map((b) => item(b, false)).join("")}</div>` : "")
      : `<div class="card flat" data-land="${x.key}">${x.key === "tchg" ? myTchPending().map(tchItemHtml).join("") : props.map((p) => propItemHtml(p, "m")).join("")}</div>`;
    const top = `<div id="m-need"></div>${todoSum ? `<div class="sec-title todo-title">해야 할 일 <span class="badge ${ST4[todo.some((x) => x.tier === "bad") ? "bad" : "wait"][1]}">${todoSum}</span></div>${todo.map(card).join("")}` : ""}`;
    const pastItems = ended.map((b) => bkIt(b, false, true))
      .concat(noshowW.map((b) => bkIt(b, false)), waitCenter.map((b) => bkIt(b, false)), past.map((b) => bkIt(b, false)),
        sentDone.map((a) => negoIt(a, sentItem(a))), propsDone.map((p) => negoIt(p, propItemHtml(p, "m")))).sort(desc);
    const famItems = companionUpcoming().map((b) => ({ txt: bkTxt(b) + " " + memberName(b.memberId), date: bkDate(b), html: compItem(b) }));
    const famGroupHtml = () => `<div class="fam-group"><button type="button" class="slot fam-head" aria-expanded="${mFamOpen}" onclick="App.mFamToggle()">
        <span class="grow"><span class="t">가족 예약 ${famItems.length}건</span><div class="muted small">내 공유 멤버십으로 ${esc([...new Set(companionUpcoming().map((b) => memberName(b.memberId)))].join(", "))}님이 잡은 예약</div></span>
        <span class="chev" aria-hidden="true">${mFamOpen ? "⌃" : "›"}</span></button>
        ${mFamOpen ? `<div class="fam-list">${famItems.map((x) => x.html).join("")}</div>` : ""}</div>`;
    const cats = [
      // v2.76: «보낸 요청» 칩을 «다가오는 예약»에 합쳐 «앞으로 있을 일» 하나로 — 보낸 요청은 «답 기다림» 배지로 같은 목록에 날짜순.
      // v2.76: 내 공유 멤버십으로 가족·친구가 잡은 예약은 «가족 예약 N건 ›» 한 줄로 묶고, 누르면 펼친다(취소 권한 그대로).
      { k: "act", label: "앞으로 있을 일", items: act.filter((b) => !offerOn(b)).map((b) => bkIt(b, true)).concat(sent.map((a) => negoIt(a, sentItem(a))),
          offUp.map((b) => bkIt(b, false))).sort(asc).sort((x, y) => (y.html.includes(" just\"") ? 1 : 0) - (x.html.includes(" just\"") ? 1 : 0))
          .concat(famItems.length ? [{ txt: famItems.map((x) => x.txt).join(" "), date: famItems[0].date, html: famGroupHtml }] : []),
        empty: "앞으로 잡힌 예약이 없어요. 수업을 골라 첫 예약을 잡아 보세요.",
        emptyCta: `<a class="btn primary mt12" href="#/m/book">예약 가능한 수업 보기</a>` },
      // v2.76: «수업 끝 보고하면 해야 할 일로…» 안내는 목록이 비었을 때만
      { k: "past", label: "끝난·취소된 예약", rec: true, items: pastItems, empty: "끝난 예약이 아직 없어요. 수업 시간이 지나 선생님이 수업 끝 보고를 하면 해야 할 일로 올라와요." },
    ];
    if (mLandCat && fltUI["m-mine"]) fltUI["m-mine"].cat = null; // 착지 지정이 있으면 지난 칩 선택보다 우선
    const list = fltHtml("m-mine", { cats, ph: "수업명·선생님 검색", initial: () => { const l = mLandCat; mLandCat = null; return l || "act"; } });
    if (fltUI["m-mine"].cat === "past") markArrSeen(); // v3.01: 답이 온 요청을 실제로 보여 준 뒤에만 읽음
    return { top, list };
  }
  function vMConfirm(id) {
    const b = DB.bookings.find((x) => x.id === id);
    if (!b || b.memberId !== DB.me.member) return vMHome();
    const s = slot(b.slotId); const c = cls(s.classId);
    if (b.status === "confirmed") {
      return shell("m", "수강 확인", `<div class="card" style="text-align:center;padding:32px 16px">
        <div class="em state-em">${IC.clip}</div><b style="font-size:var(--fs-title,17px)">확인 완료!</b>
        <p class="muted mt8">${slotDesc(s)}<br>멤버십 1회가 차감됐어요.</p></div>
        ${disputeOpen(b) ? `<button class="btn danger-ghost" onclick="App.askDispute('${b.id}')">이의 있어요 ( ${DB.policy.disputeDays}일 내)</button>` : ""}
        <a class="btn ghost mt8" href="#/m/home">홈으로</a>`, { back: true });
    }
    if (b.status === "disputed") {
      return shell("m", "수강 확인", `<div class="card" style="text-align:center;padding:32px 16px">
        <div class="em state-em">${IC.clock}</div><b style="font-size:var(--fs-title,17px)">이의 확인 중</b>
        <p class="muted mt8">${slotDesc(s)}<br>센터가 확인하고 있어요. 결과가 나오면 알려드릴게요.</p></div>
        <a class="btn ghost" href="#/m/book/mine">내 예약으로</a>`, { back: true });
    }
    // v2.58: 노쇼 보고 건은 «확인할 단계가 아니다»가 아니라 «이의를 낼 수 있는 단계»다
    if (b.status === "noshow_wait") {
      const rn = DB.reports.find((r) => r.bookingId === b.id && r.status === "noshow_wait");
      return shell("m", "수강 확인", `<div class="card" style="text-align:center;padding:32px 16px">
        <div class="em state-em">${IC.alert}</div><b style="font-size:var(--fs-title,17px)">결석(노쇼)으로 보고됐어요</b>
        <p class="muted mt8">${slotDesc(s)}<br>${nsLate(b) ? "이의 기간이 지났어요. 곧 1회가 차감돼요." : rn ? `${dTie(noshowDeadline(rn))}까지 이의가 없으면 1회가 차감돼요.` : "이의 기간 안에 이의가 없으면 1회가 차감돼요."}</p></div>
        ${nsLate(b) ? "" : `<button class="btn danger-ghost" onclick="App.askDispute('${b.id}')">이의 있어요</button>`}
        <a class="btn ghost mt8" href="#/m/book/mine">내 예약으로</a>`, { back: true });
    }
    // 완료 보고(pending)가 실존하는 confirm_wait만 확인 가능 — 미래·대기·일정 요청 회차 직접 진입 차단
    const rp = DB.reports.find((r) => r.bookingId === b.id && r.status === "pending");
    if (b.status !== "confirm_wait" || !rp) {
      // v2.58: 이미 종결된 예약(노쇼 확정·취소·복원 등)은 그 상태를 그대로 말한다 — «아직»은 진행 전 예약에만
      const ended = ["noshow_final", "forfeited", "canceled", "restored", "class_closed"].includes(b.status);
      const bd = bkBadge(b);
      return shell("m", "수강 확인", `<div class="card" style="text-align:center;padding:32px 16px">
        <div class="em state-em">${ended ? IC.clip : IC.lock}</div><b style="font-size:var(--fs-title,17px)">${ended ? "이미 종결된 예약이에요" : "아직 확인할 단계가 아니에요"}</b>
        <p class="muted mt8">${slotDesc(s)}<br>${ended ? esc(bd.sub) : "수업이 끝나고 선생님이 수업 끝 보고를 하면<br>그때 수강 확인을 요청드려요."}</p></div>
        <a class="btn ghost" href="#/m/book/mine">내 예약으로</a>`, { back: true });
    }
    const auto = autoConfirmHoursOf(rp); // v2.58: 보고 시점 스냅샷
    return shell("m", "수강 확인", `
      <div class="card"><div class="fp-row">${av("t", slotTeacher(s), "m")}<span class="grow"><b>${ttl(c.title)}</b>
        <div class="muted">${seg([`${dlabel(s.date)} ${t12(s.time)}`, `${slotTeacherName(s)} 선생님${subTag(s)}`])}</div></span></div>
        <div class="divider"></div>
        <p style="font-size:var(--fs-body,15px)">수업을 이상 없이 받으셨나요?<br><span class="muted small">확인하면 멤버십 1회가 차감되고 수업 기록이 남아요.</span></p></div>
      <div class="banner">${icb("lock")}<span>확인은 <b>회원 본인 계정</b>에서만 가능해요. 선생님·센터가 대신 확인할 수 없어요. ${auto ? `${auto}시간 안에 응답이 없으면 자동 확인되며,` : `자동 확인 없이 센터가 수동 처리하며,`} 문제가 있으면 ${DB.policy.disputeDays}일 안에 이의를 낼 수 있어요.</span></div>
      ${bkShort(b) ? `<div class="banner warn">${icb("ban")}<span>${SHORT_MSG_M}</span></div>` : DB.policy.methodApp
        ? `<button class="btn primary" onclick="App.confirmAttendAsk('${b.id}')">받았어요 (수강 확인)</button>`
        : qrOnlyNote()}
      <button class="btn danger-ghost mt8" onclick="App.askDispute('${b.id}')">이의 있어요</button>`, { back: true });
  }
  // v2.23: 확인 대기 3건+에서 홈 요약 카드가 여는 목록 — 건별 «받았어요»만 제공.
  // 일괄 확인 버튼 금지: 확인=회차 차감·정산 증빙이라 한 건씩 의식하고 누르게 하는 뜻.
  function vMConfirms() {
    const list = myConfirmWait();
    const auto = DB.policy.autoConfirmHours;
    // v2.39: 확인 대기는 카테고리가 하나뿐이다 — 화면 재편 금지. 검색·기간 필터만 얹는다.
    const items = list.slice().sort((a, b) => (slotOf(b.slotId).date || "").localeCompare(slotOf(a.slotId).date || "")).map((b) => {
      const s0 = slotOf(b.slotId); const c = cls(s0.classId) || { title: "(삭제된 수업)" };
      return { txt: `${ttl(c.title)} ${slotTeacherName(s0)} ${dlabel(s0.date)} ${t12(s0.time)}`, date: s0.date,
        html: `<div class="cfm-row">
        <div class="fp-row">${av("t", s0.id ? slotTeacher(s0) : null, "m")}<span class="grow"><b>${ttl(c.title)}</b> <span class="badge b-warn">확인 기다림</span>
        <div class="muted small">${seg([`${dlabel(s0.date)} ${t12(s0.time)}`, `${slotTeacherName(s0)} 선생님${subTag(s0)}`])}</div></span></div>
        <div class="row mt12" style="gap:8px">
          ${DB.policy.methodApp
            ? `<button class="btn primary grow" onclick="App.confirmAttendAsk('${b.id}')">받았어요 (수강 확인)</button>
          <button class="btn ghost" style="flex:0 0 auto;width:auto;padding-left:16px;padding-right:16px" onclick="location.hash='#/m/confirm/${b.id}'">자세히</button>`
            : `<button class="btn ghost grow" onclick="location.hash='#/m/confirm/${b.id}'">자세히 보기</button>`}
        </div></div>` };
    });
    return shell("m", "수강 확인 요청", `
      ${list.length ? `<p class="muted" style="margin-bottom:12px">확인을 기다리는 수업이 <b>${list.length}건</b> 있어요. 확인하면 멤버십 1회가 차감되니 한 건씩 확인해 주세요.</p>
      ${DB.policy.methodApp ? "" : qrOnlyNote("mb12")}
      ${fltHtml("m-confirms", { cats: [{ k: "wait", label: "확인 기다림", items, empty: "확인을 기다리는 수업이 없어요." }], ph: "수업명·선생님 검색" })}
      <div class="muted small mt8" style="text-align:center">${auto ? `응답이 없으면 보고 ${auto}시간 뒤 자동 확인돼요` : "자동 확인 없이 센터가 수동 처리해요"} · 확인은 내 계정에서만 가능해요</div>`
      : `<div class="card flat" style="text-align:center;padding:32px 16px">
        <div class="em state-em">${IC.clip}</div><b style="font-size:var(--fs-title,17px)">모두 확인했어요</b>
        <p class="muted mt8">확인을 기다리는 수업이 없어요.</p></div>
      <a class="btn ghost mt8" href="#/m/home">홈으로</a>`}`, { back: true });
  }
  // v2.29: 같은 이름의 수업권이 여러 장이면 헤더만으로 구분이 안 된다 — 구매일을 항상 병기한다
  const passBuyDate = (p) => {
    const l = DB.ledger.find((x) => x.passId === p.id && x.delta > 0 && x.reason === "purchase");
    return (l ? l.at : p.purchasedAt || "").slice(0, 10) || "구매일 정보 없음";
  };
  // v3.02: 내역은 최근에 쓴 멤버십부터(쓴 기록이 없는 것은 뒤에서 예전 순서대로)
  function mhOrder(ps) {
    const last = {}; DB.ledger.forEach((l) => { if (l.delta < 0 || (l.delta === 0 && l.slotId)) { const a = l.at || ""; if (a > (last[l.passId] || "")) last[l.passId] = a; } });
    return mpOrder(ps).sort((a, b) => (last[b.id] || "").localeCompare(last[a.id] || ""));
  }
  function vMHistory() {
    const mine = DB.passes.filter((p) => p.memberId === DB.me.member);
    // v2.39: 원장은 쓸수록 무한히 쌓인다. 카테고리=멤버십 — 한 번에 한 장만 날짜순으로 본다.
    // «어느 멤버십에서 차감됐는지»를 보여 준다는 이 화면의 정보 구성은 그대로 두고, 보여 주는 «양»만 줄인다.
    // v2.71: 칩의 동그라미 숫자(기록 건수)가 «남은 횟수»로 읽혔다 — 숫자 배지 대신 «남은 N회», 날짜는 «10/7 구매»
    const mdBuy = (p) => { const d = passBuyDate(p); return /^\d{4}-/.test(d) ? `${dlabel(d)} 구매` : d; };
    const cats = mhOrder(mine).map((p) => ({
      k: p.id,
      // v2.67: 다중 소속 회원은 ct1 «PT 10회»와 ct2 «PT 20회»가 화면에서 구분되지 않았다.
      label: `${esc(p.name)}${isMultiCenterMember() ? ` (${esc(centerNameOf(passCenter(p)))})` : ""} · ${passState(p) === "active" ? `남은 ${p.remaining}회` : { expired: "기간 만료", exhausted: "소진", frozen: "정지" }[passState(p)]}`,
      // v2.80: 이름·지점·상태는 위 «멤버십 고르기» 칸이 말한다 — 여기엔 구매일·횟수만 남긴다(같은 말 두 번 X)
      head: `<div class="flt-head">${mdBuy(p)} · <b>남은 ${p.remaining}회</b> / 총 ${p.total}회${p.expiresAt ? ` · ${dTie(p.expiresAt)}까지` : ""}</div>`,
      wrap: (rows) => `<div class="card flat"><ul class="ledger">${rows}</ul></div>`,
      empty: "이 멤버십에는 아직 사용 기록이 없어요.",
      items: DB.ledger.filter((l) => l.passId === p.id).slice().reverse().map((l) => ({
        txt: `${ledgerLabel(l)} ${l.detail || ""} ${l.at || ""} ${t12text(l.at || "")}`,
        date: (l.at || "").slice(0, 10),
        html: `<li><span class="delta ${l.delta < 0 ? "minus" : "plus"}">${l.delta > 0 ? "+" + l.delta : l.delta}</span>
          <span class="grow"><b>${ledgerLabel(l)}</b><div class="muted small">${t12text(esc(l.detail))}</div>${l.slotId && slot(l.slotId) ? `<a class="small" href="#/m/slot/${l.slotId}">이 수업 보기 ›</a>` : ""}</span>
          <span class="muted small">${t12text(l.at.slice(0, 16))}</span></li>`,
      })),
    }));
    // v2.80: 가로 칩 줄(두 번째 칩부터 잘림) → 고른 멤버십 하나만 보이는 칸 + 누르면 아래에서 올라오는 목록 창
    const flt = mine.length ? fltHtml("m-hist", { cats, ph: "사유·수업명 검색", noCount: true, rec: true, noChips: true }) : "";
    return shell("m", "이용 내역", `
      ${mine.length ? `${mhPickHtml(mine)}${flt}`
        : `<div class="card flat mb-empty"><div class="em">${IC.receipt}</div><p class="muted mt8">보유한 멤버십이 없어요.</p></div>`}`);
  }

  // ══ v2.80 회원 «내역» 멤버십 고르기 — 칸 하나 + 아래에서 올라오는 목록 창 ══
  // 창은 공용 modal()(스프링·transform/opacity·배경 스크롤 잠금·동작 줄이기)을 그대로 쓴다 — 새 움직임 문법 X.
  // 고른 뒤엔 칸과 기록 영역만 바꾼다(전체 render 하면 닫히는 창이 같이 지워져 뚝 끊긴다).
  const MH_ST = { expired: ["기간 만료", "b-gray"], exhausted: ["다 씀", "b-gray"], frozen: ["정지", "b-warn"], active: ["사용 중", "b-green"] };
  const mhSearchMin = 6;
  const mhCenter = (p) => esc(centerNameOf(passCenter(p)) || "");
  const mhLeft = (p) => (passState(p) === "expired" ? `${p.remaining}회 남기고 끝남` : `남은 ${p.remaining}회`);
  function mhSelId(mine) {
    const st = fltUI["m-hist"];
    return st && mine.some((p) => p.id === st.cat) ? st.cat : (mhOrder(mine)[0] || {}).id;
  }
  function mhPickHtml(mine) {
    const p = mine.find((x) => x.id === mhSelId(mine)) || mine[0];
    const stt = passState(p);
    const sub = `${mhCenter(p)} · <b>${mhLeft(p)}</b>${stt !== "active" ? ` <span class="badge ${MH_ST[stt][1]}">${MH_ST[stt][0]}</span>` : ""}`;
    const inner = `<span class="mh-pk-main"><span class="mh-pk-nm">${esc(p.name)}</span><span class="mh-pk-sub">${sub}</span></span>`;
    if (mine.length < 2) return `<div class="mh-pick one" id="mh-pick">${inner}</div>`;
    return `<button type="button" class="mh-pick" id="mh-pick" aria-haspopup="dialog" aria-label="멤버십 바꾸기. 지금 ${esc(p.name)}" onclick="App.mhOpen()">${inner}<span class="mh-pk-car" aria-hidden="true">${svgIc(`<path d="m6.5 9.5 5.5 5.5 5.5-5.5"/>`)}</span></button>`;
  }
  function mhRowHtml(p, selId) {
    const stt = passState(p);
    const until = p.expiresAt ? `${dTie(p.expiresAt)}까지` : "기한 없음";
    const q = `${p.name} ${centerNameOf(passCenter(p)) || ""} ${MH_ST[stt][0]}`.toLowerCase();
    return `<button type="button" class="mh-row${p.id === selId ? " on" : ""}" data-q="${esc(q)}" aria-pressed="${p.id === selId}" onclick="App.mhSel('${p.id}')">
      <span class="mh-r-main"><span class="mh-r-nm">${esc(p.name)}</span><span class="mh-r-sub">${mhCenter(p)} · ${until}</span></span>
      <span class="mh-r-side"><b>${mhLeft(p)}</b><span class="badge ${MH_ST[stt][1]}">${MH_ST[stt][0]}</span></span>
    </button>`;
  }
  function mhSheetHtml(mine) {
    const selId = mhSelId(mine);
    const ord = mhOrder(mine);
    const now = ord.filter((p) => ["active", "frozen"].includes(passState(p)));
    const past = ord.filter((p) => !["active", "frozen"].includes(passState(p)));
    const pastOpen = past.some((p) => p.id === selId); // 고른 게 지난 멤버십이면 펼친 채로 연다
    const nowFrozen = now.filter((p) => passState(p) === "frozen").length; // 정지는 다시 쓸 수 있어 «사용 중» 칸에 두되 개수는 따로 말한다
    return `<div class="mh-sheet"><h3>멤버십 고르기</h3>
      ${mine.length >= mhSearchMin ? `<div class="mh-q-wrap"><div class="mh-q"><span class="mh-q-ic" aria-hidden="true">${IC.search}</span>
        <input type="text" inputmode="search" enterkeyhint="search" id="mh-q" class="mh-q-in" placeholder="멤버십 이름·지점 찾기" autocomplete="off" aria-label="멤버십 이름·지점 찾기" oninput="App.mhQ(this.value)">
        <button type="button" class="mh-q-x" id="mh-q-x" hidden aria-label="찾는 말 지우기" onclick="App.mhQ('', true)">×</button></div></div>` : ""}
      <div class="mh-list" id="mh-list">
        ${now.length ? `<div class="mh-grp" data-grp="now">사용 중 ${now.length - nowFrozen}개${nowFrozen ? ` · 정지 ${nowFrozen}개` : ""}</div><div class="mh-rows" data-grp="now">${now.map((p) => mhRowHtml(p, selId)).join("")}</div>` : ""}
        ${past.length ? `<button type="button" class="mh-past-tg" id="mh-past-tg" aria-expanded="${pastOpen}" onclick="App.mhPast()">지난 멤버십 ${past.length}개 <span class="mh-past-car" aria-hidden="true">${svgIc(`<path d="m6.5 9.5 5.5 5.5 5.5-5.5"/>`)}</span></button>
        <div class="mh-grp mh-past-hd" id="mh-past-hd" hidden>지난 멤버십</div>
        <div class="mh-rows mh-past" id="mh-past" data-grp="past"${pastOpen ? "" : " hidden"}>${past.map((p) => mhRowHtml(p, selId)).join("")}</div>` : ""}
        <p class="mh-none muted" id="mh-none" hidden>찾는 멤버십이 없어요.</p>
      </div></div>`;
  }
  // 창 높이가 바뀌면(지난 멤버십 펼치기·접기) 위 끝이 한 프레임에 «툭» 튀지 않게 transform 만으로 잇는다.
  //   펼치기: 늘어난 만큼 아래로 내려 둔 채 바꾸고 → 스프링으로 올린다
  //   접기:   줄어들 만큼 먼저 스프링으로 내리고 → 다 내려간 순간 바꾸며 0으로(위 끝 위치가 같아 이음매 없음)
  //   ctl.set 은 어둡게 깔린 막(dim)도 같이 바꾸므로 쓰지 않는다 — 막은 그대로 둔다.
  function mhGrow(change, measureAfter) {
    const ctl = sheetCtl;
    if (!ctl || REDUCE.matches) { change(); if (ctl) ctl.H = ctl.sheet.getBoundingClientRect().height + 100; return; }
    const mv = (v) => { ctl.y = v; ctl.sheet.style.transform = `translateY(${v}px)`; };
    if (ctl.anim) { ctl.anim.stop(); ctl.anim = null; }
    const before = ctl.sheet.getBoundingClientRect().height;
    const after = measureAfter();
    const d = after - before;
    if (d > 0) {
      change();
      ctl.H = ctl.sheet.getBoundingClientRect().height + 100;
      mv(ctl.y + d);
      ctl.anim = spring({ from: ctl.y, to: 0, damping: 1, response: 0.32, onUpdate: mv, onDone: () => (ctl.anim = null) });
    } else if (d < 0) {
      ctl.anim = spring({ from: ctl.y, to: -d, damping: 1, response: 0.26, onUpdate: mv,
        onDone: () => { ctl.anim = null; change(); mv(0); ctl.H = ctl.sheet.getBoundingClientRect().height + 100; } });
    } else change();
  }
  const mhMine = () => DB.passes.filter((p) => p.memberId === DB.me.member);

  // 알림 본문은 alertPush 규약대로 «이미 조립된 HTML»(자유 입력은 esc 통과)이다 — 통째 esc 하면 <b> 가 글자로 보인다.
  // 굵게·줄바꿈만 살리고 나머지 꺾쇠는 글자로 돌린다(이미 들어간 &amp; 같은 글자 표기는 그대로 둬 두 번 바뀌지 않게).
  function alertBodyHtml(body) {
    const keep = [];
    const t = String(body == null ? "" : body).replace(/<\s*(\/?)\s*(b|strong|br)\b[^>]*>/gi, (m, sl, tag) => { keep.push(`<${sl}${tag.toLowerCase()}>`); return `\u0000${keep.length - 1}\u0000`; });
    return t.replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\u0000(\d+)\u0000/g, (m, i) => keep[+i]);
  }
  // v2.64: 회원 «알림» — 센터가 반복 일정을 바꾸면 여기에 레코드가 남는다. 통보 전용이라 답할 버튼이 없다.
  // v3.00: 세 역할 공용 알림 목록(홈 종 모양) — 지난 알림도 그대로 남아 다시 볼 수 있다. 열면 읽음, 답할 일은 여기 말고 «해야 할 일»에 있다.
  const alertsOf = (role) => (role === "m" ? myAlerts() : role === "t" ? (DB.tAlerts || []).filter((a) => a.teacherId === DB.me.teacher).slice().reverse()
    : (DB.cAlerts || []).filter((a) => a.centerId === DB.center.id).slice().reverse());
  // 한 번에 온 같은 소식(그만한 수업의 예약 여러 개)은 한 건으로 — 휴대폰 알림도 group 이 같으면 하나만 보낸다
  function alertRows(role) {
    const by = {}, out = [];
    alertsOf(role).forEach((a) => { if (!a.group) { out.push([a]); return; } if (!by[a.group]) out.push(by[a.group] = []); by[a.group].push(a); });
    return out.map((g) => { if (g.length === 1) return g[0];
      if (g[0].kind !== "class_closed") return Object.assign({}, g[0], { seen: g.every((a) => a.seen), ack: g.every((a) => a.ack), // 멤버십 여러 장의 담당이 한꺼번에 비었을 때
        body: `${g.map((a) => `<b>${esc((pass(a.passId) || {}).name || "")}</b>`).join(" · ")}<br>센터가 새 담당 선생님을 정하면 다시 예약할 수 있어요.` });
      const when = g.map((a) => slot(a.slotId)).filter(Boolean).sort((x, y) => (x.date + x.time).localeCompare(y.date + y.time)).map((s) => `${dlabel(s.date)} ${t12(s.time)}`), c = cls(g[0].classId);
      return Object.assign({}, g[0], { slotId: null, seen: g.every((a) => a.seen), ack: g.every((a) => a.ack),
        body: `<b>${when.slice(0, 4).join(" · ")}${when.length > 4 ? ` 외 ${when.length - 4}개` : ""}</b><br>예약한 수업 ${g.length}개가 열리지 않아요 · 남은 횟수는 그대로${c && c.closedReason ? `<br>이유: ${esc(c.closedReason)}` : ""}` }); });
  }
  const newAlertN = (role) => alertRows(role).filter((a) => !a.seen && !a.ack).length;
  const bellHtml = (role) => { const n = newAlertN(role);
    return `<a class="hd-ic hd-bell" href="#/${role}/alerts" aria-label="알림${n ? ` · 새 알림 ${n}건` : ""}">${IC.bell}${n ? `<i class="bell-n" aria-hidden="true">${n > 99 ? "99+" : n}</i>` : ""}</a>`; };
  // 이미 조립된 제목(HTML)을 글자로만 쓰는 자리용
  const plainT = (h) => String(h || "").replace(/<[^>]*>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&");
  // 누르면 갈 곳 — 회원은 아직 살아 있는 내 예약이면 그 수업, 요청·제안이면 내 예약
  function alertGo(role, a) {
    if (a.go) return a.go;
    if (role !== "m") return "";
    if (a.negoId) return "#/m/book/mine";
    const s = a.slotId && slot(a.slotId);
    return s && s.status !== "canceled" && DB.bookings.some((b) => b.slotId === s.id && b.memberId === DB.me.member && ACTIVE.includes(b.status)) ? `#/m/slot/${s.id}` : "";
  }
  function vAlerts(role) {
    const list = alertRows(role).slice(0, 60), fresh = new Set(list.filter((a) => !a.seen && !a.ack).map((a) => a.id));
    alertsOf(role).forEach((a) => { a.seen = true; const n = role === "m" && a.negoId && DB.negos.find((x) => x.id === a.negoId); if (n) n.seen = true; });
    const li = (a) => { const go = alertGo(role, a);
      const inner = `${role === "m" && a.teacherId && ["assign", "teacher_change", "req_moved"].includes(a.kind) ? `<span class="al-ic fp-al">${av("t", a.teacherId, "s")}</span>` : `<span class="al-ic">${IC[ALERT_IC[a.kind] || "bell"]}</span>`}
          <span class="grow"><b>${alertBodyHtml(a.title)}</b>
          <span class="al-b">${alertBodyHtml(a.body)}</span>
          <span class="al-at">${esc(a.at)}</span></span>`;
      return `<li class="${fresh.has(a.id) ? "new" : ""}${go ? " go" : ""}">${go ? `<a class="al-row" href="${go}">${inner}<span class="chev" aria-hidden="true">›</span></a>` : inner}</li>`; };
    return shell(role, "알림", `
      <p class="muted" style="margin-bottom:12px">지난 알림도 여기 남아 있어요. 답하거나 처리할 일은 ${role === "m" ? "내 예약의 해야 할 일" : "홈의 해야 할 일"}에 있어요.</p>
      ${list.length ? `<div class="card flat"><ul class="alert-list">${list.map(li).join("")}</ul></div>`
        : `<div class="card flat mb-empty"><div class="em">${IC.bell}</div><p class="muted mt8">아직 받은 알림이 없어요.</p></div>`}
      ${role === "m" ? `<a class="btn ghost mt8" href="#/m/book/mine">내 예약 보기</a>` : ""}`, { back: true });
  }

  // ══ 선생님 ══
  // v2.66: 기준은 «수업 담당»이 아니라 «이 회차를 실제로 진행하는 사람»(slotTeacher)이다.
  // 종전엔 대강을 맡은 선생님 일정에 그 회차가 아예 안 떴고(가르칠 수업을 못 봤다), 넘긴 선생님에겐 계속 떴다.
  // 정산은 이미 slotTeacher 로 귀속되므로 화면만 어긋나 있었다. (cls 없는 회차 널가드도 함께)
  // ═══════════════════════════════════════════════════════════════════════════════
  // [구역 16] 화면 — 선생님(vT*)
  //   모바일 390 기준. 오늘·일정·요청·보고·내 정산.
  // ═══════════════════════════════════════════════════════════════════════════════
  function tSlots(o) { return DB.slots.filter((s) => (s.status !== "canceled" || (o && o.withOff)) && slotTeacher(s) === DB.me.teacher); } // v2.78: withOff = 달력에 쉬어요·취소도 보이기
  // v2.66: 앞으로의 회차 중 «남의 수업인데 내가 진행» / «내 수업인데 남이 진행» — 대강 귀속의 양방향.
  const tSubIn = () => DB.slots.filter((s) => s.status !== "canceled" && !isPast(s)
    && s.teacherId === DB.me.teacher && (cls(s.classId) || {}).teacherId !== DB.me.teacher);
  const tSubOut = () => DB.slots.filter((s) => s.status !== "canceled" && !isPast(s)
    && (cls(s.classId) || {}).teacherId === DB.me.teacher && s.teacherId && s.teacherId !== DB.me.teacher);
  // v2.36: «답변 대기» = 회원이 보낸 일정 요청 + 일정 변경 요청. 희망 시간이 다 지난 건(만료)은 답할 게 없어 뺀다.
  function tPendingArrs() {
    return DB.arranges.filter((a) => negoState(a) === "pending" && arrTo(a) === DB.me.teacher); // v2.99: 받을 사람 = 지금 담당(arrTo)
  }
  const inMin = (s) => { const m = Math.ceil((slotAt(s) - NOW) / MS_MIN); return m <= 0 ? "곧 시작" : m < 60 ? `${m}분 뒤` : m < 180 ? `${Math.floor(m / 60)}시간${m % 60 ? ` ${m % 60}분` : ""} 뒤` : ""; };
  // 이 예약이 그 멤버십의 몇 번째 수업인가 = 이미 빠진 횟수 + 앞서 잡혔거나 아직 안 빠진 것 + 1
  function lessonNth(b) {
    const p = b.passId && pass(b.passId), s = slot(b.slotId);
    if (!p || passNoLimit(p) || !p.total || !s) return "";
    const n = p.total - p.remaining + passHolds(p, b.id).filter((x) => slotAt(slot(x.slotId)) < slotAt(s)).length + 1;
    return n >= 1 && n <= p.total ? `${p.total}회 중 ${n}번째` : "";
  }
  const slotWho = (s) => { const bs = seatBk(s.id), c = cls(s.classId) || {};
    return isPrivateCls(c) ? bs.map((b) => esc(memberName(b.memberId))).join(", ") || "예약 없음" : `${bs.length}/${c.capacity}명`; };
  const tTodayRow = (s) => s.date === DB.TODAY || !!carriesInto(s, DB.TODAY); // 홈 «오늘» 목록에 줄이 있는 수업
  function vTHome() {
    const today = dayList(tSlots(), DB.TODAY), L = hmList("t"); // 전날 23:30 시작 수업은 오늘 01:00 까지 이어진다
    const nx = today.find(inClass) || today.find((s) => !isPast(s)) || tSlots().filter((s) => s.status === "scheduled" && !isPast(s)).sort((a, b) => slotAt(a) - slotAt(b))[0];
    // 오늘 수업의 보고는 그 수업 줄에 바로 붙는다. 할 일에는 지난 날 것만 남긴다(아래 메뉴 숫자는 둘을 더한 값 그대로)
    const rep = today.filter(slotNeedsReport).length, need = L.need.map((o) => (o.key === "needrep" ? Object.assign(o, { n: o.n - rep }) : o)).filter((o) => o.n > 0);
    const ctr = (s) => (isMultiCenterTeacher() ? `<small>${esc(centerNameOf(slotCenter(s)))}</small>` : "");
    const act = (s) => slotNeedsReport(s) ? `<span class="n-b pk">보고</span>` : inClass(s) ? `<span class="n-tag g">수업 중</span>`
      : !isOver(s) ? `<span class="n-cv">${IC.go}</span>` : DB.reports.some((r) => r.slotId === s.id && r.status === "pending") ? `<span class="n-tag m">확인 전</span>` : `<span class="n-ok" role="img" aria-label="끝남">${IC.check}</span>`;
    // 1:1 은 회원 이름만. 그룹은 수업 이름과 인원
    const row = (s) => `<button type="button" class="n-tr${isOver(s) && !slotNeedsReport(s) ? " dim" : ""}${s === nx ? " nx" : ""}" onclick="location.hash='#/t/slot/${s.id}'"><span class="n-tt"><small>${hmAp(s.time)[0]}</small>${hmAp(s.time)[1]}</span>${hmSeat(s)}<span class="n-tn"><b>${hmWho(s)}</b>${isPrivateCls(cls(s.classId)) ? "" : `<small>${hmWhat(s)}</small>`}${carryBadge(s, DB.TODAY)}${overlapBadge(s)}${subTag(s)}</span>${act(s)}</button>`;
    let hero = hmNoHero("잡힌 수업이 없어요");
    if (nx) { const bs = seatBk(nx.id), req = DB.arranges.some((n) => n.kind === "change" && negoState(n) === "pending" && bs.some((b) => b.id === n.bookingId) && arrTo(n) === DB.me.teacher);
      hero = `<div class="n-hw">${hmHero(`location.hash='#/t/slot/${nx.id}'`, nx, `<b class="n-h2">${hmWho(nx)}</b><small>${hmWhat(nx)}</small>${ctr(nx)}${subTag(nx)}`, bs.map((b) => { const m = member(b.memberId) || {}; return { url: mFaceOk(m.id) ? m.photo : "", name: m.name }; }))}${req ? `<button type="button" class="n-req" onclick="location.hash='#/t/inbox'">변경 요청 답하기</button>` : ""}</div>`; }
    const mem = new Set(tMyMembers(DB.me.teacher).on.map((x) => x.p.memberId)).size;
    return shell("t", `${(teacher(DB.me.teacher) || {}).name || "선생님"} 선생님`, `${tLeftBannerHtml()}<div class="hm n-t">${hero}${hmNeed(need)}<h2>오늘 <em>${today.length}</em></h2>
      <div class="n-day">${today.length ? today.map(row).join("") : `<div class="n-none">${IC.cal}<span>오늘은 수업이 없어요</span></div>`}</div>
      <div class="n-ctas"><a class="n-cta" href="#/t/create">${IC.plus}<span>수업 만들기</span></a><a class="n-cta" href="#/t/members">${IC.users}<span>내 회원 <b>${mem}</b></span></a></div>${hmWait(L.wait)}</div>`, { right: bellHtml("t") });
  }
  let tSchedDay = null; // 주간 일정 선택 요일 — 화면 이탈 시 초기화(render)
  // v2.26: «내 수업 관리»를 일정 탭 하위 뷰로 흡수 — 수정·폐강은 여기서 수업을 눌러서 한다.
  let tSchedTab = "cal";
  // v2.36: «요청»을 세 번째 칸으로 흡수. v2.26에서 «내 수업 관리»를 흡수한 것과 같은 컴포넌트·같은 패턴이다.
  // 배지 N = 답변 대기 건수, 0이면 숫자를 아예 달지 않는다.
  function vTSchedSeg() {
    const n = tPendingArrs().length;
    const btn = (key, label, extra) => `<button role="tab" aria-selected="${tSchedTab === key}" class="${tSchedTab === key ? "on" : ""}" onclick="App.tsTab('${key}')">${label}${extra || ""}</button>`;
    return `<div class="seg book-seg" id="ts-seg" role="tablist">
      ${btn("cal", calOn("t") ? "일정" : "주간 일정")}
      ${btn("reqs", "요청", n ? ` <i class="seg-n" aria-label="답변 기다리는 요청 ${n}건">${n}</i>` : "")}
    </div>`;
  }
  function vTSchedule() {
    if (tSchedTab === "reqs") return shell("t", "일정", vTSchedSeg() + vTRequests());
    if (calOn("t")) return shell("t", "일정", vTSchedSeg() + tCalBody()); // v2.78 달력(끄면 아래 v2.77 주간 띠 그대로)
    // v2.29: 이번 주 7일 고정 칩 → 회원 «수업 예약» 캘린더와 같은 문법(주 이동 ‹ › + 월 라벨 → 월 시트 + 스와이프).
    // 컴포넌트는 새로 만들지 않고 mb-cal / monthCells / monthSheet를 그대로 재사용한다.
    const sel = (tSchedDay = takeLandDate() || tSchedDay || DB.TODAY); // v2.59: 방금 만든 회차 날짜가 있으면 그 주간으로
    const days = Array.from({ length: 7 }, (_, i) => addDays(mbWeekStart(sel), i));
    const selDt = new Date(sel + "T12:00:00+09:00");
    const all = tSlots();
    const onDay = (d) => dayList(all, d); 
    const list = onDay(sel);
    return shell("t", "일정", vTSchedSeg() + `
      <div class="card mb-cal">
        <div class="mb-head">
          <button class="mb-nav" onclick="App.tsWeek(-1)" aria-label="이전 주">‹</button>
          <button class="mb-month" onclick="App.tsMonthSheet()">${selDt.getUTCFullYear()}년 ${selDt.getUTCMonth() + 1}월 <span class="car">▾</span></button>
          <button class="mb-nav" onclick="App.tsWeek(1)" aria-label="다음 주">›</button>
        </div>
        <div class="mb-strip ts-strip">${days.map((d) => {
          const dt = new Date(d + "T12:00:00+09:00");
          const ss = onDay(d);
          return `<button type="button" class="mb-day${d === sel ? " on" : ""}${d === DB.TODAY ? " today" : ""}${d < DB.TODAY ? " past" : ""}" onclick="App.schedDay('${d}')" aria-label="${dlabel(d)}${ss.length ? ` · 수업 ${ss.length}건` : ""}">
            <span class="dw">${DOW[dt.getUTCDay()]}</span><span class="dn">${dt.getUTCDate()}</span>
            <span class="mb-dots">${ss.length ? `<i class="av"></i>` : ""}${ss.some((x) => slotOverlaps(x).length) ? `<i class="ov"></i>` : ""}${ss.some(slotNeedsReport) ? `<i class="rp"></i>` : ""}</span></button>`;
        }).join("")}</div>
        <div class="mb-legend"><span><i class="av"></i>수업 있음</span><span><i class="ov"></i>시간 겹침</span><span><i class="rp"></i>보고 필요</span></div>
      </div>
      <div class="sec-title">${dlabel(sel)} 일정${sel === DB.TODAY ? ' <span class="badge b-rose">오늘</span>' : ""}</div>
      <div class="card flat">${list.length ? list.map((sl) => {
        const c = cls(sl.classId);
        const carry = carryBadge(sl, sel); 
        // v2.29: 확정된 회차 목록의 «조율» 태그는 «아직 조율 중»으로 오독된다 — 일정 방식은 회차 상세에서만.
        return `<div class="slot tapable" role="button" tabindex="0" onclick="location.hash='#/t/slot/${sl.id}'">${avSlot(sl)}
          ${tSlotMain(sl, { count: true })}
          ${carry}${overlapBadge(sl)}${slotNeedsReport(sl) ? `<span class="badge b-warn">보고 필요</span>` : inClass(sl) ? slotStateBadge(sl) : ""}<span class="chev" aria-hidden="true">›</span></div>`;
      }).join("") : `<p class="muted">이 날은 잡힌 수업이 없어요.</p>`}</div>
      ${sel >= DB.TODAY ? `<button class="btn ghost mt8" onclick="App.ccFromDay('${sel}')">${ici("plus")}이 날 수업 만들기</button>
        <p class="muted small mt4" style="text-align:center">이 날 비어 있는 가장 이른 시간을 골라 두고 수업 내용부터 채워요.</p>` : ""}`);
  }
  // 일정 요청함
  // v2.29: 발신 입구 3곳 분산 → 화면 상단 고정 «＋ 일정 제안하기» 단일 진입 → [새 일정 / 기존 예약 변경] 분기.
  //   («일정 → 수업 상세»의 «변경 제안» 버튼은 맥락 지름길로 남긴다 — 없애려는 건 «입구가 어디인지 모르는 상태».)
  // v2.29: 요청 카드에 «수락 / 다른 시간 제안 / 거절» 3버튼 — 대안 제안이 거절 모달 안에 숨어 있던 것을 꺼낸다.
  // v2.36: 화면(shell)이 아니라 «일정» 탭 안 요청 세그먼트의 본문이다. 구성·문구·버튼은 그대로 옮겨 왔고,
  //   ① 회원발 «일정 변경 요청»(신설) 섹션이 하나 늘었고 ② «＋일정 제안하기» 단일 진입점은 상단에 그대로 남는다.
  // 받은 요청은 «누가 그렇게 했는지»가 보이게 적는다(내가 수락함/거절함 · 회원이 취소함). 보낸 제안 쪽 어휘와
  // 겹치는 «기한 만료»는 같은 단어를 쓴다 — 같은 뜻에 두 단어를 만들지 않는다.
  // v2.77 (선생님): 처리됨 목록에서 «누가» 했는지 — 받은 요청은 «내가», 보낸 제안은 «회원이»
  const ARR_ST = { accepted: ["내가 좋다고 함", "b-green"], declined: ["내가 안 된다고 함", "b-gray"], canceled: ["회원이 취소함", "b-gray"], expired: ["기한 만료", "b-gray"] };
  // v2.77 (선생님): 요청에 답하기 전에 «그 시간 내가 비었나» — 같은 판정(overlapSlots 3일 창)으로 한 줄
  function tFreeLine(c, date, time) {
    if (!c) return "";
    const hits = overlapSlots(DB.me.teacher, date, time, c.duration || DEFAULT_DURATION_MIN, []);
    return hits.length
      ? `<div class="free-line busy">${ici("alert")}${hits.slice(0, 2).map((h) => `${t12(h.time)} ${ttl(clsTitle(h.classId))}`).join(", ")}${joP(clsTitle(hits.slice(0, 2).pop().classId), "과")} 겹쳐요</div>`
      : `<div class="free-line ok">${ici("check")}이 시간 비어 있어요</div>`;
  }
  // v2.99: 이 요청에 지금 «좋아요»를 누를 수 있나 — 고른 멤버십·지금 담당·남은 횟수까지 예약과 같은 검사. 못 하면 이유 그대로 보여 준다(다른 멤버십으로 몰래 바꾸지 않는다)
  const arrGuard = (a) => bookGuard(cls(a.classId), a.memberId, { date: a.date, passId: a.passId || null, role: "t", teacherId: isPrivateCls(cls(a.classId)) ? arrTo(a) : null });
  function vTRequests() {
    const mine = DB.arranges.filter((a) => arrOwner(a) === DB.me.teacher); // v2.99: 담당이 바뀐 요청은 새 담당 목록으로, 답한 요청은 답한 사람 기록에
    const stRow = (a) => { const st = a.canceledBy === "system" ? [NEGO_CLOSE[a.closeReason] || "닫힘", "b-gray"] : ARR_ST[negoState(a)] || ARR_ST.declined;
      return `<div class="mt4"><span class="badge ${st[1]} say">${st[0]}</span>${a.declineReason ? ` <span class="muted small">사유: ${esc(a.declineReason)}</span>` : ""}</div>`; };
    const reqHead = (a, c, badge) => faceHead(av("m", a.memberId, "m"), `<b>${esc(memberName(a.memberId))}</b> ${badge}`, seg([c ? ttl(c.title) : "", c && tCtrOn(classCenter(c)) ? esc(centerNameOf(classCenter(c))) : ""]));
    // 받은 일정 요청 (시간표 없는 수업의 첫 시간 잡기)
    const reqs = mine.filter(isArrReq);
    const reqPend = reqs.filter((a) => negoState(a) === "pending");
    const reqDone = reqs.filter((a) => negoState(a) !== "pending");
    const reqItem = (a) => {
      const c = cls(a.classId);
      const pend = negoState(a) === "pending";
      const busy = pend && overlapSlots(DB.me.teacher, a.date, a.time, c.duration || DEFAULT_DURATION_MIN, []).length > 0;
      // v2.77 (선생님): 겹치면 «다른 시간 제안»이 큰 버튼, «좋아요»는 «그래도 좋아요»로 작게
      const yes = `<button class="btn sm ${busy ? "ghost" : "primary"}" onclick="App.arrangeAccept('${a.id}')">${busy ? "그래도 좋아요" : "좋아요"}</button>`;
      const alt = `<button class="btn sm ${busy ? "primary" : "ghost"}" onclick="App.arrangeAltAsk('${a.id}')">다른 시간 제안</button>`;
      const no = `<button class="btn sm ghost" onclick="App.arrangeDeclineAsk('${a.id}')">안 돼요</button>`;
      return `<div class="tl-item${tJustDone === a.id ? " just" : ""}"><span class="grow">${reqHead(a, c, `<span class="badge b-blue">예약 요청</span>${tJustDone === a.id ? ` <span class="badge b-rose">방금</span>` : ""}`)}
        <div><b>${dlabel(a.date)} ${t12(a.time)}</b> 희망</div>${a.note ? `<div class="muted small">"${esc(a.note)}"</div>` : ""}
        ${pend ? tFreeLine(c, a.date, a.time) : ""}
        ${pend ? (() => { const g = arrGuard(a); return !g.ok ? `<div class="free-line busy">${ici("alert")}<span>${g.msg}</span></div>` : ""; })() : ""}
        <div class="muted small">${t12text(a.at)} 보냄</div>
        ${pend ? `<div class="btn-row col">${busy ? alt : yes}<span class="btn-row half">${busy ? yes : alt}${no}</span></div>` : stRow(a)}
      </span></div>`;
    };
    // v2.36: 받은 «일정 변경 요청» — 이미 확정된 1:1 예약을 옮겨 달라는 요청. 수락하면 예약이 그 시간으로 옮겨간다.
    const chgs = mine.filter((a) => a.kind === "change");
    const chgPend = chgs.filter((a) => negoState(a) === "pending");
    const chgDone = chgs.filter((a) => negoState(a) !== "pending");
    const chgItem = (a) => {
      const c = cls(a.classId);
      return `<div class="tl-item"><span class="grow">${reqHead(a, c, `<span class="badge b-rose">변경 요청</span>`)}
        <div class="pp-shift"><span class="old">${a.origDesc || "기존 일정"}</span><span class="arw">→</span><span class="new">${optsLabel(a)}</span></div>
        ${negoOpts(a).length > 1 ? `<div class="muted small">희망 시간을 ${negoOpts(a).length}개 보냈어요. 좋다고 할 때 하나를 고르면 돼요.</div>` : ""}
        ${negoState(a) === "pending" ? negoOpts(a).map((o) => `<div class="free-opt"><span class="fo-t">${dlabel(o.date)} ${t12(o.time)}</span>${tFreeLine(c, o.date, o.time)}</div>`).join("") : ""}
        ${a.note ? `<div class="muted small mt4">"${esc(a.note)}"</div>` : ""}
        <div class="muted small">${t12text(a.at)} 보냄</div>
        ${negoState(a) === "pending" ? `<div class="btn-row">
          <button class="btn sm primary" onclick="App.mchAcceptAsk('${a.id}')">좋아요</button>
          <button class="btn sm ghost" onclick="App.mchDeclineAsk('${a.id}')">안 돼요</button></div>` : stRow(a)}
      </span></div>`;
    };
    // v2.22: 보낸 제안(선생님발 3종) — 받은 요청과 같은 자리에서 상태 확인
    const sent = tSentProps();
    const sentPend = sent.filter((p) => propState(p) === "pending");
    const sentDone = sent.filter((p) => propState(p) !== "pending");
    // ══ v2.39: 섹션 5개가 한 화면에 다 펼쳐져 2,680px — 카테고리를 먼저 고르게 한다. ══
    // 묶음 자체(받은 일정 요청 / 받은 일정 변경 요청 / 보낸 제안 / 처리됨)는 그대로다. 한 번에 하나만 날짜순으로 볼 뿐이다.
    // «처리됨»은 세 갈래의 종결분을 한 줄기로 합쳐 최신순 — 지난 건은 어느 갈래였는지보다 «언제»가 중요하다.
    const nTxt = (a) => { const c = cls(a.classId);
      return `${esc(memberName(a.memberId))} ${c ? c.title : ""} ${dlabel(a.date)} ${t12(a.time)} ${a.origDesc || ""} ${a.note || ""} ${a.declineReason || ""}`; };
    const it = (a, html) => ({ txt: nTxt(a), date: a.date || "", html, just: a.id === tJustDone });
    const newest = (x, y) => (y.just ? 1 : 0) - (x.just ? 1 : 0) || (y.date || "").localeCompare(x.date || "");
    const oldest = (x, y) => (x.date || "").localeCompare(y.date || "");
    const doneItems = reqDone.map((a) => it(a, reqItem(a)))
      .concat(chgDone.map((a) => it(a, chgItem(a))), sentDone.map((p) => it(p, propItemHtml(p, "t")))).sort(newest);
    // v2.76 마무리: «받은 예약 요청»+«받은 변경 요청» 두 칩을 «답할 요청» 한 목록으로 — 카드의 «예약 요청/변경 요청» 배지로 구분
    const cats = [
      { k: "req", label: "답할 요청", items: reqPend.map((a) => it(a, reqItem(a))).concat(chgPend.map((a) => it(a, chgItem(a)))).sort(oldest),
        empty: "답할 요청이 없어요." },
      { k: "sent", label: "보낸 제안", items: sentPend.map((p) => it(p, propItemHtml(p, "t"))).sort(oldest),
        empty: "답을 기다리는 제안이 없어요." },
      { k: "done", label: "처리됨", rec: true, items: doneItems, empty: "아직 처리된 요청·제안이 없어요." },
    ];
    const firstPend = ["req", "sent"].find((k) => (cats.find((c) => c.k === k) || {}).items.length) || "req";
    // v2.76: 맨 위 안내문 삭제 · 큰 «+ 시간 제안하기»는 목록 아래 작은 버튼으로(주된 일은 «답하기»)
    return `
      ${fltHtml("t-reqs", { cats, ph: "회원·수업명 검색", initial: () => firstPend })}
      <button class="btn sm ghost mt12 propose-sm" onclick="App.proposeEntry()">${ici("plus")}내가 먼저 시간 제안하기</button>`;
  }
  // v2.22: 빈 시간 먼저 제안 — 선생님이 빈 시간대+회원을 골라 새 예약을 역제안 (수락 시에만 예약 생성)
  function vTPropose() {
    const classes = DB.classes.filter((c) => c.teacherId === DB.me.teacher && c.status !== "closed");
    const members = quickMembers("t");
    return shell("t", "시간 제안", `
      <p class="muted" style="margin-bottom:12px">내 빈 시간을 골라 회원에게 먼저 제안해요. 아래에서 고른 <b>기존 수업</b>에 새 시간이 잡혀요. 회원이 좋다고 해야 예약이 만들어져요.</p>
      <div class="card">
        <div class="field"><label>회원</label>
          ${pickerHtml("pp-member", Object.assign({ pool: members }, tMineOpts("t")))}
          <div class="hint">멤버십 자격은 제안을 보낼 때와 회원이 좋다고 할 때 다시 확인해요.</div></div>
        <div class="field"><label for="pp-class-b">수업</label>${selHtml("pp-class", classes.map((c) => [c.id, ttl(c.title)]), "", { label: "수업", onChange: "spDur('pp','{v}')" })}</div>
        <div class="field"><label>날짜·시간</label>
          ${spHtml("pp", { date: addDays(DB.TODAY, 5), time: "15:00", teacherId: DB.me.teacher, duration: (classes[0] || {}).duration, dateIn: "pp-date", timeIn: "pp-time" })}
          <div class="hint">비어 있음으로 표시된 칸이 내 빈 시간이에요. 수업이 있는 칸도 고를 수는 있지만 보낼 때 한 번 더 물어봐요.</div></div>
        <div class="field"><label for="pp-note">메모 (선택 · 회원에게 전달)</label><input type="text" id="pp-note" placeholder="예: 이 시간이 비어 있어요. 어떠세요?"></div>
        <button class="btn primary" onclick="App.proposeSlot()">제안 보내기</button>
      </div>
      <div class="banner">${icb("mail")}<span>제안을 보내면 회원에게 바로 알림이 가요. 회원이 <b>좋다고 하기 전엔 일정에 잡히지 않고</b>, 안 된다고 하거나 시간이 지나면 제안은 사라져요.</span></div>`, { back: true });
  }
  function vTSlot(id) {
    const s = slot(id);
    if (!s || s.status === "canceled") return vTHome();
    const c = cls(s.classId);
    const live = inClass(s), done = s.status === "done" || isOver(s); // v3.00 «끝난 뒤» · v2.58: 시각이 지난 회차는 status와 무관하게 «종료» — 보고 버튼이 열려야 한다
    const seats = seatBk(s.id);
    const unreported = DB.bookings.filter((b) => b.slotId === s.id && b.status === "booked");
    const w = waitBk(s.id);
    const ov = slotOverlaps(s);
    // v2.25: 일정 변경 제안은 1:1 수업 전용 — 그룹은 진입점 자체를 만들지 않는다.
    const priv = isPrivateClass(c);
    // v2.71: 대강 회차는 «대강»임을 맨 위에서 말한다 — 내 정규 수업인지 하루 대신 서는 건지 몰랐다. 수락 단계는 보류.
    const subMine = isSub(s) && s.teacherId === DB.me.teacher;
    return shell("t", "수업 상세", `
      ${isSub(s) ? `<div class="banner">${icb("users")}<span><b>대강 수업</b> · 원래 담당 <b>${esc(tName(c.teacherId))} 선생님</b> · 사유 ${esc(SUB_REASON[s.subReason] || s.subReason || "")}${s.subMemo ? ` (${esc(s.subMemo)})` : ""}<br>${subMine
        ? "이 수업은 내가 대신 진행하고, 수업료도 내게 정산돼요. 반복 설정(이 회차 쉬기·요일·시간)은 담당 선생님만 바꿀 수 있어요."
        : `이 수업은 ${esc(tName(s.teacherId))} 선생님이 대신 진행해요.`}</span></div>` : ""}
      <div class="card"><b>${ttl(c.title)}</b>${isSub(s) ? ` <span class="badge b-rose">대강</span>` : ""}
        <div class="muted mt4">${centerTag(classCenter(c))}${dlabel(s.date)}${holiTag(s.date)} ${slotSpanLabel(s)} · ${c.duration}분</div>
        <div class="mt8"><span class="badge ${done ? "b-gray" : "b-green"}">${done ? "종료" : live ? `수업 중 · ${endT(s)}까지` : "예정"}</span>
        <span class="badge ${priv ? "b-rose" : "b-blue"}">${priv ? "개인 1:1" : `그룹 · ${seats.length}/${c.capacity}명`}</span>${w.length ? `<span class="badge b-warn">대기 ${w.length}명</span>` : ""}${ov.length ? `<span class="badge b-danger say">시간 겹침 ${ov.length}건</span>` : ""}${recurBadge(s)}</div></div>
      ${recurSlotHtml(s, "t")}
      ${ov.length ? `<div class="banner warn">${icb("alert")}<span>같은 시간대에 <b>${ov.map((o) => `${t12(o.time)} ${ttl(clsTitle(o.classId))}${isMultiCenterTeacher() ? ` (${centerNameOf(slotCenter(o))})` : ""}`).join(", ")}</b> 수업이 함께 잡혀 있어요. 확인하고 진행해 주세요.</span></div>` : ""}
      <div class="sec-title">참석자</div>
      <div class="card flat">${seats.length ? seats.map((b) => {
        const bd = bkBadge(b, isPast(s) && b.status === "booked"); // v2.58: 종료 회차의 미보고 좌석은 «확정»이 아니라 «보고 대기»
        // v2.22: 확정(예정) 좌석엔 일정 변경 제안 — 이미 답변 대기 중이면 중복 제안 대신 상태 표시
        // v2.25: 1:1 수업에서만. 그룹은 버튼을 렌더하지 않고 액션 자체도 거부한다.
        const canPropose = priv && !done && s.status === "scheduled" && !isPast(s) && b.status === "booked";
        // v2.77 (선생님): 처음 맡는 선생님도 «이 회원 몇 번 남았지?»를 알게 — 멤버십 이름 · 남은 횟수 한 줄
        const bp = b.passId ? pass(b.passId) : null;
        return `<div class="slot">${av("m", b.memberId, "m")}<span class="grow"><b>${seatNameHtml(b)}</b>${bp ? `<div class="muted small">${seg([esc(bp.name), `남은 ${bp.remaining}회 / ${bp.total}회`])}</div>` : ""}${bkFrozenKeep(b) ? subHtml(bd) : ""}</span><span class="badge ${bd.badge}">${bd.label}</span>
          ${canPropose ? (pendingChangeFor(b.id)
            // v2.77 (선생님): 같은 노란 배지가 «내가 답할 일»과 «회원 답 기다림»에 같이 붙던 것 — 내 답이 필요하면 빨간 버튼으로 바로 그 요청에
            ? (changeInFlight(b.id).initiator === "member"
              ? `<button class="btn sm danger-ghost" onclick="location.hash='#/t/inbox'">변경 요청 · 내 답 필요 ›</button>`
              : `<span class="badge b-gray">회원 답 기다리는 중</span>`)
            : `<button class="btn sm ghost" onclick="App.propChangeAsk('${b.id}')">변경 제안</button>`) : ""}</div>`;
      }).join("") : `<p class="muted">참석자가 없어요.</p>`}
      ${saRowHtml(s, "t")}
      ${w.length ? `<div class="fp-wait"><span class="muted">예약 대기 ${w.length}명</span>${w.slice().sort((x, y) => x.pos - y.pos).map((b) => `<span class="fp-in">${av("m", b.memberId, "s")}<span>${b.pos}번 ${esc(memberName(b.memberId))}${offerOn(b) ? " · 답 기다림" : ""}</span></span>`).join("")}</div>` : ""}
      ${!priv && !done && s.status === "scheduled" && !isPast(s) ? `<p class="muted small mt8">그룹수업은 수업 일정을 개별 회원에게 변경 제안할 수 없어요. 못 오는 회원은 <b>회원이 직접 예약을 취소</b>하거나 <b>센터에서 예약 취소</b>로 처리해 주세요. 수업 전체를 옮겨야 하면 센터에 요청해 주세요.</p>` : ""}</div>
      ${done ? (unreported.length
        ? `<button class="btn primary" onclick="App.reportAsk('${s.id}')">수업 끝 보고 (${unreported.length}명)</button>
           <p class="muted small mt8" style="text-align:center">참석·결석(노쇼)을 회원별로 표시해 보고해요.<br>회원이 확인해야 횟수가 빠져요.</p>`
        : seats.length ? `<div class="banner">${icb("clock")}<span>수업 끝 보고를 했어요. 회원 확인·처리를 기다리고 있어요. 확인되어야 정산에 들어가요.</span></div>`
        : `<div class="banner">${icb("clock")}<span>참석자가 없어 보고할 내용이 없는 수업이에요.</span></div>`)
        : live && unreported.length ? `<button class="btn ghost" onclick="App.reportAsk('${s.id}')">일찍 끝났어요 · 수업 끝 보고</button>
           <p class="muted small mt8" style="text-align:center">${endT(s)}에 끝나면 보고할 수업으로 알려 드려요.</p>`
        : `<button class="btn ghost" disabled style="color:var(--text-disabled)">${live ? "예약한 회원이 없는 수업이에요" : "수업이 시작하면 보고할 수 있어요"}</button>`}
      ${cpBtnHtml(s, "t")}
      ${skipLastHtml(s, "t")}`, { back: true });
  }
  // «회원 지정해서 바로 확정» — 회원 필터(센터 정책), 기존 회차 합류, 과거 차단
  // v2.61: 여기서는 «고른 행이 곧 차감 대상»이라, 못 쓰는 멤버십 줄을 보여 주고 제출 때 거절하면 안 된다.
  // 수업이 이미 정해졌으면 그 수업에 실제로 쓸 수 있는 멤버십 줄만, 센터도 그 수업 센터로 좁힌다.
  // (제출 시 재검증은 그대로 둔다 — UI 필터만 믿지 않는다)
  // ═══════════════════════════════════════════════════════════════════════════════
  // [구역 17] 수업 만들기(2단계 · cc*)
  //   선생님·센터 공용. 1단계=언제, 2단계=누구와. 시각 의존 게이트 3종이 여기 걸린다.
  // ═══════════════════════════════════════════════════════════════════════════════
  // v3.09: 이미 자리나 대기가 있는 회원 — 다 고르고 누른 뒤에야 막히지 않게 목록에서부터 못 고른다
  const takenAt = (s) => new Map(s ? DB.bookings.filter((b) => b.slotId === s.id && ACTIVE.includes(b.status)).map((b) => [b.memberId, b.status === "waitlisted" ? "이미 대기 중" : "이미 예약됨"]) : []);
  const slotSame = (c, date, time) => DB.slots.find((x) => x.classId === c.id && x.date === date && x.time === time && x.status === "scheduled") || null;
  function qkPickScope(role, c) {
    const U = ccUI || {};
    return c
      ? { eligFor: c, eligDate: U.date || DB.TODAY, centerIds: [classCenter(c)], taken: takenAt(slotSame(c, U.date, U.time)) }
      : Object.assign({ centerIds: roleCenters(role) },
        // v2.83: 새 1:1 수업은 아직 DB에 없지만 담당 판정은 같다 — 만들 선생님 기준으로 담당 아닌 1:1 멤버십 줄을 미리 흐리게
        U.kind === "private" ? { lessonFor: { kind: "private", teacherId: role === "t" ? DB.me.teacher : (U.tSel || U.teacherId || null) } } : {});
  }
  let ccPre = null; // v3.01 «첫 수업 잡기»로 들어오면 미리 골라 둘 회원|멤버십
  // v3.01: 선생님이 회원을 고를 때 — 처음엔 내 담당·내 수업 회원만, 다른 회원은 이름을 넣어야 나온다
  function tMineOpts(role) {
    if (role !== "t") return {};
    const asg = new Set((DB.assigns || []).filter((x) => x.teacherId === DB.me.teacher && !x.to).map((x) => x.memberId));
    return { mine: new Set([...asg, ...tFaceSet()]), mineTop: asg };
  }
  function quickMembers(role) {
    // v2.61: 센터 조건과 teacherScope는 «직교»다 — 둘 다 통과한 회원만 후보.
    // 센터 조건 = 내가 활동 중인 소속 센터(들)에 «회원»으로 등록된 계정 (인덱스 조회, 회원당 O(1)).
    const cids = roleCenters(role);
    const inAnyCenter = (mid) => cids.some((cid) => centerMemberSet(cid).has(mid));
    let list = DB.members.filter((m) => !m.staff && inAnyCenter(m.id)); // 선생님 계정은 수강 회원 목록에서 제외
    const scope = DB.policy.quickScope;
    if (scope === "valid") list = list.filter((m) => passesOf(m.id).some(passUsable));
    else if (scope === "mine" && role === "t") {
      const myClassIds = DB.classes.filter((c) => c.teacherId === DB.me.teacher).map((c) => c.id);
      const mySlotIds = DB.slots.filter((s) => myClassIds.includes(s.classId)).map((s) => s.id);
      list = list.filter((m) => DB.bookings.some((b) => b.memberId === m.id && mySlotIds.includes(b.slotId)));
    }
    // 선생님은 센터가 설정한 «지정 가능 회원 범위» 안의 회원만
    if (role === "t") list = list.filter((m) => inTScope(DB.me.teacher, m.id));
    return list;
  }
  // 지정 확정도 그룹수업은 정원 한도 내 복수 선택 (1:1만 1명 제한 + 안내)
  // v3.09: 이미 잡힌 수업에 지금 더 앉힐 수 있는 자리 — 예약 + 답을 기다리며 잡아 둔 자리 + 순서를 기다리는 대기자를 뺀다(대기자보다 먼저 앉히지 않게)
  // [SERVER] 회원 추가 API 도 같은 셈으로, 수업을 잠근 뒤 다시 확인한다. 규칙 = `docs/01_changes.md` 7장
  const seatsToAdd = (s, c) => Math.max(0, c.capacity - seatHeld(s.id) - waitBk(s.id).filter((b) => !offerOn(b)).length);
  function qkLimitOf(c, s) { // s = 이미 잡힌 수업에 추가할 때만
    if (!c) return { max: 0, msg: "수업을 먼저 선택해 주세요." };
    if (c.kind === "private" || c.capacity === 1)
      return { max: 1, one: true, msg: `${ttl(c.title)}${joP(c.title, "은")} 1:1 수업이라 회원을 1명만 선택할 수 있어요.` };
    if (s) { const n = seatsToAdd(s, c); return { max: n, msg: `남은 자리가 ${n}개라 ${n}명까지 고를 수 있어요.` }; }
    return { max: c.capacity, msg: `그룹수업은 정원(${c.capacity}명)까지 선택할 수 있어요.` };
  }
  const qkHintHtml = (lim) => lim.one
    ? `${ici("info")}<b>${lim.msg}</b>`
    : `그룹수업은 정원 한도까지 복수 선택할 수 있어요. 지금은 최대 <b>${lim.max}명</b>.`;
  // ── v2.26: «수업 만들기» 통합 화면 ──
  // 기존 [바로 확정] + [수업 개설] 두 진입점을 하나로 합쳤다. 둘 다 «수업을 만드는» 행위이고
  // 차이는 «회원을 누가 채우냐»(assign=선생님이 지정 / open=회원이 신청) 하나뿐이라서다.
  // 폼 상태를 모듈 변수(ccUI)에 두는 이유: 모드 전환이 재렌더로 반영돼야 «초기 렌더부터 모드별 노출»이
  // 보장된다 — DOM style 토글만 쓰면 v2.6에서 고쳤던 «초기 렌더 미적용» 버그가 재발한다.
  let ccUI = null;
  // v2.63: 센터 역할은 1단계에서 고른 «기준 선생님»이 2단계 수업 목록의 기본 필터가 된다.
  // ⛔ccState()를 부르지 마라 — ccState가 이 함수를 부르므로 무한 재귀가 된다. ccUI를 직접 본다(null이면 무필터).
  const ccMine = (role, c) => !!c && c.status !== "closed" && (role === "t" ? c.teacherId === DB.me.teacher && tActiveById(DB.me.teacher, classCenter(c)) : classCenter(c) === DB.center.id);
  const ccClasses = (role) => {
    // v2.99: 센터는 자기 센터 수업만, 선생님은 지금 소속된 센터의 내 수업만 — 다른 센터 수업에 만들어지던 문제
    const base = DB.classes.filter((c) => ccMine(role, c));
    const tid = role === "c" && ccUI && ccUI.role === "c" ? ccUI.tSel : null;
    return tid ? base.filter((c) => c.teacherId === tid) : base;
  };
  function ccState(role) {
    if (!ccUI || ccUI.role !== role) {
      const list = ccClasses(role);
      const first = list[0] || null;
      ccUI = { role, fill: "assign", classId: first ? first.id : "new",
        copy: null, // v3.09 지난 수업 복사 { sid, at(회원을 채운 일시), keys, drop, out }
        // v2.60: 진입 첫 화면은 «1단계 — 언제 할까요?». 일시는 1단계에서 고른 뒤에야 «고름»(picked)이 된다.
        step: "when", wkSel: DB.TODAY, picked: false,
        // v2.63: 센터(원장)가 1단계 최상단에서 고르는 «기준 선생님». 선생님 계정은 항상 본인이라 쓰지 않는다.
        // 초깃값은 «미선택» — 기준 없는 빈칸을 보고 시간을 고르는 일을 없애려는 게 이 화면의 목적이다.
        tSel: null,
        date: addDays(DB.TODAY, 5), time: "11:00", title: "", teacherId: (DB.teachers[0] || {}).id,
        kind: "group", cap: "6", sched: "fixed", elig: first ? first.eligibility : "pass",
        // v2.28 반복 — wdays=null이면 «고른 날짜의 요일»을 따라간다(요일을 직접 건드리면 그때부터 고정)
        rep: false, wdays: null, endMode: "until", endDate: `${DB.TODAY.slice(0, 4)}-12-31` };
    }
    return ccUI;
  }
  // 재렌더 전에 현재 입력값을 상태로 회수 — 모드를 바꿔도 입력한 값이 날아가지 않게
  function ccSync() {
    if (!ccUI) return;
    const val = (id) => { const el = document.getElementById(id); return el ? el.value : undefined; };
    const seg = (sel) => { const el = document.querySelector(sel); return el ? el.dataset.v : undefined; };
    const set = (k, v) => { if (v !== undefined) ccUI[k] = v; };
    set("date", val("qk-date")); set("time", val("qk-time"));
    set("title", val("nc-title")); set("teacherId", val("nc-teacher")); set("cap", val("nc-cap"));
    set("kind", seg("#nc-kind .on")); set("sched", seg("#nc-sched .on")); set("elig", seg("#nc-elig .on"));
    set("endDate", val("rp-end")); set("endMode", seg("#rp-endmode .on"));
  }
  // v2.28: 반복은 «매주 고정» 수업에만 — 조율형은 일정 자체를 회원과 맞추는 방식이라 반복 대상이 아니다.
  // v2.34: 여기에 fill==="open" 게이트를 더한다. «회원 지정해서 바로 확정»×반복은 폐기 —
  // 반복은 회차를 자동으로 여는 데까지고 회원 예약을 자동으로 확정하지 않는다. 전용 반복은 신청 받기에 예약 가능 회원을 지정해서 만든다.
  const ccRepOk = (U, c) => U.fill === "open" && (c ? c.schedule === "fixed" : U.sched === "fixed");
  const ccWdays = (U) => (U.wdays && U.wdays.length ? U.wdays : [dowOf(U.date || DB.TODAY)]);
  // 폼이 «지금 만들려는 수업»의 정원·1:1 여부 — 아직 DB에 없는 새 수업도 같은 규칙으로 한도를 계산한다
  function ccDraftClass(role) {
    const U = ccState(role);
    const c = U.classId === "new" ? null : cls(U.classId);
    if (c) return c;
    const kind = U.kind;
    return { id: null, title: (U.title || "").trim() || "새 수업", kind,
      capacity: kind === "private" ? 1 : Math.max(1, parseInt(U.cap, 10) || 6) };
  }
  function ccLimit() {
    return ccUI ? qkLimitOf(ccDraftClass(ccUI.role)) : { max: 0, msg: "수업을 먼저 선택해 주세요." };
  }
  // ══ v2.60 (2단계) ══
  // 선생님은 자기 주간 일정에서 빈 시간을 찾은 뒤 수업을 잡는다. 그 순서대로 1단계(언제)→2단계(내용)로 나눈다.
  // 겹침 판정은 새로 만들지 않는다 — overlapSlots/overlapAsk를 그대로 쓴다(일정 탭 «시간 겹침» 점과 같은 기준).
  // v2.62: 타임라인은 00:00~24:00 전일. 늦은 밤·새벽 레슨도 실제로 고를 수 있어야 한다.
  // 48칸이라 길지만 «접어서 숨기기»는 쓰지 않는다 — 모든 시간을 고를 수 있어야 한다. 대신 첫 스크롤 위치를 낮으로 맞춘다.
  const CC_TL_FROM = 0, CC_TL_TO = 24 * 60;
  const hm2m = (t) => { const [h, m] = String(t).split(":").map(Number); return h * 60 + m; };
  const m2hm = (m) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
  // v2.62: 화면 전용 포맷터를 여기 또 두지 않는다 — 전 화면이 t12(SSOT) 하나만 쓴다.
  const ccRole = () => (location.hash.startsWith("#/c/") ? "c" : "t");
  // v2.63: 센터 역할의 타임라인 기준 = 1단계에서 고른 선생님(U.tSel). 고르기 전에는 null을 돌려
  // «기준 없음»을 호출부가 알 수 있게 한다 — 남의 일정을 기준인 척 보여 주지 않는다.
  const ccTeacherId = (role) => { const U = ccState(role);
    if (role === "t") return DB.me.teacher;
    if (U.tSel) return U.tSel;
    const c = U.classId === "new" ? null : cls(U.classId);
    return c ? c.teacherId : (U.teacherId || (DB.teachers[0] || {}).id); };
  // 센터에 «활동 중»으로 소속된 선생님만 — v2.54/v2.61의 소속 판정(activeTeachers)을 그대로 쓴다. ⛔별도 판정 금지.
  const ccTeacherOpts = () => activeTeachers();
  const ccChosenT = (role) => { const U = ccState(role);
    return role === "c" && U.tSel ? (ccTeacherOpts().find((t) => t.id === U.tSel) || null) : null; };
  // 1단계를 진행할 수 있는 상태인가 — 선생님 역할은 언제나 참, 센터 역할은 기준 선생님을 고른 뒤부터.
  const ccWhenReady = (role) => role !== "c" || !!ccChosenT(role);
  const ccDuration = (role) => { const U = ccState(role); const c = U.classId === "new" ? null : cls(U.classId); return (c && c.duration) || DEFAULT_DURATION_MIN; };
  const ccPastAt = (d, t) => new Date(`${d}T${t}:00+09:00`) <= NOW;
  // 타임라인 행 = 30분 칸, 00:00~24:00 전일 48칸.
  // v2.62: «기존 수업이 범위 밖이면 자동 확장» 로직은 범위가 전일로 고정되며 불필요해져 제거했다.
  // v2.67: 전날 23:30 시작 회차는 이 날 00:20 까지 자리를 차지한다. 그 칸이 «비어 있음»으로 보이면
  // 자정 직후에 수업을 겹쳐 만들게 된다. 시작 분(offMin)은 전날 회차면 음수가 되어 자연히 위쪽부터 채워진다.
  const ccDaySlots = (role, date) => dayList(teacherSpanSlots(ccTeacherId(role), date), date);
  function ccRows(role, date) {
    const ss = ccDaySlots(role, date);
    const durOf = (s) => (cls(s.classId) || {}).duration || DEFAULT_DURATION_MIN;
    const offOf = (s) => hm2m(s.time) - (s.date === date ? 0 : MIN_PER_DAY);
    const rows = [];
    for (let m = CC_TL_FROM; m < CC_TL_TO; m += 30) {
      const t = m2hm(m);
      const on = ss.filter((s) => offOf(s) < m + 30 && offOf(s) + durOf(s) > m);
      rows.push({ t, on, head: on.find((s) => offOf(s) >= m && offOf(s) < m + 30) || null, past: ccPastAt(date, t) });
    }
    return rows;
  }
  // v2.62: 처음 열었을 때 보이는 자리(v3.08부터는 이 자리가 든 시간대) — 그 날 첫 기존 수업, 없으면 오전 8시.
  // 그 칸이 이미 지났으면(오늘) 지나지 않은 첫 칸으로 내려, 열자마자 «지난 시간»만 보이는 일이 없게 한다.
  function ccTlAnchor(role, date, picked) {
    const rows = ccRows(role, date);
    if (picked) return picked;
    const ss = ccDaySlots(role, date);
    // 전날에서 이어지는 회차가 첫 항목이면 앵커는 00:00 이다(그 회차의 시작 시:분은 어제 것이다).
    const base = !ss.length ? "08:00" : ss[0].date !== date ? "00:00" : m2hm(Math.floor(hm2m(ss[0].time) / 30) * 30);
    if (!ccPastAt(date, base)) return base;
    return (rows.find((r) => !r.past) || rows[rows.length - 1] || { t: base }).t;
  }
  // 프리필용 «첫 빈 시간» — 지나지 않았고 겹치지도 않는 가장 이른 30분 칸
  function ccFirstFree(role, date) {
    const rows = ccRows(role, date);
    const free = rows.find((r) => !r.past && !overlapSlots(ccTeacherId(role), date, r.t, ccDuration(role), []).length);
    return (free || rows.find((r) => !r.past) || rows[0] || { t: "09:00" }).t;
  }
  // ═══ v2.75: 공통 «빈 시간 고르기» ═══
  // 센터 수업 만들기 1단계 타임라인의 규칙(30분 칸·지난 시간 못 고름·선생님 수업 있는 칸 표시)을 칩 한 판으로 옮겼다.
  // 회원 PT 요청·회원 변경 요청·선생님 시간 제안(3곳)·수업 만들기 «시간으로 바로 고르기»·반복 시간 바꾸기가 전부 이걸 쓴다.
  // ⛔휴대폰 기본 날짜·시간 창(input date/time)을 다시 쓰지 마라 — 아이폰에서 바퀴 한 칸마다 창이 닫히고(오후 11:00이 남음),
  //   달력이 아래 칸을 덮고, 지난 날짜가 그냥 골라졌다(아이폰). 이 부품은 창을 띄우지 않고 화면 안에 펼친다.
  // 값은 부품 안의 hidden input(예전 id 그대로)에 들어간다 — 읽는 쪽 코드는 예전처럼 getElementById(id).value.
  // 오전/오후 나누기는 «보기»만 바꾼다. 고른 값은 칩을 누를 때만 바뀐다(나누기를 바꿔도 값은 그대로).
  const SP = {};
  const SP_TABS = [["dawn", "새벽", 0], ["am", "오전", 6 * 60], ["pm", "오후", 12 * 60], ["eve", "저녁", 18 * 60]];
  const spTabOf = (t) => { const m = hm2m(t); return m < 360 ? "dawn" : m < 720 ? "am" : m < 1080 ? "pm" : "eve"; };
  const spWkStart = (d) => addDays(d, -new Date(d + "T12:00:00+09:00").getUTCDay()); // 일요일 시작(일정 탭 주간 스트립과 같음)
  // 한 칸의 상태 — 지난 시간은 못 누름, 선생님 수업이 있으면 «수업 있음»(누르면 경고만, 막지 않음: «경고 후 강행»)
  function spCell(S, d, t) {
    const past = !!d && ccPastAt(d, t);
    const busy = !past && !!d && !!S.teacherId && overlapSlots(S.teacherId, d, t, S.duration || DEFAULT_DURATION_MIN, S.exclude || []).length > 0;
    return { past, busy };
  }
  const spPicks = (S) => (S.multi ? S.picks : (S.date && S.time ? [{ date: S.date, time: S.time }] : []));
  const spIsOn = (S, d, t) => spPicks(S).some((p) => p.time === t && (S.noDate || p.date === d));
  // o: { date, time, min, max, teacherId, duration, exclude, dateIn, timeIn, noDate, multi(최대 개수), ins(multi용 [[dId,tId]..]),
  //      onChange(값 바뀐 뒤 부를 App 메서드 이름·인자 문자열), onPick(칩 누를 때 대신 부를 식 — {t} 자리), label }
  function spHtml(key, o) {
    if (o) {
      const prev = SP[key] || {};
      const S = Object.assign({}, o);
      S.min = o.min === undefined ? DB.TODAY : o.min;
      S.view = (o.multi ? (o.date || S.min || DB.TODAY) : (o.date || S.min || DB.TODAY));
      if (S.min && S.view < S.min) S.view = S.min;
      S.picks = o.multi ? (o.picks || []).slice() : [];
      S.tab = o.time && !o.multi ? spTabOf(o.time) : (prev.key === key && prev.keepTab ? prev.tab : null);
      S.keepTab = prev.key === key && prev.keepTab;
      S.key = key;
      SP[key] = S;
    }
    const S = SP[key];
    if (!S) return "";
    const d = S.noDate ? S.date : S.view;
    if (!S.tab) {
      const want = S.multi ? null : S.time;
      if (want) S.tab = spTabOf(want);
      else {
        const firstFree = SP_TABS.slice(1).concat([SP_TABS[0]]).find(([k, , from]) =>
          Array.from({ length: 12 }, (_, i) => m2hm(from + i * 30)).some((t) => { const c = spCell(S, d, t); return !c.past && !c.busy; }));
        S.tab = firstFree ? firstFree[0] : "am";
      }
    }
    const tab = SP_TABS.find((x) => x[0] === S.tab) || SP_TABS[1];
    const freeIn = ([, , from]) => Array.from({ length: 12 }, (_, i) => m2hm(from + i * 30)).filter((t) => { const c = spCell(S, d, t); return !c.past && !c.busy; }).length;
    const ws = spWkStart(S.view || DB.TODAY);
    const days = Array.from({ length: 7 }, (_, i) => addDays(ws, i));
    const vd = new Date((S.view || DB.TODAY) + "T12:00:00+09:00");
    const prevOk = !S.min || addDays(ws, -1) >= S.min;
    const nextOk = !S.max || addDays(ws, 7) <= S.max;
    const dateHtml = S.noDate ? "" : `<div class="sp-head">
        <button type="button" class="mb-nav" onclick="App.spWeek('${key}',-1)" aria-label="이전 주"${prevOk ? "" : " disabled"}>‹</button>
        <b class="sp-month">${vd.getUTCFullYear()}년 ${vd.getUTCMonth() + 1}월</b>
        <button type="button" class="mb-nav" onclick="App.spWeek('${key}',1)" aria-label="다음 주"${nextOk ? "" : " disabled"}>›</button></div>
      <div class="sp-days" role="group" aria-label="날짜">${days.map((x) => {
        const dt = new Date(x + "T12:00:00+09:00");
        const off = (S.min && x < S.min) || (S.max && x > S.max);
        const has = spPicks(S).some((p) => p.date === x);
        return `<button type="button" class="sp-day${x === S.view ? " on" : ""}${x === DB.TODAY ? " today" : ""}${off ? " past" : ""}${has ? " has" : ""}" data-d="${x}"${off ? " disabled" : ""}
          onclick="App.spDay('${key}','${x}')" aria-label="${dlabel(x)}${off ? " · 고를 수 없는 날" : ""}" aria-pressed="${x === S.view}"><span class="dw">${DOW[dt.getUTCDay()]}</span><span class="dn">${dt.getUTCDate()}</span><i class="sp-dot"></i></button>`;
      }).join("")}</div>`;
    const tabsHtml = `<div class="sp-tabs" role="tablist" aria-label="시간대">${SP_TABS.map((x) => {
      const n = freeIn(x);
      return `<button type="button" role="tab" class="sp-tab${x[0] === tab[0] ? " on" : ""}" data-tab="${x[0]}" aria-selected="${x[0] === tab[0]}" onclick="App.spTab('${key}','${x[0]}')">${x[1]}<i>${d ? (n ? `빈 ${n}` : "빈칸 없음") : ""}</i></button>`;
    }).join("")}</div>`;
    const chips = Array.from({ length: 12 }, (_, i) => m2hm(tab[2] + i * 30)).map((t) => {
      const c = spCell(S, d, t);
      const on = spIsOn(S, d, t);
      const act = S.onPick ? S.onPick.replace(/\{t\}/g, t) : `App.spTime('${key}','${t}')`;
      return `<button type="button" class="sp-chip${c.past ? " past" : c.busy ? " busy" : " free"}${on ? " on" : ""}" data-t="${t}"${c.past ? " disabled" : ""}
        onclick="${act}" aria-pressed="${on}" aria-label="${t12(t)}${c.past ? " · 지난 시간" : c.busy ? " · 선생님 수업 있음" : " · 비어 있음"}"><b>${t12(t)}</b><i>${c.past ? "지남" : c.busy ? "수업 있음" : on ? "고름" : "비어 있음"}</i></button>`;
    }).join("");
    const picks = spPicks(S);
    const sumHtml = S.multi
      ? `<div class="sp-sum" aria-live="polite">${picks.length ? picks.map((p, i) => `<span class="sp-pick"><b>${dlabel(p.date)} ${t12(p.time)}</b><button type="button" onclick="App.spDel('${key}',${i})" aria-label="${dlabel(p.date)} ${t12(p.time)} 빼기">&times;</button></span>`).join("")
          : `<span class="muted small">원하는 시간을 눌러 주세요. 최대 ${S.multi}개까지 골라요.</span>`}</div>`
      : S.onPick ? "" : `<div class="sp-sum" aria-live="polite">${picks.length ? `<i>고른 시간</i><b>${S.noDate ? t12(S.time) : `${dlabel(S.date)} ${t12(S.time)}`}</b>` : `<span class="muted small">${S.noDate || S.date ? `${S.date && !S.noDate ? `${dlabel(S.date)} ` : ""}시간을 눌러 골라 주세요` : "날짜를 누르고 시간을 골라 주세요"}</span>`}</div>`;
    const hid = S.multi
      ? (S.ins || []).map(([di, ti], i) => `<input type="hidden" id="${di}" value="${picks[i] ? picks[i].date : ""}"><input type="hidden" id="${ti}" value="${picks[i] ? picks[i].time : ""}">`).join("")
      : `${S.dateIn ? `<input type="hidden" id="${S.dateIn}" value="${S.date || ""}">` : ""}${S.timeIn ? `<input type="hidden" id="${S.timeIn}" value="${S.time || ""}">` : ""}`;
    return `<div class="sp" id="sp-${key}" data-sp="${key}">${dateHtml}${tabsHtml}
      <div class="sp-grid" role="group" aria-label="${tab[1]} 시간">${chips}</div>
      <div class="sp-legend"><span><i class="free"></i>비어 있음</span>${S.teacherId ? `<span><i class="busy"></i>선생님 수업 있음</span>` : ""}<span><i class="past"></i>지난 시간</span></div>
      ${sumHtml}${hid}</div>`;
  }
  // 바깥(시험·다른 코드)에서 hidden 값을 바꿨으면 그 값을 따른다 — 그리기 전에 한 번 회수.
  function spPull(S) {
    if (S.multi) return;
    const di = S.dateIn && document.getElementById(S.dateIn), ti = S.timeIn && document.getElementById(S.timeIn);
    if (di && di.value && di.value !== S.date) { S.date = di.value; S.view = di.value; }
    if (ti && ti.value !== (S.time || "")) S.time = ti.value;
  }
  function spRefresh(key) {
    const S = SP[key]; const el = document.getElementById("sp-" + key);
    if (!S || !el) return;
    S.keepTab = true;
    const tmp = document.createElement("div");
    tmp.innerHTML = spHtml(key).trim();
    el.replaceWith(tmp.firstChild);
  }
  function spFire(S) {
    if (!S.onChange) return;
    const m = String(S.onChange).match(/^(\w+)\((.*)\)$/);
    if (m && typeof App[m[1]] === "function") App[m[1]](...(m[2] ? m[2].split(",").map((x) => x.trim().replace(/^'(.*)'$/, "$1")) : []));
  }
  // ── 날짜만 고르기 (종료일·기간·적용 시작일·정지 종료) — 누르면 아래로 달력이 펼쳐진다(위에 덮지 않음) ──
  const DP = {};
  // ── 하나 고르기 칸 ── 누르면 날짜 칸처럼 바로 아래로 목록이 펼쳐진다. 값은 숨은 칸(id)에 있어 gv(id) 로 읽는다.
  //   opts = [[값, 글]], onChange = "함수('{v}')" 꼴. 글자판: 화살표·Home·End 로 옮기고 Enter·Space 로 고르고 Esc 로 닫고, 글자를 치면 그 글자로 시작하는 줄로 간다.
  let selSeq = 0;
  function selHtml(id, opts, cur, o) {
    const k = id || `sel${++selSeq}`, S = o || {}, at = Math.max(0, opts.findIndex(([v]) => String(v) === String(cur)));
    return `<div class="sel"><button type="button" class="sel-b" id="${k}-b" role="combobox" aria-haspopup="listbox" aria-expanded="false" aria-controls="${k}-l"${S.label ? ` aria-label="${esc(S.label)}, ${(opts[at] || ["", ""])[1]}"` : ""} onclick="App.selTog(this)" onkeydown="App.selKey(event,this)" onblur="App.selBlur(this)"><span>${(opts[at] || ["", ""])[1]}</span><span class="car" aria-hidden="true">${IC.go}</span></button>
      <div class="sel-l" id="${k}-l" role="listbox"${S.label ? ` aria-label="${esc(S.label)}"` : ""} hidden>${opts.map(([v, l], i) => `<div class="sel-o" role="option" id="${k}-${i}" aria-selected="${i === at}" data-v="${esc(v)}" onpointerdown="event.preventDefault()" onclick="App.selPick(this)"><span>${l}</span>${IC.check}</div>`).join("")}</div>
      <input type="hidden" id="${k}" value="${esc((opts[at] || [""])[0])}"${S.label ? ` data-lb="${esc(S.label)}"` : ""}${S.onChange ? ` data-fn="${esc(S.onChange)}"` : ""}></div>`;
  }
  let selType = { q: "", at: 0 }; // 목록에서 글자로 찾던 것
  function dpHtml(key, o) {
    if (o) {
      const prev = DP[key] || {};
      DP[key] = Object.assign({}, o, { key, open: prev.key === key && prev.keepOpen ? prev.open : false,
        month: prev.key === key && prev.keepOpen && prev.month ? prev.month : String(o.value || o.min || DB.TODAY).slice(0, 7) });
    }
    const S = DP[key];
    if (!S) return "";
    const first = S.month + "-01";
    const lead = new Date(first + "T12:00:00+09:00").getUTCDay();
    const cells = [];
    for (let i = 0; i < 42; i++) {
      const x = addDays(first, i - lead);
      if (i >= 35 && x.slice(0, 7) !== S.month) break;
      cells.push(x);
    }
    const off = (x) => (S.min && x < S.min) || (S.max && x > S.max);
    const pm = addDays(first, -1).slice(0, 7), nm = addDays(first, 40).slice(0, 7);
    const prevOk = !S.min || pm >= S.min.slice(0, 7), nextOk = !S.max || nm <= S.max.slice(0, 7);
    const [yy, mm] = S.month.split("-").map(Number);
    return `<div class="dp${S.open ? " open" : ""}" id="dp-${key}">
      <button type="button" class="dp-field" onclick="App.dpToggle('${key}')" aria-expanded="${!!S.open}"${S.label ? ` aria-label="${S.label} ${S.value ? dlabel(S.value) : "고르기"}"` : ""}>
        ${ici("cal")}<b>${S.value ? dlabel(S.value) : `<span class="muted">${S.ph || "날짜 고르기"}</span>`}</b><span class="dp-car">${S.open ? "닫기" : "바꾸기"}</span></button>
      ${S.open ? `<div class="dp-cal" role="group" aria-label="달력">
        <div class="sp-head"><button type="button" class="mb-nav" onclick="App.dpMonth('${key}',-1)" aria-label="이전 달"${prevOk ? "" : " disabled"}>‹</button>
          <b class="sp-month">${yy}년 ${mm}월</b>
          <button type="button" class="mb-nav" onclick="App.dpMonth('${key}',1)" aria-label="다음 달"${nextOk ? "" : " disabled"}>›</button></div>
        <div class="dp-grid">${DOW.map((w) => `<span class="dp-w">${w}</span>`).join("")}${cells.map((x) => {
          const out = x.slice(0, 7) !== S.month;
          const no = off(x);
          return `<button type="button" class="dp-d${x === S.value ? " on" : ""}${x === DB.TODAY ? " today" : ""}${out ? " out" : ""}${no ? " past" : ""}" data-d="${x}"${no ? " disabled" : ""} onclick="App.dpPick('${key}','${x}')" aria-label="${dlabel(x)}${no ? " · 고를 수 없는 날" : ""}">${Number(x.slice(8))}</button>`;
        }).join("")}</div></div>` : ""}
      ${S.inputId ? `<input type="hidden" id="${S.inputId}" value="${S.value || ""}">` : ""}</div>`;
  }
  function dpRefresh(key) {
    const S = DP[key]; const el = document.getElementById("dp-" + key);
    if (!S || !el) return;
    S.keepOpen = true;
    const tmp = document.createElement("div");
    tmp.innerHTML = dpHtml(key).trim();
    el.replaceWith(tmp.firstChild);
  }
  // ═══ v3.09 지난 수업 복사 — 규칙 = `docs/01_changes.md` 7장 ═══
  //   수업 종류·시간·회원만 가져온다. 저장은 «만들기»를 누를 때 ccAssign·ccOpen 이 한다(여기서는 ccUI 만 채움). 반복은 켜지 않는다.
  const CP_SEAT = [...SEAT, "noshow_final", "restored"]; // 취소(canceled)·늦은 취소(forfeited)·그만한 수업(class_closed)·대기는 뺀다
  const cpSeats = (sid) => DB.bookings.filter((b) => b.slotId === sid && CP_SEAT.includes(b.status));
  const cpCan = (s, role) => { const c = s && cls(s.classId); return !!s && s.status !== "canceled" && ccMine(role, c) && clsTeacherActive(c) && (role === "t" || ccTeacherOpts().some((t) => t.id === c.teacherId)); };
  function cpList(role) {
    const ids = new Set(ccClasses(role).map((c) => c.id));
    return DB.slots.filter((s) => ids.has(s.classId) && (s.status === "done" || isOver(s)) && cpCan(s, role)).sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time));
  }
  // 다음에 오는 같은 요일 — 원래 날짜보다 뒤이고 아직 지나지 않은 첫 날
  function cpNextDate(s) { let d = addDays(s.date, 7); while (ccPastAt(d, s.time)) d = addDays(d, 7); return d; }
  function cpWhy(b, c, date, g) {
    if (g.gate) return "담당 선생님이 달라요";
    if (c.eligibility === "list" && !(c.memberIds || []).includes(b.memberId)) return "이 수업의 지정 회원이 아니에요";
    if (g.lapsed) return "수업 날짜 전에 멤버십이 끝나요";
    if (g.spent || g.full) return g.full ? "남은 횟수를 모두 예약했어요" : "남은 횟수가 없어요";
    const p = b.passId && pass(b.passId), st = p ? passState(p) : "";
    return { expired: "멤버십 기간이 끝났어요", exhausted: "남은 횟수가 없어요", frozen: "멤버십이 일시정지 중이에요" }[st] || "이 수업에 쓸 멤버십이 없어요";
  }
  // 누구를 미리 골라 둘지 — 검사는 예약과 같은 bookGuard. prefer = 이미 고쳐 고른 멤버십, drop = 사람이 뺀 회원
  function cpPlan(role, src, c, date, time, prefer, drop) {
    const dup = slotSame(c, date, time), taken = takenAt(dup), pool = new Set(quickMembers(role).map((m) => m.id)), used = {}, keys = [], out = [];
    const max = qkLimitOf(c, dup).max;
    cpSeats(src.id).forEach((b) => {
      const mid = b.memberId, no = (why) => out.push({ mid, why });
      if (drop.has(mid) || keys.some((k) => pkMid(k) === mid)) return;
      if (taken.has(mid)) return no(`그 시간 수업에 ${taken.get(mid)}`);
      if (role === "t" && !inTScope(DB.me.teacher, mid)) return no("내가 지정할 수 있는 범위 밖이에요");
      const o = { date, role }, room = (g) => g.ok && passFree(g.pass) > (used[g.pass.id] || 0);
      const tries = [prefer[mid], b.passId, ...eligiblePasses(c, mid, date).map((p) => p.id)].filter(Boolean).map((pid) => bookGuard(c, mid, { ...o, passId: pid }));
      const hit = tries.find(room);
      if (!hit) return no(tries.some((g) => g.ok) ? "함께 쓰는 멤버십의 남은 횟수가 모자라요" : cpWhy(b, c, date, bookGuard(c, mid, o)));
      if (!pool.has(mid)) return no("지금은 고를 수 있는 회원이 아니에요");
      if (keys.length >= max) return no(dup ? "그 시간 수업에 남은 자리가 없어요" : "정원이 찼어요");
      used[hit.pass.id] = (used[hit.pass.id] || 0) + 1; keys.push(pkKey(mid, hit.pass.id));
    });
    return { keys, out };
  }
  // 1단계 → 2단계로 갈 때 회원을 채운다. 날짜·시간을 바꾸고 다시 오면 다시 가려내되, 2단계에서 빼고 더한 것은 지킨다.
  function cpFill(role) {
    const U = ccUI, k = U && U.copy, c = k && cls(U.classId), src = k && slot(k.sid);
    if (!k || !c || !src || k.at === `${U.date} ${U.time}`) return;
    const st = pickers["qk-member"], cur = st ? [...st.sel] : [], from = new Set(cpSeats(src.id).map((b) => b.memberId));
    k.keys.map(pkMid).filter((m) => !cur.some((x) => pkMid(x) === m)).forEach((m) => k.drop.add(m));
    cur.forEach((x) => k.drop.delete(pkMid(x)));
    const pl = cpPlan(role, src, c, U.date, U.time, Object.fromEntries(cur.map((x) => [pkMid(x), pkPid(x)])), k.drop);
    Object.assign(k, { at: `${U.date} ${U.time}`, keys: pl.keys, out: pl.out });
    pickers["qk-member"] = Object.assign(st || { query: "", prod: "", shown: PK_PAGE }, { hash: location.hash, sel: new Set([...pl.keys, ...cur.filter((x) => !from.has(pkMid(x)))]) });
  }
  function cpStart(role, s) {
    const U = ccState(role), c = cls(s.classId), d = cpNextDate(s);
    delete pickers["qk-member"]; delete pickers["nc-mems"];
    Object.assign(U, { classId: c.id, elig: c.eligibility, fill: cpSeats(s.id).length || isPrivateClass(c) ? "assign" : "open", fillTouched: true, rep: false, repTouched: true, wdays: [dowOf(d)], wdaysTouched: false,
      date: d, time: s.time, picked: true, wkSel: d, band: null, step: "when", copy: { sid: s.id, at: "", keys: [], drop: new Set(), out: [] } });
  }
  const cpWho = (s) => { const n = cpSeats(s.id).map((b) => memberName(b.memberId)); return n.length ? `${esc(n.slice(0, 3).join(", "))}${n.length > 3 ? ` 외 ${n.length - 3}명` : ""}` : "예약한 회원 없음"; };
  // 복사한 일시에 이미 수업이 있으면 1단계에서 먼저 알린다(만들 때 한 번 더 확인)
  function cpClash(role) {
    const U = ccUI, c = cls(U.classId);
    if (!U.picked || U.date !== U.wkSel || !c) return "";
    if (slotSame(c, U.date, U.time)) return `${dlabel(U.date)} ${t12(U.time)}에 이 수업이 이미 있어요. ${isPrivateClass(c) ? "다른 시간을 골라 주세요." : "다른 시간을 고르거나, 그대로 가면 그 수업에 회원을 추가할 수 있어요."}`;
    const hit = overlapSlots(ccTeacherId(role), U.date, U.time, c.duration, [])[0];
    if (otherCtr(hit)) return `${dlabel(U.date)} ${t12(hit.time)}에 선생님의 ${OTHER_CTR}이 있어요. 다른 시간을 골라 주세요.`;
    return hit ? `${dlabel(U.date)} ${t12(hit.time)}에 선생님의 다른 수업(${ttl(clsTitle(hit.classId))})이 있어요. 다른 시간을 골라 주세요.` : "";
  }
  function cpTopHtml(role) {
    if (ccPre || !ccWhenReady(role)) return ""; // 첫 수업 회원을 들고 온 길에는 다른 회원을 섞지 않는다
    const k = ccUI.copy, s = k && slot(k.sid);
    if (!s) return cpList(role).length ? `<button type="button" class="btn ghost cp-open" id="cp-open" onclick="App.cpAsk('${role}')">${ici("clock")}지난 수업 불러오기</button>` : "";
    const bad = cpClash(role);
    return `<div class="card cp-on">${avMany(cpSeats(s.id).map((b) => b.memberId))}<span class="grow"><b>${ttl(clsTitle(s.classId))}</b><span class="cp-l">${dlabel(s.date)} ${t12(s.time)} 수업을 복사했어요</span></span>
      <button type="button" class="btn sm ghost" onclick="App.cpClear('${role}')">복사 취소</button>
      ${bad ? `<p class="cp-bad" role="status">${ici("alert")}<span>${bad}</span></p>` : ""}</div>`;
  }
  const CP_PAGE = 20;
  function cpRowsHtml(role, n) {
    const l = cpList(role);
    return `${l.slice(0, n).map((s) => `<button type="button" class="mh-row" data-s="${s.id}" onclick="App.cpPick('${role}','${s.id}')">${avMany(cpSeats(s.id).map((b) => b.memberId))}<span class="mh-r-main"><span class="mh-r-nm">${dlabel(s.date)} ${t12(s.time)}</span><span class="mh-r-sub">${ttl(clsTitle(s.classId))}${tCtrTxt(slotCenter(s)) ? ` · ${tCtrTxt(slotCenter(s)).replace(/ · $/, "")}` : ""}</span><span class="mh-r-sub">${cpWho(s)}</span></span></button>`).join("")}
      ${l.length > n ? `<button type="button" class="btn ghost" onclick="App.cpMore('${role}',${n + CP_PAGE})">더 보기 (${n}/${l.length})</button>` : ""}`;
  }
  const cpOutHtml = (role) => { const k = ccUI.copy, st = pickers["qk-member"], out = k ? k.out.filter((x) => !(st && [...st.sel].some((y) => pkMid(y) === x.mid))) : [];
    return out.length ? `<div class="cp-out" id="cp-out"><b>복사하면서 빠진 회원 ${out.length}명</b>${out.map((x) => `<div class="fp-row">${av("m", x.mid, "s")}<span class="grow">${esc(memberName(x.mid))} <span class="muted">${x.why}</span></span></div>`).join("")}</div>` : ""; };
  const cpBtnHtml = (s, role) => cpCan(s, role) ? `<button type="button" class="btn ghost cp-btn" onclick="App.cpFrom('${role}','${s.id}')">이 수업 복사</button>` : "";
  // ═══ v3.09 수업 상세 «회원 추가» ═══ 담당 선생님(대강이어도 원래 담당)과 센터만. 시작 전 수업만.
  const saCan = (s, role) => { const c = s && cls(s.classId); return !!s && s.status === "scheduled" && !isPast(s) && ccMine(role, c) && clsTeacherActive(c); };
  function saRowHtml(s, role) {
    if (!saCan(s, role)) return "";
    const c = cls(s.classId), n = seatsToAdd(s, c), free = c.capacity - seatHeld(s.id);
    if (n) return `<button type="button" class="sa-row" id="sa-open" onclick="App.saAsk('${role}','${s.id}')"><span class="sa-plus" aria-hidden="true">${IC.plus}</span><b class="grow">회원 추가</b><span class="muted">남은 자리 ${n}</span></button>`;
    return free > 0 ? `<p class="muted small mt8">빈자리 ${free}개는 대기 중인 회원 차례예요. ${role === "c" ? "아래 대기열에서 먼저 예약으로 올려 주세요." : "센터가 대기 순서대로 예약으로 올려요."}</p>` : "";
  }
  function saSheet(role, s) {
    const c = cls(s.classId);
    modal(`<div class="sa-sheet"><h3>회원 추가</h3><p class="muted">${ttl(c.title)} · ${dlabel(s.date)} ${t12(s.time)} · <span class="nb">남은 자리 ${seatsToAdd(s, c)}</span></p>
      <div id="sa-err" role="alert"></div>
      ${pickerHtml("sa-member", Object.assign({ multi: true, byPass: true, brief: true, pool: quickMembers(role), limit: () => qkLimitOf(c, s), eligFor: c, eligDate: s.date, centerIds: [classCenter(c)], taken: takenAt(s) }, tMineOpts(role)))}
      <p class="muted mt8">예약하면 회원에게 바로 알림이 가요.</p>
      <div class="btn-row"><button type="button" class="btn ghost" onclick="App.closeModal()">닫기</button><button type="button" class="btn primary" onclick="App.saGo('${role}','${s.id}')">예약하기</button></div></div>`);
    sheetCtl.back = "#sa-open";
  }
  // 이미 있는 수업에 회원을 앉힐 때(회원 추가 · 같은 일시에 만들기)와 새 수업에 앉힐 때가 같이 쓰는 검사. ⛔두 벌로 나누지 마라.
  //   전원이 통과해야 예약한다. s = 이미 있는 수업(없으면 새 수업)
  function seatCheck(role, c, keys, s, date) {
    const mids = [...new Set(keys.map(pkMid))], errs = [], passOf = {}, cCtr = classCenter(c);
    for (const k of keys) {
      const mid = pkMid(k), pid = pkPid(k);
      const m = member(mid);
      if (role === "t" && !inTScope(DB.me.teacher, mid)) { errs.push(`<b>${esc(m.name)}</b>: 내가 지정할 수 있는 범위 밖이에요. 센터에 범위 확대를 요청해 주세요.`); continue; }
      // ① 고른 멤버십의 센터 ≠ 이 수업의 센터면 거절 — A센터 수업에 B센터 멤버십이 붙는 사고를 막는 유일한 지점
      const pCtr = pid ? passCenter(pass(pid)) : cCtr;
      if (pCtr !== cCtr) { errs.push(`<b>${esc(m.name)}</b>: ${centerNameOf(pCtr)} 멤버십이라 ${centerNameOf(cCtr)} 수업엔 쓸 수 없어요.`); continue; }
      const g = bookGuard(c, mid, { date, role, passId: pid });
      if (!g.ok) { const nm = esc(m.name); errs.push(g.msg.startsWith(nm) ? `<b>${nm}</b>${g.msg.slice(nm.length)}` : `<b>${nm}</b>: ${g.msg}`); continue; }
      passOf[mid] = g.pass;
    }
    // v2.99: 한 멤버십을 여러 명이 함께 쓰면(가족 공유) 한 명씩은 괜찮아도 합치면 남은 횟수를 넘을 수 있다
    const cnt = {};
    Object.values(passOf).forEach((p) => { cnt[p.id] = (cnt[p.id] || 0) + 1; });
    Object.keys(cnt).filter((pid) => cnt[pid] > passFree(pass(pid))).forEach((pid) => errs.push(`${esc(pass(pid).name)}: 새로 예약할 수 있는 횟수가 ${passFree(pass(pid))}회인데 ${cnt[pid]}명을 골랐어요.`));
    if (s) {
      const left = seatsToAdd(s, c), tk = takenAt(s);
      if (mids.length > left) errs.push(`정원 초과: 남은 자리가 ${left}개인데 ${mids.length}명을 골랐어요.`);
      mids.filter((mid) => tk.has(mid)).forEach((mid) => errs.push(`<b>${esc(memberName(mid))}</b>: 이미 이 수업에 예약이 있어요.`));
    }
    return { mids, errs, passOf };
  }
  // 자리에 앉히고 회원·담당 선생님에게 알린다
  function seatPut(role, c, sl, r) {
    for (const mid of r.mids) {
      DB.bookings.push({ id: nid("bk"), slotId: sl.id, memberId: mid, passId: r.passOf[mid].id, status: "booked", policySnap: snapPolicy() });
      // v2.65: «회원 몰래 만드는 예약은 불가능해요»가 참이 되려면 실제 알림 레코드가 있어야 한다
      alertPush(mid, "booking_confirmed", `${ttl(c.title)} 예약됐어요`,
        `센터가 <b>${dlabel(sl.date)} ${t12(sl.time)}</b> 수업을 예약했어요 · 담당 ${slotTeacherName(sl)} 선생님`,
        { slotId: sl.id, classId: c.id });
      tTellSeat({ memberId: mid }, sl, role === "c" ? "센터가 예약" : "");
    }
    return r.mids.length === 1 ? `${memberName(r.mids[0])} 회원` : `${memberName(r.mids[0])} 외 ${r.mids.length - 1}명`;
  }
  const ccStepsHtml = (n) => `<div class="cc-steps" aria-label="2단계 중 ${n}단계">
    <span class="${n === 1 ? "on" : ""}">1단계 · 언제 할까요?</span><span class="${n === 2 ? "on" : ""}">2단계 · 수업 내용</span></div>`;
  // 2단계 상단 요약 바 — 없앤 날짜·시간 입력을 대신한다. [변경]은 입력값을 유지한 채 1단계로 돌아간다.
  function ccSumHtml(role) {
    const U = ccState(role);
    const txt = U.picked ? `${dlabel(U.date)} ${t12(U.time)}` : "날짜·시간을 아직 안 골랐어요";
    return `<span class="grow"><i>언제</i><b>${txt}</b></span>
      <button type="button" onclick="App.ccBackWhen('${role}')">${U.picked ? "변경" : "고르기"}</button>`;
  }
  // v2.77 센터: 선생님 전체 목록 대신 최근 60일 수업 많은 선생님 5명을 먼저 칩으로.
  function ccTopTeachers(tOpts) {
    if (tOpts.length <= 5) return [];
    const from = addDays(DB.TODAY, -60), n = {};
    DB.slots.forEach((x) => { const c = cls(x.classId); if (c && x.date >= from) n[c.teacherId] = (n[c.teacherId] || 0) + 1; });
    return tOpts.slice().sort((a, b) => (n[b.id] || 0) - (n[a.id] || 0)).slice(0, 5);
  }
  // ═══ v3.08 수업 만들기 타임라인 — 규칙 = `docs/01_changes.md` 7-1 ═══
  // 시간대 버튼(새벽·오전·오후·저녁) 하나가 12칸을 보여 준다. 경계·이름은 spHtml 과 같은 SP_TABS.
  // 줄(.cc-row)이 누르는 칸이고, 수업 덩어리(.cc-ev)는 그 위에 얹힌 그림이다(눌림은 아래 줄이 받는다) → 수업 한가운데 시간도 고를 수 있다.
  // ⛔덩어리에 onclick 을 달거나 pointer-events 를 켜지 마라 — «48칸 모두 고를 수 있어야 한다»가 깨진다.
  const CC_TK = 5, CC_SLOT_TK = 30 / CC_TK; // 세로 한 눈금 = 5분(10분·20분에 시작하는 수업도 제자리에)
  // U.band = 사람이 누른 시간대 { k, d(그때 보던 날) }. 다른 날로 옮겨도 유지하되, 고른 시간이 있는 날이거나 그 시간대가 다 지난 날이면 처음 규칙으로.
  function ccBandOf(role, date, picked) {
    const b = ccState(role).band;
    if (b) {
      const from = SP_TABS.find((x) => x[0] === b.k)[2];
      if (b.d === date || (!picked && !ccPastAt(date, m2hm(from + 11 * 30)))) return b.k;
    }
    return spTabOf(ccTlAnchor(role, date, picked));
  }
  // 칸 상태 — 빈칸 수·모양·누를 때 결과가 어긋나지 않게 전부 spCell(ccPick 과 같은 겹침 판정) 하나로 센다.
  const ccCell = (role, date, t) => spCell({ teacherId: ccTeacherId(role), duration: ccDuration(role) }, date, t);
  const ccBandTimes = (k) => { const from = SP_TABS.find((x) => x[0] === k)[2]; return Array.from({ length: 12 }, (_, i) => m2hm(from + i * 30)); };
  function ccBandsHtml(role, date, band) {
    const i = SP_TABS.findIndex((x) => x[0] === band);
    return `<div class="cc-bands" role="tablist" aria-label="시간대" style="--i:${i}"><span class="cc-thumb" aria-hidden="true"></span>${SP_TABS.map(([k, name]) => {
      const cs = ccBandTimes(k).map((t) => ccCell(role, date, t)), n = cs.filter((c) => !c.past && !c.busy).length;
      return `<button type="button" role="tab" class="cc-band${k === band ? " on" : ""}" data-band="${k}" aria-selected="${k === band}" aria-controls="cc-tl" onclick="App.ccBand('${role}','${k}')">${name}<i>${n ? `빈칸 ${n}` : cs.every((c) => c.past) ? "지남" : "빈칸 없음"}</i></button>`;
    }).join("")}</div>`;
  }
  // 수업 덩어리 속: 1:1 = 얼굴 + 이름 먼저, 여럿 = 수업명 먼저 + 얼굴 4명까지 겹쳐서 +숫자. 사진 제한은 av() 안의 mFaceOk 한 곳.
  function ccEvHtml(s, date, style, cl) {
    const hid = otherCtr(s), c = cls(s.classId), ids = seatBk(s.id).map((b) => b.memberId), one = ids.length === 1 && c.kind !== "group";
    const when = `<span class="cc-ew">${slotSpanLabel(s).split("\u2013").map((x, i) => `<span class="nb">${i ? "\u2013" : ""}${x}</span>`).join("")}</span>`, carry = s.date !== date ? CARRY_BADGE : "";
    if (hid) return `<div class="cc-ev${cl}" data-s="${s.id}"${style ? ` style="${style}"` : ""}><span class="cc-et"><b>${OTHER_CTR}</b>${when}${carry}</span></div>`;
    const ctr = tCtrTxt(slotCenter(s)).replace(/ · $/, ""), ctrH = ctr ? `<span class="cc-ec">${ctr}</span>` : "";
    const nm = (id) => esc(memberName(id));
    const faces = ids.length ? `<span class="cc-fs">${ids.slice(0, 4).map((id) => av("m", id, "s")).join("")}${ids.length > 4 ? `<span class="av av-s cc-more">+${ids.length - 4}</span>` : ""}</span>` : "";
    const body = one
      ? `${av("m", ids[0], cl.includes("half") ? "s" : "m")}<span class="cc-et"><b>${nm(ids[0])}</b><span class="cc-en">${ttl(c.title)}</span>${when}${ctrH}${carry}</span>`
      : `<span class="cc-et"><b>${ttl(c.title)}</b>${when}${ctrH}${carry}<span class="cc-who">${faces}<span>${ids.length ? `${nm(ids[0])}${ids.length > 1 ? ` <span class="nb">외 ${ids.length - 1}명</span>` : ""}` : "예약자 없음"}</span></span></span>`;
    return `<div class="cc-ev${one ? " one" : ""}${cl}" data-s="${s.id}"${style ? ` style="${style}"` : ""}>${body}</div>`;
  }
  function ccTlHtml(role, date, band, picked) {
    const from = SP_TABS.find((x) => x[0] === band)[2], to = from + 12 * 30;
    const durOf = (s) => (cls(s.classId) || {}).duration || DEFAULT_DURATION_MIN;
    // 이 시간대에 조금이라도 걸치는 수업은 모두 보인다(앞 시간대·전날에서 넘어온 것도). 덩어리는 시간대 안쪽만큼, 시각 글자는 실제 시작~끝.
    const evs = ccDaySlots(role, date).map((s) => { const a = dayMin(s, date); return { s, a, z: a + durOf(s) }; }).filter((e) => e.a < to && e.z > from);
    // 겹치는 수업끼리 묶는다: 동시에 2개까지는 나란히, 3개부터는 좁아서 글자가 깨지니 한 묶음에 시간 순으로 쌓는다.
    const groups = [];
    evs.forEach((e) => { const g = groups[groups.length - 1]; if (g && e.a < g.z) { g.es.push(e); g.z = Math.max(g.z, e.z); } else groups.push({ es: [e], z: e.z }); });
    const line = (m) => Math.max(0, Math.min(12 * CC_SLOT_TK, m));
    const rowOf = (a, z) => `${line(Math.floor((a - from) / CC_TK)) + 1}/${line(Math.ceil((z - from) / CC_TK)) + 1}`;
    const evHtml = groups.map((g) => {
      if (g.es.length === 1) return ccEvHtml(g.es[0].s, date, `grid-row:${rowOf(g.es[0].a, g.es[0].z)}`, "");
      const ends = [];
      g.es.forEach((e) => { let k = ends.findIndex((z) => z <= e.a); if (k < 0) k = ends.length; ends[k] = e.z; e.col = k; });
      if (ends.length === 2) return g.es.map((e) => ccEvHtml(e.s, date, `grid-row:${rowOf(e.a, e.z)};grid-column:${e.col + 2}`, " half")).join("");
      return `<div class="cc-evs" style="grid-row:${rowOf(g.es[0].a, g.z)}">${g.es.map((e) => ccEvHtml(e.s, date, "", "")).join("")}</div>`;
    }).join("");
    const cells = ccBandTimes(band).map((t, i) => {
      const m = from + i * 30, on = evs.filter((e) => e.a < m + 30 && e.z > m), c = ccCell(role, date, t);
      const st = c.past ? "past" : on.length ? "busy" : c.busy ? "near" : "free", sel = !!picked && m2hm(Math.floor(hm2m(picked) / 30) * 30) === t; // 10:20 처럼 칸 사이 시각을 복사해 오면 그 칸에 표시
      const say = c.past ? "지난 시간" : on.length ? `수업 있음 · ${on.map((e) => otherCtr(e.s) ? `${OTHER_CTR} ${slotSpanLabel(e.s)}` : `${ttl(clsTitle(e.s.classId))} ${attendeeNames(e.s.id).join(", ") || "예약자 없음"}`).join(" · ")}` : c.busy ? "뒤 수업과 겹침" : "비어 있음";
      return { tk: c.past && !on.length ? 5 : 8, html: `<button type="button" class="cc-row ${st}${sel ? " on" : ""}" style="grid-row:${i * CC_SLOT_TK + 1}/span ${CC_SLOT_TK}" data-t="${t}"${c.past ? " disabled" : ""} onclick="App.ccPick('${role}','${t}')" aria-pressed="${sel}" aria-label="${t12(t)} · ${say}${sel ? " · 고른 시간" : ""}">
        <span class="cc-rt">${t12(t)}</span><span class="cc-rb">${sel ? `${picked === t ? "" : `${t12(picked)} `}고른 시간${IC.check}` : st === "free" ? IC.plus : st === "near" ? "뒤 수업과 겹쳐요" : ""}</span></button>` };
    });
    return `<div class="cc-tl" id="cc-tl" role="tabpanel" aria-label="${dlabel(date)} ${SP_TABS.find((x) => x[0] === band)[1]} 타임라인" style="grid-template-rows:${cells.map((c) => `repeat(${CC_SLOT_TK},minmax(${c.tk}px,auto))`).join(" ")}">${cells.map((c) => c.html).join("")}${evHtml}</div>`;
  }
  // ── 1단계 «언제 할까요?» — 일정 탭 주간 스트립(mb-cal) 재사용 + 그 날 타임라인 ──
  function vCcWhen(role) {
    const r = role === "c" ? "c" : "t";
    const U = ccState(r);
    const sel = U.wkSel || DB.TODAY;
    const days = Array.from({ length: 7 }, (_, i) => addDays(mbWeekStart(sel), i));
    const selDt = new Date(sel + "T12:00:00+09:00");
    // v2.63: 센터(원장)는 «누구 일정을 기준으로 볼지»를 시간보다 먼저 고른다.
    // 고르기 전에는 타임라인을 내린다(기준 없는 빈칸 방지).
    const needT = r === "c";
    const chosenT = ccChosenT(r);
    const ready = ccWhenReady(r);
    const tOpts = needT ? ccTeacherOpts() : [];
    const onDay = (d) => (ready ? ccDaySlots(r, d) : []); 
    const picked = ready && U.picked && U.date === sel ? U.time : null;
    const band = ready ? ccBandOf(r, sel, picked) : null;
    // 기준 선생님 칸 — 선생님 계정에는 아예 렌더하지 않는다(자기 일정 하나뿐).
    const tPickHtml = !needT ? "" : !tOpts.length
      ? `<div class="banner warn">${icb("alert")}<span>이 센터에 <b>활동 중인 선생님</b>이 없어요. 먼저 센터의 선생님 관리에서 선생님을 초대해 주세요.</span></div>`
      : `<div class="card cc-tpick">
        <div class="field" style="margin-bottom:0"><label for="cc-teacher-b">기준 선생님</label>
          ${ccTopTeachers(tOpts).length ? `<div class="chips cc-tchips" role="group" aria-label="수업 많은 선생님">${ccTopTeachers(tOpts).map((t) => `<button type="button" class="chip fp-chip${chosenT && chosenT.id === t.id ? " on" : ""}" aria-pressed="${chosenT && chosenT.id === t.id}" onclick="App.ccTeacher('c','${t.id}')">${av("t", t.id, "s")}<span>${esc(t.name)}</span></button>`).join("")}</div>
          <div class="hint" style="margin:4px 0 6px">수업이 많은 선생님 5명이에요. 다른 선생님은 아래에서 골라 주세요.</div>` : ""}
          ${selHtml("cc-teacher", [["", "선생님을 고르세요"], ...tOpts.map((t) => [t.id, `${esc(t.name)} (${esc(t.subject)})`])], chosenT ? chosenT.id : "", { label: "기준 선생님", onChange: "ccTeacher('c','{v}')" })}
          ${/* v2.85: 휴대폰 첫 화면에 달력 아래 타임라인이 보이게 — 칸 아래 안내 한 줄은 뺐다.
               «누구 기준인지»는 타임라인 제목(«○○ 선생님 기준»)이, 그 날 수업 수는 타임라인이 그대로 보여 준다. */ ""}
        </div>
      </div>`;
    return shell(r, "수업 만들기", `
      ${ccStepsHtml(1)}
      ${ccPre ? `<div class="banner cc-pre">${icb("users")}<span><b>${esc(memberName(pkMid(ccPre)))} 회원 첫 수업</b><br>시간을 고르면 다음 단계에 이 회원이 골라져 있어요.</span></div>` : ""}
      <p class="muted" style="margin-bottom:12px">${needT ? "<b>기준 선생님</b>을 고른 다음 날짜와 시간을 골라 주세요." : "날짜를 고르고 <b>비어 있는 시간</b>을 눌러 주세요."}</p>
      ${tPickHtml}
      ${cpTopHtml(r)}
      ${calOn(r) ? calMonthHtml({ fn: "cc", sel, count: (d) => onDay(d).filter((x) => x.date === d).length, dots: (d) => { const ss = onDay(d); return [...(ss.length ? ["av"] : []), ...(ss.some((x) => slotOverlaps(x).length) ? ["ov"] : []), ...(ss.some((x) => !otherCtr(x) && slotNeedsReport(x)) ? ["rp"] : [])]; },
          legend: `<span><i class="av"></i>수업 있음</span><span><i class="ov"></i>시간 겹침</span><span><i class="rp"></i>보고 필요</span>` }) : `<div class="card mb-cal">
        <div class="mb-head">
          <button class="mb-nav" onclick="App.ccWeek(-1)" aria-label="이전 주">‹</button>
          <button class="mb-month" onclick="App.ccMonthSheet()">${selDt.getUTCFullYear()}년 ${selDt.getUTCMonth() + 1}월 <span class="car">▾</span></button>
          <button class="mb-nav" onclick="App.ccWeek(1)" aria-label="다음 주">›</button>
        </div>
        <div class="mb-strip cc-strip">${days.map((d) => {
          const dt = new Date(d + "T12:00:00+09:00");
          const ss = onDay(d);
          return `<button type="button" class="mb-day${d === sel ? " on" : ""}${d === DB.TODAY ? " today" : ""}${d < DB.TODAY ? " past" : ""}" onclick="App.ccDay('${d}')" aria-label="${dlabel(d)}${ss.length ? ` · 수업 ${ss.length}건` : ""}">
            <span class="dw">${DOW[dt.getUTCDay()]}</span><span class="dn">${dt.getUTCDate()}</span>
            <span class="mb-dots">${ss.length ? `<i class="av"></i>` : ""}${ss.some((x) => slotOverlaps(x).length) ? `<i class="ov"></i>` : ""}${ss.some((x) => !otherCtr(x) && slotNeedsReport(x)) ? `<i class="rp"></i>` : ""}</span></button>`;
        }).join("")}</div>
        <div class="mb-legend"><span><i class="av"></i>수업 있음</span><span><i class="ov"></i>시간 겹침</span><span><i class="rp"></i>보고 필요</span></div>
      </div>`}
      <div class="sec-title">${dlabel(sel)} 타임라인${sel === DB.TODAY ? ' <span class="badge b-rose">오늘</span>' : ""}${
        chosenT ? ` <span class="cc-basis">${esc(chosenT.name)} 선생님 기준</span>` : ""}</div>
      ${ready
        ? `${ccBandsHtml(r, sel, band)}<div class="card flat cc-tl-card">${ccTlHtml(r, sel, band, picked)}</div>`
        : `<div class="card flat cc-tl-empty" id="cc-tl-empty">${icb("cal")}
            <b>선생님을 먼저 고르세요</b>
            <p class="muted small">기준 선생님을 고르면 그 선생님의 하루 일정이 여기에 나와요.</p>
          </div>`}
      <div class="cc-next${picked ? " go" : ""}">
        <div class="cc-next-lab">${picked ? `<i>고른 시간</i><b>${dlabel(sel)} ${t12(picked)}</b>`
          : ready ? `<span class="muted">시간을 골라 주세요</span>`
          : `<span class="muted">선생님을 먼저 골라 주세요</span>`}</div>
        <button class="btn primary" onclick="App.ccNext('${r}')"${picked ? "" : " disabled"}>다음</button>
      </div>`, { back: true });
  }
  function vCreate(role) {
    const r = role === "c" ? "c" : "t";
    const U = ccState(r);
    const me = r === "t" ? teacher(DB.me.teacher) : null;
    const auth = r === "t" ? classAuth(me) : { ok: true, via: "센터 관리자" };
    const classes = ccClasses(r);
    // 권한 없는 선생님도 «이미 있는 내 수업»에는 회차를 만들 수 있다(예전 «바로 확정»과 동일 권한). 새 수업 개설만 막는다.
    const isNew = U.classId === "new" || !cls(U.classId);
    const c = isNew ? null : cls(U.classId);
    if (isNew && !auth.ok) {
      return shell(r, "수업 만들기", `
        <div class="banner warn">${icb("lock")}<span><b>새 수업을 만들 권한이 없어요.</b> 센터관리자에게 수업 개설 권한을 요청해야 해요.${classes.length ? " 이미 있는 내 수업에는 수업을 만들 수 있어요." : ""}</span></div>
        ${classes.length ? `<button class="btn primary" onclick="App.ccClass('${r}','${classes[0].id}')">내 수업으로 만들기</button>` : ""}`, { back: true });
    }
    // v2.60: 진입 첫 화면은 «1단계 — 언제 할까요?». 2단계(내용)는 일시를 고른 뒤에 온다.
    if (U.step === "when") return vCcWhen(r);
    const draft = ccDraftClass(r);
    const lim = ccLimit();
    // v2.74 (센터): 반복은 «자리 열어두고 신청 받기» 전용이라, 새 수업을 «매주 같은 시간»으로 고르면 사람이 직접 고르기 전까진 그쪽이 기본이다
    if (isNew && U.sched === "fixed" && !U.fillTouched && U.fill !== "open") U.fill = "open";
    const repOk = ccRepOk(U, c);   // v2.28: 조율형 수업은 반복 대상이 아니라 토글 자체를 내린다
    // v2.74 (센터): 새 수업을 «매주 같은 시간»으로 만들면 반복이 기본으로 켜져 있다(사람이 직접 끈 경우만 꺼짐)
    if (repOk && isNew && U.sched === "fixed" && !U.repTouched && !U.rep) { U.rep = true; if (!U.wdaysTouched) U.wdays = [dowOf(U.date || DB.TODAY)]; }
    const wdays = ccWdays(U);
    // v2.64: 공휴일 «골라서 건너뛰기» 후보. ⛔자동 제외 금지 — 체크한 날짜만 recurs.skips[]로 들어간다.
    const holiHit = repOk && U.rep ? holiHits(U.date, wdays, U.endMode, U.endMode === "date" ? (U.endDate || null) : null) : [];
    if (!U.holiTouched) U.holiSkip = DB.policy.holidaySkipDefault ? holiHit.slice() : [];
    U.holiSkip = (U.holiSkip || []).filter((d) => holiHit.includes(d));
    const scopeLabel = { valid: "유효 멤버십 보유자만", all: "전체 회원", mine: "담당 회원만" }[DB.policy.quickScope];
    const scoped = r === "t" && tScope(DB.me.teacher).mode === "custom";
    const fillOpt = (v, title, desc) => `<button type="button" class="fill-opt${U.fill === v ? " on" : ""}" role="radio" aria-checked="${U.fill === v}" data-v="${v}" onclick="App.ccFill('${r}','${v}')">
      <span class="fo-dot" aria-hidden="true"></span><span class="grow"><b>${title}</b><span class="fo-d">${desc}</span></span></button>`;
    return shell(r, "수업 만들기", `
      ${ccStepsHtml(2)}
      <div class="cc-sum" id="cc-sum">${ccSumHtml(r)}</div>
      <p class="muted" style="margin-bottom:12px">이제 <b>수업 내용</b>을 정해요. <b>회원을 지정해 바로 예약</b>하거나, <b>자리만 열어두고 신청</b>을 받을 수 있어요.</p>
      ${r === "t" && !auth.ok ? `<div class="banner warn">${icb("lock")}<span>새 수업을 만들 권한이 없어서 <b>이미 있는 내 수업</b>만 고를 수 있어요.</span></div>` : ""}
      <div class="sec-title" style="margin-top:4px">무슨 수업인가요?</div>
      <div class="card">
        <div class="field"><label for="qk-class-b">수업 종류</label>
          ${selHtml("qk-class", [...classes.map((x) => [x.id, `${esc(x.title)} · ${x.kind === "private" ? "개인 1:1" : `그룹 ${x.capacity}명`}`]), ...(auth.ok ? [["new", "＋ 새 수업 만들기"]] : [])], isNew ? "new" : U.classId, { label: "수업 종류", onChange: `ccClass('${r}','{v}')` })}
          ${auth.ok ? (isNew
            ? (classes.length ? `<button type="button" class="btn ghost sm" style="margin-top:8px" onclick="App.ccClass('${r}','${classes[0].id}')">기존 수업에서 고르기</button>` : "")
            : `<button type="button" class="btn ghost sm" id="qk-new" style="margin-top:8px" onclick="App.ccClass('${r}','new')">＋ 새 수업 만들기</button>`) : ""}
          ${r === "c" && ccChosenT(r) ? `<div class="hint"><b>${esc(ccChosenT(r).name)}</b> 선생님 수업만 보여요. 1단계에서 고른 선생님이에요.</div>` : ""}
          ${c ? `<div class="hint">${esc(tName(c.teacherId))} 선생님 · ${t12text(c.scheduleLabel)} · ${eligLabel(c)}</div>`
              : `<div class="hint">새 수업을 만들면서 첫 수업까지 한 번에 만들어요.</div>`}</div>
        ${isNew ? `
        <div class="field"><label for="nc-title">수업명</label><input type="text" id="nc-title" value="${(U.title || "").replaceAll('"', "&quot;")}" placeholder="예: 저녁 요가 클래스"></div>
        ${r === "t" ? `<div class="field"><label>담당 선생님</label><input type="text" value="${esc((me || {}).name || "선생님")} (본인)" disabled><div class="hint">선생님이 만든 수업은 본인 담당으로 만들어져요.</div></div>`
          : (() => { // v2.63: 담당 = 1단계에서 고른 기준 선생님. 2단계에 선택 UI를 두면 1단계에서 본 기준과 갈라진다.
              const ct = ccChosenT(r) || teacher(U.teacherId) || activeTeachers()[0] || { name: "선생님", subject: "" };
              return `<div class="field"><label>담당 선생님</label><input type="text" value="${esc(ct.name)}${ct.subject ? ` (${esc(ct.subject)})` : ""}" disabled>
                <div class="hint">1단계에서 고른 <b>${esc(ct.name)}</b> 선생님이 담당이 돼요. 바꾸려면 위 변경을 눌러 1단계에서 다시 골라 주세요.</div></div>`;
            })()}
        <div class="field"><label>종류</label><div class="seg" id="nc-kind">
          <button class="${U.kind === "group" ? "on" : ""}" data-v="group" onclick="App.ccSeg('${r}',this,'kind')">그룹 (다인)</button>
          <button class="${U.kind === "private" ? "on" : ""}" data-v="private" onclick="App.ccSeg('${r}',this,'kind')">개인 (1:1)</button></div></div>
        ${U.kind === "group" ? `<div class="field"><label for="nc-cap">정원</label><input type="number" id="nc-cap" value="${U.cap}" min="2" step="1" onchange="App.ccCap('${r}', this.value)"><div class="hint">2명 이상. 1명 수업은 개인 (1:1)로 만들어요.</div></div>` : ""}
        <div class="field"><label>일정 방식</label><div class="seg" id="nc-sched">
          <button class="${U.sched === "fixed" ? "on" : ""}" data-v="fixed" onclick="App.ccSeg('${r}',this,'sched')">매주 같은 시간</button>
          <button class="${U.sched === "arranged" ? "on" : ""}" data-v="arranged" onclick="App.ccSeg('${r}',this,'sched')">회원과 일정 맞춤</button></div>
          <div class="hint">매주 같은 시간을 고르면 <b>자리 열어두고 신청 받기</b>와 아래 <b>반복이 바로 켜져</b> 앞으로 ${ROLL_WEEKS}주치 수업이 한 번에 생겨요. 개인 수업은 보통 회원과 일정을 맞춰요.</div></div>` : ""}
      </div>
      <div class="sec-title">회원을 어떻게 채울까요?</div>
      <div class="card">
        <div class="fill-opts" role="radiogroup" aria-label="회원을 어떻게 채울까요?" id="cc-fill">
          ${fillOpt("assign", "회원 골라서 바로 예약", "회원을 골라 바로 예약해요. 예약하면 회원에게 바로 알림이 가요.")}
          ${fillOpt("open", "자리 열어두고 신청 받기", "자리만 열어둬요. 회원이 수업 예약에서 신청하면 자리가 채워져요.")}
        </div>
        <div class="divider"></div>
        ${U.fill === "assign" ? `
        <div class="field"><label>회원 <span class="badge b-gray say">${scopeLabel} · 센터 정책</span>${scoped ? ' <span class="badge b-rose">내 지정범위 적용</span>' : ""}</label>
          ${cpOutHtml(r)}
          ${pickerHtml("qk-member", Object.assign({ multi: true, byPass: true, brief: true, pool: quickMembers(r), limit: ccLimit, initial: ccPre ? [ccPre] : [] }, tMineOpts(r), qkPickScope(r, c)))}
          <div class="hint" id="qk-cap-hint">${qkHintHtml(lim)}</div>
          ${scoped ? `<div class="hint">센터가 설정한 내 지정 가능 회원 범위(${tScopeLabel(DB.me.teacher)}) 안의 회원만 보여요.</div>` : ""}</div>
        ${(isNew ? U.sched === "fixed" : c && c.schedule === "fixed") ? `<div class="hint">회원을 지정하면 <b>이 날 한 번만</b> 수업이 생겨요. 매주 계속 열려면 위에서 자리 열어두고 신청 받기를 골라 주세요.</div>` : ""}
        <button class="btn primary" onclick="App.ccSubmit('${r}')">${isNew ? "수업 만들고 바로 예약" : "바로 예약하기"}</button>` : `
        ${c && r === "t" && !auth.ok ? `<div class="field"><label>예약 가능 회원</label><div class="hint">${eligLabel(c)}<br>이 수업의 설정 그대로 자리를 열어요. 자격 변경은 개설 권한이 있어야 해요.</div></div>` : `
        <div class="field"><label>예약 가능 회원</label>${eligSegHtml("nc-elig", U.elig, `App.ccSeg('${r}',this,'elig')`)}
          ${c ? `<div class="hint">이 설정을 바꾸면 ${ttl(c.title)} 수업 전체에 적용돼요.</div>` : ""}</div>
        ${eligExtraHtml("nc", c, r, U.elig)}`}
        ${repOk ? "" : `<button class="btn primary" onclick="App.ccSubmit('${r}')">${isNew ? "수업 만들고 자리 열기" : "자리 열고 신청 받기"}</button>`}`}
      </div>
      ${U.fill === "assign"
        ? `<div class="banner">${icb("bell")}<span>예약하면 회원에게 바로 알림이 가요.</span></div>`
        : `<div class="banner">${icb("calCheck")}<span>자리를 열어두면 예약 가능 회원 조건에 맞는 회원이 수업 예약에서 신청할 수 있어요. 신청이 들어오면 좌석이 바로 채워지고, 정원이 차면 마감돼요.</span></div>`}
      ${repOk ? `
      <div class="sec-title">매주 같은 시간</div>
      <div class="card">
        <div class="toggle-row" style="padding-top:2px"><span><div class="tl">매주 같은 시간으로 계속 열기</div>
          <div class="td">${U.rep ? `켜져 있어요. 앞으로 <b>${ROLL_WEEKS}주치</b> 수업을 미리 만들어 두고, 한 주가 지나면 뒤에 한 주를 자동으로 더해요.` : `꺼져 있어요. <b>이 날 한 번만</b> 수업이 생겨요.`}</div></span>
          <button class="sw${U.rep ? " on" : ""}" onclick="App.ccRep('${r}')" aria-label="매주 같은 시간으로 계속 열기" aria-pressed="${!!U.rep}"></button></div>
        ${U.rep ? `
        <div class="divider"></div>
        <div class="field"><label>반복 요일</label>
          <div class="chips" id="rp-wdays">${[1, 2, 3, 4, 5, 6, 0].map((d) => `<button class="chip${wdays.includes(d) ? " on" : ""}" data-v="${d}" onclick="App.ccWday('${r}',${d})">${DOW[d]}</button>`).join("")}</div>
          <div class="hint">고른 요일마다 <b>${t12(U.time)}</b>에 수업이 만들어져요. 날짜를 바꾸면 그 날 요일이 기본으로 잡혀요.</div></div>
        <div class="field"><label>언제까지 반복할까요?</label><div class="seg" id="rp-endmode">
          <button class="${U.endMode === "until" ? "on" : ""}" data-v="until" onclick="App.ccSeg('${r}',this,'endMode')">중단할 때까지</button>
          <button class="${U.endMode === "date" ? "on" : ""}" data-v="date" onclick="App.ccSeg('${r}',this,'endMode')">종료일 지정</button></div>
          <div class="hint">중단할 때까지 반복하면 끝을 정하지 않고 계속 이어가요. 수업 탭에서 언제든 끌 수 있어요.</div></div>
        ${U.endMode === "date" ? `<div class="field"><label>종료일</label>${dpHtml("rp-end", { value: U.endDate, min: U.date, inputId: "rp-end", label: "종료일" })}<div class="hint">이 날짜까지만 수업을 만들어요.</div></div>` : ""}
        <div class="divider"></div>
        ${holiPickHtml(holiHit, U.holiSkip, `App.ccHoli('${r}',`)}
        <div class="banner">${icb("cal")}<span>미리 만들어 둔 수업은 <b>🔁 반복</b> 배지로 표시돼요. 공휴일·휴무는 그 수업만 쉬고, 시간을 바꿀 땐 이 수업만 바꿀지 앞으로 전부 바꿀지 고를 수 있어요.</span></div>` : ""}
      </div>
      <button class="btn primary" onclick="App.ccSubmit('${r}')">${isNew ? (U.rep ? `수업 만들고 ${ROLL_WEEKS}주치 자리 열기` : "수업 만들고 자리 열기") : (U.rep ? `${ROLL_WEEKS}주치 자리 열고 신청 받기` : "자리 열고 신청 받기")}</button>` : ""}`, { back: true });
  }
  // 새 수업 객체를 «만들기만» 한다 — DB.classes push는 회차·예약 검증까지 통과한 뒤(ccAssign/ccOpen)에.
  // 중간에 실패해도 유령 수업이 남지 않게 하려는 것.
  function ccBuildClass(role) {
    const U = ccUI;
    if (role === "t" && !classAuth(teacher(DB.me.teacher)).ok) { toast("새 수업을 만들 권한이 없어요. 센터 지정이 필요해요."); return null; }
    // v2.63: 센터가 만드는 새 수업의 담당 = 1단계에서 고른 기준 선생님(U.tSel). 2단계에 담당 선택 UI는 없다.
    const teacherId = role === "t" ? DB.me.teacher : (U.tSel || U.teacherId || DB.teachers[0].id);
    const kind = U.kind;
    // v2.58: 이름·정원은 조용히 기본값으로 바꾸지 않는다 — 입력을 요구한다
    if (!clean(U.title).trim()) { toast("수업명을 입력해 주세요."); return null; }
    const capN = Number(U.cap);
    if (kind === "group" && !(Number.isInteger(capN) && capN >= 2)) { toast("그룹 정원은 2명 이상 정수로 입력해 주세요. 1명이면 개인 (1:1)로 만들어 주세요."); return null; }
    const capacity = kind === "private" ? 1 : capN;
    // «회원 지정해서 바로 확정»으로 만드는 수업은 고른 회원이 곧 예약 자격 — 별도 자격 설정을 묻지 않는다
    const elig = U.fill === "assign" ? "list" : U.elig;
    const prodIds = U.fill === "assign" ? [] : [...document.querySelectorAll("#nc-prods .chip.on")].map((b) => b.dataset.v);
    // v2.61: «바로 확정» 선택은 «회원|멤버십» 키다 — 수업의 memberIds는 회원 id만 담는다.
    const memIds = U.fill === "assign" ? [...new Set(pkSelected("qk-member").map(pkMid))] : pkSelected("nc-mems");
    if (elig !== "pass" && !memIds.length) { toast(U.fill === "assign" ? "회원을 검색해 선택해 주세요." : "지정 회원을 1명 이상 선택해 주세요."); return null; }
    if (elig !== "list" && !prodIds.length && cProducts().length) { toast("사용 가능한 멤버십을 1개 이상 선택해 주세요."); return null; }
    // 재검증: 선생님은 «지정 가능 회원 범위» 안의 회원만 (UI 필터만으론 부족)
    if (role === "t" && elig !== "pass") {
      const bad = memIds.filter((mid) => !inTScope(DB.me.teacher, mid));
      if (bad.length) { toast(`내가 지정할 수 있는 범위 밖 회원이에요: ${bad.map(memberName).join(", ")}. 센터에 범위 확대를 요청해 주세요.`); return null; }
    }
    // v2.61: 수업의 센터 = «고른 멤버십의 센터». 선생님이 고르는 드롭다운은 없다.
    // 「자리 열어두고 신청 받기」처럼 멤버십을 아직 안 고른 경로는 내 활동 센터가 1곳이면 그곳으로,
    // 2곳 이상이면 «어느 센터 멤버십으로 열 수업인지»를 자격 멤버십(상품)의 센터가 정한다.
    const ctr = ccPickCenter(role, prodIds, memIds);
    if (!ctr.ok) { toast(ctr.msg); return null; }
    return { id: nid("c"), title: clean(U.title).trim(), teacherId, kind, capacity, centerId: ctr.centerId,
      schedule: U.sched, scheduleLabel: U.sched === "fixed" ? "매주 같은 시간" : "회원과 일정 맞춤", duration: DEFAULT_DURATION_MIN,
      eligibility: elig, eligibleProductIds: elig === "list" ? [] : prodIds, memberIds: elig === "pass" ? [] : memIds, status: "active" };
  }
  // 새 수업의 센터를 정한다 — 유일한 근거는 «고른 멤버십»(assign) 또는 «고른 자격 상품»(open)이다.
  function ccPickCenter(role, prodIds, memIds) {
    const U = ccUI;
    const mine = roleCenters(role);
    const uniq = (xs) => [...new Set(xs)];
    let cids = [];
    if (U.fill === "assign") {
      cids = uniq(pkSelected("qk-member").map(pkPid).filter(Boolean).map((pid) => passCenter(pass(pid))));
    } else {
      cids = uniq((prodIds || []).map((id) => (DB.products.find((p) => p.id === id) || {}).centerId).filter(Boolean));
    }
    if (cids.length > 1) {
      return { ok: false, msg: `한 수업은 한 센터에만 속해요. ${cids.map(centerNameOf).join(" · ")} 멤버십이 섞였어요. 같은 센터끼리 골라 주세요.` };
    }
    if (cids.length === 1) {
      if (!mine.includes(cids[0])) return { ok: false, msg: `${centerNameOf(cids[0])} 소속이 아니라 그 센터 수업은 만들 수 없어요.` };
      return { ok: true, centerId: cids[0] };
    }
    if (mine.length <= 1 || role === "c") return { ok: true, centerId: mine[0] || DB.center.id };
    // v2.99: 여러 센터 선생님이 «지정 회원»만 고른 경우 — 그 회원들이 다니는 센터로. 지금 보고 있는 센터로 짐작해 만들지 않는다(다른 센터에 생기던 문제).
    const at = mine.filter((cid) => (memIds || []).length && memIds.every((mid) => DB.passes.some((p) => p.memberId === mid && passCenter(p) === cid && passOpenSt(passState(p)))));
    if (at.length === 1) return { ok: true, centerId: at[0] };
    return { ok: false, msg: "어느 센터 수업인지 정할 수 없어요. 자격을 멤버십으로 고르면 그 멤버십의 센터 수업으로 만들어요." };
  }
  const ccPastAsk = () => modal(`<h3>지난 일시로는 만들 수 없어요</h3><p>수업은 앞으로의 일시로만 만들 수 있어요. ${ccRole() === "c"
    ? "보고가 빠진 지난 수업은 홈의 <span class=\"nb\">'보고 안 된 수업'에서</span> 확인하고, 이의나 자동 확인된 수업은 홈의 <span class=\"nb\">'수강 확인 기록'에서</span> 처리해 주세요."
    : "지난 수업 처리(보고 누락 등)는 센터 관리자에게 사유와 함께 요청해 주세요. 모든 예외 처리는 기록으로 남아요."}</p>
    <div class="btn-row"><button class="btn primary" onclick="App.closeModal()">확인</button></div>`);
  // v2.28: 첫 회차를 만든 뒤 «매주 반복» 규칙을 세우고 롤링 8주치를 바로 채운다.
  // 규칙은 첫 회차가 실제로 만들어진 뒤에만 생긴다 — 검증에 걸려 회차가 없는데 규칙만 남는 사고 방지.
  function ccMakeRecur(role, c, s) {
    const U = ccUI;
    if (!U || !U.rep || !ccRepOk(U, c) || !s || recurOf(s)) return null;
    const r = { id: nid("rc"), classId: c.id, weekdays: ccWdays(U).slice().sort((a, b) => a - b), time: s.time,
      startDate: s.date, endMode: U.endMode, endDate: U.endMode === "date" ? (U.endDate || null) : null,
      // v2.64: 사람이 «체크한» 공휴일만 건너뛴다. 첫 회차 날짜는 이미 만들어졌으니 제외한다.
      active: true, skips: (U.holiSkip || []).filter((d) => d !== s.date), createdAt: stampOf() };
    DB.recurs.push(r);
    s.recurId = r.id;
    return { r, made: recurGenerate(r).made + 1 }; // +1 = 방금 만든 첫 회차
  }
  const ccRecurMsg = (rc) => (rc ? ` ${recurLabel(rc.r)} 반복으로 수업 ${rc.made}개를 미리 만들었어요 (${recurEndLabel(rc.r)}).${(rc.r.skips || []).length ? ` 체크한 공휴일 ${rc.r.skips.length}일은 쉬기로 했어요.` : ""}` : "");
  // v2.59: 만든 회차가 다음 주면 «오늘 주간»에 착지해 새 회차가 안 보였다.
  // 착지 날짜를 넘겨 두고, 라우터의 상태 초기화가 끝난 뒤(각 화면 렌더 시작 지점) 소비한다.
  let ccLandDate = null;
  const takeLandDate = () => { const d = ccLandDate; ccLandDate = null; return d; };
  function ccDone(role, msg, landDate, landHash) {
    delete pickers["qk-member"]; delete pickers["nc-mems"];
    ccUI = null;
    ccLandDate = landDate || null;
    closeModal(true);
    toast(msg);
    // v2.74 (센터): 매주 같은 시간으로 만든 새 수업은 그 수업 상세(«앞으로 수업» 목록)로 — 몇 주치가 생겼는지 바로 보이게
    location.hash = landHash || (role === "c" ? "#/c/classes" : "#/t/schedule"); // v2.43: 예약 현황 세그(캘린더) — 새 회차를 바로 확인
  }
  // «회원 지정해서 바로 확정» — 통합 전 «바로 확정»과 동일 규칙: 자격은 회원별 검증, 전원 통과해야 확정(부분 확정 없음)
  function ccAssign(role, c, isNew) {
    const U = ccUI;
    // v2.61: 선택은 «회원|멤버십» 행이다 — 어느 권을 깎을지가 선택 시점에 이미 정해져 있다.
    const keys = pkSelected("qk-member"), d = U.date, t = U.time;
    if (!keys.length) { toast("회원을 검색해 선택해 주세요."); return; }
    const lim = qkLimitOf(c);
    if (new Set(keys.map(pkMid)).size > lim.max) { toast(lim.msg); return; }
    if (!d || !t) { toast("날짜와 시간을 입력해 주세요."); return; } // v2.58: 기본값으로 조용히 만들지 않는다
    if (new Date(`${d}T${t}:00+09:00`) <= NOW) { ccPastAsk(); return; }
    if (!ccRecurCheck(U, c, d)) return;
    // v2.58: 같은 수업·같은 일시 수업이 이미 있으면 또 만들지 않는다. 1:1은 거부, 여럿은 v3.09부터 물어보고 그 수업에 추가
    const dup = isNew ? null : slotSame(c, d, t);
    if (dup && isPrivateClass(c)) { toast("그 시간엔 이 1:1 수업이 이미 잡혀 있어요. 다른 시간으로 잡아 주세요."); return; }
    const r = seatCheck(role, c, keys, dup, d);
    if (r.errs.length) {
      modal(`<h3>예약할 수 없어요</h3><p>${dup ? "그 시간에 이 수업이 이미 있어서 그 수업에 추가해야 해요. " : ""}선택 인원 전원이 가능해야 예약돼요. 일부만 예약하지 않아요.</p>
        <p class="mt8">${r.errs.join("<br>")}</p>
        <div class="btn-row"><button class="btn primary" onclick="App.closeModal()">확인</button></div>`);
      return;
    }
    const finish = () => {
      if (isNew) DB.classes.push(c);
      const sl = dup || { id: nid("s"), classId: c.id, date: d, time: t, status: "scheduled", adhoc: true };
      if (!dup) DB.slots.push(sl);
      const who = seatPut(role, c, sl, r), rc = dup ? null : ccMakeRecur(role, c, sl);
      ccDone(role, `${who} ${dlabel(d)} ${t12(t)} ${dup ? "수업에 추가했어요." : "예약됨!"} 회원에게 알림을 보냈어요.${ccRecurMsg(rc)}`, d);
    };
    const ask = () => {
      const hits = dup ? [] : overlapSlots(c.teacherId, d, t, c.duration, []); // 이미 잡힌 시간에 추가하는 건 새 겹침이 아니다
      const mh = r.mids.flatMap((mid) => memberBusyAt(mid, d, t, c.duration, [])); // 회원 본인 겹침은 경고만(차단 아님)
      if (hits.length || mh.length) { overlapAsk(hits, finish, { mHits: mh }); return; }
      finish();
    };
    if (!dup) { ask(); return; }
    overlapPending = ask; overlapBack = null;
    modal(`<h3>이 시간에 같은 수업이 이미 있어요</h3><p><b>${ttl(c.title)}</b><br>${dlabel(d)} ${t12(t)} · 예약 ${seatCount(dup.id)}명 · 남은 자리 ${seatsToAdd(dup, c)}</p>
      <p class="mt8">새로 만들지 않고, 고른 회원 ${r.mids.length}명을 이 수업에 추가할까요?</p>
      <div class="btn-row"><button class="btn ghost" onclick="App.closeModal();App.ccBackWhen('${role}')">시간 바꾸기</button><button class="btn primary" onclick="App.overlapGo()">이 수업에 추가</button></div>`);
  }
  // v2.58: 반복 설정 검증 — 종료일이 첫 회차보다 앞이거나, 첫 회차 요일이 반복 요일에 없으면 규칙이 어긋난 채 생긴다
  function ccRecurCheck(U, c, d) {
    if (!U || !U.rep || !ccRepOk(U, c)) return true;
    if (U.endMode === "date" && (!U.endDate || U.endDate < d)) { toast("반복 종료일은 첫 수업 날짜 이후로 골라 주세요."); return false; }
    if (!ccWdays(U).includes(dowOf(d))) { toast(`첫 수업 요일(${DOW[dowOf(d)]})이 반복 요일에 없어요. 요일을 추가하거나 날짜를 바꿔 주세요.`); return false; }
    return true;
  }
  // «자리 열어두고 신청 받기» — 회차만 열고 좌석은 비워 둔다. 회원이 «수업 예약»에서 신청하면 채워진다.
  function ccOpen(role, c, isNew) {
    const U = ccUI;
    const d = U.date, t = U.time;
    if (!d || !t) { toast("날짜와 시간을 입력해 주세요."); return; } 
    if (new Date(`${d}T${t}:00+09:00`) <= NOW) { ccPastAsk(); return; }
    if (!ccRecurCheck(U, c, d)) return;
    const elig = U.elig;
    const prodIds = [...document.querySelectorAll("#nc-prods .chip.on")].map((b) => b.dataset.v);
    const memIds = pkSelected("nc-mems");
    // v2.58: 개설 권한 없는 선생님은 기존 수업에 «회차만» 연다 — 예약 자격·지정 회원은 바꾸지 않는다(수정 권한과 동일 규칙)
    const noAuth = !isNew && role === "t" && !classAuth(teacher(DB.me.teacher)).ok;
    if (!isNew && !noAuth) {
      if (elig !== "pass" && !memIds.length) { toast("지정 회원을 1명 이상 선택해 주세요."); return; }
      if (elig !== "list" && !prodIds.length && cProducts().length) { toast("사용 가능한 멤버십을 1개 이상 선택해 주세요."); return; }
      // 재검증: 신규 추가만 범위 검사 (기존 지정 회원은 소급 없이 유지 — updateClass와 같은 규칙)
      if (role === "t" && elig !== "pass") {
        const bad = memIds.filter((mid) => !inTScope(DB.me.teacher, mid) && !(c.memberIds || []).includes(mid));
        if (bad.length) { toast(`내가 지정할 수 있는 범위 밖 회원이에요: ${bad.map(memberName).join(", ")}. 센터에 범위 확대를 요청해 주세요.`); return; }
      }
      if (DB.slots.some((x) => x.classId === c.id && x.date === d && x.time === t && x.status !== "canceled")) {
        toast("같은 수업의 같은 일시에 이미 수업이 있어요."); return;
      }
    }
    const finish = () => {
      if (isNew) DB.classes.push(c);
      else if (!noAuth) { c.eligibility = elig; c.eligibleProductIds = elig === "list" ? [] : prodIds; c.memberIds = elig === "pass" ? [] : memIds; }
      const sl = { id: nid("s"), classId: c.id, date: d, time: t, status: "scheduled", adhoc: true };
      DB.slots.push(sl);
      const rc = ccMakeRecur(role, c, sl);
      tTell(slotTeacher(sl), "slot_new", `${sLine(sl)}${rc ? ` · ${recurLabel(rc.r)} · 수업 ${rc.made}개` : ""}`, { one: "센터가 내 수업 시간을 열었어요", many: (k) => `새로 열린 수업 ${k}개`, go: rc ? "#/t/schedule" : `#/t/slot/${sl.id}`, cid: classCenter(c) });
      ccDone(role, `${ttl(c.title)} ${dlabel(d)} ${t12(t)} 자리를 열었어요. 조건에 맞는 회원이 수업 예약에서 신청할 수 있어요.${ccRecurMsg(rc)}`, d, rc && role === "c" ? "#/c/class/" + c.id : null);
    };
    const hits = overlapSlots(c.teacherId, d, t, c.duration || DEFAULT_DURATION_MIN, []);
    if (hits.length) { overlapAsk(hits, finish); return; }
    finish();
  }
  // ═══════════════════════════════════════════════════════════════════════════════
  // [구역 18] 선생님 보고·정산 화면
  //   🧮순수: unitGroups. 실지급은 샐리 몫 — 여기선 «정산 대상 금액»까지만 말한다.
  // ═══════════════════════════════════════════════════════════════════════════════
  // v2.77 (선생님): «처리 필요» = 내가 누를 것만 — 보고할 수업 + 의견을 아직 안 보낸 이의(+ QR로만 확인받는 센터의 확인 기다림)
  const tQrOnly = () => DB.policy.methodQr && !DB.policy.methodApp;
  const tReportNeedN = () => tSlots().filter(slotNeedsReport).length + tDispOpen().filter((r) => !r.teacherNote).length
    + (tQrOnly() ? DB.reports.filter((r) => r.status === "pending" && rMine(r)).length : 0);
  const rptParts = ({ asked, deducted, noshow, held }) => [asked ? `확인 요청 ${asked}명` : "", deducted ? `출석 체크 차감 ${deducted}명` : "", held ? `횟수 모자람 ${held}명 (센터 할 일로 올라갔어요)` : "",
    noshow ? (DB.policy.noshowDeduct ? `결석(노쇼) ${noshow}명 (회원에게 알림 · 이의 없으면 자동 확인)` : `결석(노쇼) ${noshow}명 (차감 없이 종결)`) : ""].filter(Boolean).join(" · ");
  let rbUI = null;
  const rbSlots = () => tSlots().filter((s) => slotNeedsReport(s) && isPrivateClass(cls(s.classId))).sort((a, b) => slotAt(a) - slotAt(b));
  const rbSeats = () => rbSlots().flatMap((s) => DB.bookings.filter((b) => b.slotId === s.id && b.status === "booked").map((b) => ({ s, b })));
  function rbHtml() {
    const L = rbSeats(), no = (x) => rbUI.picks[x.b.id] === "noshow", off = L.filter(no), ok = L.filter((x) => !no(x));
    if (rbUI.step === 2) { const names = (xs) => xs.map((x) => `<span class="rb-n">${esc(seatLabel(x.b))}<span>${dlabel(x.s.date)} ${t12(x.s.time)}</span></span>`).join("");
      return `<h3>이대로 보고할까요?</h3>
        <div class="rb-g"><b>결석(노쇼) ${off.length}명</b>${off.length ? names(off) : `<p class="muted">없어요. 모두 참석으로 보고해요.</p>`}</div>
        <div class="rb-g"><b>참석 ${ok.length}명</b>${ok.length ? names(ok) : `<p class="muted">없어요.</p>`}</div>
        <p class="muted small mt8">${off.length ? `결석한 회원에게 바로 알림이 가요${DB.policy.noshowDeduct ? ` · ${DB.policy.disputeDays}일 안에 이의가 없으면 1회 빠져요` : " · 횟수는 안 빠져요"}. ` : ""}${DB.policy.signPrivate ? "참석한 회원은 수강 확인을 해야 1회 빠져요." : "참석한 회원은 바로 1회 빠져요."}</p>
        <div class="btn-row"><button class="btn ghost" onclick="App.rbStep(1)">다시 고르기</button><button class="btn primary" onclick="App.rbGo()">${L.length}명 보고하기</button></div>`; }
    return `<h3>1:1 수업 ${rbSlots().length}개 한 번에 보고</h3><p>안 온 회원만 결석으로 바꿔 주세요.</p>
      <div class="rb-list">${L.map((x) => `<div class="toggle-row fp-att"><span class="fp-row">${av("m", x.b.memberId, "m")}<span class="grow"><span class="tl">${esc(seatLabel(x.b))}</span><span class="rb-t rb-w">${dayWord(x.s.date)} ${t12(x.s.time)}</span><span class="rb-t">${ttl(clsTitle(x.s.classId))}${isMultiCenterTeacher() ? ` · ${esc(centerNameOf(slotCenter(x.s)))}` : ""}</span></span></span>
        <div class="seg seg-sm seg-att rb-seg" role="radiogroup" aria-label="${esc(memberName(x.b.memberId))} 출석"><button type="button" role="radio" aria-checked="${!no(x)}" class="${no(x) ? "" : "on"}" onclick="App.rbSet('${x.b.id}','attend')">참석</button><button type="button" role="radio" aria-checked="${no(x)}" class="${no(x) ? "on" : ""}" onclick="App.rbSet('${x.b.id}','noshow')">결석</button></div></div>`).join("")}</div>
      <div class="btn-row"><button class="btn ghost" onclick="App.closeModal()">취소</button><button class="btn primary" onclick="App.rbStep(2)">다음 · 이름 확인</button></div>`;
  }
  function vTReport() {
    // v2.29: 인박스의 «대기 중 / 처리됨» 문법을 이식 — 처리 필요 = 지금 내가 그 행에서 누를 수 있는
    // 액션이 있는 행. 나머지는 처리됨 안에서 «진행 중»(아직 상태 미확정)과 «기록»(완전 종결)으로 나눈다.
    const auto = DB.policy.autoConfirmHours;
    const qrOn = DB.policy.methodQr;
    const needSlots = tSlots().filter(slotNeedsReport).sort((x, y) => (y.date + y.time).localeCompare(x.date + x.time));
    // v2.77 (선생님): 앱 확인도 되는 센터면 «확인 기다림»은 회원 몫 — «진행 중»으로 내리고 QR 버튼은 거기 둔다
    const isNeed = (r) => (r.status === "pending" && tQrOnly()) || (r.status === "disputed" && !r.teacherNote);
    const mineR = DB.reports.filter(rMine); // v2.58: 다른 선생님 보고가 섞이지 않게(남의 수업 QR 발급 차단)
    const need = mineR.filter(isNeed);
    const rest = mineR.filter((r) => !isNeed(r));
    // v2.52: auto=자동확정 «완료»(rpBadge=종료) — 미확정이 아니라 기록이다. 진행 중은 결과가 아직 안 정해진 상태만.
    const INPROG = ["pending", "noshow_wait", "disputed"];
    const inprog = rest.filter((r) => INPROG.includes(r.status));
    const recs = rest.filter((r) => !INPROG.includes(r.status));
    const row = (r, action) => {
      const bd = rpBadge(r);
      return `<div class="tl-item"${isNeed(r) && r.status === "disputed" ? ' data-land="disp"' : ""}><span class="grow">${faceHead(av("m", rpMid(r), "m"), `<b>${esc(r.member)}</b> <span class="badge ${bd.badge}">${bd.label}</span>`,
        `${r.slotId ? slotDesc(slot(r.slotId)) : r.desc}`)}${tCtrLine(rpCenter(r))}${subHtml(bd)}${action || ""}</span></div>`;
    };
    const qrBtn = (r) => `<div class="btn-row"><button class="btn sm ghost" onclick="App.qrStart('${r.id}')">현장 QR 확인 (회원 폰 스캔)</button></div>`;
    // v2.77: 이의 줄 — 회원 말·내 의견 나란히 + «내 의견 보내기»(판단은 센터)
    const dispAct = (r) => `${dispVoicesHtml(r, "t")}<div class="btn-row"><button class="btn sm ${r.teacherNote ? "ghost" : "primary"}" onclick="App.tDispNoteAsk('${r.id}')">${r.teacherNote ? "의견 고쳐 보내기" : "내 의견 보내기"}</button></div>
      <div class="muted small mt4">센터가 두 말을 보고 정해요 · 그동안 이 수업 수업료는 잠시 빠져요</div>`;
    const actOf = (r) => (r.status === "disputed" ? dispAct(r) : r.status === "pending" && qrOn ? qrBtn(r) : "");
    const srow = (sl) => `<div class="tl-item" data-land="rep"><span class="grow">${faceHead(avSlot(sl), `<b>${attendeeNames(sl.id).join(", ") || "참석자"}</b> <span class="badge b-warn">보고 필요</span>`, slotDesc(sl))}${tCtrLine(slotCenter(sl))}
      <div class="row-sub">수업이 끝났어요 · 수업 끝 보고를 해야 회원 확인·정산으로 넘어가요</div>
      <div class="btn-row"><button class="btn sm primary" onclick="App.reportAsk('${sl.id}')">수업 끝 보고</button></div></span></div>`;
    // ══ v2.39: 보고 기록도 무한히 쌓인다 — 카테고리(처리 필요 / 진행 중 / 기록) 선택 + 검색·기간. ══
    const rTxt = (r) => `${esc(r.member)} ${r.slotId ? slotDesc(slot(r.slotId)) : (r.desc || "")} ${rpBadge(r).label} ${r.label || ""}`;
    const newest = (x, y) => (y.date || "").localeCompare(x.date || "");
    const needItems = needSlots.map((sl) => ({ txt: `${attendeeNames(sl.id).join(" ")} ${slotDesc(sl)}`, date: sl.date, html: srow(sl) }))
      .concat(need.map((r) => ({ txt: rTxt(r), date: rpDate(r) || "", html: row(r, actOf(r)) }))).sort(newest);
    const cats = [
      { k: "need", label: "처리 필요", items: needItems, empty: "지금 처리할 보고가 없어요." },
      { k: "prog", label: "진행 중", items: inprog.map((r) => ({ txt: rTxt(r), date: rpDate(r) || "", html: row(r, actOf(r)) })).sort(newest),
        empty: "진행 중인 보고가 없어요." },
      { k: "rec", label: "기록", rec: true, items: recs.map((r) => ({ txt: rTxt(r), date: rpDate(r) || "", html: row(r) })).sort(newest),
        empty: "아직 기록이 없어요." },
    ];
    // v2.53: 확인 안내는 센터의 확인수단 조합(둘 다/앱만/QR만)에 맞춰 말한다
    const methodLine = DB.policy.methodApp && DB.policy.methodQr
      ? "확인은 회원 본인 폰에서만 가능하고, 현장에선 일회용 QR로 바로 확인받을 수 있어요."
      : DB.policy.methodApp
        ? "확인은 회원 본인 폰(앱 원탭)에서만 가능해요. 센터 정책상 현장 QR 확인은 꺼져 있어요."
        : "센터 정책상 앱 원탭 확인 없이 <b>현장 일회용 QR</b>로만 확인을 받아요. 처리 필요 목록에서 QR을 띄워 회원 폰으로 스캔받아 주세요.";
    return shell("t", "수업 끝 보고 현황", `
      ${/* v2.76: 2단 4문장 안내 → 1문장(QR로만 받는 센터면 그 사실 한 줄) */ ""}
      <p class="muted" style="margin-bottom:12px">${DB.policy.methodApp ? "회원이 확인한 수업만 정산에 들어가요." : methodLine}</p>
      ${rbSlots().length > 1 ? `<button type="button" class="btn primary" style="margin-bottom:12px" onclick="App.rbOpen()">1:1 수업 ${rbSlots().length}개 한 번에 보고</button>` : ""}
      ${fltHtml("t-report", { cats, ph: "회원·수업명 검색", initial: () => (tRepCat && cats.some((c) => c.k === tRepCat && c.items.length)) ? tRepCat : (needItems.length ? "need" : inprog.length ? "prog" : "rec") })}`);
  }
  // ── v2.9: 회차별 단가 명세 (회원별·등록시기별 단가 차이를 화면에서 확인) ──
  // 단가 = 수업권 구매 시점 스냅샷(unitPrice=floor(실구매가÷총횟수)). 단가가 섞이면 그룹으로 구분 표시.
  // 🧮[순수] unitGroups — 정산 라인을 «회당 단가»별로 묶는다(명세 표시용)
  //   입력  sline[] · 출력  [[단가, 라인[]], ...] (단가 내림차순)
  //   불변식 같은 상품이라도 등록 시기·할인에 따라 단가가 다르다 — 묶음이 2개 이상이면 화면이 «단가 n종»을 말한다.
  function unitGroups(lines) {
    const g = new Map();
    lines.forEach((l) => { const a = g.get(l.unitPrice); a ? a.push(l) : g.set(l.unitPrice, [l]); });
    return [...g.entries()].sort((a, b) => b[0] - a[0]);
  }
  // 할인 여부는 라인의 pass 스냅샷(listPrice)로 판정 — 현재 상품가와 무관 (소급 금지 원칙)
  // v2.30: 할인 판정은 «라인의 스냅샷»으로 — 라이브 pass 조회는 pass 정정·환불 후 과거 라인 표시가 흔들린다.
  // (v2.9 원칙 «판정=라인의 pass 스냅샷 기준»의 완결형. 옛 라인만 pass 폴백.)
  function lineDisc(l) {
    if (l.listUnitPrice != null) return l.unitPrice < l.listUnitPrice;
    const p = l.passId ? pass(l.passId) : null;
    return !!(p && p.listPrice != null && l.unitPrice < Math.floor(p.listPrice / p.total));
  }
  // v2.77 (선생님): 명세 줄은 날짜순 + 모든 줄 «12/1 (화) 오전 11:00 수업명» — desc(표시용 옛 문자열)엔 시간이 빠진 줄이 있었다
  const lineWhenText = (l) => (l.lessonDate ? `${dlabel(l.lessonDate)}${l.lessonTime ? ` ${t12(l.lessonTime)}` : ""}${l.classTitle ? ` ${ttl(l.classTitle)}` : ""}` : esc(l.desc || ""));
  const lineByWhen = (a, b) => `${a.lessonDate || ""}${a.lessonTime || ""}`.localeCompare(`${b.lessonDate || ""}${b.lessonTime || ""}`);
  const lineRowHtml = (l) => `<div class="pd-row"><span class="grow"><b>${esc(l.member)}</b> <span class="muted small">${lineWhenText(l)}</span>
      <div class="muted small">${tCtrTxt(slineCenter(l))}${l.passName || "멤버십"}${lineDisc(l) ? ' · <span class="pd-disc">할인 구매</span>' : ""} · ${methodLabel(l.method)}${l.status === "held" ? " · 이의 확인 중" : ""}</div></span>
    <span class="pd-price">${won(l.unitPrice)}</span></div>`;
  function linesDetailHtml(elig, held) {
    if (!elig.length && !(held || []).length) return "";
    const groups = unitGroups(elig);
    return `<details class="pd"><summary>수업별 단가 명세 · ${elig.length}회${groups.length > 1 ? ` <span class="badge b-rose say">회당 금액이 ${groups.length}가지예요</span>` : ""}</summary>
      <div class="pd-note">회당 단가는 각 회원이 <b>구매한 시점의 가격</b>(실구매가÷총횟수) 기준이에요. 같은 상품이라도 등록 시기·할인에 따라 달라요.</div>
      ${groups.map(([u, ls]) => `<div class="pd-group"><div class="pd-ghead">회당 <b>${won(u)}</b> × ${ls.length}회 = <b>${won(u * ls.length)}</b></div>${ls.slice().sort(lineByWhen).map(lineRowHtml).join("")}</div>`).join("")}
      ${(held || []).length ? `<div class="pd-group"><div class="pd-ghead pd-held">이의 확인 중 ${held.length}건은 집계·전송에서 빠져요</div>${held.slice().sort(lineByWhen).map(lineRowHtml).join("")}</div>` : ""}
    </details>`;
  }
  // ══ v2.65 조정 라인 명세 ══
  // 🔴반드시 «원본 수업일 · 사유 · 변경 전후 금액»을 같이 보여준다. 숫자만 깎이면 100% 분쟁 난다.
  const adjSign = (n) => `${n > 0 ? "+" : ""}${won(n)}`;
  function adjustDetailHtml(adjs) {
    if (!(adjs || []).length) return "";
    const sum = adjs.reduce((a, l) => a + l.amount, 0);
    return `<details class="pd"><summary>정산 조정 명세 · ${adjs.length}건 <span class="badge ${sum < 0 ? "b-danger" : "b-green"}">${adjSign(sum)}</span></summary>
      <div class="pd-note">지난 달 정산이 <b>이미 샐리로 넘어간 뒤</b> 금액·귀속이 바뀐 건이에요. 지난 정산 내역은 그대로 두고, 차액만 이 달에 한 줄로 반영해요.</div>
      ${adjs.map((l) => `<div class="pd-row adj-row"><span class="grow"><b>${esc(l.member || "—")}</b>
        <span class="muted small">${esc(l.desc || l.classTitle || "")}</span>
        <div class="muted small">${tCtrTxt(slineCenter(l))}${esc(ADJ_REASON[l.reason] || l.reason)}${l.origYm ? ` · 원래 ${Number(l.origYm.slice(5))}월분` : ""}${
          l.origAmount != null ? ` · ${won(l.origAmount)} → ${won(l.origAmount + l.amount)}` : ""}${l.memo ? ` · ${esc(l.memo)}` : ""}</div></span>
        <span class="pd-price ${l.amount < 0 ? "adj-minus" : "adj-plus"}">${adjSign(l.amount)}</span></div>`).join("")}
    </details>`;
  }
  // v2.30: «내 정산»도 센터 정산과 같은 월 필터 — 예전엔 전 기간을 집계하면서 라벨만 «2026년 8월»이라
  // 데이터가 두 달 쌓이면 합계와 라벨이 어긋났다(틀린 합계가 가려진다). 월 이동 문법도 센터와 동일.
  let teUI = { sel: null };
  // v3.02: 늘 펼쳐져 있던 설명 — 제목 한 줄만 두고 누르면 편다
  const foldNote = (t, body) => `<details class="pd fold-note"><summary>${t}</summary><div class="fold-b muted small">${body}</div></details>`;
  function vTEarnings() {
    const sel = teUI.sel || (teUI.sel = DB.TODAY);
    const ym = sel.slice(0, 7);
    const [y, m] = ym.split("-").map(Number);
    const inYm = (d) => (d || "").slice(0, 7) === ym;
    const all = DB.slines.filter((l) => l.teacherId === DB.me.teacher && inYm(slineDate(l)));
    const lines = all.filter(isLesson);
    const adjs = all.filter((l) => isAdjust(l) && l.status !== "removed");
    const adjAmt = adjs.reduce((a, l) => a + l.amount, 0);
    const elig = lines.filter((l) => l.status === "eligible");
    const held = lines.filter((l) => l.status === "held");
    const auto = elig.filter((l) => l.auto).length;
    const amount = elig.reduce((a, l) => a + l.unitPrice, 0);
    const ns = noshowFinals(DB.me.teacher).filter((r) => inYm(rpDate(r)));
    const nsAmt = rewardOn() ? ns.reduce((a, r) => a + noshowAmt(r), 0) : 0;
    // v2.77 선생님: 여러 센터에서 일하면 합계 아래에 센터별 금액 — 어느 센터 수업료인지 대조할 수 있게
    const tMid = (DB.teachers.find((x) => x.id === DB.me.teacher) || {}).memberId;
    const myCtrs = [...new Set(DB.affils.filter((a) => a.memberId === tMid && a.role === "teacher" && a.status === "active").map((a) => a.centerId))];
    // v2.99: 센터별 금액을 더하면 위 합계와 같아야 한다 — 조정·결석 보상도 그 센터 몫으로, 그만둔 센터의 이번 달 수업료도 한 줄
    const sumAt = (cid) => elig.filter((l) => slineCenter(l) === cid).reduce((a, l) => a + l.unitPrice, 0) + adjs.filter((l) => slineCenter(l) === cid).reduce((a, l) => a + l.amount, 0)
      + (rewardOn() ? ns.filter((r) => rpCenter(r) === cid).reduce((a, r) => a + noshowAmt(r), 0) : 0);
    const ctrs = [...new Set([...myCtrs, ...elig.map(slineCenter), ...adjs.map(slineCenter)])];
    const byCtr = ctrs.length > 1 ? ctrs.map((cid) => [centerNameOf(cid), sumAt(cid)]) : [];
    const pushedN = elig.filter((l) => l.pushed).length; // v2.71: «보내면 뭐가 되는지»를 선생님 쪽에서도 보여준다
    return shell("t", "내 정산", `
      ${monthNav(sel, "te")}
      <div class="card"><div class="muted small">${y}년 ${m}월 · 수강 확인 완료분</div>
        <div class="big mt4">${won(amount + nsAmt + adjAmt)}</div>
        ${byCtr.length ? `<div class="ctr-sum mt4"><span class="muted">센터별 수업료</span>${byCtr.map(([n, a]) => `<span><span class="ctr-tag">${esc(n)}</span> ${won(a)}</span>`).join("")}</div>` : ""}
        <div class="muted small mt4">확인된 수업 ${elig.length}회 × 회당 단가 (멤버십 구매가 기준)${nsAmt ? ` + 결석(노쇼) 보상` : ""}${adjAmt ? ` · 조정 ${adjAmt > 0 ? "+" : ""}${won(adjAmt)}` : ""}</div>
        <div class="divider"></div>
        <div class="row" style="justify-content:space-between"><span class="muted">앱·QR 확인</span><b>${elig.length - auto}회</b></div>
        <div class="row mt8" style="justify-content:space-between"><span class="muted">자동 확인</span><b>${auto}회 ${auto ? '<span class="badge b-warn">자동 확인됨</span>' : ""}</b></div>
        ${rewardOn() && ns.length ? `<div class="row mt8" style="justify-content:space-between"><span class="muted">결석(노쇼) 보상 (센터 정책)</span><b>${ns.length}건 · ${won(nsAmt)}</b></div>` : ""}
        ${held.length ? `<div class="row mt8" style="justify-content:space-between"><span class="muted">이의 확인 중</span><b>${held.length}회</b></div>` : ""}
        ${pushedN ? `<div class="row mt8" style="justify-content:space-between"><span class="muted">급여 계산(샐리)으로 넘어간 수업</span><b class="val-keep">${pushedN}회${elig.length - pushedN ? ` <span class="muted small">· 아직 ${elig.length - pushedN}회 남음</span>` : ""}</b></div>` : ""}
        ${adjs.length ? `<div class="row mt8" style="justify-content:space-between"><span class="muted">지난 정산 조정</span><b>${adjs.length}건 · ${adjAmt > 0 ? "+" : ""}${won(adjAmt)}</b></div>` : ""}
        ${adjustDetailHtml(adjs)}
        ${auto || held.length ? foldNote([auto ? "자동 확인됨" : "", held.length ? "이의 확인 중" : ""].filter(Boolean).join("·") + "이 뭔가요?",
          `${auto ? `<p><b>자동 확인됨</b><br>회원이 직접 누르지 않아 자동으로 확인된 수업이에요. 금액엔 포함되지만 센터가 정산 전에 다시 볼 수 있어요.</p>` : ""}${held.length ? `<p><b>이의 확인 중</b><br>회원이 이의를 내서 센터가 판단할 때까지 집계·전송에서 빠진 수업이에요. 이의가 받아들여지지 않으면 다시 들어와요.</p>
          <button class="btn sm ghost mt8" onclick="App.heldHelp()">어떻게 되는지 자세히 보기</button>` : ""}`) : ""}
        ${linesDetailHtml(elig, held)}
        ${!lines.length && !ns.length ? `<div class="hint">${y}년 ${m}월에는 정산 내역이 없어요. 회원 수강 확인이 끝난 수업만 집계돼요.</div>
          <a class="btn ghost mt8" href="#/t/report">확인 기다리는 수업 보기</a>` : ""}
      </div>
      <div class="banner">${icb("info")}<span>여기는 <b>이번 달 수업료</b>(수업 횟수 × 회당 금액)까지만 보여요. 실제 급여(배분율·공제 반영)는 센터가 이 내역을 <b>급여 계산 프로그램 샐리</b>로 보내면 거기서 계산되고, 급여명세도 샐리에서 나와요.</span></div>`);
  }

  // ══ 센터 ══
  // 무이의 자동확정된 노쇼도 "무응답 자동확정" 계열로 비율 경고에 포함
  // ═══════════════════════════════════════════════════════════════════════════════
  // [구역 19] 화면 — 센터(vC*)
  //   PC 1440 기준. 상품·판매권·수업·확인·정산·정책·선생님.
  // ═══════════════════════════════════════════════════════════════════════════════
  const notMyCtr = (r) => { if (rpHere(r)) return false; closeModal(); toast("다른 센터 수업이에요. 그 센터에서 처리해요."); return true; };
  function autoStats(teacherId) {
    const lines = cSlines().filter((l) => l.teacherId === teacherId && l.status !== "removed" && isLesson(l));
    const ns = noshowFinals(teacherId).filter(rpHere);
    const auto = lines.filter((l) => l.auto).length + ns.filter((r) => r.autoFinal).length;
    const total = lines.length + ns.length;
    return { auto, total, rate: total ? Math.round((auto / total) * 100) : 0 };
  }
  // 오늘 수업: 선생님마다 한 줄, 가로가 시간. 막대를 누르면 그 수업
  function cBarsHtml() {
    const mine = DB.slots.filter((s) => slotCenter(s) === DB.center.id).sort((a, b) => slotAt(a) - slotAt(b));
    const on = dayList(mine.filter((s) => s.status !== "canceled"), DB.TODAY), tmr = mine.filter((s) => s.date === addDays(DB.TODAY, 1) && s.status !== "canceled"), next = on.find((s) => !isPast(s));
    // 오늘 갑자기 없어진 수업은 시작 시각이 지나기 전까지 빗금 막대로 남긴다(왜 비었는지 바로 알게)
    const off = mine.filter((s) => s.date === DB.TODAY && s.status === "canceled" && !isPast(s) && DB.bookings.some((b) => b.slotId === s.id));
    const all = [...on, ...off], h = (d) => { const [x, y] = kstTimeOf(d).split(":").map(Number); return x + y / 60; };
    const link = `<a class="n-tmr" href="#/c/classes">${tmr.length ? `내일 <b>${tmr.length}</b>` : "내일 없음"}<span>전체 시간표</span>${IC.go}</a>`, head = `<h2>오늘 수업 <em>${on.length}</em></h2>`;
    if (!all.length) return `${head}<div class="n-bars"><div class="n-none">${IC.cal}<span>오늘은 수업이 없어요</span></div>${link}</div>`;
    const st = (s) => (s.date < DB.TODAY ? 0 : h(slotAt(s))), en = (s) => { const e = h(slotEndAt(s)); return e <= st(s) ? 24 : e; };
    let h0 = Math.floor(Math.min(...all.map(st))), h1 = Math.max(Math.ceil(Math.max(...all.map(en))), h0 + 4); if (h1 > 24) { h1 = 24; h0 = Math.min(h0, 20); } // 늦은 밤 수업뿐이어도 네 칸은 보이게
    const hrs = Array.from({ length: h1 - h0 + 1 }, (_, i) => h0 + i), nw = h(NOW), ts = hmUniq(all.map(slotTeacher)), W = 100 / (h1 - h0);
    const wait = (s) => DB.reports.some((r) => r.slotId === s.id && r.status === "pending");
    const state = (s) => (s.status === "canceled" ? ["off", "취소", "ban"] : tchPendingOfSlot(s.id) ? ["rep", "답 기다림", "alert"] : slotNeedsReport(s) ? ["rep", "보고 안 됨", "clip"]
      : wait(s) ? [inClass(s) ? "live" : "past", "확인 기다림", "clock"] : inClass(s) ? ["live", "수업 중"] : isOver(s) ? ["past", "끝남"] : s === next ? ["nx", "다음"] : ["", ""]);
    const who = (s) => (s.status === "canceled" ? esc(hmUniq(DB.bookings.filter((b) => b.slotId === s.id).map((b) => memberName(b.memberId))).slice(0, 2).join(", ")) : hmWho(s));
    const nm = (s) => (s.status === "canceled" ? "취소" : !isPrivateCls(cls(s.classId)) ? hmWhat(s) : hmWho(s).length > (h1 - h0 > 9 ? 4 : 7) ? "" : hmWho(s));
    // 같은 선생님 수업이 겹치면 칸을 위아래로 나눠 둘 다 누를 수 있게
    const lanes = ts.map((t) => { const l = all.filter((s) => slotTeacher(s) === t).sort((a, b) => st(a) - st(b)), ends = [];
      const at = l.map((s) => { let k = ends.findIndex((e) => e <= st(s) + 1e-6); if (k < 0) k = ends.length; ends[k] = en(s); return k; }); return { t, l, at, rows: ends.length }; });
    const line = ({ t, l, at, rows }) => { const rs = rows > 1 ? ` style="--lr:${rows}"` : "";
      return `<div class="n-ln"${rs}>${l.map((s, i) => { const [c, lab, ic] = state(s), tag = s.status === "canceled" ? "span" : "button";
        return `<${tag}${tag === "button" ? ` type="button" onclick="location.hash='#/c/slot/${s.id}'"` : ` role="img"`} class="n-bar ${c}" style="left:${(st(s) - h0) * W}%;width:calc(${(en(s) - st(s)) * W}% - 2px)${rows > 1 ? `;--lk:${at[i]}` : ""}" aria-label="${t12(s.time)} ${who(s)} ${esc(tName(t))} 선생님${lab ? ` ${lab}` : ""}">${hmSeat(s, 1)}<span class="bn">${nm(s)}</span>${ic ? `<span class="st">${IC[ic]}</span>` : ""}</${tag}>`; }).join("")}</div>`; };
    const nl = next ? `<button type="button" class="n-nl" onclick="location.hash='#/c/slot/${next.id}'">${hmSeat(next)}<span class="n-tn"><b>${t12(next.time)} ${hmWho(next)}</b><small>${inMin(next) || "다음 수업"}</small></span><span class="n-cv">${IC.go}</span></button>` : "";
    return `${head}<div class="n-bars"><div class="n-bw"><div class="n-bt"><small>${h0 < 12 ? "오전" : "오후"}</small>${lanes.map(({ t, rows }) => `<span${rows > 1 ? ` style="--lr:${rows}"` : ""}>${hmT(t)}<b>${esc(tName(t))}</b></span>`).join("")}</div><div class="n-bs"><div class="n-bi" style="--h:${h1 - h0}"><div class="n-ax">${hrs.map((x, i) => `<i style="left:${i * W}%">${i && x === 12 ? "<small>오후</small>" : ""}${x % 12 || 12}</i>`).join("")}</div>
      <div class="n-gr">${hrs.map((_, i) => `<i style="left:${i * W}%"></i>`).join("")}</div>${lanes.map(line).join("")}${nw > h0 && nw < h1 ? `<div class="n-nw" style="left:${(nw - h0) * W}%"></div>` : ""}</div></div></div>${nl}${link}</div>`;
  }
  // 시간표가 옆으로 넘칠 때 지금 시각 한 칸 앞부터 보인다
  function hmFit() { const b = $app.querySelector(".n-bs"), n = b && b.querySelector(".n-nw"); if (!n) return;
    const i = b.firstElementChild, q = i.offsetWidth / +i.style.getPropertyValue("--h"); b.scrollLeft = Math.max(0, Math.floor((n.offsetLeft - q * 1.2) / q) * q + 4); }
  // 처음 연 센터 — 셋 중 하나라도 없으면 순서를 알려 주고, 셋 다 끝나면 저절로 사라진다
  const cSetup = () => { const at = DB.affils.filter((a) => a.centerId === DB.center.id && a.role === "teacher");
    return { t: at.some((a) => ["active", "left"].includes(a.status)), inv: at.some((a) => a.status === "invited"), on: at.some((a) => a.status === "active"), c: DB.classes.some((c) => classCenter(c) === DB.center.id) }; };
  function cStepsHtml(s) {
    const step = (n, done, t, sub, go, wait) => { const inner = `<span class="st-n${done ? " ok" : ""}" aria-hidden="true">${done ? IC.check : n}</span><span class="tr-t">${t}<span class="tr-sub">${sub}</span></span>${done ? `<span class="badge b-green">끝</span>` : wait ? `<span class="badge b-gray">${wait}</span>` : ""}`;
      return go ? `<a class="todo-row" href="${go}">${inner}<span class="chev" aria-hidden="true">›</span></a>` : `<div class="todo-row st-lock">${inner}</div>`; };
    return `<div class="sec-title">수업을 열려면 2가지만 하면 돼요</div>
      <div class="card flat todo-card st-card">${step(1, s.t, "선생님 초대", s.t ? "선생님이 있어요" : s.inv ? "초대를 보냈어요. 선생님이 앱에서 수락하면 끝나요" : "휴대폰 번호로 보내요", "#/c/teachers", s.inv && !s.t ? "수락 기다림" : "")}
        ${step(2, s.c, "첫 수업 만들기", s.c ? "수업이 있어요" : s.on ? "요일과 시간을 정해요" : "선생님이 초대를 수락하면 열려요", s.c ? "#/c/classes/manage" : s.on ? "#/c/create" : "")}</div>
      <a class="pend-link st-pol" href="#/c/policy">운영 정책은 기본값으로 시작 · <b>바꾸기 ›</b></a>`;
  }
  function vCHome() {
    const s = cSetup(), fresh = !(s.t && s.c), run = s.c, L = hmList("c"), evs = L.need.filter((o) => o.ev), ts = L.need.filter((o) => !o.ev); // run = 수업이 하나라도 있는 센터
    const tile = (o) => `<button type="button" class="n-tile${o.bad ? " bad" : ""}" data-k="${o.key}" onclick="${o.act}"><span class="n-num">${o.n}${o.u === "건" ? "" : `<small>${o.u}</small>`}</span><span class="n-tb">${o.t}${o.sub ? ` <u>${o.sub}</u>` : ""}</span>${hmIco(o)}</button>`;
    // 수업에 연결 안 된 상품. [SERVER] 실서비스에선 «종목에 PT 포함 · 기간내 N회» 상품 중 classes.eligibleProductIds 에 없는 것을 센다.
    const link = unlinkedProducts().map((p) => hmEv({ key: `unlinked_${p.id}`, ic: "link", f: [], bad: true, t: "수업이 없는 상품", sub: `${esc(p.name)}<br>산 회원이 예약할 수 없어요.`, acts: [["수업 고르기", `App.prodLinkAsk('${p.id}')`]] })).join("");
    const rec = `<a class="n-cta" href="#/c/teachers">${IC.users}<span>선생님</span></a><button type="button" class="n-cta" onclick="App.cConfGo('rec')">${IC.clip}<span>확인 기록</span></button>`;
    return shell("c", DB.center.name, `<div class="hm n-c">${run ? `<button type="button" class="n-find" onclick="App.memberFind()">${IC.search}<span>회원 찾기</span></button>` : ""}
      ${fresh ? cStepsHtml(s) : ""}
      ${evs.length || link ? `<div class="n-evs">${evs.map(hmEv).join("")}${link}</div>` : ""}
      ${ts.length ? `<div class="n-tiles k${ts.length}${ts.length % 2 ? " odd" : ""}">${ts.map(tile).join("")}</div>` : ""}
      ${run ? cBarsHtml() : ""}
      <div class="n-ctas c">${run ? `<a class="n-cta" href="#/c/create">${IC.plus}<span>수업 만들기</span></a>` : ""}${rec}</div>${hmWait(L.wait)}</div>
      ${DB.center.demoNew ? `<div class="demo-box"><span class="demo-cap">시연용이에요. 처음 연 센터의 홈이에요</span><button type="button" class="btn sm demo" onclick="App.demoNewCenter()">원래 센터로 돌아가기</button></div>` : ""}`, { right: bellHtml("c") });
  }
  // ══ v3.01 회원 찾기(#/c/find) — 이름·전화번호로 찾아 회원 한 명 = 한 칸. 누르면 그 예약·그 멤버십으로 바로 ══
  let cfUI = { q: "", open: {} };
  const CF_MAX = 20;
  function cfHits() {
    const q = cfUI.q.trim(), d = q.replace(/[\s-]/g, ""), num = /^\d{2,}$/.test(d);
    if (!q || (/^\d+$/.test(d) && !num)) return [];
    const set = centerMemberSet(DB.center.id), dg = (m) => String(m.phone || "").replace(/\D/g, "");
    const rank = (m) => (num ? (dg(m).endsWith(d) ? 0 : 1) : m.name === q ? 0 : m.name.startsWith(q) ? 1 : 2); // 번호는 끝자리가 맞는 사람부터
    return DB.members.filter((m) => !m.staff && set.has(m.id) && (num ? dg(m).includes(d) : m.name.includes(q)))
      .sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name, "ko"));
  }
  function cfCard(m) {
    const ps = passesOf(m.id).filter((p) => passCenter(p) === DB.center.id), on = ps.filter((p) => asgOpenState(p) && !p.terminatedAt), end = ps.filter((p) => !on.includes(p));
    const nb = DB.bookings.filter((b) => b.memberId === m.id && b.status === "booked").map((b) => slot(b.slotId)).filter((s) => s && s.status !== "canceled" && !isPast(s) && slotCenter(s) === DB.center.id).sort((a, b) => slotAt(a) - slotAt(b));
    const tel = String(m.phone || "").replace(/[^0-9+]/g, ""), open = !!cfUI.open[m.id];
    const pr = (p) => `<a class="todo-row" href="#/c/pass/${p.id}"><span class="ic">${IC.ticket}</span><span class="tr-t">${esc(p.name)}<span class="tr-sub">${seg([passNoLimit(p) ? "횟수 제한 없음" : `남은 ${p.remaining}회`, isLessonPass(p) ? (assigneeOf(p) ? `담당 ${esc(tName(assigneeOf(p)))} 선생님` : "담당 없음") : "", passState(p) === "active" ? "" : passState(p) === "frozen" ? "일시정지" : passState(p) === "expired" ? "기간 끝남" : "횟수 다 씀"])}</span></span><span class="chev" aria-hidden="true">›</span></a>`;
    return `<div class="card flat todo-card cf-card"><div class="todo-row cf-h">${av("m", m.id, "m")}<span class="tr-t">${esc(m.name)}<span class="tr-sub">전화 ${phTail(m)}</span></span>${tel ? `<a class="btn sm ghost" href="tel:${tel}">${ici("phone")}전화</a>` : ""}</div>
      ${nb.length ? `<a class="todo-row" href="#/c/slot/${nb[0].id}"><span class="ic">${IC.cal}</span><span class="tr-t">다음 예약 ${dayWord(nb[0].date)} ${t12(nb[0].time)}<span class="tr-sub">${seg([ttl(clsTitle(nb[0].classId)), `${slotTeacherName(nb[0])} 선생님`, nb.length > 1 ? `외 ${nb.length - 1}건` : ""])}</span></span><span class="chev" aria-hidden="true">›</span></a>` : ""}
      ${on.map(pr).join("")}
      ${!on.length ? `<div class="todo-row cf-none"><span class="ic">${IC.ticket}</span><span class="tr-t">쓰는 멤버십이 없어요</span></div>` : ""}
      ${end.length ? `<button type="button" class="todo-row cf-end" aria-expanded="${open}" onclick="App.cfEnd('${m.id}')"><span class="ic">${IC.receipt}</span><span class="tr-t">끝난 멤버십 ${end.length}개</span><span class="chev dn${open ? " up" : ""}" aria-hidden="true">›</span></button>${open ? end.map(pr).join("") : ""}` : ""}</div>`;
  }
  function cfOutHtml() {
    const q = cfUI.q.trim(), l = cfHits();
    if (!q) return `<p class="muted cf-hint">이름이나 전화번호 뒤 4자리를 넣어 주세요.</p>`;
    if (!l.length) return `<p class="muted cf-hint">${/^\d$/.test(q) ? "전화번호는 두 자리부터 찾아요." : "찾는 회원이 없어요. 이름이나 번호를 다시 확인해 주세요."}</p>`;
    return `<p class="muted cf-hint" role="status">${l.length.toLocaleString("ko-KR")}명${l.length > CF_MAX ? ` 중 ${CF_MAX}명만 보여요. ${/^[\d\s-]+$/.test(q) ? "번호를 더 넣어 주세요." : "이름을 더 넣거나 번호 뒤 4자리로 찾아 주세요."}` : ""}</p>${l.slice(0, CF_MAX).map(cfCard).join("")}`;
  }
  function vCFind() {
    return shell("c", "회원 찾기", `<label class="mh-q cf-q"><span class="mh-q-ic">${IC.search}</span><input class="mh-q-in" id="cf-in" type="text" inputmode="search" enterkeyhint="search" autocomplete="off" placeholder="이름 또는 전화번호" aria-label="회원 이름 또는 전화번호" value="${esc(cfUI.q)}" oninput="App.cfQ(this.value)"><button type="button" class="mh-q-x" id="cf-x"${cfUI.q ? "" : " hidden"} aria-label="찾는 말 지우기" onclick="App.cfClear()">×</button></label>
      <div id="cf-out">${cfOutHtml()}</div>`, { back: true, backTo: "#/c/home" });
  }
  // v2.67: 상품도 «우리 센터 것»만 다룬다(센터 미기재 옛 상품은 운영 센터로 본다).
  const prodCenter = (p) => (p && p.centerId) || DB.center.id;
  const cProducts = () => DB.products.filter((p) => prodCenter(p) === DB.center.id);
  // v2.71 → v2.72: 상품↔수업 연결은 class.eligibleProductIds 한 곳이 진실(새 저장소 없음)인 건 그대로.
  // 바뀐 것: 연결은 «레슨 메뉴»(수업 만들기 · 센터 홈의 «들을 수 있는 수업 고르기»)에서 기존 상품을 골라 한다. 연결 없는 상품도 팔린다(실서비스 상품 설정·구매 화면 무변경) —
  // 대신 센터 홈에 «수업에 연결 안 된 PT 상품 N개» 경고, 회원 카드엔 «수업 연결 대기». ⛔상품 폼에 «필수» 체크를 되살리지 마라.
  // 실서비스에서는 «상품 1개 = 기간 줄 여러 개»라 상품 단위로 고르면 그 상품의 기간 줄 전부가 연결된다(줄 단위로 빼는 것은 지원하지 않는다).
  const prodClasses = (p) => DB.classes.filter((c) => c.status !== "closed" && classCenter(c) === prodCenter(p) && (c.eligibleProductIds || []).includes(p.id));
  const prodUnlinked = (p) => prodClasses(p).length === 0;
  const unlinkedProducts = () => cProducts().filter(prodUnlinked);
  // v2.72: 결제방식·이용 인원 라벨 (실서비스 상품 설정 «결제방식 선택»·«그룹멤버십/1인멤버십» 대응 — 실서비스의 «그룹멤버십»은 여기서 «공유 멤버십»이라 부른다)
  const isSubBilling = (p) => !!p && (p.billing === "sub" || p.billing === "contract");
  const billingLabel = (p) => ({ sub: "구독결제 · 매달 갱신", contract: "약정구독 · 매달 갱신" }[(p || {}).billing] || "일반결제");
  const prodClassOpts = (p) => DB.classes.filter((c) => c.status !== "closed" && classCenter(c) === prodCenter(p));
  // ══════════ v2.65 대강 지정 패널 — 센터 회차 상세 ══════════
  // 🔴권한: 센터 관리자만. 선생님 본인이 임의로 남에게 넘기면 그대로 급여가 옮겨간다 — 반드시 센터 승인 경로로.
  function subPanelHtml(s) {
    const c = cls(s.classId);
    if (!c) return "";
    const pend = tchPendingOfSlot(s.id);
    const cur = slotTeacher(s);
    const own = c.teacherId;
    const past = isPast(s) || s.status === "canceled";
    const ls = DB.slines.filter((l) => l.slotId === s.id && isLesson(l) && l.status !== "removed");
    const pushedN = ls.filter((l) => l.pushed).length;
    return `<div class="sec-title">담당 · 대강</div>
      <div class="card">
        <div class="row" style="justify-content:space-between"><span class="muted">수업 담당</span>${faceIn(own)}</div>
        <div class="row mt8" style="justify-content:space-between"><span class="muted">이 수업 진행</span>${faceIn(cur, isSub(s) ? ` <span class="badge b-rose">대강</span>` : s.pinnedBy === "teacher_change" ? ` <span class="badge b-gray">당시 담당</span>` : "")}</div>
        ${isSub(s) ? `<div class="hint">사유: ${esc(SUB_REASON[s.subReason] || s.subReason)}${s.subMemo ? ` (${esc(s.subMemo)})` : ""} · ${s.subAt || ""}<br><b>이 수업 수업료는 ${esc((teacher(cur) || {}).name || "")} 선생님에게 정산돼요.</b></div>` : ""}
        ${pend ? `<div class="banner warn">${icb("clock")}<span><b>대강 동의 대기 중</b><br>${esc(memberName(pend.memberId))} 회원이 좋다고 해야 ${esc((teacher(pend.teacherId) || {}).name || "")} 선생님으로 확정돼요.<br>
          개인수업(1:1)은 회원 동의가 필요해요. 수업 시작 전까지 답이 없으면 이 수업은 자동 취소돼요.</span></div>` : ""}
        ${past ? `<div class="hint">${s.status === "canceled" ? "취소된 수업이에요." : inClass(s) ? "이미 시작한 수업이에요." : "이미 지난 수업이에요."} ${pushedN ? `정산 ${pushedN}건이 급여 계산(샐리)으로 넘어갔어요. 지금 대강을 지정하면 원본은 그대로 두고 조정 두 줄(전임 −, 대강 +)로 반영돼요.` : "지금 대강을 지정하면 아직 안 보낸 정산 내역의 귀속이 바뀌어요."}</div>` : ""}
        <div class="btn-row">
          ${isSub(s) ? `<button class="btn ghost" onclick="App.subClearAsk('${s.id}')">대강 해제 (원복)</button>` : ""}
          ${pend ? `<button class="btn ghost" onclick="App.subCancelAsk('${pend.id}')">동의 요청 철회</button>`
            : `<button class="btn ghost" onclick="App.subAsk('${s.id}')">${isSub(s) ? "다른 선생님으로 대강 변경" : "이 수업 대강 지정"}</button>`}
        </div>
        ${!past && bsSlots(cur).length > 1 ? `<div class="btn-row mt8"><button type="button" class="btn ghost" onclick="App.bsOpen('${cur}')">오늘·내일 수업 ${bsSlots(cur).length}개 한꺼번에 맡기기</button></div>` : ""}
        <div class="hint mt12">대강은 이 수업 한 번만 바뀌어요. 이 수업 전체를 넘기려면 수업 관리에서 담당 선생님을 변경해 주세요.</div>
      </div>`;
  }

  // ── v3.00 한꺼번에 맡기기 ── 우리 센터의 오늘·내일 수업 중 아직 시작하지 않은 것
  let bsUI = null;
  const bsSlots = (tid) => DB.slots.filter((s) => s.status === "scheduled" && !isPast(s) && slotTeacher(s) === tid && slotCenter(s) === DB.center.id && [DB.TODAY, addDays(DB.TODAY, 1)].includes(s.date))
    .sort((a, b) => slotAt(a) - slotAt(b));
  const bsWho = (s) => { const c = cls(s.classId), b = seatBk(s.id); return isPrivateCls(c) ? b.map((x) => `${esc(memberName(x.memberId))}님`).join(", ") || "예약 없음" : `그룹 · 예약 ${b.length}명`; };
  const dayWord = (d) => (d === DB.TODAY ? "오늘" : d === addDays(DB.TODAY, 1) ? "내일" : dlabel(d));
  function bsHtml() {
    const U = bsUI, all = bsSlots(U.tid), on = all.filter((s) => U.on.has(s.id)), cur = teacher(U.tid) || {};
    const hit = (tid, s) => overlapSlots(tid, s.date, s.time, (cls(s.classId) || {}).duration, on.map((x) => x.id)).length > 0;
    const cands = activeTeachers().filter((t) => t.id !== U.tid).map((t) => ({ t, same: !!cur.subject && t.subject === cur.subject, busy: on.filter((s) => hit(t.id, s)) }))
      .sort((a, b) => (a.busy.length - b.busy.length) || (b.same - a.same) || a.t.name.localeCompare(b.t.name, "ko"));
    const pick = cands.find((x) => x.t.id === U.pick) || cands[0], priv = on.filter((s) => isPrivateCls(cls(s.classId)) && seatBk(s.id).length).length;
    const top = U.more ? cands : cands.slice(0, 5); if (pick && !top.includes(pick)) top.push(pick);
    return `<h3>${esc(cur.name || "")} 선생님 수업 맡기기</h3>
      <div class="bs-list">${all.map((s) => { const wait = tchPendingOfSlot(s.id), x = U.on.has(s.id);
        return `<button type="button" class="bs-row${x ? " on" : ""}" role="checkbox" aria-checked="${x}"${wait ? " disabled" : ""} onclick="App.bsTog('${s.id}')"><span class="bs-ck" aria-hidden="true">${x ? "✓" : ""}</span>
          <span class="grow"><b>${dayWord(s.date)} ${t12(s.time)}</b> ${ttl(clsTitle(s.classId))}<span class="bs-s">${wait ? "이미 회원 답을 기다리는 중이에요" : bsWho(s)}</span></span></button>`; }).join("")}</div>
      ${cands.length ? `<div class="field mt12"><label>누구에게 맡길까요?</label><div class="chips" role="radiogroup" aria-label="맡을 선생님">${top.map((x) => `<button type="button" class="chip fp-chip${x === pick ? " on" : ""}" role="radio" aria-checked="${x === pick}" onclick="App.bsPick('${x.t.id}')">${av("t", x.t.id, "s")}<span>${esc(x.t.name)}${x.busy.length ? " · 겹침" : ""}</span></button>`).join("")}${cands.length > top.length ? `<button type="button" class="chip" onclick="App.bsMore()">선생님 ${cands.length - top.length}명 더 보기</button>` : ""}</div>
        <div class="hint">${!on.length ? "맡길 수업을 먼저 골라 주세요." : pick.busy.length ? `<b>${esc(pick.t.name)} 선생님은 ${pick.busy.map((s) => `${dayWord(s.date)} ${t12(s.time)}`).join(", ")}에 다른 수업이 있어요.</b> 그 수업만 빼고 다른 분에게 맡길 수 있어요.` : `${esc(pick.t.name)} 선생님은 고른 시간이 모두 비어 있어요.`}</div></div>
      <div class="field"><label>이유</label><div class="chips" role="radiogroup" aria-label="이유">${["sick", "personal", "training", "other"].map((k) => `<button type="button" class="chip${U.reason === k ? " on" : ""}" role="radio" aria-checked="${U.reason === k}" onclick="App.bsReason('${k}')">${SUB_REASON[k]}</button>`).join("")}</div></div>` : `<p class="muted">맡길 수 있는 선생님이 없어요. 설정의 선생님 관리에서 초대해 주세요.</p>`}
      <p class="muted small">${priv ? `1:1 ${priv}개는 회원이 좋다고 해야 정해져요. 수업 전까지 답이 없으면 취소돼요(횟수 그대로). ` : ""}그룹 수업은 바로 바뀌고 회원에게 알려요. 수업료는 맡은 선생님에게 정산돼요.</p>
      <div class="btn-row"><button class="btn ghost" onclick="App.closeModal()">취소</button>
      <button class="btn primary"${on.length && pick ? "" : " disabled"} onclick="App.bsGo('${pick ? pick.t.id : ""}')">${on.length}개 맡기기</button></div>`;
  }
  // 열린 시트의 본문만 바꾼다 — 높이가 바뀐 만큼 transform 으로 되돌려 놓고 스프링으로 0까지(위 끝이 튀지 않게)
  function sheetSwap(html) {
    const mb = document.querySelector(".modal-body"); if (!mb) return;
    const ctl = sheetCtl, sh = ctl && ctl.sheet, t0 = sh ? sh.getBoundingClientRect().top : 0;
    mb.innerHTML = html;
    if (!sh || REDUCE.matches || ctl.anim) return;
    const d = t0 - sh.getBoundingClientRect().top;
    if (Math.abs(d) < 1) return;
    ctl.set(ctl.y + d);
    ctl.anim = spring({ from: ctl.y, to: 0, damping: 1, response: 0.3, onUpdate: ctl.set, onDone: () => (ctl.anim = null) });
  }

  // ══════════ v2.65 담당 교체 패널 — 수업 관리 ══════════
  function tchPanelHtml(c, role) {
    if (role !== "c") return ""; // 권한: 센터만 (대강과 같은 규칙 — 급여가 옮겨가는 작업이다)
    const hist = c.teacherHistory || [];
    const pend = tchPendingOfClass(c.id);
    return `<div class="sec-title">담당 선생님</div>
      <div class="card">
        <div class="row" style="justify-content:space-between"><span class="muted">현재 담당</span>${faceIn(c.teacherId)}</div>
        ${pend.length ? `<div class="banner warn">${icb("clock")}<span><b>담당 변경 동의 대기 ${pend.length}건</b><br>개인수업(1:1) 회원이 좋다고 해야 그 회원 예약이 새 담당에게 넘어가요. 적용일까지 답이 없으면 그 회원의 예약은 취소돼요.</span></div>` : ""}
        ${hist.length ? `<div class="hint">${hist.slice().reverse().map((h) => `${h.fromDate}부터 ${esc((teacher(h.from) || {}).name || "")} → <b>${esc((teacher(h.to) || {}).name || "")}</b> (${esc(TCH_REASON[h.reason] || h.reason)}${h.memo ? ` · ${esc(h.memo)}` : ""})`).join("<br>")}</div>` : ""}
        <button class="btn ghost mt8" onclick="App.tchAsk('${c.id}')">담당 선생님 변경</button>
        <div class="hint"><b>교체일 이전 수업은 바뀌지 않아요.</b> 기록·정산 모두 그때 담당 선생님 그대로 남아요. 교체일 이후 수업만 새 담당에게 넘어가요.</div>
      </div>`;
  }

  // 멤버십 상태 배지·결제수단 글(보기만) — 처리 화면은 v3.06 에서 없앰
  const passStBadge = (p) => {
    if (p.terminatedAt) return `<span class="badge b-gray">해지됨</span>`; 
    const st = passState(p);
    return st === "active" ? `<span class="badge b-green">이용 중</span>`
      : st === "frozen" ? `<span class="badge b-warn">일시정지</span>`
      : st === "expired" ? `<span class="badge b-gray">기간 만료</span>` : `<span class="badge b-gray">횟수 소진</span>`;
  };
  const passPayLabel = (p) => {
    const pays = p.payments || [];
    if (!pays.length) return "결제수단 미입력";
    return pays.map((pm) => `${PAY_METHOD[pm.method] || pm.method} ${won(pm.amount)}${pm.method === "cash" ? (pm.cashReceipt === true ? " · 현금영수증 발행" : pm.cashReceipt === false ? " · 미발행" : " · 발행 미정") : ""}`).join(" + ");
  };
  let tcUI = null; // 담당 교체 창의 작업 상태
  let cpSettleOpen = false; // v2.76: 멤버십 상세 «정산 정보» 펼침 — 그 화면 안에서만
  // ═══════════════════════════════════════════════════════════════════════════════
  // [구역 v2.83] 1:1 레슨 «담당 선생님» 화면
  //   센터: 할 일 «담당을 정해 주세요»(#/c/assign) · 멤버십 상세 «담당 선생님» 카드 · 선생님 고르기 창
  //   선생님: 오늘 탭 위 «내 회원 N명» → #/t/members (이용 중 / 끝난 회원, 보기만)
  //   회원(v2.94): 홈엔 정해짐·바뀜·배정 중일 때만 · 예약하기 위쪽 · 수업 상세 선생님 이름 → #/m/teacher/<멤버십 id>
  // ═══════════════════════════════════════════════════════════════════════════════
  // 담당을 정해야 하는 멤버십 — 이 센터의 1:1 멤버십 중 쓸 수 있는(정지 포함) 것인데 담당이 없는 것
  const asgOpenState = (p) => ["active", "frozen"].includes(passState(p));
  const cUnassigned = () => DB.passes.filter((p) => isLessonPass(p) && passCenter(p) === DB.center.id && asgOpenState(p) && !assigneeOf(p))
    .sort((a, b) => passBuyDate(b).localeCompare(passBuyDate(a)));
  const asgTeacherLine = (p) => { const t = teacher(assigneeOf(p)); return t ? `${esc(t.name)} 선생님 · ${esc(t.subject || "")}` : "담당 선생님 배정 중"; };
  const asgCount = (tid) => (DB.assigns || []).filter((a) => a.teacherId === tid && !a.to && asOpenPass(a.passId)).length;
  const asOpenPass = (pid) => { const p = pass(pid); return !!p && asgOpenState(p); };
  const asgWhen = (st) => (st ? `${dlabel(String(st).slice(0, 10))}` : "");

  function vCAssign() {
    const list = cUnassignedRest(), lvs = leavesOpen().filter((l) => leaveLeft(l).mem);
    return shell("c", "담당을 정해 주세요", `
      <div class="banner calm">${icb("info")}<span>1:1 레슨 멤버십은 <b>담당 선생님이 있어야 예약</b>돼요. 담당을 정하면 회원에게 알림이 가고 바로 예약할 수 있어요.</span></div>
      ${lvs.length ? `<div class="card flat todo-card">${lvs.map((l) => `<a class="todo-row" href="#/c/leave/${l.affilId}"><span class="ic">${IC.users}</span><span class="tr-t">${esc(tName(l.teacherId))} 선생님 퇴사 정리<span class="tr-sub">담당이 없어진 회원 ${leaveLeft(l).mem}명은 여기서 한꺼번에</span></span><span class="chev" aria-hidden="true">›</span></a>`).join("")}</div>` : ""}
      ${list.length ? `<div class="sec-title">담당 없는 1:1 멤버십 <span class="badge b-warn">${list.length}</span></div>
      <div class="cards">${list.map((p) => `<div class="card asg-card">
        <button type="button" class="asg-card-main fp-row" onclick="location.hash='#/c/pass/${p.id}'">${av("m", p.memberId, "m")}
          <span class="grow"><span class="asg-nm"><b>${esc(memberName(p.memberId))}</b> <span class="muted">${esc(p.name)}</span></span>
          <span class="muted small fp-sub">${seg([`남은 ${p.remaining}회`, p.expiresAt ? `${dTie(p.expiresAt)}까지` : "기간 제한 없음", passState(p) === "frozen" ? "일시정지 중" : ""])}</span></span>
        </button>
        <button type="button" class="btn sm primary" aria-label="${esc(memberName(p.memberId))} 담당 정하기" onclick="App.asgAsk('${p.id}','#/c/assign')"><span><span class="pc-only">담당 </span>정하기</span></button></div>`).join("")}</div>`
      : `<div class="card flat mb-empty"><div class="em">${IC.empty}</div><p class="muted mt8">담당을 정할 멤버십이 없어요. 새 1:1 멤버십이 생기면 여기에 올라와요.</p></div>`}`, { back: true, backTo: "#/c/home" });
  }
  // 센터 멤버십 상세 «담당 선생님» 카드 — 지금 담당 + 바꾸기 + 이력(누가·언제·누가 바꿨는지)
  function asgPassCardHtml(p) {
    if (!isLessonPass(p)) return "";
    const cur = assignNow(p);
    const t = cur ? teacher(cur.teacherId) : null;
    const rows = assignRowsOf(p.id).slice().reverse();
    const open = asgOpenState(p);
    return `<div class="sec-title">담당 선생님</div>
      <div class="card asg-pass">
        <div class="row fp-row">${t ? av("t", t.id, "m") : avIcon("users", "m")}<span class="grow">${t ? `<b class="asg-big">${esc(t.name)} 선생님</b><div class="muted small mt4">${esc(t.subject || "")} · ${dTie(cur.from)}부터 담당</div>`
          : `<b class="asg-big">담당 없음</b><div class="muted small mt4">${open ? "담당을 정해야 이 멤버십으로 1:1 레슨을 예약할 수 있어요." : "쓸 수 없는 멤버십이라 담당이 없어요."}</div>`}</span>
          ${open ? `<button type="button" class="btn sm ${t ? "ghost" : "primary"}" onclick="App.asgAsk('${p.id}')">${t ? "담당 바꾸기" : "담당 정하기"}</button>` : ""}</div>
        ${rows.length ? `<div class="divider"></div><div class="asg-hist-t">담당 이력</div>
        <ol class="asg-hist">${rows.map((a) => `<li><span class="asg-h-nm">${esc(tName(a.teacherId))}</span>
          <span class="muted small">${asgWhen(a.from)} ~ ${a.to ? `${asgWhen(a.to)} · ${ASG_END[a.endReason] || "종료"}` : "지금"} · ${esc(a.byName || "센터")} 지정${a.note ? ` · ${esc(a.note)}` : ""}</span></li>`).join("")}</ol>` : ""}
      </div>`;
  }
  // 선생님 고르기 창 — 공용 modal()(스프링·transform/opacity·동작 줄이기 대응) 위에 목록만 올린다
  let asgUI = null;
  function asgSheetHtml(p) {
    const cur = assigneeOf(p);
    const curT = teacher(cur);
    const subj = (curT && curT.subject) || "PT";
    const ts = activeTeachers().slice().sort((a, b) => (a.subject === subj ? 0 : 1) - (b.subject === subj ? 0 : 1) || a.name.localeCompare(b.name, "ko"));
    const same = ts.filter((t) => t.subject === subj), other = ts.filter((t) => t.subject !== subj);
    const fut = cur ? futureBookingsOfPass(p).filter((b) => { const s = slot(b.slotId); const c = s && cls(s.classId); return c && c.kind === "private" && slotTeacher(s) === cur && b.status === "booked"; }) : [];
    const row = (t) => `<button type="button" class="mh-row asg-row${t.id === cur ? " cur" : ""}" data-t="${t.id}" data-q="${esc((t.name + " " + (t.subject || "")).toLowerCase())}" ${t.id === cur ? "disabled aria-disabled=\"true\"" : ""} role="radio" aria-checked="false" onclick="App.asgPick('${t.id}')">
      ${av("t", t.id, "m")}
      <span class="mh-r-main"><span class="mh-r-nm">${esc(t.name)} 선생님</span><span class="mh-r-sub">${esc(t.subject || "")} · 담당 회원 ${asgCount(t.id)}명</span></span>
      <span class="mh-r-side">${t.id === cur ? `<span class="badge b-gray">지금 담당</span>` : `<span class="asg-ck" aria-hidden="true"></span>`}</span></button>`;
    return `<div class="mh-sheet asg-sheet">
      <h3>${cur ? "담당 바꾸기" : "담당 선생님 고르기"}</h3>
      <div class="fp-row asg-sub">${av("m", p.memberId, "s")}<span class="muted small grow">${esc(memberName(p.memberId))} · ${esc(p.name)} · 남은 ${p.remaining}회</span></div>
      <div class="mh-q-wrap"><label class="mh-q"><span class="mh-q-ic">${IC.search}</span><input class="mh-q-in" id="asg-q" type="search" inputmode="search" autocomplete="off" placeholder="선생님 이름 찾기" oninput="App.asgFilter(this.value)" aria-label="선생님 이름 찾기"></label></div>
      <div class="mh-grp" data-g="same">${esc(subj)} 선생님 · ${same.length}명</div>
      <div class="mh-rows" data-g="same">${same.map(row).join("")}</div>
      ${other.length ? `<div class="mh-grp mt12" data-g="other">다른 종목 · ${other.length}명</div><div class="mh-rows" data-g="other">${other.map(row).join("")}</div>` : ""}
      <p class="muted small mh-none" id="asg-none" hidden>찾는 선생님이 없어요.</p>
      ${cur && fut.length ? `<div class="toggle-row asg-move"><span class="grow"><div class="tl">잡힌 예약 ${fut.length}건도 새 담당에게 넘기기</div>
        <div class="td">끄면 잡힌 예약은 ${esc(curT ? curT.name : "")} 선생님이 그대로 해요. 켜면 회원이 동의해야 넘어가고, 수업 전까지 답이 없으면 그 수업은 취소돼요(횟수는 안 깎여요).</div></span>
        <button type="button" class="sw" id="asg-mv" aria-pressed="false" aria-label="잡힌 예약도 새 담당에게 넘기기" onclick="App.asgMove()"></button></div>`
        : cur ? `<p class="muted small mt12">새 예약부터 새 담당 선생님과 잡혀요.</p>` : ""}
      <div class="btn-row mt12"><button type="button" class="btn ghost" onclick="App.closeModal()">취소</button>
        <button type="button" class="btn primary" id="asg-go" disabled onclick="App.asgDo()">고른 선생님으로 정하기</button></div>
    </div>`;
  }

  // ══ v3.02: 담당 변경·대강이 같이 쓰는 «선생님 고르기» 창 — 이름만 있던 선택 상자 대신 얼굴로 고른다. 고르면 원래 창으로 돌아가고 적던 사유·메모는 그대로.
  //   list = [{ t, same, sub }] (순서는 부르는 쪽이 정한다)
  let tpUI = null; // { kind: "sub"|"tch", y }
  function tpHtml(title, sub, list, cur, subj) {
    const row = (x) => `<button type="button" class="mh-row asg-row${x.t.id === cur ? " on" : ""}" data-t="${x.t.id}" data-q="${esc((x.t.name + " " + (x.t.subject || "")).toLowerCase())}" role="radio" aria-checked="${x.t.id === cur}" onclick="App.tpPick('${x.t.id}')">
      ${av("t", x.t.id, "m")}<span class="mh-r-main"><span class="mh-r-nm">${esc(x.t.name)} 선생님</span><span class="mh-r-sub">${[esc(x.t.subject || ""), x.sub].filter(Boolean).join(" · ")}</span></span>
      <span class="mh-r-side"><span class="asg-ck" aria-hidden="true"></span></span></button>`;
    const grp = (k, label, l) => l.length ? `<div class="mh-grp${k === "other" ? " mt12" : ""}" data-g="${k}">${label} · ${l.length}명</div><div class="mh-rows" role="radiogroup" aria-label="${label}" data-g="${k}">${l.map(row).join("")}</div>` : "";
    const same = list.filter((x) => x.same), other = list.filter((x) => !x.same);
    return `<div class="mh-sheet asg-sheet tp-sheet"><h3>${title}</h3><p class="muted small asg-sub">${sub}</p>
      <div class="mh-q-wrap"><label class="mh-q"><span class="mh-q-ic">${IC.search}</span><input class="mh-q-in" id="asg-q" type="search" inputmode="search" autocomplete="off" placeholder="선생님 이름 찾기" oninput="App.asgFilter(this.value)" aria-label="선생님 이름 찾기"></label></div>
      ${grp("same", `${esc(subj || "같은 종목")} 선생님`, same)}${grp("other", same.length ? "다른 종목" : "선생님", other)}
      <p class="muted small mh-none" id="asg-none" hidden>찾는 선생님이 없어요.</p>
      <div class="btn-row mt12"><button type="button" class="btn ghost" onclick="App.tpBack()">고르지 않고 돌아가기</button></div></div>`;
  }
  // 창 안에서 «고르기»로 가는 칸 — 지금 고른 사람의 얼굴이 보인다
  const tpBtn = (tid, sub, empty) => { const t = teacher(tid);
    return `<button type="button" class="tp-btn${t ? "" : " none"}" id="tp-btn" onclick="App.tpOpen()">${t ? av("t", tid, "m") : avIcon("users", "m")}<span class="mh-r-main"><span class="mh-r-nm">${t ? `${esc(t.name)} 선생님` : empty}</span>${sub ? `<span class="mh-r-sub">${sub}</span>` : ""}</span><span class="tp-go">${t ? "바꾸기" : "고르기"} ›</span></button>`; };
  // 담당 변경 후보: 지금 담당과 같은 종목 먼저
  const tchCands = (c) => { const subj = (teacher(c.teacherId) || {}).subject;
    return activeTeachers().filter((t) => t.id !== c.teacherId).map((t) => ({ t, same: !!subj && t.subject === subj, sub: `담당 회원 ${asgCount(t.id)}명` })).sort((a, b) => (b.same - a.same) || a.t.name.localeCompare(b.t.name, "ko")); };
  // 대강 후보: 같은 종목 → 그 시간이 빈 사람
  const subCands = (s) => { const c = cls(s.classId), subj = (teacher(slotTeacher(s)) || {}).subject;
    return activeTeachers().filter((t) => t.id !== slotTeacher(s)).map((t) => ({ t, same: !!subj && t.subject === subj, busy: overlapSlots(t.id, s.date, s.time, c.duration, [s.id]).length > 0 }))
      .map((x) => Object.assign(x, { sub: x.busy ? `<b class="tp-busy">이 시간 수업 있음</b>` : "이 시간 비어 있음" }))
      .sort((a, b) => (b.same - a.same) || (a.busy - b.busy) || a.t.name.localeCompare(b.t.name, "ko")); };
  const tpFocus = () => { const sh = sheetCtl && sheetCtl.sheet; if (sh) sh.focus({ preventScroll: true }); };
  let sbUI = null; // 대강 창에서 고르던 값 { sid, tid, reason, memo }
  const sbKeep = () => { if (!sbUI) return; const g = (id) => document.getElementById(id); if (g("sb-t")) sbUI.tid = g("sb-t").value; if (g("sb-reason")) sbUI.reason = g("sb-reason").value; if (g("sb-memo")) sbUI.memo = g("sb-memo").value; };
  const tcKeep = () => { if (!tcUI) return; const r = document.getElementById("tc-reason"), m = document.getElementById("tc-memo"); if (r) tcUI.reason = r.value; if (m) tcUI.memo = m.value; };
  // 칩에 없는 선생님을 골랐을 때만 그 얼굴을 보여 준다
  function sbOtherHtml(tid) {
    const L = subCands(slot(sbUI.sid)), top = L.filter((x) => !x.busy).slice(0, 5), x = L.find((y) => y.t.id === tid), inTop = top.some((y) => y.t.id === tid);
    return tpBtn(inTop ? null : tid, inTop ? "" : `${esc((x && x.t.subject) || "")}${x ? ` · ${x.sub}` : ""}`, "다른 선생님")
      + (x && x.busy ? `<div class="hint">그 시간에 다른 수업이 있어요. 맡기면 두 수업이 겹쳐요.</div>` : "");
  }

  // ── 선생님 «내 회원» (보기만) ──
  let tMemTab = "on";
  let tMemCtr = null, tMemQ = ""; // v2.88: 고른 센터(null=전체)·이름 찾기 — 화면을 나가면 둘 다 처음으로(UI_STATE)
  function tMyMembers(tid) {
    const on = [], done = [], seen = new Set();
    (DB.assigns || []).filter((a) => a.teacherId === tid && !a.to).forEach((a) => {
      const p = pass(a.passId); if (!p || p.terminatedAt) return;
      (asgOpenState(p) ? on : done).push({ a, p, end: asgOpenState(p) ? null : passState(p) });
      seen.add(p.id);
    });
    // 지난 담당(바뀜·기간 끝 등) — 같은 멤버십을 지금도 내가 맡고 있으면 «이용 중»에만 둔다
    (DB.assigns || []).filter((a) => a.teacherId === tid && a.to).sort((x, y) => String(y.to).localeCompare(String(x.to))).forEach((a) => {
      if (seen.has(a.passId)) return; const p = pass(a.passId); if (!p || p.terminatedAt) return; // v2.84 해지 = 빠짐
      done.push({ a, p, end: a.endReason }); seen.add(p.id);
    });
    const nextAt = (x) => { const b = futureBookingsOfPass(x.p)[0]; return b ? slotAt(slot(b.slotId)).getTime() : Infinity; };
    on.sort((x, y) => nextAt(x) - nextAt(y) || memberName(x.p.memberId).localeCompare(memberName(y.p.memberId), "ko"));
    return { on, done };
  }
  const lastLessonOf = (p) => { // 최근 수업 날짜 = 이 멤버십으로 실제 받은(차감된) 지난 수업
    const bs = DB.bookings.filter((b) => b.passId === p.id && ["confirmed", "confirm_wait", "booked", "noshow_final"].includes(b.status) && slot(b.slotId) && isPast(slot(b.slotId)));
    const s = bs.map((b) => slot(b.slotId)).sort((x, y) => slotAt(y) - slotAt(x))[0];
    return s ? s.date : null;
  };
  // v2.88: 센터는 회원 소속이 아니라 «멤버십»(passCenter)으로 판정 — 두 센터에 멤버십이 있는 회원은 카드마다 자기 센터.
  // 탭마다 고를 수 있는 센터 = 지금 소속 센터(0명이어도) + 그 탭에 실제로 있는 센터(지난 소속). 1곳뿐이면 이름·고르기 없음.
  const tMemIds = (list) => [...new Set(myTeacherCenters().concat(list.map((x) => passCenter(x.p))))];
  const tMemN = (list) => new Set(list.map((x) => x.p.memberId)).size;
  // 고른 센터가 그 탭에 없으면(지난 소속 센터 등) 그 탭은 «전체»로 본다 — 회원이 사라진 것처럼 보이지 않게
  function tMemPick(list, box) {
    const raw = tMemIds(list), ids = box || raw.length > 1 ? raw : [], ctr = ids.includes(tMemCtr) ? tMemCtr : null;
    return { ids, ctr, list: ctr ? list.filter((x) => passCenter(x.p) === ctr) : list };
  }
  // v3.07: 버튼(3곳까지)이냐 한 칸이냐는 두 탭 센터를 합친 수로 정한다 — 탭을 바꿀 때 모양이 뒤바뀌지 않게
  function tMemView() {
    const { on, done } = tMyMembers(DB.me.teacher), box = tMemIds(on.concat(done)).length > PICK_MAX_CTR;
    const pOn = tMemPick(on, box), pDone = tMemPick(done, box), isDone = tMemTab === "done";
    return { box, pOn, pDone, all: isDone ? done : on, cur: isDone ? pDone : pOn };
  }
  // v2.98: 회원 한 명 = 한 묶음(멤버십이 여럿이면 그 안에 줄을 더한다). 다음 예약이 있는 회원 → 없는 회원 순서로 두 묶음.
  function tMemGroups(list, tab, showCtr) {
    const by = new Map();
    list.forEach((x) => { const k = x.p.memberId; by.has(k) ? by.get(k).push(x) : by.set(k, [x]); });
    const info = (x) => { const p = x.p, fz = openFreeze(p), nb = tab === "on" ? futureBookingsOfPass(p)[0] : null, ns = nb ? slot(nb.slotId) : null, last = lastLessonOf(p);
      const end = tab === "done" ? (x.end === "changed" ? `담당 바뀜 → ${esc(asgTeacherLine(p).replace(/ · .*/, ""))}` : ASG_END[x.end] || "끝남") : "";
      return { ns, html: (hasNext) => `<div class="ml-p"><div class="ml-1"><span class="grow">${esc(p.name)}</span><span class="ml-n">남은 <b>${p.remaining}</b> / ${p.total}회</span></div>${fz || end ? `<div class="ml-b"><span class="badge ${fz ? "b-warn" : "b-gray"} say">${fz ? `정지 중 ~${dlabel(fz.planTo)}` : end}</span></div>` : ""}
          <div class="muted small">${seg([showCtr ? esc(centerNameOf(passCenter(p))) : "", p.expiresAt ? `${dTie(p.expiresAt)}까지` : "기간 제한 없음"])}</div>
          ${tab !== "on" ? `<div class="muted small">담당 ${asgWhen(x.a.from)} ~ ${x.a.to ? asgWhen(x.a.to) : p.expiresAt ? dlabel(p.expiresAt) : ""}</div>`
            : ns ? `<div class="small">다음 예약 <a class="ml-next" href="#/t/slot/${ns.id}">${dlabel(ns.date)} ${t12(ns.time)}</a></div>` : hasNext ? `<div class="muted small">다음 예약 없음</div>` : ""}
          <div class="muted small">최근 수업 ${last ? dlabel(last) : "아직 없음"}</div></div>` }; };
    const rows = [...by].map(([mid, xs]) => { const f = xs.map(info), nm = memberName(mid), next = f.some((y) => y.ns);
      return { next, html: `<div class="ml-row asg-mem" data-q="${esc(nm)}"${tMemHit(nm) ? "" : " hidden"}>${av("m", mid, "m")}<div class="grow"><b>${esc(nm)}</b>${xs.length > 1 ? ` <span class="muted">멤버십 ${xs.length}개</span>` : ""}${f.map((y) => y.html(next)).join("")}</div></div>` }; });
    const box = (ti, r) => (r.length ? `<div class="ml-box">${ti ? `<div class="sec-title">${ti} <span class="muted small">${r.length}명</span></div>` : ""}<div class="card flat ml-card">${r.map((x) => x.html).join("")}</div></div>` : "");
    return tab === "on" ? box("다음 예약이 있어요", rows.filter((r) => r.next)) + box("다음 예약이 없어요", rows.filter((r) => !r.next)) : box("", rows);
  }
  function vTMembers() {
    const { box, pOn, pDone, all, cur } = tMemView(), list = cur.list;
    if (cur.ctr !== tMemCtr) tMemCtr = null;
    const cName = cur.ctr ? esc(centerNameOf(cur.ctr)) : "";
    const chip = (cid, label, n) => `<button type="button" class="chip" aria-pressed="${cur.ctr === cid}" onclick="App.tMemCtr('${cid || ""}')">${label} ${n}명</button>`.replace('class="chip"', `class="chip${cur.ctr === cid ? " on" : ""}"`);
    return shell("t", "내 회원", `
      <div class="seg book-seg" role="tablist" id="tm-seg">
        <button role="tab" aria-selected="${tMemTab === "on"}" class="${tMemTab === "on" ? "on" : ""}" onclick="App.tMemTab('on')">이용 중 ${tMemN(pOn.list)}명</button>
        <button role="tab" aria-selected="${tMemTab === "done"}" class="${tMemTab === "done" ? "on" : ""}" onclick="App.tMemTab('done')">끝난 회원 ${tMemN(pDone.list)}명</button></div>
      <p class="muted small mt8">${tMemTab === "on" ? `${cName ? `${cName}에서` : "센터가"} 나를 담당으로 정한 1:1 회원이에요(멤버십 ${list.length}개). 담당은 센터가 정하고 바꿔요.`
        : `${cName ? `${cName}에서 ` : ""}기간이 끝났거나 횟수를 다 썼거나 담당이 바뀐 회원이에요.`}</p>
      ${all.length > 6 ? `<div class="mh-q asg-find mt8"><span class="mh-q-ic">${IC.search}</span><input class="mh-q-in" type="search" autocomplete="off" placeholder="회원 이름 찾기" aria-label="회원 이름 찾기" value="${esc(tMemQ)}" oninput="App.tMemFind(this.value)"></div>` : ""}
      ${box ? `<div class="fpk-row mt8" id="tm-ctrs">${fpkBoxHtml("tmC")}</div>` : cur.ids.length ? `<div class="chips tm-ctrs mt8" id="tm-ctrs" role="group" aria-label="센터별로 보기">${chip(null, "전체", tMemN(all))}${cur.ids.map((cid) => chip(cid, esc(centerNameOf(cid)), tMemN(all.filter((x) => passCenter(x.p) === cid)))).join("")}</div>` : ""}
      <div class="mt12" id="tm-list">${list.length ? tMemGroups(list, tMemTab, cur.ids.length > 0)
        : `<div class="card flat"><p class="muted">${cName ? (tMemTab === "on" ? `${cName}에는 아직 담당 회원이 없어요. 센터가 담당을 정하면 여기에 보여요.` : `${cName}에는 끝난 회원이 없어요.`)
          : tMemTab === "on" ? "아직 담당 회원이 없어요. 센터가 담당을 정하면 여기에 보여요." : "끝난 회원이 없어요."}</p></div>`}</div>
      <p class="muted small mh-none" id="tm-none"${list.length && !list.some((x) => tMemHit(memberName(x.p.memberId))) ? "" : " hidden"}>${tMemNone(cName)}</p>`, { back: true, backTo: "#/t/home" });
  }
  const tMemHit = (name) => !tMemQ || name.includes(tMemQ);
  const tMemNone = (cName) => (cName ? `${cName}에는 찾는 회원이 없어요. 센터를 전체로 바꿔서도 찾아보세요.` : "찾는 회원이 없어요.");

  // ── 회원 «내 담당 선생님» ──
  const myLessonPasses = () => myPasses().filter((p) => isLessonPass(p) && asgOpenState(p) && myCenterClass({ centerId: passCenter(p) }));
  // 선생님 한 분 = 한 줄(멤버십이 여럿이면 «외 N개») — 담당 없는 멤버십은 멤버십마다 한 줄
  function mTeacherGroups(ps) {
    const g = [];
    ps.forEach((p) => { const tid = assigneeOf(p); const hit = tid && g.find((x) => x.tid === tid); hit ? hit.ps.push(p) : g.push({ tid, ps: [p] }); });
    return g.sort((a, b) => (a.tid ? 0 : 1) - (b.tid ? 0 : 1));
  }
  const asgPassNames = (ps) => ps.map((p) => esc(passDisplayName(p))).join(" · ");
  // 예약하기 위쪽(멤버십을 고르지 않고 들어왔을 때) — 늘 한 줄. 선생님이 여러 분이면 이름마다 눌러서 간다(줄이 늘면 달력 아래 첫 수업이 메뉴에 가린다).
  //   배정 중인 멤버십은 담당이 한 분도 없을 때만 — 홈 «진행 중 · 기다리는 일»에 이미 있다.
  const mTeacherTodoRows = () => {
    const all = mTeacherGroups(myLessonPasses()), ts = all.filter((gr) => teacher(gr.tid)), one = ts[0] || all[0];
    if (!one) return "";
    if (ts.length > 1) return `<div class="todo-row"><span class="ic fp-ic fp-st">${ts.slice(0, 3).map((gr) => av("t", gr.tid, "s")).join("")}</span><span class="tr-t">담당 ${ts.map((gr) => asgLink(gr.ps[0], esc(tName(gr.tid)))).join(" &nbsp; ")}</span></div>`;
    return `<button type="button" class="todo-row" onclick="location.hash='#/m/teacher/${one.ps[0].id}'"><span class="ic${ts.length ? " fp-ic" : ""}">${ts.length ? av("t", one.tid, "s") : IC.users}</span>
      <span class="tr-t">${ts.length ? `담당 ${esc(tName(one.tid))} 선생님` : "담당 선생님 배정 중"}</span><span class="chev" aria-hidden="true">›</span></button>`;
  };

  // ══ v2.94: 담당 선생님은 «정해졌을 때·바뀌었을 때·배정 중»에만 홈에 나온다 ══
  // 담당 줄(assigns)의 notice 를 그대로 읽는다 — 또 바뀌면 새 줄이 생기므로 «확인했어요»를 눌렀어도 다시 뜬다.
  function myAsgNotices() {
    const out = [];
    myLessonPasses().forEach((p) => { const a = assignNow(p);
      if (!a || !a.notice || (a.mAck || []).includes(DB.me.member)) return;
      const hit = out.find((g) => g.tid === a.teacherId && g.kind === a.notice && g.prevTid === a.prevTid);
      hit ? (hit.ps.push(p), hit.rows.push(a)) : out.push({ tid: a.teacherId, kind: a.notice, prevTid: a.prevTid, ps: [p], rows: [a] }); });
    out.forEach((g) => { g.ids = g.rows.map((a) => a.id).join(","); });
    return out;
  }
  // 이미 잡힌 내 1:1 예약을 «실제로 누가 하는지» — 바뀐 순간의 약속이 아니라 지금 기록으로 센다(동의 대기는 따로)
  function asgBkLines(g) {
    let gone = 0; const by = new Map(), ask = new Map(), up = (m, k) => m.set(k, (m.get(k) || 0) + 1);
    g.ps.flatMap(futureBookingsOfPass).forEach((b) => { const s = slot(b.slotId), c = cls(s.classId);
      if (b.memberId !== DB.me.member || b.status !== "booked" || !isPrivateCls(c)) return;
      const n = tchPendingOfSlot(s.id) || tchPendingOfClass(c.id).find((x) => x.memberId === b.memberId && s.date >= x.date);
      n ? up(ask, n.teacherId) : mSlotGone(s) ? gone++ : up(by, slotTeacher(s)); });
    return [...[...by].filter(([tid]) => tid !== g.tid || g.kind === "changed").map(([tid, n]) => `이미 잡힌 예약 ${n}건은 <b>${esc(tName(tid))} 선생님</b>이 ${tid === g.tid ? "" : "그대로 "}해요.`),
      ...(gone ? [`이미 잡힌 예약 ${gone}건은 센터가 선생님을 새로 정하고 있어요. 예약은 그대로예요.`] : []),
      ...[...ask].map(([tid, n]) => `이미 잡힌 예약 ${n}건은 동의하시면 <b>${esc(tName(tid))} 선생님</b>이 해요. 수업 전까지 동의하지 않으면 취소되고, 횟수는 그대로예요.`)];
  }
  function asgNoticeRow(g) {
    const t = esc(tName(g.tid));
    const lines = [`${asgPassNames(g.ps)}${g.kind === "changed" ? ` · 전 담당 ${esc(tName(g.prevTid))} 선생님` : ""}`, ...asgBkLines(g)];
    if (g.kind === "set") lines.push(g.ps.some((p) => asgLessonClasses(p).length) ? "이제 1:1 수업을 예약할 수 있어요." : "1:1 수업이 열리면 예약할 수 있어요.");
    return `<div class="todo-row off-row" data-asg="${g.ids}"><span class="ic fp-ic">${av("t", g.tid, "s")}</span>
      <span class="tr-t"><b>${g.kind === "changed" ? `담당이 ${t} 선생님으로 바뀌었어요` : `담당이 ${t} 선생님으로 정해졌어요`}</b><span class="off-body">${lines.join("<br>")}</span>
      <span class="off-acts"><button type="button" class="btn sm primary" onclick="App.asgAck('${g.ids}')">확인했어요</button>
      <a class="btn sm ghost" href="#/m/teacher/${g.ps[0].id}">선생님 보기</a></span></span></div>`;
  }
  // 배정 중 — 지금 예약에 쓸 다른 멤버십이 없으면 홈 맨 위에 크게, 있으면 «진행 중 · 기다리는 일»에 작게
  const mPendPasses = () => myLessonPasses().filter((p) => !assigneeOf(p));
  const passBookable = (p) => passState(p) === "active" && DB.classes.some((c) => c.status !== "closed" && myCenterClass(c) && passFits(p, c));
  const mPendBig = () => mPendPasses().some((p) => passState(p) === "active") && !myPasses().some(passBookable);
  // 예약하기 화면 맨 위 — 왜 아직 예약이 안 되는지
  const asgPendWhyRow = () => `<button type="button" class="todo-row" onclick="location.hash='#/m/teacher/${mPendPasses()[0].id}'"><span class="ic">${IC.users}</span>
    <span class="tr-t">아직 예약할 수 없어요<span class="tr-sub">담당 선생님을 정하는 중이에요. 정해지면 알려드려요.</span></span><span class="chev" aria-hidden="true">›</span></button>`;
  // 이 멤버십의 담당 선생님과 지금 실제로 잡을 수 있는 1:1 수업(시간표 수업은 빈 자리가 있을 때만)
  const asgLessonClasses = (p) => { const tid = assigneeOf(p);
    return !tid || passState(p) !== "active" ? [] : DB.classes.filter((c) => isPrivateCls(c) && c.teacherId === tid && c.status !== "closed" && myCenterClass(c) && passFits(p, c) && canSee(c)
      && (c.schedule === "arranged" || DB.slots.some((s) => s.classId === c.id && mbBookable(s) && passFits(p, c, s.date) && seatHeld(s.id) < c.capacity))); };
  // 담당이 «처음» 정해졌고 그 선생님과 잡은 1:1 예약이 아직 하나도 없는 회원 — 잡을 수업이 없으면(눌러도 막히면) 없음
  function mFirstLesson() {
    const met = new Set(myBk().filter((b) => !["canceled", "class_closed", "waitlisted"].includes(b.status)).map((b) => slot(b.slotId)).filter((s) => s && isPrivateCls(cls(s.classId))).map(slotTeacher));
    const hit = myLessonPasses().map((p) => ({ p, a: assignNow(p) })).filter((x) => x.a && x.a.notice && !met.has(x.a.teacherId))
      .sort((x, y) => String(y.a.from).localeCompare(String(x.a.from))).map((x) => ({ ...x, cs: asgLessonClasses(x.p) })).find((x) => x.cs.length);
    if (!hit) return null;
    const arr = hit.cs.filter((c) => c.schedule === "arranged");
    return { t: teacher(hit.a.teacherId), changed: hit.a.notice === "changed", href: arr.length > 1 ? `#/m/teacher/${hit.p.id}` : `#/m/class/${(arr[0] || hit.cs[0]).id}` };
  }
  // 수업 상세의 선생님 이름 — 이 수업을 실제로 하는 분이 내 담당이면 담당 선생님 화면으로. 다른 분이 하는 날이면 이름은 그대로 두고 담당을 따로 적는다.
  const asgLink = (p, name) => `<button type="button" class="t-link" onclick="location.hash='#/m/teacher/${p.id}'">${name} 선생님 ›</button>`;
  function mSlotTeacherHtml(s, c) {
    const p = isPrivateCls(c) ? myLessonPasses().find((x) => assigneeOf(x) === slotTeacher(s)) : null;
    const t = teacher(slotTeacher(s)) || {};
    if (mSlotGone(s)) return `<div class="fp-row fp-link">${mSlotAv(s, "m")}<span class="grow"><b>${T_NEW}</b></span></div>`;
    const inner = `${av("t", t.id, "m")}<span class="grow"><b>${slotTeacherName(s)} 선생님</b>${subTag(s)}${t.subject ? `<span class="muted small fp-sub">${esc(t.subject)}</span>` : ""}</span>`;
    return p ? `<button type="button" class="fp-row fp-link" onclick="location.hash='#/m/teacher/${p.id}'">${inner}<span class="chev" aria-hidden="true">›</span></button>` : `<div class="fp-row fp-link">${inner}</div>`;
  }
  function mSlotAsgHtml(s, c, p) {
    if (mSlotGone(s)) return `<div class="muted">센터가 이 수업을 할 선생님을 새로 정하고 있어요. 예약은 그대로예요.</div>`; 
    const tid = isPrivateCls(c) && isLessonPass(p) && myLessonPasses().includes(p) ? assigneeOf(p) : null;
    return tid && tid !== slotTeacher(s) ? `<div class="muted">내 담당은 ${asgLink(p, esc(tName(tid)))}</div>` : "";
  }
  function vMTeacher(pid) {
    const p = pass(pid);
    if (!p || !myPasses().includes(p)) { location.replace("#/m/home"); return vMHome(); }
    const t = teacher(assigneeOf(p));
    const tps = t ? new Set(myLessonPasses().filter((x) => assigneeOf(x) === t.id).map((x) => x.id)) : new Set([p.id]);
    const nb = DB.bookings.filter((b) => tps.has(b.passId) && b.memberId === DB.me.member && ["booked", "confirm_wait"].includes(b.status) && slot(b.slotId) && !isPast(slot(b.slotId)) && slotOf(b.slotId).status !== "canceled")
      .sort((x, y) => slotAt(slot(x.slotId)) - slotAt(slot(y.slotId)))[0];
    const ns = nb ? slot(nb.slotId) : null;
    const reqCls = t ? DB.classes.filter((c) => c.teacherId === t.id && c.kind === "private" && c.schedule === "arranged" && c.status !== "closed" && myCenterClass(c) && canSee(c)) : [];
    // v2.97: 큰 사진 → 다음 수업·요청 → 맡은 멤버십 → 소개. 소속 센터는 «내가 이 선생님께 배우는 센터»만 적는다.
    const mine = t ? [...new Set(myLessonPasses().filter((x) => assigneeOf(x) === t.id).map(passCenter))] : [];
    return shell("m", "내 담당 선생님", t ? `${heroHtml(t)}
      <div class="sec-title">다음 수업</div>
      ${ns ? `<button type="button" class="card card-tap" onclick="location.hash='#/m/slot/${ns.id}'"><div class="row"><span class="grow"><b>${dlabel(ns.date)} ${t12(ns.time)}</b>
        <div class="muted small mt4">${ttl(clsTitle(ns.classId))} · ${mSlotT(ns, `${slotTeacherName(ns)} 선생님${subTag(ns)}`)}</div></span><span class="arrow">›</span></div></button>`
        : `<div class="card flat"><p class="muted">잡힌 수업이 없어요.</p></div>`}
      ${reqCls.length ? reqCls.map((c) => `<a class="btn primary mt12" href="#/m/class/${c.id}">${ici("plus")}${esc(t.name)} 선생님께 수업 요청</a>`).join("")
        : `<p class="muted small mt12">${esc(t.name)} 선생님이 요청을 받는 1:1 수업이 아직 없어요. 시간표에 열린 수업으로 예약해 주세요.</p>`}
      <div class="sec-title">이 선생님이 맡은 내 멤버십</div>
      <div class="card flat asg-mps">${myLessonPasses().filter((x) => assigneeOf(x) === t.id).map((x) => { const fz = openFreeze(x);
        return `<div class="asg-mp"><b>${esc(passDisplayName(x))}</b>${isMultiCenterMember() ? ` <span class="muted small">· ${esc(centerNameOf(passCenter(x)))}</span>` : ""}${fz ? ` <span class="badge b-warn">정지 중</span>` : ""}
        <div class="muted small mt4">남은 ${x.remaining}회 · ${x.expiresAt ? `${dTie(x.expiresAt)}까지` : "기간 제한 없음"}</div></div>`; }).join("")}</div>
      ${tpIntro(t, mine)}
      <p class="muted small mt12">담당 선생님은 센터가 정해요. 바꾸고 싶으면 센터에 말해 주세요.</p>`
      : `<div class="card asg-tcard">${avIcon("users", "l")}
        <div class="grow"><b class="asg-big">담당 선생님 배정 중</b><div class="muted small mt4">${esc(passDisplayName(p))}</div></div></div>
      <div class="banner">${icb("info")}<span>1:1 레슨은 담당 선생님과 해요. <b>센터가 담당 선생님을 정하면 알림이 가고, 그때부터 예약할 수 있어요.</b></span></div>`,
      Object.assign({ back: true }, t ? heroOpts(t) : {})); // v2.94: 온 곳(홈 알림·예약하기·수업 상세)으로 돌아간다
  }

  // ═══════════════════════════════════════════════════════════════════════════════
  // [구역 v2.97] 프로필 사진 부품 · 선생님 «내 정보»
  //   사진 부품 av() 는 회원·선생님·센터 화면 공용. 크기는 s 28 · m 44 · l 72 세 가지 + 큰 사진(39:56)뿐.
  //   ⛔이름으로 사진을 찾지 마라(같은 이름의 회원이 여럿) — 반드시 id. ⛔회원 화면에 다른 회원 사진을 넣지 마라.
  //   규칙 = `docs/01_changes.md` 11장
  // ═══════════════════════════════════════════════════════════════════════════════
  // 글자를 먼저 깔고 사진을 덮는다 → 받는 중·사진 없음·못 받음이 저절로 같은 모양이 되고 깨진 그림이 안 나온다.
  const firstCh = (n) => [...String(n || "").trim()][0] || "?";
  const avHtml = (url, name, size) => `<span class="av av-${size}" aria-hidden="true"><i>${esc(firstCh(name))}</i>${url ? `<img src="${esc(url)}" alt="" draggable="false" decoding="sync" onerror="this.remove()">` : ""}</span>`;
  const av = (kind, id, size) => { const p = (kind === "t" ? teacher(id) : member(id)) || {}; return avHtml(kind === "t" ? tProf(p).photo_round : mFaceOk(id) ? p.photo : "", p.name, size); };
  // ── v2.98 회원 사진을 볼 수 있는 사람(`docs/01_changes.md` 11-5) — 여기 한 곳에서만 막는다. 안 되면 사진 주소 없이 글자 동그라미.
  //   [SERVER] 화면에서 막는 건 표시용이다. 실서버는 이 규칙대로 사진 주소 자체를 응답에 싣지 않아야 한다.
  //   회원 = 본인만 · 선생님 = 담당(지난 담당 포함)이거나 내 수업에 온·요청한 회원 · 센터 = 우리 센터 회원이거나 우리 센터 멤버십이 있는 회원
  let _faceT = null;
  function tFaceSet() {
    if (_faceT) return _faceT;
    const me = DB.me.teacher, out = new Set(), by = new Map(DB.slots.map((s) => [s.id, s]));
    (DB.assigns || []).forEach((x) => { if (x.teacherId === me) out.add(x.memberId); });
    DB.bookings.forEach((b) => { const s = by.get(b.slotId); if (s && slotTeacher(s) === me) out.add(b.memberId); });
    DB.negos.forEach((n) => { if (n.teacherId === me || (cls(n.classId) || {}).teacherId === me) out.add(n.memberId); });
    DB.reports.forEach((r) => { const s = by.get(r.slotId); if (r.teacherId === me || (s && slotTeacher(s) === me)) out.add(rpMid(r)); });
    queueMicrotask(() => { _faceT = null; });
    return (_faceT = out);
  }
  function mFaceOk(id) {
    const h = location.hash;
    if (/^#\/t(\/|$)/.test(h)) return tFaceSet().has(id);
    if (/^#\/c(\/|$)/.test(h)) return centerMemberSet(DB.center.id).has(id) || passesOf(id).some((p) => passCenter(p) === DB.center.id);
    return id === DB.me.member;
  }
  const rpMid = (r) => r.memberId || (DB.bookings.find((b) => b.id === r.bookingId) || {}).memberId || null; // 보고에는 이름 글자만 있을 때가 있다 — 이름으로 찾지 않고 예약으로 잇는다
  // 보조 글: 조각마다 통째로 줄이 바뀌고, 줄 처음·끝에 «·»가 남지 않는다
  const seg = (parts) => `<span class="sg">${parts.filter(Boolean).map((x) => `<span>${x}</span>`).join("")}</span>`;
  // 사람 여럿 = 앞 두 명을 44칸 안에 겹쳐서(줄 맞춤 유지) · 아무도 없으면 사람 아이콘
  const avMany = (ids, one) => (ids.length === 1 ? av("m", ids[0], one || "m") : ids.length ? `<span class="av2" aria-hidden="true">${av("m", ids[0], "s")}${av("m", ids[1], "s")}</span>` : avIcon("users", one || "m"));
  const avSlot = (s, one) => avMany(seatBk(s.id).map((b) => b.memberId), one);
  // 머리 줄: 얼굴 + 이름·배지 + 보조 글
  const faceHead = (face, main, sub) => `<div class="fp-row fp-h">${face}<span class="grow">${main}${sub ? `<div class="muted small">${sub}</div>` : ""}</span></div>`;
  // 한 사람에게 하는 일을 묻는 창: 제목 아래 «얼굴 + 이름» 한 줄
  const faceWho = (kind, id, txt) => `<div class="fp-row fp-who">${av(kind, id, "s")}<span class="grow">${txt || `<b>${esc(kind === "t" ? `${tName(id)} 선생님` : memberName(id))}</b>`}</span></div>`;
  const faceIn = (tid, extra) => `<b class="fp-in">${av("t", tid, "s")}<span>${esc((teacher(tid) || {}).name || "—")} 선생님${extra || ""}</span></b>`;
  const honT = (t) => `${esc(t.name)}<span class="hon"> 선생님</span>`;
  // 선생님 «오늘·일정» 한 줄의 얼굴 옆 글: 시각 + 회원 이름이 먼저, 수업·센터·인원은 아래. 여럿이면 이름을 모두 적는 줄을 하나 더.
  function tSlotMain(s, o) {
    const n = attendeeNames(s.id), c0 = `${ttl(clsTitle(s.classId))}${subTag(s)} ${recurBadge(s)}`;
    return `<span class="grow"><span class="t"><span class="fp-time">${t12(s.time)}</span>${n.length ? `${n[0]}${n.length > 1 ? ` 외 ${n.length - 1}명` : ""}` : c0}${o.badge || ""}</span>
          <div class="muted small">${seg([n.length ? c0 : o.count ? "" : "참석자 없음", isMultiCenterTeacher() ? esc(centerNameOf(slotCenter(s))) : "", o.count ? `${n.length}명` : ""])}</div>${n.length > 1 ? `<div class="muted small">${n.join(", ")}</div>` : ""}</span>`;
  }
  // v3.02: 이름과 «선생님», «10회»와 «(무기한)»이 줄 끝에서 떨어지지 않게 한 덩어리로
  const nbT = (name) => `<span class="nb">${name} 선생님</span>`;
  const nbP = (name) => esc(name).replace(/(\S+) (\([^()]*\))/g, (m, a, b) => `<span class="nb">${a} ${b}</span>`);
  const avIcon = (ic, size) => `<span class="av av-${size} none" aria-hidden="true">${IC[ic]}</span>`; // 담당 배정 중·넘기지 않음
  const PF_EMPTY = { photo: "", photo_round: "", photo_src: "", photo_crop: null, short_intro: "", certifications: "", awards: [], careers: [], photos: [], intro_html: "", instagram_url: "", naver_blog_url: "" };
  const tProf = (t) => Object.assign({}, PF_EMPTY, t && t.profile);
  const PIC = {
    cam: svgIc(`<path d="M4 8.500A1.500 1.500 0 0 1 5.500 7h2.200l1.400-2.200h5.800L16.300 7h2.200A1.500 1.500 0 0 1 20 8.500v9a1.500 1.500 0 0 1-1.500 1.500h-13A1.500 1.500 0 0 1 4 17.500z"/><circle cx="12" cy="12.800" r="3.400"/>`),
    ok: svgIc(`<circle cx="12" cy="12" r="8.500"/><path d="m8.300 12.300 2.500 2.500 5-5.300"/>`),
    medal: svgIc(`<circle cx="12" cy="15.200" r="5"/><path d="M9.600 10.800 6.500 3.500h3.700L12 7.800l1.800-4.300h3.700l-3.100 7.300"/>`),
    eye: svgIc(`<path d="M2.800 12S6 5.800 12 5.800 21.200 12 21.200 12 18 18.200 12 18.200 2.800 12 2.800 12z"/><circle cx="12" cy="12" r="2.800"/>`),
    x: svgIc(`<path d="m7 7 10 10M17 7 7 17"/>`),
    grip: svgIc(`<path d="M5 8.500h14M5 12h14M5 15.500h14"/>`),
    insta: svgIc(`<rect x="3.500" y="3.500" width="17" height="17" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="16.900" cy="7.100" r="1" fill="currentColor" stroke="none"/>`),
  };

  // ── 값 다듬기 ──
  const oneLine = (s) => String(s || "").replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, " ").replace(/ {2,}/g, " ").trim();
  const certList = (s) => String(s || "").split("\n").map((x) => oneLine(x).replace(/^[-·•]\s*/, "")).filter(Boolean);
  // 자세한 소개: 휴대폰에선 글로 고치고 저장은 관리자 폼과 같은 intro_html. 화면에는 항상 조각으로 나눠 esc 로만 그린다(태그를 그대로 내보내지 않음).
  //   빈 줄 = 문단 나눔 · «- » 로 시작 = 점 목록 · 목록 바로 윗줄 한 줄 = 작은 제목
  function introBlocks(text) {
    const out = []; let cur = [];
    const flush = (beforeList) => { if (!cur.length) return; out.push(beforeList && cur.length === 1 ? { h: cur[0] } : { p: cur }); cur = []; };
    String(text || "").replace(/\r\n?/g, "\n").split("\n").forEach((raw) => {
      const li = raw.match(/^\s*[-·•]\s+(.*\S)\s*$/), s = raw.trim();
      if (li) { flush(true); const last = out[out.length - 1]; last && last.ul && last.open ? last.ul.push(li[1]) : out.push({ ul: [li[1]], open: true }); return; }
      const last = out[out.length - 1]; if (last && last.open) last.open = false;
      if (s) cur.push(s); else flush(false);
    });
    flush(false);
    return out;
  }
  const introHtml = (text) => introBlocks(text).map((b) => b.h ? `<h4>${esc(b.h)}</h4>` : b.ul ? `<ul>${b.ul.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : `<p>${b.p.map(esc).join("<br>")}</p>`).join("");
  function introText(html) {
    if (!html) return "";
    const doc = new DOMParser().parseFromString(String(html), "text/html"), out = [];
    const lines = (el) => { const c = el.cloneNode(true); c.querySelectorAll("br").forEach((b) => b.replaceWith("\n")); return c.textContent.split("\n").map((x) => x.replace(/\s+/g, " ").trim()).filter(Boolean).join("\n"); };
    const walk = (n) => [...n.childNodes].forEach((c) => {
      if (c.nodeType === 3) { const s = c.textContent.trim(); if (s) out.push({ k: "p", s }); return; }
      if (c.nodeType !== 1 || /^(SCRIPT|STYLE|IFRAME|TEMPLATE)$/.test(c.tagName)) return;
      if (/^H[1-6]$/.test(c.tagName)) out.push({ k: "h", s: lines(c) });
      else if (/^[UO]L$/.test(c.tagName)) out.push({ k: "ul", s: [...c.children].map((li) => `- ${lines(li).replace(/\n/g, " ")}`).join("\n") });
      else if (c.querySelector("p,div,ul,ol,h1,h2,h3,h4,h5,h6")) walk(c);
      else { const s = lines(c); if (s) out.push({ k: "p", s }); }
    });
    walk(doc.body);
    return out.filter((b) => b.s).map((b, i, a) => (i ? (a[i - 1].k === "h" && b.k === "ul" ? "\n" : "\n\n") : "") + b.s).join("");
  }
  // 인스타그램: @아이디·아이디·주소 → https://instagram.com/아이디 · 네이버 블로그: 전체 주소만 → https://blog.naver.com/아이디. 틀리면 null.
  function normInsta(v) {
    let s = String(v || "").trim(); if (!s) return "";
    const m = s.match(/^(?:https?:\/\/)?(?:www\.|m\.)?instagram\.com(?:\/(.*))?$/i);
    if (m) { const seg = (m[1] || "").split(/[?#]/)[0].split("/").filter(Boolean); if (seg.length !== 1 || /^(p|reel|reels|tv|stories|explore|accounts|direct)$/i.test(seg[0])) return null; s = seg[0]; }
    else if (/^@/.test(s)) s = s.slice(1);
    else if (/\.(com|net|kr|org|me|io|co)$/i.test(s)) return null; // 다른 사이트 주소를 아이디로 읽지 않는다
    return /^[A-Za-z0-9._]{1,30}$/.test(s) ? `https://instagram.com/${s}` : null;
  }
  function normBlog(v) {
    const s = String(v || "").trim(); if (!s) return "";
    const m = s.match(/^(?:https?:\/\/)?(?:www\.)?(?:m\.)?blog\.naver\.com\/([^/?#]+)/i);
    return m && /^[A-Za-z0-9_-]{1,50}$/.test(m[1]) ? `https://blog.naver.com/${m[1]}` : null;
  }

  // ── 회원이 보는 선생님 소개 — «내 담당 선생님»과 선생님 «회원 화면 보기»가 같은 함수를 쓴다 ──
  const heroHtml = (t) => { const f = tProf(t), nm = `<b class="asg-big">${esc(t.name)} 선생님</b>${f.short_intro ? `<span>${esc(f.short_intro)}</span>` : ""}`;
    const none = `<div class="tp-none">${av("t", t.id, "l")}<div class="tp-nm">${nm}</div></div>`;
    return f.photo ? `<div class="tp-hero"><img src="${esc(f.photo)}" alt="${esc(t.name)} 선생님 사진" draggable="false" onerror="App.heroFail(this)"><div class="tp-cap">${nm}</div></div><template class="tp-alt">${none}</template>` : none; };
  const heroOpts = (t) => { const f = tProf(t), u = normInsta(f.instagram_url);
    return { hero: !!f.photo, right: u ? `<a class="hd-ic" href="${esc(u)}" target="_blank" rel="noopener noreferrer" aria-label="인스타그램 열기">${PIC.insta}</a>` : "" }; };
  const tpCenters = (t, cids) => `<div class="card flat tp-ctr"><span class="muted">소속 센터</span>${cids.map((cid) => { const c = centerOf(cid) || {}; return `<div><b>${esc(c.name || centerNameOf(cid))}</b><div class="muted">${[c.area, t.subject].filter(Boolean).map(esc).join(" · ")}</div></div>`; }).join("")}</div>`;
  function tpIntro(t, cids) {
    const f = tProf(t), certs = certList(f.certifications), blocks = introBlocks(introText(f.intro_html)), blog = normBlog(f.naver_blog_url);
    const sec = (ti, n, body, extra) => `<section class="tp-sec"><div class="tp-h"><h3>${ti}${n ? ` <span class="muted">${n}</span>` : ""}</h3>${extra || ""}</div>${body}</section>`;
    const li = (r, ic) => `<ul class="tp-li">${r.map((x) => `<li>${PIC[ic]}<span>${esc(x)}</span></li>`).join("")}</ul>`;
    const secs = [
      f.awards.length ? sec("수상", f.awards.length, li(f.awards, "medal")) : "",
      certs.length ? sec("자격", certs.length, li(certs, "ok")) : "",
      f.careers.length ? sec("경력", f.careers.length, `<ul class="tp-car">${f.careers.map((c) => `<li class="${c.status === "current" ? "now" : ""}"><em>${c.status === "current" ? "현" : "전"}</em><span>${ttl(c.title)}</span></li>`).join("")}</ul>`) : "",
      f.photos.length ? sec("사진", f.photos.length, `<div class="tp-strip">${f.photos.map((p, i) => `<button type="button" class="tp-ph" onclick="App.pvOpen('${t.id}',${i})" aria-label="${i + 1}번째 활동 사진 크게 보기"><img src="${esc(p.url)}" alt="" draggable="false" onerror="App.phFail(this)"></button>`).join("")}</div>`,
        `<button type="button" class="tp-all" onclick="App.pvOpen('${t.id}',0)">전체보기 <span aria-hidden="true">›</span></button>`) : "",
      blocks.length || blog ? sec("소개", 0, `<div class="tp-intro">${blocks.map((b) => b.h ? `<h4>${esc(b.h)}</h4>` : b.ul ? `<ul class="tp-dot">${b.ul.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : `<p>${b.p.map(esc).join("<br>")}</p>`).join("")}</div>
        ${blog ? `<a class="tp-blog" href="${esc(blog)}" target="_blank" rel="noopener noreferrer" aria-label="네이버 블로그 열기"><i aria-hidden="true">N</i>네이버 블로그에서 더 보기<span aria-hidden="true">›</span></a>` : ""}`) : "",
    ].join("");
    return `<div class="sec-title">선생님 소개</div>${tpCenters(t, cids)}${secs ? `<div class="card flat tp-secs">${secs}</div>` : ""}`;
  }
  // 큰 사진이 있는 화면: 머리줄이 사진 위에 투명하게 얹히고, 사진을 지나 내려가면 보통 머리줄로 돌아온다
  function hdSync() {
    const hd = $app.querySelector(".hd.on-hero"); if (!hd) return;
    const hero = $app.querySelector(".tp-hero");
    if (!hero) { hd.classList.remove("on-hero", "over"); hd.style.marginBottom = ""; return; }
    if (!hd.style.marginBottom) hd.style.marginBottom = `-${hd.offsetHeight}px`;
    hd.classList.toggle("over", hero.getBoundingClientRect().bottom > hd.offsetHeight + 8);
  }

  // ── 활동 사진 크게 보기 ──
  let pvEl = null, pvFrom = null;
  const pvKey = (e) => { if (!pvEl) return; if (e.key === "Escape") pvClose(); if (e.key === "Tab") { e.preventDefault(); pvEl.querySelector(".pv-x").focus(); }
    if (/^Arrow(Left|Right)$/.test(e.key)) { const s = pvEl.querySelector(".pv-s"); s.scrollBy({ left: (e.key === "ArrowRight" ? 1 : -1) * s.clientWidth, behavior: REDUCE.matches ? "auto" : "smooth" }); } };
  function pvClose(instant) {
    if (!pvEl) return; const el = pvEl; pvEl = null; document.removeEventListener("keydown", pvKey); unlockBg();
    if (instant) { el.remove(); return; }
    el.classList.remove("on"); setTimeout(() => el.remove(), 220); if (pvFrom && pvFrom.isConnected) pvFrom.focus({ preventScroll: true });
  }
  function pvOpen(tid, i) {
    const ps = tProf(teacher(tid)).photos; if (!ps.length) return; pvClose(true); pvFrom = document.activeElement;
    const el = document.createElement("div"); el.className = "pv"; el.setAttribute("role", "dialog"); el.setAttribute("aria-modal", "true"); el.setAttribute("aria-label", "활동 사진");
    el.innerHTML = `<div class="pv-top"><span class="pv-n">${i + 1} / ${ps.length}</span><button type="button" class="pv-x" aria-label="닫기">${PIC.x}</button></div>
      <div class="pv-s">${ps.map((p, k) => `<div><img src="${esc(p.url)}" alt="${k + 1}번째 활동 사진" draggable="false" onerror="App.phFail(this)"></div>`).join("")}</div>`;
    $app.appendChild(el); pvEl = el;
    document.documentElement.classList.add("modal-open"); document.body.classList.add("modal-open");
    const s = el.querySelector(".pv-s"); s.scrollLeft = i * s.clientWidth;
    s.addEventListener("scroll", () => { el.querySelector(".pv-n").textContent = `${Math.min(ps.length, Math.max(1, Math.round(s.scrollLeft / s.clientWidth) + 1))} / ${ps.length}`; }, { passive: true });
    el.querySelector(".pv-x").addEventListener("click", () => pvClose()); document.addEventListener("keydown", pvKey);
    requestAnimationFrame(() => { el.classList.add("on"); el.querySelector(".pv-x").focus({ preventScroll: true }); });
  }

  // ── 선생님 «내 정보»: 항목 하나씩 고치기 ──
  // 필수/선택·개수·글자 수 = 관리자 «선생님 정보 입력» 화면과 같다. 저장은 항목마다 따로 한다.
  const PF_BASE = "#/t/settings/profile";
  const PF = {
    photo: { t: "대표 사진", req: true },
    name: { t: "이름", req: true, max: 10, lab: "회원에게 보이는 이름", need: "이름을 적어 주세요." },
    subject: { t: "대표 과목", max: 30, lab: "주로 가르치는 과목", ph: "예: PT · 필라테스 · 요가", hint: "센터마다 맡은 과목은 그 센터가 정해요." },
    tag: { t: "간략 소개", max: 20, lab: "한 줄로 나를 소개해 주세요", ph: "예: 처음 시작하는 분을 위한 1:1 PT", hint: "큰 사진 위, 이름 바로 아래에 나와요. 비워 두면 이름만 나와요." },
    intro: { t: "자세한 소개", req: true, lab: "나와 내 수업을 소개해 주세요", need: "자세한 소개를 적어 주세요.", ph: "예: 운동이 처음이어도 괜찮아요. 자세부터 천천히 맞춰요.", hint: "빈 줄을 넣으면 문단이 나뉘어요. 줄 맨 앞에 - 를 넣으면 점 목록이 되고, 목록 바로 윗줄은 작은 제목이 돼요." },
    certs: { t: "자격사항", n: 20, each: 60, sum: 500, unit: "개", add: "자격사항 추가", ph: "예: 운동재활지도자 1급", lead: "한 줄에 하나씩 적어 주세요. 자격증·수료 위주로, 대회 입상은 수상 칸에 적어요." },
    awards: { t: "수상", n: 10, each: 60, unit: "개", add: "수상 추가", ph: "예: 2023 ICN 경기클래식 비키니 3위", lead: "연도·대회·종목·순위를 한 줄에 하나씩 적어 주세요." },
    careers: { t: "경력", n: 10, each: 40, unit: "개", add: "경력 추가", ph: "예: 엔짐 개봉점 PT 선생님", lead: "최근 순서로 적어 주세요. 저장하면 현재 경력이 이전 경력보다 위에 나와요." },
    photos: { t: "활동 사진", n: 10, unit: "장", lead: "수업·대회·자격증 사진을 넣어 주세요. 1번이 가장 먼저 보여요. 대표 사진과 같은 사진은 빼 주세요." },
    insta: { t: "인스타그램", max: 100, lab: "아이디나 프로필 주소", ph: "예: @my_id", mode: "url", bad: "인스타그램 아이디나 프로필 주소를 확인해 주세요.", hint: "@아이디나 프로필 주소 어느 쪽이든 괜찮아요. 회원 화면 오른쪽 위 인스타그램 버튼으로 연결돼요." },
    blog: { t: "네이버 블로그", max: 100, lab: "블로그 주소", ph: "https://blog.naver.com/아이디", mode: "url", bad: "네이버 블로그 주소를 확인해 주세요 (예: https://blog.naver.com/아이디).", hint: "블로그 주소를 그대로 붙여 넣어 주세요. 소개 글 아래 '네이버 블로그에서 더 보기' 버튼으로 연결돼요." },
  };
  const PF_FIELD = { tag: "short_intro", insta: "instagram_url", blog: "naver_blog_url" };
  const pfChip = (req) => `<span class="badge ${req ? "b-req" : "b-gray"}">${req ? "필수" : "선택"}</span>`;
  const pfMissing = (t) => { const f = tProf(t); return [f.photo ? "" : "대표 사진", t.name ? "" : "이름", introText(f.intro_html) ? "" : "자세한 소개"].filter(Boolean); };
  let pfUI = null; // { hash, tid, key, draft, base, … } — 저장 전 값은 여기에만 있다
  let pfKey = 0;
  function pfRead(t, key) {
    const f = tProf(t);
    switch (key) {
      case "name": return t.name || "";
      case "subject": return t.subject || "";
      case "intro": return introText(f.intro_html);
      case "certs": return certList(f.certifications).map((x) => ({ k: ++pfKey, v: x }));
      case "awards": return f.awards.map((x) => ({ k: ++pfKey, v: x }));
      case "careers": return f.careers.map((x) => ({ k: ++pfKey, v: x.title, now: x.status === "current" }));
      case "photos": return f.photos.map((x) => ({ k: ++pfKey, url: x.url }));
      case "photo": return { url: f.photo_src || f.photo, big: f.photo_crop && { ...f.photo_crop.big }, round: f.photo_crop && { ...f.photo_crop.round } };
      default: return f[PF_FIELD[key]];
    }
  }
  function pfClean(key, d) {
    if (key === "photo") return { url: d.url, big: d.big, round: d.round };
    if (key === "photos") return d.map((x) => x.url);
    if (key === "certs" || key === "awards") return d.map((x) => oneLine(x.v)).filter(Boolean);
    if (key === "careers") { const r = d.map((x) => ({ status: x.now ? "current" : "past", title: oneLine(x.v) })).filter((x) => x.title); return [...r.filter((x) => x.status === "current"), ...r.filter((x) => x.status !== "current")]; }
    if (key === "intro") return String(d).replace(/\r\n?/g, "\n").trim();
    return oneLine(d);
  }
  const pfDirty = () => !!pfUI && JSON.stringify(pfClean(pfUI.key, pfUI.draft)) !== pfUI.base;
  function pfInit(key) {
    const h = location.hash, t = teacher(DB.me.teacher);
    if (!pfUI || pfUI.hash !== h || pfUI.tid !== t.id) { const draft = pfRead(t, key); pfUI = { hash: h, tid: t.id, key, draft, base: JSON.stringify(pfClean(key, draft)), tab: "round", made: [] }; }
    return pfUI;
  }
  const pfDrop = () => { if (pfUI) { pfUI.made.forEach((u) => URL.revokeObjectURL(u)); pfUI.token = null; } pfUI = null; pcView = null; };
  // 저장 안 하고 나가려 할 때 — 화면 안 버튼·탭은 누르는 순간, 휴대폰 뒤로 가기는 주소가 바뀐 순간 잡는다
  let pfGo = null;
  const pfAskLeave = (go) => { pfGo = go; modal(`<h3>저장하지 않고 나갈까요?</h3><p>고친 내용이 아직 저장되지 않았어요. 나가면 사라져요.</p>
    <div class="btn-row"><button type="button" class="btn ghost" onclick="App.pfLeave()">나가기</button><button type="button" class="btn primary" onclick="App.closeModal()">계속 고치기</button></div>`); };
  document.addEventListener("click", (e) => {
    const el = pfUI && location.hash === pfUI.hash && e.target.closest(".hd-back, .hd-role, .tabbar a, main a[href^='#']");
    if (!el || !pfDirty()) return;
    e.preventDefault(); e.stopPropagation(); pfAskLeave(() => el.click());
  }, true);
  const pfHoldBack = () => { if (!pfUI || location.hash === pfUI.hash || !pfDirty()) return false; history.pushState(null, "", pfUI.hash); pfAskLeave(() => history.back()); return true; };

  const pfShell = (title, body, opts) => shell("t", title, body, Object.assign({ back: true, backTo: PF_BASE }, opts));
  function vTSetProfile() {
    const t = teacher(DB.me.teacher) || {}, me = member(myAccount()) || {}, f = tProf(t), certs = certList(f.certifications), miss = pfMissing(t);
    const row = (key, val) => `<a class="pf-row" href="${PF_BASE}/${key}"><span class="pf-k">${PF[key].t}${pfChip(PF[key].req)}</span><span class="pf-v${val ? "" : " empty"}">${val ? esc(val) : "비어 있어요"}</span><span class="chev" aria-hidden="true">›</span></a>`;
    const n = (r, u) => (r.length ? `${r.length}${u}` : "");
    const ctrs = tMyCenters(t);
    return shell("t", "내 정보", `
      <div class="card pf-top">
        <a class="pf-big" href="${PF_BASE}/photo" aria-label="대표 사진 ${f.photo ? "바꾸기" : "넣기"}"><i aria-hidden="true">${esc(firstCh(t.name))}</i>${f.photo ? `<img src="${esc(f.photo)}" alt="" draggable="false" onerror="this.remove()">` : ""}</a>
        <div class="pf-side">${av("t", t.id, "l")}<b class="pf-nm">${esc(t.name || "")}</b>${t.subject ? `<span class="muted">${esc(t.subject)}</span>` : ""}</div>
        <div class="btn-row pf-btns"><a class="btn sm ghost" href="${PF_BASE}/photo"><span class="ic-inline">${PIC.cam}</span>${f.photo ? "사진 바꾸기" : "사진 넣기"}</a><a class="btn sm ghost" href="${PF_BASE}/preview"><span class="ic-inline">${PIC.eye}</span>회원 화면 보기</a></div></div>
      ${miss.length ? `<div class="banner warn">${icb("alert")}<span><b>꼭 필요한 항목이 비어 있어요.</b> ${miss.join("·")}</span></div>` : ""}
      <div class="sec-title">회원에게 보여요</div>
      <p class="muted pf-lead">${pfChip(true)} 항목은 꼭 입력해 주세요. ${pfChip(false)} 항목은 비워 두고 저장해도 돼요. 비어 있으면 회원 화면에 나오지 않아요.</p>
      <div class="card flat pf-list">
        ${row("name", t.name)}${row("subject", t.subject)}${row("tag", f.short_intro)}${row("intro", introText(f.intro_html).replace(/\s+/g, " "))}
        ${row("certs", n(certs, "개"))}${row("awards", n(f.awards, "개"))}${row("careers", n(f.careers, "개"))}${row("photos", n(f.photos, "장"))}
        ${row("insta", f.instagram_url.replace("https://instagram.com/", "@"))}${row("blog", f.naver_blog_url.replace("https://blog.naver.com/", ""))}</div>
      <div class="sec-title">회원에게 안 보여요</div>
      <div class="card flat pf-list"><div class="pf-row off"><span class="pf-k">휴대폰 번호</span><span class="pf-v">${esc(me.phone || "-")}${me.kakao ? ` · <span class="nb">카카오 연동</span>` : ""}</span></div></div>
      <p class="muted pf-note">휴대폰 번호·비밀번호는 니짐내짐 앱 계정 설정에서 바꿔요.</p>
      <div class="sec-title">소속 센터</div>
      <div class="card flat pf-list">${ctrs.map((c) => `<div class="pf-row off"><span class="pf-k">${esc(centerNameOf(c))}</span></div>`).join("") || `<div class="pf-row off"><span class="pf-v empty">소속된 센터가 없어요</span></div>`}</div>
      <p class="muted pf-note">센터마다 맡은 과목은 그 센터가 정해요.</p>`, { back: true, backTo: "#/t/settings" });
  }
  const tMyCenters = (t) => [...new Set(DB.affils.filter((a) => a.memberId === t.memberId && a.role === "teacher" && a.status === "active").map((a) => a.centerId))];
  const pfErr = `<p class="pf-err" id="pf-err" role="alert" hidden></p>`;
  const pfSaveBtn = `<button type="button" class="btn primary mt12" id="pf-save" onclick="App.pfSave()">저장</button>`;
  const pfOff = (key) => `입력하지 않으면 회원 화면에 나오지 않아요.`;
  function vTProfEdit(key) {
    const S = PF[key], U = pfInit(key), d = U.draft;
    if (key === "photo") return vTProfPhoto(U);
    if (key === "photos") return vTProfPhotos(U);
    if (S.n) return vTProfList(U);
    const hint = [S.hint, S.req || key === "tag" ? "" : pfOff(key)].filter(Boolean).join(" ");
    const cnt = S.max ? `<span class="pf-n" id="pf-cnt">${d.length}/${S.max}</span>` : "";
    const inp = key === "intro" ? `<textarea id="pf-in" rows="11" placeholder="${esc(S.ph)}" oninput="App.pfIn(this)" aria-describedby="pf-hint pf-err">${esc(d)}</textarea>`
      : `<input type="text" id="pf-in" autocomplete="off" maxlength="${S.max}"${S.mode ? ` inputmode="url" autocapitalize="none" autocorrect="off" spellcheck="false"` : ""} placeholder="${esc(S.ph || "")}" value="${esc(d)}" oninput="App.pfIn(this)" onkeydown="if(event.key==='Enter'&&!event.isComposing)App.pfSave()" aria-describedby="pf-hint pf-err">`;
    return pfShell(S.t, `<div class="card"><div class="field pf-field"><div class="pf-lab"><label for="pf-in">${S.lab}</label>${pfChip(S.req)}${cnt}</div>${inp}${pfErr}
      ${hint ? `<p class="hint" id="pf-hint">${hint}</p>` : ""}</div>${pfSaveBtn}</div>`);
  }
  const pfSum = (d) => d.reduce((a, x) => a + oneLine(x.v).length, 0);
  const pfCount = (key, d) => (PF[key].sum ? `${d.length}/${PF[key].n} · 합계 ${pfSum(d)}/${PF[key].sum}자` : `${d.length}/${PF[key].n}`);
  const pfFull = (key) => `${PF[key].t}${{ certs: "은", awards: "은", careers: "은", photos: "은" }[key]} ${PF[key].n}${PF[key].unit}까지 넣을 수 있어요.`;
  function vTProfList(U) {
    const key = U.key, S = PF[key], d = U.draft, full = d.length >= S.n;
    const row = (x) => { const seg = key === "careers" ? `<div class="seg pf-seg" role="group" aria-label="지금 일하는 곳인지"><button type="button" class="${x.now ? "on" : ""}" aria-pressed="${!!x.now}" onclick="App.pfNow(this,1)">현재</button><button type="button" class="${x.now ? "" : "on"}" aria-pressed="${!x.now}" onclick="App.pfNow(this,0)">이전</button></div>` : "";
      const inp = `<textarea rows="1" maxlength="${S.each}" autocomplete="off" placeholder="${esc(S.ph)}" aria-label="${S.t}" oninput="App.pfRowIn(this)" onkeydown="App.pfRowKey(event,this)">${esc(x.v)}</textarea>`;
      const grip = `<button type="button" class="pf-ib pf-grip" aria-label="순서 바꾸기. 끌거나 위아래 화살표 키를 누르세요">${PIC.grip}</button>`, del = `<button type="button" class="pf-ib" aria-label="지우기" onclick="App.pfDel(this)">${PIC.x}</button>`;
      return `<div class="pf-it" data-k="${x.k}">${seg ? `<div class="pf-ih">${grip}${seg}<span class="grow"></span>${del}</div><div class="field">${inp}</div>` : `<div class="pf-ih">${grip}<div class="field grow">${inp}</div>${del}</div>`}</div>`; };
    return pfShell(S.t, `<p class="muted pf-lead">${pfChip(false)} ${S.lead} ${pfOff(key)}</p>
      ${d.length ? `<div class="card flat pf-edit" id="pf-sort">${d.map(row).join("")}</div>` : `<div class="card flat pf-none"><p class="muted">아직 없어요. 아래 버튼으로 넣어 주세요.</p></div>`}
      ${pfErr}<button type="button" class="btn ghost pf-add" id="pf-add" onclick="App.pfAdd()"${full ? " disabled" : ""}><span class="ic-inline">${IC.plus}</span>${S.add}</button>
      <p class="muted pf-cl" id="pf-cnt">${pfCount(key, d)}</p>${full ? `<p class="muted pf-cl">${pfFull(key)}</p>` : ""}${pfSaveBtn}`);
  }
  const PF_FILE = (multi) => `<input type="file" id="pf-file" class="pf-file" accept="image/*"${multi ? " multiple" : ""} tabindex="-1" aria-hidden="true" onchange="App.${multi ? "pfFiles" : "pcFile"}(this)">`;
  function vTProfPhotos(U) {
    const S = PF.photos, d = U.draft, full = d.length >= S.n;
    return pfShell(S.t, `<p class="muted pf-lead">${pfChip(false)} ${S.lead} ${pfOff("photos")}</p>
      <div class="card flat"><div class="pf-grid" id="pf-sort">${d.map((x, i) => `<div class="pf-tile" data-k="${x.k}" tabindex="0" role="group" aria-label="${i + 1}번째 사진. 화살표 키로 순서를 바꿔요"><img src="${esc(x.url)}" alt="" draggable="false" onerror="App.phFail(this)"><span class="pf-no">${i + 1}</span><button type="button" class="pf-tx" aria-label="${i + 1}번째 사진 지우기" onclick="App.pfDel(this)">${PIC.x}</button></div>`).join("")}
        ${full ? "" : `<button type="button" class="pf-tadd" id="pf-add" onclick="App.pfPick()"${U.busy ? " disabled" : ""}><span class="ic-inline">${IC.plus}</span>${U.busy ? "넣는 중" : "사진 추가"}</button>`}</div></div>
      ${PF_FILE(true)}${pfErr}<p class="muted pf-cl" id="pf-cnt">${pfCount("photos", d)}</p>
      <p class="muted pf-cl">${full ? pfFull("photos") : ""}${d.length > 1 ? `${full ? " " : ""}사진을 길게 눌러 끌면 순서가 바뀌어요.` : ""}</p>${pfSaveBtn.replace("<button", `<button${U.busy ? " disabled" : ""}`)}`);
  }
  function vTProfPreview() {
    const t = teacher(DB.me.teacher) || {}, f = tProf(t);
    const off = [[f.short_intro, "간략 소개"], [f.awards.length, "수상"], [certList(f.certifications).length, "자격사항"], [f.careers.length, "경력"], [f.photos.length, "활동 사진"], [introText(f.intro_html), "자세한 소개"], [f.instagram_url, "인스타그램"], [f.naver_blog_url, "네이버 블로그"]].filter((x) => !x[0]).map((x) => x[1]);
    const cs = tMyCenters(t);
    return pfShell("회원에게 이렇게 보여요", `${heroHtml(t)}${tpIntro(t, cs)}
      ${cs.length > 1 ? `<p class="muted pf-note">소속 센터는 그 회원이 다니는 곳만 나와요.</p>` : ""}
      ${off.length ? `<p class="muted pf-note">비어 있어서 회원에게 안 보이는 항목: ${off.join(", ")}</p>` : ""}
      <a class="btn ghost mt12" href="${PF_BASE}">고치러 가기</a>`, heroOpts(t));
  }

  // ── 사진 파일 읽기 — 기기 안에서만 줄이고 바깥으로 보내지 않는다 ──
  // <img> 로 읽으면 아이폰 세로 사진의 방향 값이 반영된 채로 그려진다. 다시 그려 저장하므로 위치·촬영 기록도 함께 지워진다.
  const IMG_BAD = "사진 파일이 아니에요. JPG·PNG 사진을 골라 주세요.";
  async function photoLoad(file, max) {
    if (!file || !file.size || (file.type && !/^image\/(?!svg)/.test(file.type)) || (!file.type && !/\.(jpe?g|png|webp|gif|heic|heif|avif|bmp)$/i.test(file.name || ""))) throw new Error(IMG_BAD);
    const u = URL.createObjectURL(file), im = new Image();
    try {
      im.src = u;
      try { await im.decode(); } catch (e) { throw new Error(/hei[cf]/i.test(file.type + file.name) ? "이 기기에서는 HEIC 사진을 열 수 없어요. JPG로 바꿔서 골라 주세요." : "이 사진은 열 수 없어요. 파일이 깨졌거나 사진이 아닐 수 있어요. 다른 사진을 골라 주세요."); }
      const W = im.naturalWidth, H = im.naturalHeight;
      if (!W || !H) throw new Error(IMG_BAD);
      if (Math.min(W, H) < 200) throw new Error("사진이 너무 작아요. 가로·세로 200픽셀보다 큰 사진을 골라 주세요.");
      const k = Math.min(1, max / Math.max(W, H)), c = document.createElement("canvas"); c.width = Math.round(W * k); c.height = Math.round(H * k);
      const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.imageSmoothingQuality = "high"; g.drawImage(im, 0, 0, c.width, c.height);
      const url = await canvasUrl(c, 0.9); c.width = c.height = 0;
      return url;
    } finally { im.src = ""; URL.revokeObjectURL(u); }
  }
  const canvasUrl = (c, q) => new Promise((ok, no) => { try { c.toBlob((b) => (b ? ok(URL.createObjectURL(b)) : no(new Error("사진을 저장하지 못했어요. 다시 해 주세요."))), "image/jpeg", q); } catch (e) { no(new Error("이 사진은 다시 맞출 수 없어요. 새 사진을 골라 주세요.")); } });

  // ── 대표 사진 맞추기 ── 원본 한 장에서 큰 사진(39:56)과 동그란 사진을 따로 자른다.
  // 값은 전부 «원본 대비 비율»(x·y = 왼쪽 위, w = 너비). 화면에 보이는 자리와 저장되는 자리가 같은 식(pcRect)에서 나온다.
  const PC = { W: 210, H: 210 * 56 / 39, D: 190 };
  const PC_FR = { big: { x: 0, y: 0, w: PC.W, h: PC.H, ar: 56 / 39, zoom: 3 }, round: { x: (PC.W - PC.D) / 2, y: (PC.H - PC.D) / 2, w: PC.D, h: PC.D, ar: 1, zoom: 6 } };
  const clampN = (v, a, b) => Math.max(a, Math.min(b, v));
  const pcMaxW = (tab, W, H) => Math.min(1, H / (W * PC_FR[tab].ar));
  function pcFix(tab, c, W, H) { const F = PC_FR[tab], mx = pcMaxW(tab, W, H), w = clampN(c.w, mx / F.zoom, mx), h = (w * W * F.ar) / H; return { x: clampN(c.x, 0, Math.max(0, 1 - w)), y: clampN(c.y, 0, Math.max(0, 1 - h)), w }; }
  const pcRect = (tab, c, W, H) => [c.x * W, c.y * H, c.w * W, c.w * W * PC_FR[tab].ar];
  const pcStart = (W, H) => { const b = pcMaxW("big", W, H), bh = (b * W * 56 / 39) / H, r = Math.min(0.72, 0.8 * H / W); return { big: { x: (1 - b) / 2, y: (1 - bh) * 0.15, w: b }, round: { x: (1 - r) / 2, y: Math.min(0.08, 1 - (r * W) / H), w: r } }; };
  let pcView = null; // 화면에 붙은 동안만: { im, W, H, thumb, cur:{tx,ty,k}, anims }
  function vTProfPhoto(U) {
    const t = teacher(U.tid) || {}, d = U.draft, on = !!d.url && !U.busy;
    const tab = (k, l) => `<button type="button" role="tab" aria-selected="${U.tab === k}" class="${U.tab === k ? "on" : ""}" data-tab="${k}" onclick="App.pcTab('${k}')">${l}</button>`;
    return pfShell("대표 사진 맞추기", `
      <div class="seg pc-tabs" role="tablist">${tab("big", "큰 사진")}${tab("round", "동그란 사진")}</div>
      <div class="pc-stage${on ? "" : " blank"}" id="pc-stage" data-tab="${U.tab}" ${on ? `tabindex="0" role="group" aria-label="사진 자리 맞추기. 끌거나 화살표 키로 옮겨요"` : ""}>
        ${on ? `<img id="pc-img" src="${esc(d.url)}" alt="" draggable="false"><span class="pc-hole" aria-hidden="true"></span><span class="pc-safe" aria-hidden="true"><i>제목이 겹쳐요</i><i>이름이 겹쳐요</i></span>`
          : `<span class="pc-wait">${U.busy ? "사진을 불러오는 중이에요" : "아직 사진이 없어요"}</span>`}</div>
      ${pfErr}<p class="pc-tip" id="pc-tip"></p>
      <div class="pc-zoom"><span>작게</span><div class="pc-bar" id="pc-bar" role="slider" tabindex="${on ? 0 : -1}" aria-label="사진 크기" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"${on ? "" : ` aria-disabled="true"`}><i></i></div><span>크게</span></div>
      <div class="card flat pc-prev"><span class="muted">회원에게 이렇게 보여요</span><div class="pc-pr">${[["l", 72], ["m", 44], ["s", 28]].map(([s, n]) => `<span class="av av-${s}" aria-hidden="true"><i>${esc(firstCh(t.name))}</i>${on ? `<canvas width="${n * 3}" height="${n * 3}"></canvas>` : ""}</span>`).join("")}<span class="grow"><b>${esc(t.name)} 선생님</b>${t.subject ? `<span class="muted">${esc(t.subject)}</span>` : ""}</span></div></div>
      ${PF_FILE(false)}
      <div class="btn-row"><button type="button" class="btn ghost" onclick="App.pfPick()"${U.busy ? " disabled" : ""}>${d.url ? "다른 사진 고르기" : "사진 고르기"}</button><button type="button" class="btn primary" id="pf-save" onclick="App.pfSave()"${U.busy ? " disabled" : ""}>이 사진으로 정하기</button></div>`);
  }
  const PC_TIP = { round: "얼굴이 동그라미 안에 다 들어오게 사진을 움직여 주세요.", big: "얼굴이 두 점선 사이에 오게 사진을 움직여 주세요." };
  function pcMount() {
    const img = document.getElementById("pc-img"); pcView = null; const tip = document.getElementById("pc-tip"); if (tip) tip.textContent = pfUI && pfUI.draft.url && !pfUI.busy ? PC_TIP[pfUI.tab] : "세로 사진이 잘 어울려요. 얼굴이 잘 보이는 사진을 골라 주세요.";
    if (!img) return;
    const U = pfUI, V = { img, U, stage: img.parentNode, bar: document.getElementById("pc-bar"), anims: {}, ready: false }; pcView = V; V.stage.classList.add("wait");
    const start = () => {
      if (pcView !== V) return;
      const W = V.W = img.naturalWidth, H = V.H = img.naturalHeight; V.base = Math.min(W, 900); img.style.width = V.base + "px";
      const d = U.draft, s = pcStart(W, H); ["big", "round"].forEach((k) => { d[k] = pcFix(k, d[k] || s[k], W, H); });
      if (!U.fresh) { U.fresh = true; if (!U.isNew) U.base = JSON.stringify(pfClean("photo", d)); }
      const k = Math.min(1, 700 / Math.max(W, H)), c = V.thumb = document.createElement("canvas"); c.width = W * k; c.height = H * k; const g = c.getContext("2d"); g.imageSmoothingQuality = "high"; g.drawImage(img, 0, 0, c.width, c.height);
      V.cur = pcTo(U.tab, d[U.tab], V); V.ready = true; V.stage.classList.remove("wait"); pcDraw(V);
      if (d.big.w * W < 600) { const tp = document.getElementById("pc-tip"); tp.textContent = "사진이 작아서 큰 사진이 조금 흐리게 보일 수 있어요."; }
    };
    img.addEventListener("error", () => { if (pcView === V) { pcView = null; V.stage.classList.add("blank"); V.stage.classList.remove("wait"); img.remove(); pfShowErr("사진을 불러오지 못했어요. 다른 사진을 골라 주세요."); } });
    img.complete && img.naturalWidth ? start() : img.addEventListener("load", start);
    pcGestures(V);
  }
  // 자른 자리 ↔ 화면 자리
  const pcTo = (tab, c, V) => { const F = PC_FR[tab], k = F.w / (c.w * V.W); return { k, tx: F.x - c.x * V.W * k, ty: F.y - c.y * V.H * k }; };
  const pcFrom = (tab, v, V) => { const F = PC_FR[tab]; return { x: (F.x - v.tx) / (V.W * v.k), y: (F.y - v.ty) / (V.H * v.k), w: F.w / (V.W * v.k) }; };
  const pcFixV = (tab, v, V) => pcTo(tab, pcFix(tab, pcFrom(tab, v, V), V.W, V.H), V);
  const pcZoomV = (tab, c, V) => { const mx = pcMaxW(tab, V.W, V.H); return clampN(Math.log(mx / c.w) / Math.log(PC_FR[tab].zoom), 0, 1); };
  function pcDraw(V) {
    const { cur, U } = V; V.img.style.transform = `translate(${cur.tx}px,${cur.ty}px) scale(${(cur.k * V.W) / V.base})`;
    const c = U.tab === "round" ? pcFix("round", pcFrom("round", cur, V), V.W, V.H) : U.draft.round, r = pcRect("round", c, V.thumb.width, V.thumb.height);
    $app.querySelectorAll(".pc-pr canvas").forEach((cv) => { const g = cv.getContext("2d"); g.imageSmoothingQuality = "high"; g.drawImage(V.thumb, r[0], r[1], r[2], r[3], 0, 0, cv.width, cv.height); });
    const z = pcZoomV(U.tab, pcFrom(U.tab, cur, V), V); V.bar.firstElementChild.style.transform = `translateX(${z * V.bar.clientWidth}px)`; V.bar.setAttribute("aria-valuenow", Math.round(z * 100));
  }
  const pcStop = (V) => { Object.values(V.anims).forEach((a) => a.stop()); V.anims = {}; };
  const pcSet = (V, to, vel) => { // 목표 자리로 — 저장 값은 곧바로 목표로 바꾸고 화면만 스프링으로 따라간다
    pcStop(V); V.U.draft[V.U.tab] = pcFix(V.U.tab, pcFrom(V.U.tab, to, V), V.W, V.H);
    if (REDUCE.matches) { V.cur = to; pcDraw(V); return; }
    const run = (key, unit, v) => { if (Math.abs(V.cur[key] - to[key]) < 1e-9 && !v) return; V.anims[key] = spring({ from: V.cur[key] * unit, to: to[key] * unit, velocity: (v || 0) * unit, damping: 1, response: 0.34, onUpdate: (x) => { V.cur[key] = x / unit; pcDraw(V); }, onDone: () => { delete V.anims[key]; } }); };
    run("tx", 1, vel && vel.x); run("ty", 1, vel && vel.y); run("k", 1000 * V.W / 210);
  };
  const pcZoomAt = (V, z) => { const tab = V.U.tab, F = PC_FR[tab], mx = pcMaxW(tab, V.W, V.H), k = F.w / ((mx / Math.pow(F.zoom, clampN(z, 0, 1))) * V.W), cx = F.x + F.w / 2, cy = F.y + F.h / 2, r = k / V.cur.k;
    return pcFixV(tab, { k, tx: cx - (cx - V.cur.tx) * r, ty: cy - (cy - V.cur.ty) * r }, V); };
  function pcGestures(V) {
    const st = V.stage, ps = new Map(); let G = null;
    const xy = (e) => { const r = st.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    const begin = () => { pcStop(V); const a = [...ps.values()]; G = { v0: { ...V.cur }, a0: a.map((p) => ({ ...p })), hist: [] }; };
    st.addEventListener("pointerdown", (e) => { if (!V.ready || ps.size > 1 || e.button) return; e.preventDefault(); st.focus({ preventScroll: true }); st.setPointerCapture(e.pointerId); ps.set(e.pointerId, xy(e)); st.classList.add("grab"); begin(); });
    st.addEventListener("pointermove", (e) => {
      if (!ps.has(e.pointerId) || !G) return; ps.set(e.pointerId, xy(e)); const a = [...ps.values()], tab = V.U.tab, F = PC_FR[tab]; let v;
      if (a.length === 2 && G.a0.length === 2) {
        const dist = (p) => Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y) || 1, mid = (p) => ({ x: (p[0].x + p[1].x) / 2, y: (p[0].y + p[1].y) / 2 }), m0 = mid(G.a0), m = mid(a), mx = pcMaxW(tab, V.W, V.H), kMin = F.w / (mx * V.W);
        const k = clampN(G.v0.k * dist(a) / dist(G.a0), kMin * 0.85, kMin * F.zoom * 1.1), r = k / G.v0.k; v = { k, tx: m.x - (m0.x - G.v0.tx) * r, ty: m.y - (m0.y - G.v0.ty) * r };
      } else v = { k: G.v0.k, tx: G.v0.tx + a[0].x - G.a0[0].x, ty: G.v0.ty + a[0].y - G.a0[0].y };
      const ok = pcFixV(tab, v, V), soft = (x, b, dim) => b + Math.sign(x - b) * rubberband(Math.abs(x - b), dim); // 끝을 넘으면 점점 뻑뻑하게
      V.cur = ok.k === v.k || Math.abs(ok.k / v.k - 1) < 1e-6 ? { k: v.k, tx: soft(v.tx, ok.tx, F.w), ty: soft(v.ty, ok.ty, F.h) } : v;
      V.U.draft[tab] = pcFix(tab, pcFrom(tab, V.cur, V), V.W, V.H);
      const now = performance.now(); G.hist.push([now, V.cur.tx, V.cur.ty]); while (G.hist.length > 2 && now - G.hist[0][0] > 80) G.hist.shift(); pcDraw(V);
    });
    const up = (e) => { if (!ps.delete(e.pointerId)) return; if (ps.size) { begin(); return; } st.classList.remove("grab");
      const h = G.hist, A = h[0], B = h[h.length - 1], dt = B && performance.now() - B[0] < 60 ? B[0] - A[0] : 0, vel = dt > 0 ? { x: ((B[1] - A[1]) / dt) * 1000, y: ((B[2] - A[2]) / dt) * 1000 } : { x: 0, y: 0 }; G = null;
      const to = pcFixV(V.U.tab, { k: V.cur.k, tx: V.cur.tx + project(vel.x, 0.99), ty: V.cur.ty + project(vel.y, 0.99) }, V); pcSet(V, to, vel); };
    st.addEventListener("pointerup", up); st.addEventListener("pointercancel", up);
    st.addEventListener("wheel", (e) => { if (!V.ready) return; e.preventDefault(); pcStop(V); const z = pcZoomV(V.U.tab, pcFrom(V.U.tab, V.cur, V), V) - e.deltaY / 900; V.cur = pcZoomAt(V, z); V.U.draft[V.U.tab] = pcFix(V.U.tab, pcFrom(V.U.tab, V.cur, V), V.W, V.H); pcDraw(V); }, { passive: false });
    st.addEventListener("keydown", (e) => { const m = { ArrowLeft: [-8, 0], ArrowRight: [8, 0], ArrowUp: [0, -8], ArrowDown: [0, 8] }[e.key]; if (!m || !V.ready) return; e.preventDefault(); const c = pcTo(V.U.tab, V.U.draft[V.U.tab], V); pcSet(V, pcFixV(V.U.tab, { k: c.k, tx: c.tx + m[0], ty: c.ty + m[1] }, V)); });
    const bar = V.bar; let bd = false, off = 0;
    const zAt = (e) => { const r = bar.getBoundingClientRect(); return (e.clientX - off - r.left) / r.width; };
    const slide = (e) => { V.cur = pcZoomAt(V, zAt(e)); V.U.draft[V.U.tab] = pcFix(V.U.tab, pcFrom(V.U.tab, V.cur, V), V.W, V.H); pcDraw(V); };
    bar.addEventListener("pointerdown", (e) => { if (!V.ready || e.button) return; e.preventDefault(); bar.focus({ preventScroll: true }); bar.setPointerCapture(e.pointerId); pcStop(V); bd = true; const tr = bar.firstElementChild.getBoundingClientRect(), dx = e.clientX - (tr.left + tr.width / 2); off = Math.abs(dx) < 24 ? dx : 0; if (!off) slide(e); });
    bar.addEventListener("pointermove", (e) => { if (bd) slide(e); }); ["pointerup", "pointercancel"].forEach((n) => bar.addEventListener(n, () => { bd = false; }));
    bar.addEventListener("keydown", (e) => { const s = { ArrowLeft: -0.05, ArrowDown: -0.05, ArrowRight: 0.05, ArrowUp: 0.05, Home: -1, End: 1 }[e.key]; if (!s || !V.ready) return; e.preventDefault(); pcStop(V); const z = pcZoomV(V.U.tab, V.U.draft[V.U.tab], V); pcSet(V, pcZoomAt(V, z + s)); });
  }
  async function pcCut(V, tab, outW) { const c = V.U.draft[tab], r = pcRect(tab, c, V.W, V.H), w = Math.round(Math.min(outW, Math.max(r[2], tab === "round" ? 192 : 1))), cv = document.createElement("canvas"); cv.width = w; cv.height = Math.round(w * PC_FR[tab].ar);
    const g = cv.getContext("2d"); g.imageSmoothingQuality = "high"; g.drawImage(V.img, r[0], r[1], r[2], r[3], 0, 0, cv.width, cv.height); return canvasUrl(cv, 0.85); }

  // ── 끌어서 순서 바꾸기(글 줄 = 손잡이, 사진 = 길게 누르기) ── 끄는 동안 transform 만 쓰고 놓을 때 한 번 자리를 바꾼다
  let srt = null;
  function sortMount() {
    const box = document.getElementById("pf-sort"); if (!box) return;
    const grid = box.classList.contains("pf-grid"), sel = grid ? ".pf-tile" : ".pf-it"; let hold = null;
    const items = () => [...box.querySelectorAll(sel)];
    const sync = () => { const U = pfUI; if (!U) return; const by = new Map(U.draft.map((x) => [String(x.k), x])); U.draft = items().map((el) => by.get(el.dataset.k)); if (grid) items().forEach((el, i) => { el.querySelector(".pf-no").textContent = i + 1; el.setAttribute("aria-label", `${i + 1}번째 사진. 화살표 키로 순서를 바꿔요`); el.querySelector(".pf-tx").setAttribute("aria-label", `${i + 1}번째 사진 지우기`); }); };
    const finish = () => { if (!srt) return; const S = srt; srt = null; S.anim && S.anim.forEach((a) => a.stop()); cancelAnimationFrame(S.raf); box.classList.remove("sorting"); S.el.classList.remove("lift"); S.els.forEach((el) => { el.style.transform = ""; });
      if (S.i !== S.i0) { const o = S.els.filter((x) => x !== S.el); o.splice(S.i, 0, S.el); const tail = grid ? box.querySelector(".pf-tadd") : null; const f = document.activeElement; o.forEach((x) => box.insertBefore(x, tail)); if (f && box.contains(f)) f.focus({ preventScroll: true }); sync(); } };
    const slots = (S) => { const o = S.els.filter((x) => x !== S.el); o.splice(S.i, 0, S.el); const pos = new Map(); if (grid) o.forEach((x, n) => pos.set(x, S.r[n])); else { let y = S.r[0].y; o.forEach((x) => { const q = S.r[S.els.indexOf(x)]; pos.set(x, { x: q.x, y }); y += q.h; }); } return pos; };
    const place = (S) => { const pos = slots(S); S.els.forEach((x, n) => { if (x === S.el) return; const p = pos.get(x), q = S.r[n]; x.style.transform = p.x === q.x && p.y === q.y ? "" : `translate(${p.x - q.x}px,${p.y - q.y}px)`; }); };
    const move = () => { const S = srt; if (!S || S.done) return; S.dx = grid ? S.cx - S.sx : 0; S.dy = S.cy + window.scrollY - S.sy; S.el.style.transform = `translate(${S.dx}px,${S.dy}px)`;
      const me = S.r[S.i0], mx = me.x + me.w / 2 + S.dx, my = me.y + me.h / 2 + S.dy; let best = 0, bd = 1e9; S.r.forEach((q, n) => { const d = Math.hypot(grid ? q.x + q.w / 2 - mx : 0, q.y + q.h / 2 - my); if (d < bd) { bd = d; best = n; } }); if (best !== S.i) { S.i = best; place(S); } };
    const start = (el, e) => { finish(); const els = items(), i = els.indexOf(el); if (els.length < 2) return; const r = els.map((x) => { const q = x.getBoundingClientRect(); return { x: q.left, y: q.top + window.scrollY, w: q.width, h: q.height }; });
      srt = { el, els, r, i0: i, i, cx: e.clientX, cy: e.clientY, sx: e.clientX, sy: e.clientY + window.scrollY, dx: 0, dy: 0, id: e.pointerId }; box.classList.add("sorting"); el.classList.add("lift"); try { el.setPointerCapture(e.pointerId); } catch (x) { /* 이미 뗀 손가락 */ }
      const tick = () => { const S = srt; if (!S || S.done) return; const v = S.cy < 90 ? S.cy - 90 : S.cy > innerHeight - 110 ? S.cy - innerHeight + 110 : 0; if (v) { const y0 = window.scrollY; window.scrollBy(0, clampN(v / 6, -12, 12)); if (window.scrollY !== y0) move(); } S.raf = requestAnimationFrame(tick); }; tick(); };
    const drop = (e) => { clearTimeout(hold && hold.t); hold = null; const S = srt; if (!S || S.done || (e && e.pointerId !== S.id)) return; S.done = true; cancelAnimationFrame(S.raf); const p = slots(S).get(S.el), q = S.r[S.i0], tx = p.x - q.x, ty = p.y - q.y; if (REDUCE.matches) { finish(); return; }
      let left = 2; const end = () => { if (--left === 0 && srt === S) finish(); }, set = () => { S.el.style.transform = `translate(${S.dx}px,${S.dy}px)`; }; S.anim = [spring({ from: S.dx, to: tx, damping: 1, response: 0.28, onUpdate: (v) => { S.dx = v; set(); }, onDone: end }), spring({ from: S.dy, to: ty, damping: 1, response: 0.28, onUpdate: (v) => { S.dy = v; set(); }, onDone: end })]; };
    box.addEventListener("pointerdown", (e) => { if (e.button || (srt && !srt.done)) return; const el = e.target.closest(sel); if (!el || (grid ? e.target.closest(".pf-tx") : !e.target.closest(".pf-grip"))) return;
      if (!grid) { e.preventDefault(); e.target.closest(".pf-grip").focus({ preventScroll: true }); start(el, e); return; }
      hold = { el, x: e.clientX, y: e.clientY, ev: e, mouse: e.pointerType === "mouse" }; if (!hold.mouse) hold.t = setTimeout(() => { if (hold) { const h = hold; hold = null; start(h.el, h.ev); if (navigator.vibrate) navigator.vibrate(8); } }, 260); });
    box.addEventListener("pointermove", (e) => { if (hold) { const far = Math.hypot(e.clientX - hold.x, e.clientY - hold.y); if (hold.mouse && far > 5) { const h = hold; hold = null; start(h.el, h.ev); } else if (!hold.mouse && far > 8) { clearTimeout(hold.t); hold = null; } }
      if (srt && !srt.done && e.pointerId === srt.id) { srt.cx = e.clientX; srt.cy = e.clientY; move(); } });
    box.addEventListener("pointerup", drop); box.addEventListener("pointercancel", drop);
    box.addEventListener("touchmove", (e) => { if (srt && !srt.done) e.preventDefault(); }, { passive: false }); box.addEventListener("contextmenu", (e) => { if (grid) e.preventDefault(); });
    box.addEventListener("keydown", (e) => { const s = { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1 }[e.key]; const at = grid ? e.target.closest(sel) === e.target : e.target.closest(".pf-grip"); if (!s || !at) return; e.preventDefault(); finish(); const el = e.target.closest(sel), els = items(), i = els.indexOf(el), j = i + s; if (j < 0 || j >= els.length) return; const keep = document.activeElement; box.insertBefore(el, s < 0 ? els[j] : els[j].nextSibling); keep.focus(); sync(); });
  }
  const pfGrow = (el) => { el.style.height = "auto"; el.style.height = `${el.scrollHeight + 2}px`; }; // 긴 글은 칸이 아래로 늘어난다
  const pfShowErr = (msg, el) => { const p = document.getElementById("pf-err"); if (!p) return; p.textContent = msg || ""; p.hidden = !msg; $app.querySelectorAll("[aria-invalid]").forEach((x) => x.removeAttribute("aria-invalid")); if (msg && el) { el.setAttribute("aria-invalid", "true"); el.focus(); } };
  const pfAt = (el) => pfUI.draft.findIndex((x) => String(x.k) === el.closest("[data-k]").dataset.k);
  const pfCntSync = () => { const c = document.getElementById("pf-cnt"), U = pfUI, S = PF[U.key]; if (c) c.textContent = S.n ? pfCount(U.key, U.draft) : `${U.draft.length}/${S.max}`; };
  function pfMount() { if (!pfUI || pfUI.hash !== location.hash) return; srt = null; pfUI.key === "photo" ? pcMount() : sortMount(); $app.querySelectorAll(".pf-it textarea").forEach(pfGrow); }
  // 이름은 사람 기록 하나에서 읽는다. 계정 이름과 이미 만들어진 알림 글 속 이름까지 같이 바꿔 옛 이름이 남지 않게 한다.
  function pfRename(t, nm) {
    const old = t.name, m = member(t.memberId); t.name = nm; if (m) m.name = nm; if (!old || old === nm) return;
    const only = !DB.teachers.some((x) => x.id !== t.id && x.name === old) && !DB.members.some((x) => x.id !== t.memberId && x.name === old); if (!only) return;
    const pairs = [[old, nm], [esc(old), esc(nm)]];
    [DB.alerts, DB.cAlerts, DB.tAlerts, DB.audits, DB.audit].forEach((r) => Array.isArray(r) && r.forEach((a) => ["title", "body", "text", "desc", "detail"].forEach((k) => { if (typeof a[k] === "string") a[k] = a[k].split(pairs[k === "body" ? 1 : 0][0]).join(pairs[k === "body" ? 1 : 0][1]); })));
  }
  async function pfSave() {
    const U = pfUI; if (!U || U.busy) return; const key = U.key, S = PF[key], t = teacher(U.tid), v = pfClean(key, U.draft), el = document.getElementById("pf-in"); if (!t) return;
    pfShowErr("");
    const p = Object.assign({}, tProf(t)); let old = [];
    if (key === "photo") {
      const V = pcView; if (!v.url) { pfShowErr("대표 사진은 꼭 있어야 해요. 사진을 골라 주세요."); return; } if (!V || !V.ready) return;
      U.busy = true; const btn = document.getElementById("pf-save"); btn.disabled = true; btn.textContent = "저장하는 중";
      try { const big = await pcCut(V, "big", 1170), round = await pcCut(V, "round", 384); if (pfUI !== U) { URL.revokeObjectURL(big); URL.revokeObjectURL(round); return; }
        old = [p.photo, p.photo_round, p.photo_src].filter((u) => u !== v.url); Object.assign(p, { photo: big, photo_round: round, photo_src: v.url, photo_crop: { big: v.big, round: v.round } }); U.made = U.made.filter((u) => u !== v.url); }
      catch (e) { U.busy = false; btn.disabled = false; btn.textContent = "이 사진으로 정하기"; pfShowErr(e.message); return; }
    } else if (key === "photos") { old = p.photos.map((x) => x.url).filter((u) => !v.includes(u)); p.photos = v.map((url, i) => ({ url, order: i + 1 })); U.made = U.made.filter((u) => !v.includes(u)); }
    else if (key === "certs") { if (v.join("").length > S.sum) { pfShowErr(`자격사항은 합쳐서 ${S.sum}자까지 입력할 수 있어요.`); return; } p.certifications = v.join("\n"); }
    else if (key === "awards" || key === "careers") p[key] = v;
    else {
      if (S.req && !v) { pfShowErr(S.need, el); return; }
      if (S.max && v.length > S.max) { pfShowErr(`${S.max}자까지 입력할 수 있어요.`, el); return; }
      if (key === "name") pfRename(t, v); else if (key === "subject") t.subject = v; else if (key === "intro") p.intro_html = introHtml(v); else if (key === "tag") p.short_intro = v;
      else { const u = key === "insta" ? normInsta(v) : normBlog(v); if (u === null || u.length > S.max) { pfShowErr(S.bad, el); return; } p[PF_FIELD[key]] = u; }
    }
    t.profile = p; pfDrop(); old.filter((u) => /^blob:/.test(u)).forEach((u) => URL.revokeObjectURL(u));
    location.hash = PF_BASE; toast(`${S.t} 저장했어요.`);
  }
  const PF_APP = {
    heroFail(img) { const h = img.closest(".tp-hero"); if (!h) return; h.replaceWith(h.nextElementSibling.content.cloneNode(true)); hdSync(); },
    phFail(img) { const s = document.createElement("span"); s.className = "ph-x"; s.textContent = "사진을 못 불러왔어요"; img.replaceWith(s); },
    pvOpen, pfSave,
    pfLeave() { const go = pfGo; pfGo = null; pfDrop(); closeModal(true); go && go(); },
    pfIn(el) { pfUI.draft = el.value; pfCntSync(); pfShowErr(""); },
    pfRowIn(el) { const U = pfUI, S = PF[U.key], x = U.draft[pfAt(el)]; if (/[\r\n]/.test(el.value)) el.value = oneLine(el.value); x.v = el.value; let msg = "";
      if (S.sum && pfSum(U.draft) > S.sum) { msg = `자격사항은 합쳐서 ${S.sum}자까지 입력할 수 있어요.`; if (!(window.event && window.event.isComposing)) { const ov = pfSum(U.draft) - S.sum; el.value = x.v = oneLine(x.v).slice(0, -ov); } } pfGrow(el); pfCntSync(); pfShowErr(msg); },
    pfRowKey(e, el) { if (e.key !== "Enter" || e.isComposing) return; e.preventDefault(); const r = [...$app.querySelectorAll(".pf-it textarea")], n = r[r.indexOf(el) + 1]; if (n) n.focus(); else if (el.value.trim()) App.pfAdd(); },
    pfNow(b, on) { pfUI.draft[pfAt(b)].now = !!on; [...b.parentNode.children].forEach((x) => { const y = x === b; x.classList.toggle("on", y); x.setAttribute("aria-pressed", y); }); },
    pfAdd() { const U = pfUI, S = PF[U.key]; if (U.draft.length >= S.n) return; if (S.sum && pfSum(U.draft) >= S.sum) { pfShowErr(`자격사항은 합쳐서 ${S.sum}자까지 입력할 수 있어요.`); return; } U.draft.push({ k: ++pfKey, v: "", now: true }); render(); const r = $app.querySelectorAll(".pf-it textarea"); const last = r[r.length - 1]; last.focus({ preventScroll: true }); last.scrollIntoView({ block: "center" }); },
    pfDel(b) { const i = pfAt(b); pfUI.draft.splice(i, 1); render(); const r = $app.querySelectorAll("#pf-sort [data-k]"), n = r[Math.min(i, r.length - 1)]; const f = n ? n.querySelector(".pf-grip") || n : document.getElementById("pf-add"); f && f.focus({ preventScroll: true }); },
    pfPick() { const f = document.getElementById("pf-file"); f.value = ""; f.click(); },
    async pfFiles(inp) { const U = pfUI, all = [...inp.files]; if (!all.length || U.busy) return; const room = PF.photos.n - U.draft.length, cut = Math.max(0, all.length - room), tk = (U.token = {}); let bad = 0, why = ""; U.busy = true; render();
      for (const f of all.slice(0, room)) { try { const url = await photoLoad(f, 1600); if (pfUI !== U || U.token !== tk) { URL.revokeObjectURL(url); return; } U.made.push(url); U.draft.push({ k: ++pfKey, url }); } catch (e) { bad++; why = e.message; } if (pfUI !== U) return; }
      U.busy = false; render(); const msg = [bad ? (bad === 1 ? why : `${bad}개는 사진으로 열 수 없어서 뺐어요.`) : "", cut ? `${pfFull("photos")} ${cut}장은 넣지 않았어요.` : ""].filter(Boolean).join(" "); if (msg) pfShowErr(msg); },
    async pcFile(inp) { const U = pfUI, f = inp.files[0]; if (!f || U.busy) return; const tk = (U.token = {}); U.busy = true; render(); let url = null, err = "";
      try { url = await photoLoad(f, 2400); } catch (e) { err = e.message; } if (pfUI !== U || U.token !== tk) { url && URL.revokeObjectURL(url); return; }
      U.busy = false; if (url) { U.made.push(url); U.isNew = true; U.draft = { url, big: null, round: null }; } render(); if (err) pfShowErr(err); },
    pcTab(k) { const U = pfUI, V = pcView; if (!U || U.tab === k) return; U.tab = k; $app.querySelectorAll(".pc-tabs button").forEach((b) => { const on = b.dataset.tab === k; b.classList.toggle("on", on); b.setAttribute("aria-selected", on); });
      const st = document.getElementById("pc-stage"); st.dataset.tab = k; if (!V || !V.ready) return; document.getElementById("pc-tip").textContent = PC_TIP[k]; pcSet(V, pcTo(k, U.draft[k], V)); },
  };

  // ═══════════════════════════════════════════════════════════════════════════════
  // [구역 v2.84] 멤버십 상태 변화 반응 · 정리 필요 예약 · 선생님 퇴사 정리
  //   센터 멤버십 상세 «시연용: 상태 바꾸기»(passEvent 를 부른다) · #/c/review 정리 필요 예약
  //   #/c/leave/<소속 id> 퇴사 정리(즉시 퇴사·퇴사 예정일) · #/t/leave/<소속 id> 선생님 본인 퇴사
  // ═══════════════════════════════════════════════════════════════════════════════
  let pdUI = null, pdLast = null;
  const pdTo = (p) => (p.expiresAt && p.expiresAt > DB.TODAY ? p.expiresAt : DB.TODAY);
  function passDemoHtml(p) {
    const st = passState(p), dead = !!p.terminatedAt, one = isLessonPass(p); // v3.06: 그룹도 — 처리 카드를 없애 정지·해지 반응을 볼 자리가 여기뿐
    const b = (type, label, on, cls) => `<button type="button" class="btn sm demo pd-btn${cls ? " " + cls : ""}" ${on ? `onclick="App.pdAsk('${p.id}','${type}')"` : "disabled"}>${label}</button>`;
    const last = pdLast && pdLast.pid === p.id ? pdLast : null;
    const asgTxt = { kept: "담당 그대로", ended: "담당 끝(지난 담당으로)", revived: "지난 담당 되살림", inherited: "직전 담당 이어받음", none: "담당 없음 → 센터 할 일", "-": "담당 변화 없음" };
    return `<div class="sec-title">시연용: 상태 바꾸기 <span class="badge b-gray">시연용</span></div>
      <div class="demo-box pd-box">
        <span class="demo-cap">시연용이에요. 실서비스에선 기존 센터관리자에서 이 변화가 들어와요. 여기선 바뀐 뒤에 담당·예약·화면이 어떻게 반응하는지만 봐요.</span>
        <div class="pd-grid">
          ${b("extend", "기간 추가", !dead && !!p.expiresAt)}${b("add", "횟수 추가", !dead)}
          ${b("expire", "만료", !dead && st !== "expired")}${b("exhaust", "소진", !dead && p.remaining > 0)}
          ${st === "frozen" ? b("unfreeze", "정지 풀림", !dead) : b("freeze", "일시정지", !dead && st === "active")}
          ${b("correct", "정정(줄임)", !dead && (p.remaining > 0 || !!p.expiresAt))}
          ${dead ? b("restore", "해지 취소", true) : b("terminate", "해지", true, "pd-danger")}${one ? b("created", "새 멤버십 생김", true) : ""}
        </div>
        ${last ? `<div class="pd-last" role="status"><b>방금: ${PASS_EV[last.r.type]}</b>
          <span>상태 ${PASS_ST_TXT[last.r.before]} → ${PASS_ST_TXT[last.r.after] || "해지"}${one ? ` · ${asgTxt[last.r.asg] || ""}` : ""}${last.r.review ? ` · 정리 필요 예약 ${last.r.review}건` : ""}${last.r.cleared ? ` · 정리 필요 ${last.r.cleared}건 풀림` : ""}${last.r.canceled ? ` · 예약 ${last.r.canceled}건 취소` : ""}${last.r.dropWait ? ` · 대기 ${last.r.dropWait}건 빠짐` : ""}${last.r.restored ? ` · 예약 ${last.r.restored}건 되살림` : ""}</span></div>` : ""}
      </div>`;
  }
  const PASS_ST_TXT = { active: "이용 중", frozen: "일시정지", expired: "기간 만료", exhausted: "횟수 소진" };
  function pdSheetHtml(p, type) {
    const o = pdUI.opt;
    const futs = futureBookingsOfPass(p).filter((b) => b.status === "booked");
    const cur = teacher(assigneeOf(p));
    const curTxt = cur ? `${esc(cur.name)} 선생님` : "담당 없음";
    const chip = (k, v, label) => `<button type="button" class="chip${o[k] === v ? " on" : ""}" aria-pressed="${o[k] === v}" onclick="App.pdOpt('${k}',${JSON.stringify(v).replace(/"/g, "&quot;")})">${label}</button>`;
    const box = (rows) => `<div class="sec-title sm">이렇게 반응해요</div><div class="card flat pd-eff">${rows.filter(([k]) => k !== "담당" || isLessonPass(p)).map(([k, v]) => `<div class="pd-eff-r"><span class="muted">${k}</span><b>${v}</b></div>`).join("")}</div>`;
    const st = passState(p);
    const reviveTxt = () => { const last = lastClosedAsg(p);
      if (passOpenSt(st)) return `${curTxt} 그대로`;
      if (last && ["expired", "exhausted"].includes(last.endReason)) return tActiveById(last.teacherId, passCenter(p)) ? `${esc(tName(last.teacherId))} 선생님 다시 담당` : `담당 없음 (지난 담당 ${esc(tName(last.teacherId))} 선생님 퇴사) → 센터 할 일`;
      return "담당 없음 → 센터 할 일"; };
    let title = PASS_EV[type], body = "", eff = [], go = "바꾸기", danger = false, ready = true;
    if (type === "extend") {
      const to = o.days ? addDays(pdTo(p), o.days) : null; ready = !!to;
      body = `<p class="muted small">지금 만료일 <b>${dlabel(p.expiresAt)}</b>${st === "expired" ? " (지남)" : ""}</p><div class="chips">${chip("days", 30, "+30일")}${chip("days", 60, "+60일")}${chip("days", 90, "+90일")}</div>`;
      eff = [["만료일", to ? `${dlabel(p.expiresAt)} → ${dlabel(to)}` : "—"], ["담당", reviveTxt()], ["잡힌 예약", "그대로 · 늘어난 날짜도 예약 열림"], ["선생님 회원 목록", "만료일 바뀜"]];
    } else if (type === "add") {
      ready = !!o.n;
      body = `<p class="muted small">지금 남은 <b>${p.remaining}회</b> / 총 ${p.total}회</p><div class="chips">${chip("n", 5, "+5회")}${chip("n", 10, "+10회")}${chip("n", 20, "+20회")}</div>`;
      eff = [["남은 횟수", o.n ? `${p.remaining}회 → ${p.remaining + o.n}회` : "—"], ["담당", reviveTxt()], ["잡힌 예약", "그대로"]];
    } else if (type === "expire") {
      body = `<p class="muted small">만료일이 지난 상태로 바꿔요(만료일 → ${dlabel(addDays(DB.TODAY, -1))}).</p>`;
      eff = [["담당", cur ? `${esc(cur.name)} 선생님 → 지난 담당(끝난 회원)` : "없음"], ["잡힌 예약", passBasis() === "class_date" ? (futs.length ? `만료일 뒤 ${futs.length}건 → 정리 필요(자동 취소 안 함)` : "만료일 뒤 예약 없음") : `${futs.length}건 그대로 진행(예약일 기준 센터)`], ["대기 명단", "빠짐"], ["회원 화면의 담당", "빠짐"]];
    } else if (type === "exhaust") {
      body = `<p class="muted small">남은 <b>${p.remaining}회</b>를 다 쓴 상태로 바꿔요.</p>`;
      eff = [["담당", cur ? `${esc(cur.name)} 선생님 → 지난 담당` : "없음"], ["잡힌 예약", futs.length ? `${futs.length}건 그대로 진행(예약 때 잡아 둔 횟수)` : "없음"], ["대기 명단", "빠짐"]];
    } else if (type === "freeze") {
      const to = addDays(DB.TODAY, 14);
      body = `<p class="muted small">오늘부터 <b>${dTie(to)}</b>까지 14일 일시정지해요.</p>`;
      eff = [["담당", `${curTxt} 그대로`], ["예약", "정지 기간엔 새 예약 막힘"], ["정지 기간 예약", (() => { const n = freezeBkList(p, to).length; return n ? `${n}건 취소 · 회원·선생님에게 알림. 센터 할 일에서 골라 되살릴 수 있음` : "없음"; })()], ["선생님 회원 목록", `정지 중 ~${dlabel(to)} 표시`]];
    } else if (type === "unfreeze") {
      body = `<p class="muted small">정지를 오늘 풀어요. 정지한 날 수만큼 만료일이 뒤로 밀려요.</p>`;
      eff = [["담당", `${curTxt} 그대로`], ["예약", "다시 예약 가능"], ["선생님 회원 목록", "정지 중 표시 지움"]];
    } else if (type === "correct") {
      ready = !!(o.cutDays || o.cut);
      const to = o.cutDays && p.expiresAt ? addDays(p.expiresAt, -o.cutDays) : null;
      const left = p.remaining - (o.cut || 0);
      const out = new Set();
      if (to && passBasis() === "class_date") futs.filter((b) => slot(b.slotId).date > to).forEach((b) => out.add(b.id));
      if (o.cut) futs.slice(Math.max(0, left)).forEach((b) => out.add(b.id));
      body = `${p.expiresAt ? `<div class="pd-lbl">만료일 앞당기기 <span class="muted small">지금 ${dlabel(p.expiresAt)}</span></div><div class="chips">${chip("cutDays", 0, "그대로")}${chip("cutDays", 7, "−7일")}${chip("cutDays", 14, "−14일")}${chip("cutDays", 30, "−30일")}</div>` : ""}
        <div class="pd-lbl mt12">횟수 줄이기 <span class="muted small">지금 ${p.remaining}회</span></div><div class="chips">${chip("cut", 0, "그대로")}${[1, 3, 5].filter((n) => n <= p.remaining).map((n) => chip("cut", n, `−${n}회`)).join("")}${p.remaining ? chip("cut", p.remaining, `전부(−${p.remaining})`) : ""}</div>`;
      eff = [["바뀌는 것", `${to ? `만료일 ${dlabel(p.expiresAt)} → ${dlabel(to)}` : ""}${to && o.cut ? " · " : ""}${o.cut ? `남은 ${p.remaining}회 → ${left}회` : ""}` || "—"],
        ["담당", (to && to < DB.TODAY) || (o.cut && left <= 0) ? `0이 됨 → 만료·소진과 같이 지난 담당` : `${curTxt} 그대로`],
        ["범위 밖 예약", out.size ? `${out.size}건 → 센터 할 일의 정리 필요 예약(자동 취소 안 함)` : "없음"]];
    } else if (type === "terminate") {
      danger = true; go = "해지하기";
      const all = futureBookingsOfPass(p);
      body = `<p class="muted small">환불·삭제로 멤버십을 없애요. 남은 횟수는 돌려주지 않아요(멤버십 자체가 없어짐).</p>`;
      eff = [["담당", cur ? `${esc(cur.name)} 선생님 → 끝(해지)` : "없음"], ["앞으로 잡힌 예약", all.length ? `${all.length}건 취소 · 회원·선생님에게 알림` : "없음"], ["화면", "회원·선생님 화면에서 빠짐"]];
    } else if (type === "restore") {
      const e = p.ended || { n: 0, bks: [] };
      body = `<p class="muted small">해지나 환불을 되돌려요. ${e.n}회가 돌아와요.</p>`;
      eff = [["담당", "해지 전 담당이 재직 중이면 되살림"], ["취소됐던 예약", e.bks.length ? `${e.bks.length}건 중 자리가 비어 있는 것만 되살림` : "없음"], ["못 되살린 예약", "센터·회원에게 다시 잡아 달라고 알림"]];
    } else if (type === "created") {
      const prevT = cur || teacher((lastClosedAsg(p) || {}).teacherId);
      title = "새 1:1 멤버십 생김"; go = "새 멤버십 만들기";
      body = `<p class="muted small">${esc(memberName(p.memberId))} 회원에게 ${esc(p.name)} 상품이 한 장 더 생긴 것으로 해요. 생긴 뒤의 반응만 봐요.</p>`;
      eff = [["담당", prevT ? (tActiveById(prevT.id, passCenter(p)) ? `직전 담당 ${esc(prevT.name)} 선생님 이어받음 + 센터 알림(바꿀 수 있어요)` : `직전 담당 ${esc(prevT.name)} 선생님 퇴사 → 담당 없음 + 센터 할 일`) : "담당 없음 → 센터 할 일에 담당 정하기로 올라감"]];
    }
    return `<div class="mh-sheet pd-sheet"><h3>${title} <span class="badge b-gray">시연용</span></h3>
      <p class="muted small asg-sub">${esc(memberName(p.memberId))} · ${esc(p.name)}</p>
      ${body}${box(eff)}
      <div class="btn-row mt12"><button type="button" class="btn ghost" onclick="App.closeModal()">취소</button>
        <button type="button" class="btn ${danger ? "danger" : "primary"}" id="pd-go" ${ready ? "" : "disabled"} onclick="App.pdDo()">${go}</button></div></div>`;
  }
  function pdApply(p, type, o) {
    if (type === "extend") return passEvent(p, { type, to: addDays(pdTo(p), o.days) });
    if (type === "add") return passEvent(p, { type, n: o.n });
    if (type === "freeze") return passEvent(p, { type, to: addDays(DB.TODAY, 14) });
    if (type === "correct") return passEvent(p, { type, to: o.cutDays && p.expiresAt ? addDays(p.expiresAt, -o.cutDays) : null, cut: o.cut || 0 });
    if (type === "created") {
      const prod = DB.products.find((x) => x.id === p.productId) || {};
      const n = prod.sessions || p.total;
      const np = { id: nid("ps"), memberId: p.memberId, centerId: passCenter(p), productId: p.productId, name: p.name, kind: p.kind, total: n, remaining: 0,
        unitPrice: p.unitPrice, purchasePrice: p.purchasePrice, listPrice: p.listPrice, expiresAt: prod.validityDays ? addDays(DB.TODAY, prod.validityDays) : (p.expiresAt ? addDays(DB.TODAY, 90) : null), demo: true };
      np.settleBase = calcSettleBase(np).base;
      DB.passes.push(np);
      applyLedger(np, n, "purchase", `${esc(p.name)} · 시연용 새 멤버십`);
      const r = passEvent(np, { type: "created" }); r.np = np; return r;
    }
    return passEvent(p, { type });
  }

  // ── 정리 필요 예약(센터 정정으로 범위 밖이 된 예약) ──
  const cReviewBks = () => DB.bookings.filter((b) => b.review && !b.review.done && ["booked", "confirm_wait"].includes(b.status)
    && slot(b.slotId) && !isPast(slot(b.slotId)) && passCenter(pass(b.passId)) === DB.center.id)
    .sort((x, y) => slotAt(slot(x.slotId)) - slotAt(slot(y.slotId)));
  const REVIEW_WHY = (b) => b.review.reason === "count" ? `남은 횟수(${b.review.remaining}회)보다 많이 잡힌 예약` : `만료일(${dlabel(b.review.expiresAt)}) 뒤 수업`;
  function vCShort() {
    const list = cShortReps();
    return shell("c", "횟수가 모자란 수업", `
      <div class="banner">${icb("info")}<span>수업은 했는데 멤버십에 <b>남은 횟수가 없어</b> 끝내지 못한 수업이에요. 정하기 전까지 선생님 정산에 안 들어가요.</span></div>
      ${list.length ? `<div class="cards mt12">${list.map((r) => { const b = DB.bookings.find((x) => x.id === r.bookingId), p = passForReport(r, b), s = slot(r.slotId) || slot(b.slotId);
        return `<div class="card rv-card"><div class="row fp-row">${av("m", rpMid(r), "m")}<span class="grow"><b>${esc(r.member)}</b> <span class="muted small">${esc(p.name)} · 남은 ${p.remaining}회</span></span><span class="badge b-warn">${r.noshow ? "결석(노쇼)" : "횟수 모자람"}</span></div>
          <div class="mt4"><b>${dlabel(s.date)} ${t12(s.time)}</b> <span class="muted small">${ttl(clsTitle(s.classId))} · ${slotTeacherName(s)} 선생님</span></div>
          <div class="btn-row mt8"><button type="button" class="btn sm primary" onclick="App.shortAsk('${r.id}','add')">횟수 추가하고 끝내기</button>
            <button type="button" class="btn sm ghost" onclick="App.shortAsk('${r.id}','none')">횟수 안 깎고 끝내기</button></div></div>`; }).join("")}</div>`
        : `<div class="card flat mt12"><p class="muted">횟수가 모자란 수업이 없어요.</p></div>`}`, { back: true, backTo: "#/c/home" });
  }
  function vCReview() {
    const list = cReviewBks();
    return shell("c", "정리 필요 예약", `
      <div class="banner">${icb("info")}<span>멤버십 정정·만료로 <b>쓸 수 있는 범위 밖</b>이 된 예약이에요. 자동으로 취소하지 않았어요. 회원과 이야기한 뒤 취소하거나 그대로 두세요.</span></div>
      ${list.length ? `<div class="cards mt12">${list.map((b) => { const s = slot(b.slotId), p = pass(b.passId);
        return `<div class="card rv-card"><div class="row fp-row">${av("m", b.memberId, "m")}<span class="grow"><b>${esc(memberName(b.memberId))}</b> <span class="muted small">${esc(p ? p.name : "")}</span></span><span class="badge b-warn">정리 필요</span></div>
          <div class="mt4"><b>${dlabel(s.date)} ${t12(s.time)}</b> <span class="muted small">${ttl(clsTitle(s.classId))} · ${slotTeacherName(s)} 선생님</span></div>
          <div class="muted small mt4">${REVIEW_WHY(b)}</div>
          <div class="btn-row mt8"><button type="button" class="btn sm ghost" onclick="App.rvKeep('${b.id}')">그대로 두기</button>
            <button type="button" class="btn sm danger-ghost" onclick="App.rvCancelAsk('${b.id}')">예약 취소</button>
            ${p ? `<a class="btn sm ghost" href="#/c/pass/${p.id}">멤버십 ›</a>` : ""}</div></div>`; }).join("")}</div>`
        : `<div class="card flat mt12"><p class="muted">정리할 예약이 없어요.</p></div>`}`, { back: true, backTo: "#/c/home" });
  }

  // v3.06: 정지 창에서 하나씩 고르던 «취소·유지»를 센터 할 일로 옮김
  function vCFreezeBks() {
    const list = cFreezeBks();
    return shell("c", "일시정지로 취소한 예약", `
      <div class="banner">${icb("info")}<span>멤버십이 멈춘 동안 잡혀 있던 예약이에요. <b>모두 취소됐고 횟수는 그대로</b>예요. 그래도 하기로 한 수업만 다시 살려 주세요.</span></div>
      ${list.length ? `<div class="cards mt12">${list.map(({ p, f, b, s }) => `<div class="card rv-card"><div class="row fp-row">${av("m", b.memberId, "m")}<span class="grow"><b>${esc(memberName(b.memberId))}</b> <span class="muted small">${esc(p.name)}</span></span><span class="badge b-gray">취소됨</span></div>
          <div class="mt4"><b>${dlabel(s.date)} ${t12(s.time)}</b> <span class="muted small">${ttl(clsTitle(s.classId))} · ${slotTeacherName(s)} 선생님</span></div>
          <div class="muted small mt4">${dTie(f.planTo)}까지 일시정지</div>
          <div class="btn-row mt8"><button type="button" class="btn sm ghost" onclick="App.fzSeen('${b.id}')">취소로 두기</button>
            <button type="button" class="btn sm primary" onclick="App.fzKeepOne('${b.id}')">수업 그대로 하기</button></div></div>`).join("")}</div>
        ${list.length > 1 ? `<button type="button" class="btn ghost mt12" onclick="App.fzSeen()">${list.length}건 모두 취소로 두기</button>` : ""}`
        : `<div class="card flat mt12"><p class="muted">일시정지로 취소한 예약이 없어요.</p></div>`}`, { back: true, backTo: "#/c/home" });
  }

  // ── 선생님 퇴사 정리 ──
  let lvUI = null;
  function lvInit(aid, by) {
    if (lvUI && lvUI.aid === aid) return lvUI;
    const L = leaveOfAffil(aid);
    lvUI = { aid, by, mode: L && L.status === "planned" ? L.mode : "now", date: L && L.status === "planned" ? L.date : addDays(DB.TODAY, 3),
      cls: Object.assign({}, L && L.plan ? L.plan.cls : {}), mem: Object.assign({}, L && L.plan ? L.plan.mem : {}), all: false, dateEdit: false };
    return lvUI;
  }
  const lvPickBtn = (kind, key, tid) => `<button type="button" class="lv-pick${tid ? " on" : ""}" onclick="App.lvPickAsk('${kind}','${key}')">${tid ? `${av("t", tid, "s")}<span>${honT(teacher(tid) || { name: tName(tid) })}</span>` : `<span class="muted">넘기지 않음</span>`}<span class="chev" aria-hidden="true">›</span></button>`;
  // 퇴사 뒤에도 남은 것 — 아직 이 선생님 담당인 수업 / 이 퇴사로 담당이 끝나 지금 담당 없는 회원
  function lvLeftovers(L, tid) {
    const classes = DB.classes.filter((c) => c.teacherId === tid && c.status !== "closed" && classCenter(c) === DB.center.id);
    const asgs = (DB.assigns || []).filter((a) => a.teacherId === tid && a.to && a.endReason === "teacher_left").map((a) => ({ a, p: pass(a.passId) }))
      .filter((x) => x.p && passOpenSt(passState(x.p)) && !assigneeOf(x.p) && passCenter(x.p) === DB.center.id)
      .sort((x, y) => memberName(x.p.memberId).localeCompare(memberName(y.p.memberId), "ko"));
    return { classes, asgs, bks: leaveOrphanBks(L) };
  }
  function lvEditorHtml(sc, U, tid, cut, done) {
    const plan = { cls: U.cls, mem: U.mem };
    const fut = (c) => DB.slots.filter((s) => s.classId === c.id && s.status === "scheduled" && (cut ? s.date > cut : !isPast(s)));
    const memSet = sc.asgs.filter((x) => U.mem[x.p.id]).length;
    const rows = U.all ? sc.asgs : sc.asgs.slice(0, 6);
    const dests = sc.bks.map((b) => ({ b, d: leaveBkDest(plan, b) }));
    const nCls = dests.filter((x) => x.d.kind === "cls").length, nMem = dests.filter((x) => x.d.kind === "mem").length, nNone = dests.length - nCls - nMem;
    const destTxt = (d) => d.kind === "none" ? `<span class="lv-none">넘길 사람 없음 → 센터 할 일</span>` : `${esc(tName(d.tid))} 선생님${d.consent ? " (회원 동의)" : " (알림)"}`;
    const movedCls = sc.classes.filter((c) => U.cls[c.id]);
    const cutTxt = cut ? `${dTie(cut)}까지` : "지금까지";
    return `<div class="sec-title">① 수업 넘기기 <span class="muted small">${sc.classes.length}개</span></div>
      ${sc.classes.length ? `<div class="card flat lv-list">${sc.classes.map((c) => { const f = fut(c);
        return `<div class="lv-row"><span class="grow"><b>${ttl(c.title)}</b> <span class="badge ${c.kind === "private" ? "b-rose" : "b-blue"}">${c.kind === "private" ? "1:1" : "그룹"}</span>
          <div class="muted small mt4">넘길 수업 ${f.length}회 · 예약 ${f.reduce((a, s) => a + seatCount(s.id), 0)}건</div></span>${lvPickBtn("cls", c.id, U.cls[c.id])}</div>`; }).join("")}</div>`
        : `<div class="card flat"><p class="muted">넘길 수업이 없어요.</p></div>`}
      <div class="sec-title">② 담당 회원 넘기기 <span class="muted small">${sc.asgs.length}명</span></div>
      ${sc.asgs.length ? `<div class="card flat lv-list">
        <div class="lv-row lv-bulk"><span class="grow"><b>한 선생님에게 모두 넘기기</b><div class="muted small mt4">고르면 아래 회원 전부 그 선생님이 맡아요. 그다음 회원별로 바꿀 수 있어요</div></span>
          <button type="button" class="btn sm ghost" onclick="App.lvPickAsk('bulk','all')">선생님 고르기</button></div>
        ${rows.map((x) => `<div class="lv-row lv-mem">${av("m", x.p.memberId, "m")}<span class="grow"><b>${esc(memberName(x.p.memberId))}</b> <span class="muted small">${esc(x.p.name)}</span>
          <div class="muted small">${seg([`남은 ${x.p.remaining}회`, x.p.expiresAt ? `${dTie(x.p.expiresAt)}까지` : "기간 제한 없음"])}</div></span>${lvPickBtn("mem", x.p.id, U.mem[x.p.id])}</div>`).join("")}
        ${sc.asgs.length > 6 ? `<button type="button" class="lv-more" onclick="App.lvAll()">${U.all ? "접기" : `나머지 ${sc.asgs.length - 6}명 보기`}</button>` : ""}
      </div>
      <p class="muted small lv-cnt">정함 <b>${memSet}명</b> · 못 정함 <b>${sc.asgs.length - memSet}명</b>${sc.asgs.length - memSet ? "<br>못 정한 회원은 담당이 없어져 예약이 막히고 센터 할 일로 올라가요" : ""}</p>`
        : `<div class="card flat"><p class="muted">${done ? "담당 없는 회원이 없어요." : "담당 회원이 없어요."}</p></div>`}
      <div class="sec-title">③ 남은 예약 <span class="muted small">${sc.bks.length}건</span></div>
      <div class="card flat">
        ${sc.bks.length ? `<div class="lv-sum"><span>수업과 함께 <b>${nCls}</b></span><span>담당 따라 <b>${nMem}</b></span><span class="${nNone ? "lv-none" : ""}">넘길 사람 없음 <b>${nNone}</b></span></div>
        ${dests.slice(0, 5).map(({ b, d }) => { const s = slot(b.slotId); return `<div class="slot">${av("m", b.memberId, "m")}<span class="grow"><b>${dlabel(s.date)} ${t12(s.time)}</b> <span class="muted small">${ttl(clsTitle(s.classId))} · ${esc(memberName(b.memberId))}</span>
          <div class="small mt4">→ ${destTxt(d)}</div></span></div>`; }).join("")}${dests.length > 5 ? `<p class="muted small mt8">외 ${dests.length - 5}건</p>` : ""}
        <p class="muted small mt8">1:1은 회원이 동의해야 넘어가고, 수업 전까지 답이 없으면 그 수업은 취소돼요(횟수 안 깎임). 그룹은 알림만.</p>`
        : `<p class="muted">${cut ? `${dlabel(cut)} 뒤` : "앞으로"} 잡힌 예약이 없어요.</p>`}
      </div>
      <div class="sec-title">정산 몫</div>
      <div class="card flat lv-settle">
        <div class="pd-eff-r"><span class="muted">${cutTxt} 수업</span><b>${esc(tName(tid))} 선생님 몫 그대로</b></div>
        ${movedCls.map((c) => `<div class="pd-eff-r"><span class="muted">${ttl(c.title)} · ${cut ? dTie(addDays(cut, 1)) : "지금"}부터 ${fut(c).length}회</span><b>${esc(tName(U.cls[c.id]))} 선생님 몫</b></div>`).join("")}
        <p class="muted small mt8">정산은 실제로 수업한 선생님 몫이에요. 넘긴 시점 앞 수업은 기록·정산이 바뀌지 않아요.</p>
      </div>`;
  }
  function vCLeave(aid) {
    const a = affilById(aid);
    if (!a || a.centerId !== DB.center.id || a.role !== "teacher") return vCTeachers();
    const t = DB.teachers.find((x) => x.memberId === a.memberId);
    if (!t) return vCTeachers();
    const L = leaveOfAffil(aid);
    if (a.status !== "active" && !(L && L.status === "done")) return shell("c", "퇴사 정리", `<div class="card"><b>${esc(t.name)} 선생님</b><div class="muted small mt4">${a.status === "left" ? `${dlabel(a.endedAt)} 소속이 끝났어요.` : "재직 중인 선생님이 아니에요."}</div></div>`, { back: true, backTo: `#/c/teacher/${aid}` });
    const U = lvInit(aid, "center");
    const head = `<div class="card lv-head">${av("t", t.id, "l")}<div class="grow"><b class="asg-big">${esc(t.name)} 선생님</b>
      <div class="muted small mt4">${esc(t.subject || "")} · ${L && L.status === "done" ? `${dlabel(L.endedOn)} 퇴사${L.mode === "now" ? "(즉시)" : ""}` : L && L.status === "planned" ? `퇴사 예정 · ${dTie(L.date)}까지 근무` : "재직 중"}${L && L.by === "self" ? " · 본인 신청" : ""}</div></div>
      <span class="badge ${L && L.status === "done" ? "b-gray" : L ? "b-warn" : "b-green"}">${L && L.status === "done" ? "퇴사함" : L ? "퇴사 예정" : "재직"}</span></div>`;
    if (L && L.status === "done") {
      const lo = lvLeftovers(L, t.id);
      const r = L.result || {};
      const any = lo.classes.length || lo.asgs.length;
      return shell("c", "퇴사 정리", `${head}
        <div class="card flat lv-res"><div class="sec-title sm">처리한 것</div>
          <div class="pd-eff-r"><span class="muted">넘긴 수업</span><b>${r.cls || 0}개</b></div>
          <div class="pd-eff-r"><span class="muted">넘긴 담당 회원</span><b>${r.mem || 0}명</b></div>
          <div class="pd-eff-r"><span class="muted">담당 없음이 된 회원</span><b>${r.memNone || 0}명</b></div>
          <div class="pd-eff-r"><span class="muted">새 선생님에게 간 예약</span><b>${(r.bkCls || 0) + (r.bkMem || 0)}건</b></div>
          <div class="pd-eff-r"><span class="muted">${L.mode === "now" ? "지금" : dTie(r.from || addDays(L.endedOn, 1))}부터</span><b>새 담당 · 새 선생님 몫</b></div></div>
        ${any || lo.bks.length ? `<div class="banner warn">${icb("users")}<span><b>아직 정리할 게 남았어요</b><br>넘길 선생님을 고르고 '고른 대로 넘기기'를 누르세요. 그대로 두면 담당 없는 회원은 예약이 막혀 있어요.</span></div>
          ${lvEditorHtml(lo, U, t.id, L.mode === "now" ? null : L.endedOn, true)}
          <button type="button" class="btn primary mt12" onclick="App.lvAfter()">고른 대로 넘기기</button>`
          : `<div class="card flat mt12"><p class="muted">남은 수업·담당 회원·예약이 없어요. 퇴사 정리가 끝났어요.</p></div>`}
        ${!L.centerSeen && !leaveLeft(L).any ? `<button type="button" class="btn ghost mt8" onclick="App.lvSeen()">확인했어요 (할 일에서 빼기)</button>` : ""}`, { back: true, backTo: `#/c/teacher/${aid}` });
    }
    const planned = L && L.status === "planned";
    const cut = U.mode === "date" ? U.date : null;
    const sc = tLeaveScope(t.id, cut);
    const modeSeg = `<div class="seg" role="radiogroup" aria-label="퇴사 방식">
        <button type="button" role="radio" aria-checked="${U.mode === "now"}" class="${U.mode === "now" ? "on" : ""}" onclick="App.lvSet('mode','now')">즉시 퇴사</button>
        <button type="button" role="radio" aria-checked="${U.mode === "date"}" class="${U.mode === "date" ? "on" : ""}" onclick="App.lvSet('mode','date')">퇴사 예정일</button></div>`;
    const dateBox = `${dpHtml("lv-date", { value: U.date, min: addDays(DB.TODAY, 1), onChange: "lvSet('date','{v}')", label: "마지막 근무일" })}
      <p class="muted small mt8"><b>${dTie(U.date)}</b>까지 수업 그대로 → <b>${dTie(addDays(U.date, 1))}</b>부터 새 담당이에요.</p>`;
    return shell("c", "퇴사 정리", `${head}
      ${planned ? `<div class="banner warn">${icb("cal")}<span><b>${dTie(L.date)}까지 근무 · ${dTie(addDays(L.date, 1))}부터 새 담당</b><br>그날까지는 수업·담당·예약이 그대로예요. 아래에서 넘길 선생님을 미리 정해 두세요.</span></div>
        <div class="lv-acts">
          <button type="button" class="btn sm ghost" onclick="App.lvDateEdit()">예정일 바꾸기</button>
          <button type="button" class="btn sm ghost" onclick="App.lvNowAsk()">즉시 퇴사로 앞당기기</button>
          <button type="button" class="btn sm danger-ghost" onclick="App.lvCancelAsk()">퇴사 예정 취소</button></div>
        ${U.dateEdit ? `<div class="card mt8">${dateBox}<button type="button" class="btn primary mt8" onclick="App.lvDateSave()">예정일 저장</button></div>` : ""}
        <div class="demo-box lv-sim"><span class="demo-cap">시연용이에요. 날짜를 넘겨 보며 예정일 전후를 확인해요. 실서비스에선 날짜가 지나면 자동으로 처리돼요</span>
          <button type="button" class="btn sm demo" onclick="App.lvSim('before')">${ici("fwd")}예정일 전날(${dlabel(addDays(L.date, -1))})이 됐다고 치기</button>
          <button type="button" class="btn sm demo" onclick="App.lvSim('after')">${ici("fwd")}예정일 다음 날(${dlabel(addDays(L.date, 1))})이 됐다고 치기</button>
          ${lvUI.simMsg ? `<p class="pd-last" role="status">${lvUI.simMsg}</p>` : ""}</div>`
        : `<div class="sec-title">퇴사 방식</div>${modeSeg}
        <div class="card flat mt8">${U.mode === "now" ? `<p class="muted small" style="margin:0"><b>오늘(${dlabel(DB.TODAY)})로 끝나요.</b> 지금 이후 수업·담당 회원을 바로 넘기고, 못 넘긴 회원은 담당 없음이 돼요.</p>` : dateBox}</div>`}
      ${lvEditorHtml(sc, U, t.id, planned ? L.date : cut, false)}
      ${planned ? `<button type="button" class="btn primary mt16" onclick="App.lvPlanSave()">넘길 사람 저장</button>`
        : `<button type="button" class="btn primary mt16" onclick="App.lvDoAsk()">${U.mode === "now" ? "즉시 퇴사 처리" : `${dlabel(U.date)} 퇴사 예정으로 정하기`}</button>`}
      <p class="muted small mt8">지난 수업·정산·보고 기록은 그대로 남아요.</p>`, { back: true, backTo: `#/c/teacher/${aid}` });
  }
  function lvPickHtml(kind, key) {
    const a = affilById(lvUI.aid); const t = DB.teachers.find((x) => x.memberId === a.memberId);
    const cur = kind === "cls" ? lvUI.cls[key] : kind === "mem" ? lvUI.mem[key] : null;
    const c = kind === "cls" ? cls(key) : null, p = kind === "mem" ? pass(key) : null;
    const ts = activeTeachers().filter((x) => x.id !== t.id).sort((x, y) => (x.subject === t.subject ? 0 : 1) - (y.subject === t.subject ? 0 : 1) || x.name.localeCompare(y.name, "ko"));
    const row = (x) => `<button type="button" class="mh-row asg-row${x.id === cur ? " on" : ""}" role="radio" aria-checked="${x.id === cur}" data-q="${esc((x.name + " " + (x.subject || "")).toLowerCase())}" onclick="App.lvPick('${x.id}')">
      ${av("t", x.id, "m")}<span class="mh-r-main"><span class="mh-r-nm">${esc(x.name)} 선생님</span><span class="mh-r-sub">${esc(x.subject || "")} · 담당 회원 ${asgCount(x.id)}명</span></span>
      <span class="mh-r-side"><span class="asg-ck" aria-hidden="true"></span></span></button>`;
    return `<div class="mh-sheet asg-sheet lv-sheet"><h3>${kind === "bulk" ? "담당 회원 모두 넘길 선생님" : kind === "cls" ? "수업 넘길 선생님" : "담당 넘길 선생님"}</h3>
      ${kind === "mem" ? `<div class="fp-row asg-sub">${av("m", p.memberId, "s")}<span class="muted small grow">${esc(memberName(p.memberId))} · ${esc(p.name)}</span></div>` : `<p class="muted small asg-sub">${kind === "cls" ? ttl(c.title) : `${esc(t.name)} 선생님 담당 회원 전부`}</p>`}
      <div class="mh-q-wrap"><label class="mh-q"><span class="mh-q-ic">${IC.search}</span><input class="mh-q-in" id="asg-q" type="search" autocomplete="off" placeholder="선생님 이름 찾기" oninput="App.asgFilter(this.value)" aria-label="선생님 이름 찾기"></label></div>
      ${kind !== "bulk" ? `<button type="button" class="mh-row asg-row lv-nopick${cur ? "" : " on"}" role="radio" aria-checked="${!cur}" data-q="" onclick="App.lvPick('')">${avIcon("ban", "m")}
        <span class="mh-r-main"><span class="mh-r-nm">넘기지 않음</span><span class="mh-r-sub">${kind === "cls" ? "수업은 담당 없이 멈춰요(예약 안 받음)" : "담당이 없어져 예약이 막히고 센터 할 일로 올라가요"}</span></span><span class="mh-r-side"><span class="asg-ck" aria-hidden="true"></span></span></button>` : ""}
      <div class="mh-rows" data-g="same">${ts.map(row).join("")}</div>
      <p class="muted small mh-none" id="asg-none" hidden>찾는 선생님이 없어요.</p>
      <div class="btn-row mt12"><button type="button" class="btn ghost" onclick="App.closeModal()">닫기</button></div></div>`;
  }
  // 선생님 본인 퇴사 — 즉시 / 예정일. 넘기기는 센터가 한다(센터 알림 + 할 일 «퇴사 정리»)
  let tlvUI = null;
  function vTLeave(aid) {
    const a = affilById(aid);
    if (!a || a.memberId !== myAccount() || a.role !== "teacher") return vTCenters();
    const c = centerOf(a.centerId);
    const L = leaveOfAffil(aid);
    if (!tlvUI || tlvUI.aid !== aid) tlvUI = { aid, mode: L && L.status === "planned" ? L.mode : "now", date: L && L.status === "planned" ? L.date : addDays(DB.TODAY, 7), dateEdit: false };
    const U = tlvUI;
    const t = teacher(DB.me.teacher);
    const sc = t ? tLeaveScope(t.id, null, a.centerId) : { classes: [], asgs: [], bks: [] };
    const info = `<div class="card flat lv-res">
      <div class="pd-eff-r"><span class="muted">맡은 수업</span><b>${sc.classes.length}개</b></div>
      <div class="pd-eff-r"><span class="muted">1:1 담당 회원</span><b>${new Set(sc.asgs.map((x) => x.p.memberId)).size}명</b></div>
      <div class="pd-eff-r"><span class="muted">앞으로 잡힌 예약</span><b>${sc.bks.length}건</b></div>
      <p class="muted small mt8">센터가 다른 선생님에게 넘겨요. 넘기기 전에 퇴사하면 담당 회원은 배정 중이 되어 예약이 막혀요. 지난 수업·정산 기록은 그대로 남아요.</p></div>`;
    if (L && L.status === "done") return shell("t", "퇴사", `<div class="card"><b>${esc(c.name)}</b><div class="muted small mt4">${dlabel(L.endedOn)} 퇴사했어요 · 기록은 계속 볼 수 있어요.</div></div>`, { back: true, backTo: `#/t/settings/center/${aid}` });
    if (L && L.status === "planned") return shell("t", "퇴사", `<div class="card"><b>${esc(c.name)}</b></div>
      <div class="banner warn">${icb("cal")}<span><b>${dTie(L.date)}까지 근무 · 그다음 날 퇴사</b><br>그날까지 수업은 그대로예요. 센터에 알림이 갔어요.</span></div>
      <div class="lv-acts"><button type="button" class="btn sm ghost" onclick="App.tlvDateEdit()">예정일 바꾸기</button>
        <button type="button" class="btn sm ghost" onclick="App.tlvNowAsk()">즉시 퇴사로 앞당기기</button>
        <button type="button" class="btn sm danger-ghost" onclick="App.tlvCancel()">퇴사 예정 취소</button></div>
      ${U.dateEdit ? `<div class="card mt8">${dpHtml("tlv-date", { value: U.date, min: addDays(DB.TODAY, 1), onChange: "tlvSet('date','{v}')", label: "마지막 근무일" })}<button type="button" class="btn primary mt8" onclick="App.tlvDateSave()">예정일 저장</button></div>` : ""}
      ${info}`, { back: true, backTo: `#/t/settings/center/${aid}` });
    return shell("t", "퇴사", `<div class="card"><b>${esc(c.name)}</b> <span class="muted small">에서 퇴사</span></div>
      <div class="sec-title">퇴사 방식</div>
      <div class="seg" role="radiogroup" aria-label="퇴사 방식">
        <button type="button" role="radio" aria-checked="${U.mode === "now"}" class="${U.mode === "now" ? "on" : ""}" onclick="App.tlvSet('mode','now')">즉시 퇴사</button>
        <button type="button" role="radio" aria-checked="${U.mode === "date"}" class="${U.mode === "date" ? "on" : ""}" onclick="App.tlvSet('mode','date')">퇴사 예정일</button></div>
      <div class="card flat mt8">${U.mode === "now" ? `<p class="muted small" style="margin:0"><b>오늘(${dlabel(DB.TODAY)})로 끝나요.</b> 센터에 바로 알림이 가요.</p>`
        : `${dpHtml("tlv-date", { value: U.date, min: addDays(DB.TODAY, 1), onChange: "tlvSet('date','{v}')", label: "마지막 근무일" })}<p class="muted small mt8"><b>${dTie(U.date)}</b>까지 수업해요. 다음 날부터 센터가 정한 선생님이 맡아요.</p>`}</div>
      ${info}
      <button type="button" class="btn danger mt16" onclick="App.tlvDoAsk()">${U.mode === "now" ? "오늘로 퇴사하기" : `${dTie(U.date)}까지 근무하고 퇴사`}</button>`, { back: true, backTo: `#/t/settings/center/${aid}` });
  }
  const tAlertPassed = (a) => !!a.until && a.until < DB.TODAY;
  const tAlertsOpen = () => (DB.tAlerts || []).filter((a) => a.teacherId === DB.me.teacher && !a.ack && !a.info && !tAlertPassed(a));
  function vCPass(id) {
    const p = pass(id);
    if (!p) { location.replace("#/c/home"); return vCHome(); }
    // v2.67 🔴: 목록만 센터로 걸러 두고 상세 라우트엔 소유권 검사가 없어, ct1 직원이 ct2 멤버십의
    // 상세를 그대로 열었다. 그래서 상세에도 센터를 건다.
    if (passCenter(p) !== DB.center.id) { toast(`다른 센터에서 산 멤버십이라 여기서는 볼 수 없어요.`); location.replace("#/c/home"); return vCHome(); }
    const fz = openFreeze(p);
    const fut = futureBookingsOfPass(p);
    const lines = DB.slines.filter((l) => l.passId === p.id && isLesson(l) && l.status !== "removed");
    const pushedN = lines.filter((l) => l.pushed).length;
    const base = passSettleBase(p);
    const led = DB.ledger.filter((x) => x.passId === p.id).slice().reverse();
    const aus = auditsOf(p.id);
    return shell("c", `${esc(memberName(p.memberId))} · ${esc(p.name)}`, `
      <div class="card"><div class="row fp-row">${av("m", p.memberId, "l")}<span class="grow"><b>${esc(p.name)}</b>
        <div class="muted small">${seg([esc(memberName(p.memberId)), p.kind === "private" ? "개인 1:1" : "그룹", `${dlabel(passBuyDate(p))} 구매`])}</div>
        <div class="mt8">${passStBadge(p)}${(p.payments || []).length > 1 ? `<span class="badge b-gray">분할결제</span>` : ""}</div></span>
        <span style="text-align:right"><b class="big">${p.remaining}</b><div class="muted small">/ 총 ${p.total}회</div></span></div>
        <div class="divider"></div>
        <div class="row" style="justify-content:space-between"><span class="muted">유효기간</span><b>${p.expiresAt ? dlabel(p.expiresAt) : "기간 제한 없음"}</b></div>
        <div class="row mt8" style="justify-content:space-between"><span class="muted">결제방식</span><b>${billingLabel(p)}${isSubBilling(p) ? ` · ${p.cycleNo || 1}번째 결제` : ""}</b></div>
        ${p.shared ? `<div class="row mt8" style="justify-content:space-between"><span class="muted">공유 멤버십</span><b style="text-align:right">함께 쓰는 사람: ${(p.companions || []).length ? esc((p.companions || []).map(memberName).join(", ")) : "아직 없음"}</b></div>` : ""}
        ${isSubBilling(p) ? `<div class="demo-box"><span class="demo-cap">시연용이에요. 실서비스에선 결제사에서 갱신 결제 성공 신호가 오면 처리돼요(새 멤버십 1장 · 이월 없음)</span><button type="button" class="btn sm demo" onclick="App.subRenew('${p.id}')">${ici("fwd")}다음 달 갱신 결제 신호</button></div>` : ""}
      </div>

      ${asgPassCardHtml(p)}
      ${(() => { const n = cReviewBks().filter((b) => b.passId === p.id).length; return n ? `<a class="banner warn lv-link" href="#/c/review">${icb("cal")}<span><b>정리 필요 예약 ${n}건</b><br>만료·정정으로 쓸 수 있는 범위 밖이 된 예약이에요 ›</span></a>` : ""; })()}
      ${(() => { const n = cFreezeBks().filter((x) => x.p.id === p.id).length; return n ? `<a class="banner warn lv-link" href="#/c/review/freeze">${icb("cal")}<span><b>일시정지로 취소한 예약 ${n}건</b><br>그대로 할 수업이 있으면 골라서 되살려요 ›</span></a>` : ""; })()}
      ${passRedo(p).length ? `<div class="banner warn">${icb("cal")}<span><b>다시 잡아야 할 예약 ${passRedo(p).length}건</b><br>${passRedo(p).map((b) => { const s = slot(b.slotId); return `${dlabel(s.date)} ${t12(s.time)} ${ttl(clsTitle(s.classId))}`; }).join("<br>")}</span></div>` : ""}
      ${passDemoHtml(p)}
      ${fz ? `<div class="banner warn">${icb("pause")}<span><b>일시정지 중</b> · ${dTie(fz.from)}부터 (예정 종료 ${dlabel(fz.planTo)})<br>
        사유: ${esc(FREEZE_REASON[fz.reason] || fz.reason)}${fz.memo ? ` (${esc(fz.memo)})` : ""}<br>
        정지 중에는 예약할 수 없고, <b>해제할 때 정지한 일수만큼 유효기간이 뒤로 밀려요.</b></span></div>` : ""}

      ${fut.length ? `<div class="sec-title">예정된 예약 ${fut.length}건</div>
      <div class="card flat">${fut.map((b) => { const s = slot(b.slotId); return `<div class="slot"><span class="grow"><b>${ttl(clsTitle(s.classId))}</b>
        <div class="muted small">${dlabel(s.date)} ${t12(s.time)} · ${slotTeacherName(s)} 선생님</div></span></div>`; }).join("")}</div>
      <p class="muted small">예약만으로는 횟수가 안 깎이고, 수업을 받아야 깎여요.</p>` : ""}

      ${/* v2.76: 데스크 응대엔 남은 횟수·끝나는 날만 — 실구매가·단가·결제수단·정산 영향은 «정산 정보 ›» 안으로 */ ""}
      <button type="button" class="card card-tap rc-more cp-settle" aria-expanded="${cpSettleOpen}" onclick="App.cpSettle()"><span class="grow"><b>정산 정보</b> <span class="muted small">실구매가·단가·결제수단·정산 내역</span></span><span class="chev" aria-hidden="true">${cpSettleOpen ? "⌃" : "›"}</span></button>
      ${cpSettleOpen ? `<div class="card flat">
        <div class="row" style="justify-content:space-between"><span class="muted">실구매가</span><b>${won(p.purchasePrice != null ? p.purchasePrice : p.unitPrice * p.total)}</b></div>
        <div class="row mt8" style="justify-content:space-between"><span class="muted">회원 기준 회당 단가</span><b>${won(p.unitPrice)}${p.listPrice != null && p.listPrice > (p.purchasePrice || 0) ? ` <span class="muted small">(정가 회당 ${won(passListUnit(p))})</span>` : ""}</b></div>
        <div class="row mt8" style="justify-content:space-between"><span class="muted">정산 기준 회당 단가</span><b>${won(base)}${/* v2.70: 배지도 «현재 설정»이 아니라 저장된 금액 기준 — 포함 때 판 권에 «부가세 제외» 배지가 붙어 새 문구와 어긋났다 */ ""}${base < p.unitPrice ? ` <span class="badge b-gray">부가세 뺀 금액</span>` : ""}</b></div>
        <div class="row mt8" style="justify-content:space-between"><span class="muted">결제수단</span><span style="text-align:right">${esc(passPayLabel(p))}</span></div>
        ${/* v2.70: 옛 문구는 «지금 계산해요» 로 읽혀 «내 정산액이 지금 바뀌나?» 하고 헷갈릴 수 있었다.
              숫자는 판매 시점 스냅샷(passSettleBase)이므로 «저장된 값»을 먼저 말하고, 센터 현재 설정은 «앞으로 팔 것» 으로 분리한다.
              ⛔계산 로직 무변경 — 문구만. */ ""}
        <div class="hint">이 멤버십의 정산 기준 단가는 <b>판매 당시 기준으로 저장된 금액</b>이에요. 센터 설정을 바꿔도 이미 판 멤버십의 금액은 달라지지 않아요.
          선생님 정산액은 여기에 배분율을 곱해 계산돼요.
          <br><span class="muted">지금 센터 설정은 부가세를 ${vatExcluded() ? "빼고" : "포함해"} 계산해요. ${vatExcluded()
            ? "앞으로 판매하는 멤버십부터 카드·현금영수증 발행분의 부가세를 빼고 저장해요."
            : "앞으로 판매하는 멤버십도 결제수단이 정산에 영향을 주지 않아요(정산 기준 단가 = 회원 기준 단가)."}</span></div>

        <div class="divider"></div>
        <div class="row" style="justify-content:space-between"><span class="muted">이 멤버십에서 생긴 정산 내역</span><b>${lines.length}건</b></div>
        <div class="row mt8" style="justify-content:space-between"><span class="muted">그중 급여 계산(샐리)으로 보낸 것 (잠금)</span><b>${pushedN}건</b></div>
        <div class="hint">이미 진행한 ${p.total - p.remaining}회는 멤버십이 바뀌어도 그대로 정산돼요.
          <br>결제 금액이나 수단이 바뀌면 정산 기준 단가도 바뀌고, 이미 보낸 수업에는 조정 한 줄이 붙어요.</div>
      </div>` : ""}

      ${(p.freezes || []).length ? `<div class="sec-title">일시정지 이력</div>
      <div class="card flat">${(p.freezes || []).slice().reverse().map((f) => `<div class="slot"><span class="grow">
        <b>${dlabel(f.from)} ~ ${f.endedAt ? dlabel(f.endedAt) : `${dlabel(f.planTo)} (예정)`}</b>
        <div class="muted small">${esc(FREEZE_REASON[f.reason] || f.reason)}${f.memo ? ` · ${esc(f.memo)}` : ""} · ${f.endedAt ? `${f.extendedDays}일 정지 · 유효기간 ${f.extendedDays}일 연장` : "진행 중"}</div></span>
        <span class="badge ${f.endedAt ? "b-gray" : "b-warn"}">${f.endedAt ? "종료" : "진행 중"}</span></div>`).join("")}</div>
      <p class="muted small">올해 사용한 정지 일수 <b>${freezeUsedDays(p)}일</b></p>` : ""}

      <div class="sec-title">횟수 기록</div>
      <div class="card flat">${led.length ? led.map((x) => `<div class="slot"><span class="grow"><b>${ledgerLabel(x)}</b>
        <div class="muted small">${t12text(x.at)}${x.detail ? ` · ${t12text(esc(typeof x.detail === "string" ? x.detail : JSON.stringify(x.detail)))}` : ""}</div></span>
        <span class="badge say ${x.delta > 0 ? "b-green" : "b-gray"}">${x.delta > 0 ? "+" : ""}${x.delta}회</span></div>`).join("") : `<p class="muted">횟수 기록이 없어요.</p>`}</div>
      <p class="muted small">남은 횟수는 이 기록을 모두 더한 값과 같아요.</p>

      ${aus.length ? `<div class="sec-title">처리 기록 (감사 로그)</div>
      <div class="card flat">${aus.map((a) => `<div class="slot"><span class="grow"><b>${esc(a.summary)}</b>
        <div class="muted small">${t12text(a.at)} · ${a.by === "center" ? "센터" : "선생님"}${a.detail && a.detail.skipReason ? ` · 조정 라인 미생성: ${esc(a.detail.skipReason)}` : ""}</div></span></div>`).join("")}</div>
      <p class="muted small">조정을 생략한 건도 여기엔 반드시 남아요.</p>` : ""}
      `, { back: true });
  }

  // ── v2.4: 대규모 회원 «검색 기반 선택» 공통 컴포넌트 (수천 명 센터 — 칩 전체 나열 금지) ──
  // 사용처: 수업 만들기·수정 «지정 회원»(nc-mems/ec-mems), «바로 확정» 회원(qk-member), 개별 회원(scope-*).
  // 상태: pickers[id] — 같은 해시(화면) 안에서만 유지, 화면 이동 시 초기화. 결과는 PK_PAGE씩 점진 로딩(전체 렌더 금지).
  // controlled(opts.commit): 선택의 진실=DB — 토글은 커밋 함수로 위임. uncontrolled: 내부 Set, 저장 액션이 pkSelected로 읽음.
  const PK_PAGE = 40;
  const pickers = {};
  const pkSelected = (id) => (pickers[id] ? [...pickers[id].sel] : []);
  // ═══════════════════════════════════════════════════════════════════════════════
  // [구역 20] 공통 위젯 — 회원 검색기 · 필터 · 정책 편집
  //   해시 소유 상태(pickers·fltUI). 이식하면 라우트 스코프 상태로 자연 해소된다.
  // ═══════════════════════════════════════════════════════════════════════════════
  function pkState(id, opts) {
    let st = pickers[id];
    if (!st || st.hash !== location.hash) st = pickers[id] = { hash: location.hash, query: "", prod: "", shown: PK_PAGE, sel: new Set(opts.initial || []) };
    st.opts = opts;
    if (opts.selected) st.sel = new Set(opts.selected);
    if (opts.taken) [...st.sel].forEach((k) => { if (opts.taken.has(pkMid(k))) st.sel.delete(k); });
    return st;
  }
  // v2.76: opts.usable 이 있는 피커는 기본 목록이 «쓸 수 있는 사람만»(+이미 고른 사람). 전체 명단·검색은 «다른 사람 찾기»를 눌러야 열린다.
  const pkFindMode = (st) => !st.opts.usable || !!st.find;
  function pkMatches(st) {
    const q = st.query.trim();
    const qd = q.replace(/\D/g, "");
    let list = st.opts.pool;
    if (st.opts.mine) { // v3.01 선생님: 검색은 이름과 전화번호 뒤 4자리로만(번호 앞자리로 훑어보지 못하게)
      const top = st.opts.mineTop, mine = st.opts.mine, w = (m) => (top.has(m.id) ? 0 : mine.has(m.id) ? 1 : 2);
      if (st.prod) list = list.filter((m) => passesOf(m.id).filter(passUsable).some((p) => p.productId === st.prod));
      const tail = /^\d{4}$/.test(q) ? q : "";
      list = q ? list.filter((m) => m.name.includes(q) || (tail && phTail(m) === `끝 ${tail}`)) : list.filter((m) => mine.has(m.id) || [...st.sel].some((k) => pkMid(k) === m.id));
      return list.slice().sort((a, b) => w(a) - w(b) || a.name.localeCompare(b.name, "ko"));
    }
    if (!pkFindMode(st)) return list.filter((m) => st.opts.usable(m) || [...st.sel].some((k) => pkMid(k) === m.id));
    if (st.prod) list = list.filter((m) => passesOf(m.id).filter(passUsable).some((p) => p.productId === st.prod));
    if (q) list = list.filter((m) => m.name.includes(q) || (qd.length >= 2 && m.phone.replace(/-/g, "").includes(qd)));
    return list;
  }
  // ── v2.61: 멤버십 단위로 행을 나눈다 ──
  // 「김지은 · 엔짐 개봉점 PT 10회」 / 「김지은 · 코어핏 강남 PT 20회」 — 행을 고르는 순간
  // 회원·멤버십·센터가 동시에 확정된다. 고른 뒤 «어느 멤버십 쓸까요?» 추가 질문 UI는 만들지 않는다.
  // 선택 키는 "<memberId>|<passId>". byPass가 아닌 피커는 키=memberId 그대로라 기존 호출부가 안 깨진다.
  const PK_SEP = "|";
  const pkKey = (mid, pid) => mid + PK_SEP + (pid || "");
  const pkMid = (k) => String(k).split(PK_SEP)[0];
  const pkPid = (k) => String(k).split(PK_SEP)[1] || null;
  // 행 전개. passesOf는 memberId 인덱스라 회원당 O(1) — affils 선형 탐색을 걸지 않는다.
  function pkRowsOf(st) {
    const ms = pkMatches(st);
    if (!st.opts.byPass) return ms.map((m) => ({ key: m.id, m, p: null }));
    const cids = st.opts.centerIds || null;
    const ec = st.opts.eligFor || null;
    const out = [];
    for (const m of ms) {
      const tk = st.opts.taken && st.opts.taken.get(m.id);
      if (tk) { out.push({ key: pkKey(m.id, null), m, p: null, taken: tk }); continue; }
      const base = ec ? eligiblePasses(ec, m.id, st.opts.eligDate) : byExpiry(passesOf(m.id).filter(passUsable));
      const lf = st.opts.lessonFor && st.opts.lessonFor.teacherId ? st.opts.lessonFor : null;
      const ps0 = base.filter((p) => !cids || cids.includes(passCenter(p)));
      const ps = lf ? ps0.filter((p) => lessonGate(lf, p) === "ok") : ps0;
      if (lf && !ps.length && ps0.length) {
        const g0 = ps0.filter((p) => lessonGate(lf, p) !== "ok");
        out.push({ key: pkKey(m.id, null), m, p: null, gate: g0.some((p) => lessonGate(lf, p) === "none") ? "담당 선생님 배정 중이에요. 센터가 정하면 예약돼요" : `담당이 ${esc([...new Set(g0.map((p) => tName(assigneeOf(p))))].join("·"))} 선생님이라 이 수업엔 못 써요` });
        continue;
      }
      if (!ps.length) {
        // v2.83: 담당 때문에 빠진 1:1 멤버십이면 그 이유를 행에 적는다(«멤버십 없음»으로 뭉개지 않게)
        const gated = ec ? eligiblePassesRaw(ec, m.id, st.opts.eligDate).filter((p) => (!cids || cids.includes(passCenter(p))) && lessonGate(ec, p) !== "ok") : [];
        const gate = gated.length ? (gated.some((p) => lessonGate(ec, p) === "none") ? "담당 선생님 배정 중이에요. 센터가 정하면 예약돼요" : `담당이 ${esc([...new Set(gated.map((p) => tName(assigneeOf(p))))].join("·"))} 선생님이라 이 수업엔 못 써요`) : null;
        out.push({ key: pkKey(m.id, null), m, p: null, gate }); continue;
      }
      for (const p of ps) out.push({ key: pkKey(m.id, p.id), m, p });
    }
    return out;
  }
  // 행 부제 — 멤버십명(+다중 소속 선생님에게만 센터명). 1곳 소속자에겐 매 행 같은 센터라 잡음이다.
  function pkRowSub(r, st) {
    if (r.taken) return r.taken;
    if (!r.p) return r.gate || (st && st.opts.eligFor ? "이 수업에 쓸 수 있는 멤버십 없음" : "유효 멤버십 없음");
    const ctr = isMultiCenterTeacher() ? `${centerNameOf(passCenter(r.p))} · ` : "";
    return `${ctr}${esc(r.p.name)} <span class="muted">잔여 ${r.p.remaining}회</span>`;
  }
  // v2.88: 여러 센터 선생님에겐 센터마다 한 줄 «센터 · 멤버십 · 멤버십» — 그 밖엔 예전처럼 멤버십 이름만
  function pkPassLines(ps) {
    const names = (l) => l.map((p) => esc(p.name)).join(" · ");
    if (!/^#\/t\//.test(location.hash) || !isMultiCenterTeacher()) return names(ps);
    return [...new Set(ps.map(passCenter))].map((cid) => `<div>${esc(centerNameOf(cid))} · ${names(ps.filter((p) => passCenter(p) === cid))}</div>`).join("");
  }
  function pkListHtml(id, st) {
    const all0 = pkRowsOf(st);
    // v2.71: 수업이 정해졌으면 기본 목록 = «이 수업에 쓸 수 있는 회원»만. 못 쓰는 회원은 «전체 보기»를 눌러야 보이고, 보여도 흐리게·못 고른다.
    const gate = !!(st.opts.byPass && st.opts.eligFor);
    const cantN = gate ? all0.filter((r) => !r.p && !r.taken).length : 0;
    const all = gate && !st.showAll ? all0.filter((r) => r.p || r.taken) : all0;
    // v2.77 (선생님): 같은 회원이 멤버십마다 여러 줄로 나오던 것 — 회원 한 줄 + «쓸 멤버십» 칩(누른 칩이 곧 차감 대상, 그대로)
    const byM = {};
    if (st.opts.byPass) all.forEach((r) => { if (r.p) (byM[r.m.id] = byM[r.m.id] || []).push(r); });
    const seen = new Set();
    const rows = all.slice(0, st.shown).map((r) => {
      const grp = st.opts.byPass && r.p && byM[r.m.id].length > 1 ? byM[r.m.id] : null;
      if (grp) {
        if (seen.has(r.m.id)) return "";
        seen.add(r.m.id);
        const ctr = (p) => (isMultiCenterTeacher() ? `${centerNameOf(passCenter(p))} · ` : "");
        return `<div class="pk-row pk-grp${grp.some((x) => st.sel.has(x.key)) ? " on" : ""}">${av("m", r.m.id, "m")}<span class="grow"><b>${esc(r.m.name)}</b> <span class="muted small">${phTail(r.m)}</span>
          <div class="muted small">쓸 멤버십을 골라 주세요</div>
          <div class="chips mt4">${grp.map((x) => `<button type="button" class="chip sm${st.sel.has(x.key) ? " on" : ""}" aria-pressed="${st.sel.has(x.key)}" onclick="App.pkToggle('${id}','${x.key}')">${ctr(x.p)}${esc(x.p.name)} · 남은 ${x.p.remaining}회</button>`).join("")}</div></span></div>`;
      }
      const on = st.sel.has(r.key);
      const blocked = (gate && !r.p) || !!r.gate; // v2.83: 담당 때문에 막힌 줄은 새 수업에서도 흐리게·못 고름
      const sub = st.opts.byPass ? pkRowSub(r, st)
        : (pkPassLines(passesOf(r.m.id).filter(passUsable)) || "유효 멤버십 없음");
      return `<button class="pk-row${on ? " on" : ""}${blocked ? " dim" : ""}" onclick="${blocked ? "App.pkBlocked(this)" : `App.pkToggle('${id}','${r.key}')`}"${blocked ? ' aria-disabled="true"' : ""}${blocked && r.gate ? ` data-gate="${r.gate}"` : ""}${r.taken ? ` data-taken="${r.taken}"` : ""}>
        ${av("m", r.m.id, "m")}<span class="grow"><b>${esc(r.m.name)}</b> <span class="muted small">${phTail(r.m)}</span>
          <div class="muted small">${sub}</div></span>
        <span class="pk-check">${on ? "✓" : blocked ? "–" : "+"}</span></button>`;
    }).join("");
    const none = st.opts.mine && !st.query.trim() ? "내 담당·수업 회원 중에는 없어요. 위에 이름을 넣어 찾아 주세요." : "검색 결과가 없어요.";
    const unit = st.opts.byPass ? "건" : "명";
    return `${rows || `<p class="muted small" style="padding:12px">${gate && !st.showAll && cantN ? st.opts.mine && !st.query.trim() ? "내 담당·수업 회원 중에는 이 수업에 쓸 멤버십이 있는 회원이 없어요. 위에 이름을 넣어 찾아 주세요." : "이 수업에 쓸 수 있는 멤버십이 있는 회원이 없어요." : none}</p>`}
      ${all.length > st.shown ? `<button class="pk-more" onclick="App.pkMore('${id}')">더 보기 (${st.shown}/${all.length.toLocaleString("ko-KR")}${unit})</button>` : ""}
      ${gate && cantN ? `<button class="pk-more" onclick="App.pkShowAll('${id}', ${st.showAll ? "false" : "true"})">${st.showAll ? "쓸 수 있는 회원만 보기" : `이 수업에 쓸 수 없는 회원 ${cantN.toLocaleString("ko-KR")}명도 보기`}</button>` : ""}`;
  }
  // 선택 칩도 «회원 · 멤버십»으로 적는다 — 무엇이 차감될지가 선택 즉시 보이게
  function pkChipLabel(st, k) {
    if (!st.opts.byPass) return memberName(k);
    const p = pkPid(k) ? pass(pkPid(k)) : null;
    return `${memberName(pkMid(k))}${p ? ` · ${tCtrTxt(passCenter(p))}${esc(p.name)}` : ""}`;
  }
  // v3.15: 수업 만들기 2단계(opts.brief)의 선택 칸. v3.16부터 수업 상세의 회원 추가 창도 같은 칸 — 얼굴과 이름만 짧게, 칸 안 스크롤 없음.
  //   9명부터 접는다: 방금 고른 6명 + 모두 보기. 접혀도 st.sel 은 그대로라 저장에서 빠지지 않는다.
  //   멤버십·센터·남은 횟수는 «멤버십 보기»를 누르면 회원마다 한 줄로. 규칙 = `docs/01_changes.md` 7-2
  const PK_SEL_MAX = 8, PK_SEL_FOLD = 6;
  function pkBriefHtml(id, st, warn) {
    const ks = [...st.sel], n = ks.length;
    if (!n) return '<span class="muted small">선택된 회원이 없어요.</span>';
    const fold = n > PK_SEL_MAX && !st.selAll, many = {};
    new Set([...st.opts.pool, ...ks.map((k) => member(pkMid(k)))]).forEach((m) => { if (m) many[m.name] = (many[m.name] || 0) + 1; });
    const nm = (m) => `${esc(m.name)}${many[m.name] > 1 ? ` <span class="nb">${phTail(m)}</span>` : ""}`; // 이름이 같은 회원이 있으면 전화번호 끝자리
    const rows = (fold ? ks.slice(-PK_SEL_FOLD) : ks).map((k) => {
      const m = member(pkMid(k)) || {}, p = pkPid(k) ? pass(pkPid(k)) : null;
      const off = `onclick="App.pkToggle('${id}','${k}',1)" aria-label="${esc(m.name)}${many[m.name] > 1 ? ` ${phTail(m)}` : ""} 빼기"`;
      if (!st.selInfo) return `<button type="button" class="chip on sm fp-chip" data-k="${k}" ${off}>${av("m", m.id, "s")}<span class="pk-nm">${nm(m)}</span><span aria-hidden="true">✕</span></button>`;
      const sub = !st.opts.byPass ? pkPassLines(passesOf(m.id).filter(passUsable)) : p ? `${tCtrTxt(passCenter(p))}${esc(p.name)} · <span class="nb">남은 ${p.remaining}회</span>` : "";
      return `<div class="fp-row pk-srow" data-k="${k}">${av("m", m.id, "s")}<span class="grow"><b>${esc(m.name)}</b> <span class="muted nb">${phTail(m)}</span><span class="fp-sub muted">${sub || "쓸 멤버십이 없어요"}</span></span><button type="button" class="btn sm ghost" ${off}>빼기</button></div>`;
    }).join("");
    return `${warn}<span class="pk-count grow">선택 ${n.toLocaleString("ko-KR")}명</span><button type="button" class="btn sm ghost" id="${id}-si" aria-pressed="${!!st.selInfo}" onclick="App.pkSelView('${id}','selInfo','si')">${st.selInfo ? "이름만 보기" : "멤버십 보기"}</button>${rows}
      ${n > PK_SEL_MAX ? `<button type="button" class="btn sm ghost pk-all" id="${id}-sa" aria-expanded="${!fold}" onclick="App.pkSelView('${id}','selAll','sa')">${fold ? `모두 보기 · 전체 ${n.toLocaleString("ko-KR")}명` : "접기"}</button>` : ""}`;
  }
  function pkSelbarHtml(id, st) {
    if (!st.opts.multi) {
      const k = st.sel.size ? [...st.sel][0] : null;
      const m = k ? member(pkMid(k)) : null;
      return m ? `<span class="pk-count">선택</span><button class="chip on sm fp-chip" onclick="App.pkToggle('${id}','${k}')">${av("m", pkMid(k), "s")}<span>${st.opts.byPass ? pkChipLabel(st, k) : `${esc(m.name)} (${phTail(m)})`} ✕</span></button>`
        : '<span class="muted small">아래에서 검색해 회원을 선택해 주세요.</span>';
    }
    const chips = [...st.sel].map((k) => `<button class="chip on sm fp-chip" onclick="App.pkToggle('${id}','${k}')">${av("m", pkMid(k), "s")}<span>${pkChipLabel(st, k)} ✕</span></button>`).join("");
    // v2.77 (센터): 멤버십 없는 회원을 고르면 그 자리에서 알려 준다(막지는 않음 — 멤버십이 생기면 바로 신청할 수 있게)
    const noPass = st.opts.usable && !st.opts.byPass ? [...st.sel].map(member).filter((m) => m && !st.opts.usable(m)) : [];
    const warn = noPass.length ? `<div class="pk-warn">${ici("alert")}<span>${noPass.slice(0, 3).map((m) => `${esc(m.name)}님`).join(", ")}${noPass.length > 3 ? ` 외 ${noPass.length - 3}명` : ""}은 쓸 멤버십이 없어요. 멤버십이 생기기 전엔 신청해도 예약되지 않아요.</span></div>` : "";
    if (st.opts.brief) return pkBriefHtml(id, st, warn);
    return `${warn}<span class="pk-count">선택 ${st.sel.size.toLocaleString("ko-KR")}${st.opts.byPass ? "건" : "명"}</span>${chips || '<span class="muted small">선택된 회원이 없어요.</span>'}`;
  }
  // v2.61: 여기서는 행 수가 «멤버십 수»라 «총 N명»만으론 목록 길이를 설명하지 못한다 — 두 수를 같이 적는다.
  function pkTotalLabel(st) {
    if (st.opts.mine) return `내 담당·수업 회원 ${st.opts.pool.filter((m) => st.opts.mine.has(m.id)).length.toLocaleString("ko-KR")}명 먼저 보여요. 다른 회원은 이름을 넣으면 나와요.`;
    const n = st.opts.pool.length.toLocaleString("ko-KR");
    if (!st.opts.byPass) return `총 ${n}명 중에서 찾아 골라 주세요`;
    const rows = pkRowsOf({ opts: Object.assign({}, st.opts, { byPass: true }), query: "", prod: "" }).filter((r) => r.p).length;
    const m = rows.toLocaleString("ko-KR");
    // 수업이 이미 정해졌으면 센터도 이미 정해진 것 — «고르면 그 센터 수업이 된다»고 말하면 거짓말이 된다
    return st.opts.eligFor
      ? `총 ${n}명 · 이 수업에 쓸 수 있는 멤버십 ${m}건이에요. 여럿인 회원은 쓸 것을 골라요.`
      : `총 ${n}명 · 멤버십 ${m}건이에요. 여럿인 회원은 쓸 것을 골라요. 고른 멤버십의 센터 수업으로 만들어져요.`;
  }
  // v2.76: 멤버십 필터는 기본 선택 상자 대신 «멤버십: 전체 ▾» 버튼 + 펼침 칩
  function pkProdHtml(id, st) {
    const cur = st.prod ? (cProducts().find((p) => p.id === st.prod) || {}).name || "전체" : "전체";
    return `<button type="button" class="flt-pbtn${st.prod ? " on" : ""}" aria-expanded="${!!st.prodOpen}" onclick="App.pkProdOpen('${id}')">멤버십: ${esc(cur)} <span class="car">▾</span></button>
      ${st.prodOpen ? `<div class="flt-pmenu pk-pmenu">${[{ id: "", name: "전체" }].concat(cProducts()).map((p) => `<button type="button" class="flt-popt${st.prod === p.id ? " on" : ""}" onclick="App.pkProd('${id}','${p.id}')">${esc(p.name)}</button>`).join("")}</div>` : ""}`;
  }
  function pkToolsHtml(id, st) {
    if (!pkFindMode(st)) return `<div class="pk-total">${esc(st.opts.usableLabel || "쓸 수 있는 사람")} ${pkMatches(st).length.toLocaleString("ko-KR")}명</div>`;
    return `<div class="pk-tools">
        <input type="search" id="${id}-q" placeholder="${st.opts.mine ? "이름 또는 전화번호 뒤 4자리" : "이름·전화번호 검색"}" value="${st.query.replaceAll('"', "&quot;")}" oninput="App.pkQuery('${id}', this.value)" autocomplete="off" aria-label="회원 검색">
      </div>
      <div class="pk-tools2">${pkProdHtml(id, st)}</div>
      <div class="pk-total">${pkTotalLabel(st)}</div>`;
  }
  function pkFindBtnHtml(id, st) {
    if (!st.opts.usable) return "";
    return st.find ? `<button type="button" class="pk-more" onclick="App.pkFind('${id}', false)">${esc(st.opts.usableLabel || "쓸 수 있는 사람")}만 보기</button>`
      : `<button type="button" class="pk-more pk-find" onclick="App.pkFind('${id}', true)">${ici("search")}다른 사람 찾기</button>`;
  }
  function pickerHtml(id, opts) {
    const st = pkState(id, opts);
    return `<div class="pk" id="${id}">
      <div class="pk-selbar${opts.brief ? " brief" : ""}" id="${id}-selbar">${pkSelbarHtml(id, st)}</div>
      <div id="${id}-tools">${pkToolsHtml(id, st)}</div>
      <div class="pk-results" onscroll="App.pkScroll('${id}', this)"><div id="${id}-list">${pkListHtml(id, st)}</div></div>
      <div id="${id}-find">${pkFindBtnHtml(id, st)}</div>
    </div>`;
  }
  function pkToolsRefresh(id) { const st = pickers[id]; const t = document.getElementById(id + "-tools"); if (st && t) t.innerHTML = pkToolsHtml(id, st); }
  function pkSumHtml(id, st) {
    const names = [...st.sel].map((k) => memberName(pkMid(k)));
    return `<span class="grow">${names.length ? `지정 <b>${names.length}명</b> · ${esc(names.slice(0, 2).join(", "))}${names.length > 2 ? ` 외 ${names.length - 2}명` : ""}` : "지정한 회원이 없어요"}</span>
      <button type="button" class="btn sm ghost" aria-expanded="${!!st.open}" onclick="App.pkOpen('${id}')">${st.open ? "접기" : names.length ? "바꾸기 ›" : "고르기 ›"}</button>`;
  }
  function pkRefresh(id) {
    const st = pickers[id];
    const list = document.getElementById(id + "-list");
    const bar = document.getElementById(id + "-selbar");
    if (list) list.innerHTML = pkListHtml(id, st);
    if (bar) bar.innerHTML = pkSelbarHtml(id, st);
    const sum = document.getElementById(id + "-sum"); // v2.76: «지정 회원 N명 · 바꾸기» 요약 줄
    if (sum) sum.innerHTML = pkSumHtml(id, st);
  }

  // ══ v2.39: 데이터 누적 화면 공통 «검색 · 기간 필터» ══
  // 쓰다 보면 세로로 길어지는 목록 화면에 «한 번에 보여주는 양»을 줄이는 단일 문법을 넣는다.
  //  - 카테고리가 여럿인 화면: 칩으로 하나를 고르고, 고른 것만 날짜순으로 나열 (정보 «구성»은 그대로 — 양만 줄인다).
  //  - 카테고리가 하나인 화면: 칩 없이 검색·기간만. 화면 재편 금지.
  // 화면마다 다른 모양을 만들지 않는다 — 전 화면이 이 한 컴포넌트를 쓴다.
  // 상태 fltUI[key]는 해시가 소유한다(picker와 같은 규칙) — 화면을 나가면 초기화.
  // 항목은 화면이 {txt(검색 대상 문자열) · date(YYYY-MM-DD|null) · html} 로 미리 만들어 넘긴다.
  const FLT_PERIODS = [["all", "전체 기간"], ["p7", "최근 1주"], ["p30", "최근 1개월"], ["p90", "최근 3개월"], ["f30", "앞으로 1개월"], ["custom", "직접 지정"]];
  const FLT_NORESULT = "검색 조건에 맞는 항목이 없어요. 검색어나 기간을 바꿔 보세요.";
  // v2.59: 시작일이 종료일보다 뒤면 «결과 없음»이 아니라 «입력이 뒤집혔다»고 말해야 한다
  const FLT_REVERSED = "기간이 뒤집혔어요. 시작일이 종료일보다 뒤예요. 두 날짜를 바꿔 골라 주세요.";
  const fltUI = {};
  const fltEsc = (s) => String(s == null ? "" : s).replaceAll('"', "&quot;");
  // v3.07: 칸에 find 가 있으면 기간 없이 찾기 칸만 — 다른 칸(그만한 수업)에서 건 기간이 여기까지 따라오지 않게 기간은 «전체»로 본다
  const fltFind = (st) => !!(fltCat(st) || {}).find;
  const fltPer = (st) => (fltFind(st) ? "all" : st.period);
  function fltRange(st) {
    if (fltPer(st) === "custom") return [st.from || "", st.to || ""];
    const T = DB.TODAY;
    switch (fltPer(st)) {
      case "p7": return [addDays(T, -7), T];
      case "p30": return [addDays(T, -30), T];
      case "p90": return [addDays(T, -90), T];
      case "f30": return [T, addDays(T, 30)];
      default: return ["", ""];
    }
  }
  function fltState(key, opts) {
    let st = fltUI[key];
    if (!st || st.hash !== location.hash) st = fltUI[key] = { hash: location.hash, cat: null, q: "", period: "all", from: "", to: "" };
    st.opts = opts;
    const cats = opts.cats || [];
    if (!cats.some((c) => c.k === st.cat)) {
      const want = typeof opts.initial === "function" ? opts.initial() : opts.initial;
      st.cat = (cats.some((c) => c.k === want) ? want : (cats[0] || {}).k) || null;
    }
    return st;
  }
  // v2.76: 날짜가 있는 목록의 검색·기간은 «기록» 칩(rec) 안에서만 쓴다 — 첫 화면(할 일·앞으로)에서는 도구도, 거르기도 없다.
  //   날짜 없는 목록(dated:false — 소속 선생님·상품·판매 멤버십)은 검색칸 그대로.
  const fltToolsOn = (st) => st.opts.dated === false || !!st.opts.rec || !!(fltCat(st) || {}).rec || fltFind(st);
  const fltActive = (st) => fltToolsOn(st) && (!!st.q.trim() || fltPer(st) !== "all");
  const fltReversed = (st) => { const [f, t] = fltRange(st); return !!(f && t && f > t); };
  function fltMatch(st, it) {
    const q = st.q.trim().toLowerCase();
    if (q && !String(it.txt || "").toLowerCase().includes(q)) return false;
    if (fltPer(st) === "all") return true;
    const [from, to] = fltRange(st);
    if (!from && !to) return true;          // «직접 지정»인데 아직 안 골랐으면 거르지 않는다
    const d = it.date || "";
    if (!d) return false;                    // v2.59: 날짜 없는 항목은 «전체 기간»에서만 보인다(기간을 걸면 빠진다)
    if (from && d < from) return false;
    if (to && d > to) return false;
    return true;
  }
  const fltCat = (st) => (st.opts.cats || []).find((c) => c.k === st.cat) || { items: [] };
  function fltOutHtml(key) {
    const st = fltUI[key];
    if (!st) return "";
    let cat = fltCat(st);
    // v2.77 (센터): «일시정지» 칸이 열린 채 이름을 치면 그 칸 안에서만 찾아 «없어요»가 나오던 것 — qAll 이면 검색은 늘 전체에서
    const qAllCat = st.opts.qAll && st.q.trim() && cat.k !== st.opts.qAll ? (st.opts.cats || []).find((c) => c.k === st.opts.qAll) : null;
    if (qAllCat) cat = qAllCat;
    const all = cat.items || [];
    const list = fltToolsOn(st) ? all.filter((it) => fltMatch(st, it)) : all;
    const rev = fltReversed(st);
    // v2.59: 기간을 걸면 «날짜 없는 항목»이 조용히 빠진다 — 몇 건이 빠졌는지 한 줄로 밝힌다
    const undated = fltToolsOn(st) && fltPer(st) !== "all" ? all.filter((it) => !it.date).length : 0;
    const undatedNote = undated ? `<p class="muted small mt8">날짜가 없는 항목 ${undated.toLocaleString("ko-KR")}건은 전체 기간에서만 보여요.</p>` : "";
    if (!list.length) {
      return `<div class="card flat mb-empty"><div class="em">${IC.empty}</div>
        <p class="muted mt8">${rev ? FLT_REVERSED : fltActive(st) ? cat.none || FLT_NORESULT : (cat.empty || st.opts.empty || "아직 표시할 항목이 없어요.")}</p>
        ${/* v2.66: «비어 있어요»만 있고 다음 행동이 없으면 막다른 길이다. 검색 결과가 0건인 경우는 제외(그땐 조건 지우기가 답). */ ""}
        ${!rev && !fltActive(st) && (cat.emptyCta || st.opts.emptyCta) ? (cat.emptyCta || st.opts.emptyCta) : ""}
        ${fltActive(st) ? `<button class="btn ghost mt12" onclick="App.fltReset('${key}')">${fltFind(st) ? "검색어 지우기" : "검색 조건 지우기"}</button>` : ""}</div>${undatedNote}`;
    }
    // ══ v2.65: 렌더 상한 + 지연 조립 ══
    // 멤버십 관리처럼 «수천 건»이 대상인 화면이 생겼다. 전건을 미리 문자열로 조립하면 화면이 통째로 멎는다
    // (판매 멤버십 2,600건이면 화면이 느려진다). 검색은 «전건»에 걸고, 그려 내는 것만 cap 으로 막는다.
    // ⛔cap 을 «검색 대상»에 적용하지 마라 — 그러면 상위 N건 밖의 회원을 영원히 못 찾는다.
    // it.html 은 문자열 또는 «그때 부르는 함수»를 받는다 — 함수면 잘라낸 뒤에만 조립돼 비용이 cap 에 비례한다.
    const cap = cat.cap || st.opts.cap || 0;
    const shown = cap && list.length > cap ? list.slice(0, cap) : list;
    const rows = shown.map((it) => (typeof it.html === "function" ? it.html() : it.html)).join("");
    const qAllNote = qAllCat ? `<p class="muted small" style="margin:0 2px 8px"><b>${esc(st.q.trim())}</b> 검색 결과예요. 칸과 상관없이 전체에서 찾았어요</p>` : "";
    const capNote = shown.length < list.length
      ? `<p class="muted small mt8">${list.length.toLocaleString("ko-KR")}건 중 <b>${shown.length.toLocaleString("ko-KR")}건</b>만 보여드려요. 위 검색창에 회원 이름이나 멤버십 이름을 넣으면 바로 찾을 수 있어요.</p>` : "";
    return `${cat.head || ""}<div class="flt-cnt">${list.length}건${list.length !== all.length ? ` <span style="font-weight:var(--fw-bold,600)">/ 전체 ${all.length}건</span>` : ""}</div>
      ${qAllNote}${cat.wrap ? cat.wrap(rows) : `<div class="card flat">${rows}</div>`}
      ${capNote}
      ${undatedNote}
      ${cat.note ? `<p class="muted small mt8">${esc(cat.note)}</p>` : ""}`;
  }
  function fltHtml(key, opts) {
    const st = fltState(key, opts);
    const cats = opts.cats || [];
    return `<div class="flt">
      ${cats.length > 1 && !opts.noChips ? `<div class="flt-cats" role="tablist">${cats.map((c) => `<button type="button" role="tab" aria-selected="${c.k === st.cat}" class="flt-cat${c.k === st.cat ? " on" : ""}" onclick="App.fltCat('${key}','${c.k}')">${c.label}${(c.items || []).length && !opts.noCount ? `<i>${(c.items || []).length}</i>` : ""}</button>`).join("")}</div>` : ""}
      ${fltToolsHtml(key, st, opts)}
    </div>
    <div id="flt-out-${key}">${fltOutHtml(key)}</div>`;
  }
  // v2.76: 기간 = «기간: 전체 기간 ▾» 버튼 하나(누르면 아래로 6개 펼침, 브라우저 기본 선택 상자 아님), 검색 = «검색» 버튼을 눌러야 칸이 열린다.
  function fltToolsHtml(key, st, opts) {
    if (!fltToolsOn(st)) return "";
    const input = `<input type="search" class="flt-q" id="flt-q-${key}" placeholder="${fltEsc(opts.ph || "검색")}" value="${fltEsc(st.q)}" oninput="App.fltQ('${key}', this.value)" autocomplete="off" aria-label="${fltEsc(opts.ph || "검색")}">`;
    if (opts.dated === false || fltFind(st)) return `<div class="flt-tools">${input}</div>`;
    const pl = (FLT_PERIODS.find(([k]) => k === st.period) || FLT_PERIODS[0])[1];
    const qOpen = st.qOpen || !!st.q;
    return `<div class="flt-tools flt-tools2">
        <button type="button" class="flt-pbtn${st.period !== "all" ? " on" : ""}" aria-expanded="${!!st.pOpen}" onclick="App.fltPOpen('${key}')">기간: ${pl} <span class="car">▾</span></button>
        <button type="button" class="flt-sbtn${qOpen ? " on" : ""}" aria-expanded="${qOpen}" onclick="App.fltSOpen('${key}')">${ici("search")}검색</button>
      </div>
      ${st.pOpen ? `<div class="flt-pmenu" role="listbox" aria-label="기간 고르기">${FLT_PERIODS.map(([k, l]) => `<button type="button" role="option" aria-selected="${st.period === k}" class="flt-popt${st.period === k ? " on" : ""}" onclick="App.fltPeriod('${key}','${k}')">${l}</button>`).join("")}</div>` : ""}
      ${qOpen ? `<div class="flt-tools">${input}</div>` : ""}
      ${st.period === "custom" ? `<div class="flt-range">${dpHtml(`flt-${key}-from`, { value: st.from, onChange: `fltDate('${key}','from','{v}')`, label: "시작일", ph: "시작일" })}<span>~</span>${dpHtml(`flt-${key}-to`, { value: st.to, onChange: `fltDate('${key}','to','{v}')`, label: "종료일", ph: "종료일" })}</div>
      <p class="flt-rev" id="flt-rev-${key}">${fltReversed(st) ? FLT_REVERSED : ""}</p>` : ""}`;
  }
  // 검색어 입력은 결과 영역만 갈아 끼운다 — 전체 render는 포커스를 잃는다(picker와 같은 규칙).
  function fltRefresh(key) {
    const out = document.getElementById("flt-out-" + key);
    if (out) out.innerHTML = fltOutHtml(key);
    const rev = document.getElementById("flt-rev-" + key); // v2.59: 날짜를 고치는 즉시 «뒤집혔어요» 안내가 따라온다
    if (rev) rev.textContent = fltUI[key] && fltReversed(fltUI[key]) ? FLT_REVERSED : "";
  }

  // ── v2.7: 정책 화면 선생님 권한 UI (수십 명 규모) ──
  // polUI: 편집 펼침·검색어 — 같은 화면(해시) 안에서만 유지, 화면 이동 시 초기화.
  // 검색 입력은 해당 리스트 서브트리만 갱신(포커스 유지) — 토글·저장은 기존 액션이 전체 render.
  // 유지 범위=정책 화면군(#/c/policy·상세) — 상세 편집을 다녀와도 검색·펼침 맥락 유지, 밖으로 나가면 초기화(render에서).
  const polUI = { live: false, open: {}, q: {} };
  function polState() {
    if (!polUI.live) { polUI.live = true; polUI.open = {}; polUI.q = {}; }
    return polUI;
  }
  function polFilterTeachers(key) {
    const q = (polState().q[key] || "").trim();
    // v2.54: 정책 대상 = «재직 중»(affils 파생) 선생님만 — 퇴사자는 목록에서 빠지고 데이터는 남는다
    const base = activeTeachers();
    return q ? base.filter((t) => t.name.includes(q) || t.subject.includes(q)) : base;
  }
  const POL_EMPTY = '<p class="muted small" style="padding:12px">검색 결과가 없어요.</p>';
  // 센터 지정 선생님 — 체크 리스트
  function polAuthRows() {
    const on = new Set(DB.policy.classAuth.memberIds || []);
    return polFilterTeachers("auth").map((t) => `<button class="pk-row${on.has(t.memberId) ? " on" : ""}" onclick="App.authMember('${t.memberId}')">
        ${av("t", t.id, "m")}<span class="grow"><b>${esc(t.name)}</b> <span class="muted small">${esc(t.subject)}</span></span>
        <span class="pk-check">${on.has(t.memberId) ? "✓" : "+"}</span></button>`).join("") || POL_EMPTY;
  }
  // 선생님 리스트 — 행=이름·직군·설정 요약, 탭하면 상세 화면에서 편집
  function polScopeRows() {
    return polFilterTeachers("scope").map((t) => `<button class="pk-row" onclick="location.hash='#/c/policy/scope/${t.id}'">
        ${av("t", t.id, "m")}<span class="grow"><b>${esc(t.name)}</b> <span class="muted small">${esc(t.subject)}</span>
          <div class="muted small">${tScopeShort(t.id)}</div></span>
        <span class="arrow">›</span></button>`).join("") || POL_EMPTY;
  }
  const polRows = { auth: polAuthRows, scope: polScopeRows };
  // 접힘 요약: "지정 N명 — 박코치 외 N-1" (전체 나열 금지)
  function polSummary(names, unit) {
    if (!names.length) return "지정 없음";
    return `<b>지정 ${names.length.toLocaleString("ko-KR")}${unit}</b> (${esc(names[0])}${names.length > 1 ? ` 외 ${names.length - 1}` : ""})`;
  }
  // 요약+편집 블록 (공용)
  function polEditBlock(key, summary, placeholder, totalLabel) {
    const U = polState();
    return `<div class="row"><span class="grow muted">${summary}</span>
        <button class="btn sm ghost" onclick="App.polOpen('${key}')">${U.open[key] ? "닫기" : "편집"}</button></div>
      ${U.open[key] ? `<div class="pk mt8">
        <div class="pk-tools"><input type="search" placeholder="${placeholder}" value="${(U.q[key] || "").replaceAll('"', "&quot;")}" oninput="App.polQuery('${key}', this.value)" autocomplete="off" aria-label="${placeholder}"></div>
        <div class="pk-total">${totalLabel}</div>
        <div class="pk-results"><div id="pol-${key}-list">${polRows[key]()}</div></div>
      </div>` : ""}`;
  }

  // 회원 지정 picker + 자격 수업권 지정. v2.3: 선생님은 «지정 가능 회원 범위» 안의 회원만
  function eligExtraHtml(prefix, c, role, modeOverride) {
    const selP = c ? c.eligibleProductIds || [] : ["pr3", "pr4"];
    const selM = c ? c.memberIds || [] : [];
    // 초기 렌더도 segElig와 같은 규칙 적용 — 안 하면 «수업권 보유자» 선택인데 지정 회원이 노출돼 혼합처럼 보임
    const mode = modeOverride || (c ? c.eligibility : "pass");
    const scoped = role === "t" && tScope(DB.me.teacher).mode === "custom";
    // 기존 지정 회원은 범위 밖이어도 표시·유지 (저장 시 조용히 빠지는 사고 방지)
    // v2.61: 센터 조건 ∧ teacherScope (직교). 기존 지정 회원은 둘 중 무엇에 걸려도 표시·유지 — 저장 시 조용히 빠지는 사고 방지.
    const eCids = c ? [classCenter(c)] : roleCenters(role);
    const inCtr = (mid) => eCids.some((cid) => centerMemberSet(cid).has(mid));
    const pool = DB.members.filter((m) => !m.staff && (inCtr(m.id) || selM.includes(m.id)) && (!scoped || inTScope(DB.me.teacher, m.id) || selM.includes(m.id)));
    return `
      <div class="field" id="${prefix}-prod-wrap"${mode === "list" ? ' style="display:none"' : ""}><label>이 수업을 들을 수 있는 상품</label>
        ${cProducts().length ? "" : `<p class="muted small np-none">아직 상품이 없어요. 상품은 기존 센터관리자에서 만들어요. 수업을 먼저 만들고, 상품이 생기면 센터 홈에서 이 수업에 연결해 주세요.</p>`}
        <div class="chips" id="${prefix}-prods">${cProducts().map((p) => `<button class="chip${selP.includes(p.id) ? " on" : ""}" data-v="${p.id}" onclick="App.chip(this)">${esc(p.name)}</button>`).join("")}</div>
        ${cProducts().length ? `<div class="hint">고른 상품의 멤버십을 가진 회원만 예약할 수 있어요.</div>` : ""}</div>
      <div class="field" id="${prefix}-mem-wrap"${mode === "pass" ? ' style="display:none"' : ""}><label>내가 고른 회원${scoped ? ' <span class="badge b-rose">내 지정범위 적용</span>' : ""}</label>
        ${(() => { // v2.76: 기본은 «이 센터 멤버십이 있는 회원»만 + «다른 사람 찾기». 수정 화면은 «지정 N명 · 바꾸기 ›» 한 줄로 접어 둔다.
          const id = prefix + "-mems";
          const usable = (m) => passesOf(m.id).some((p) => passUsable(p) && eCids.includes(passCenter(p)));
          const ph = pickerHtml(id, { multi: true, brief: prefix === "nc", initial: selM, pool, usable, usableLabel: "이 센터 멤버십이 있는 회원" });
          if (!c) return ph;
          const st = pickers[id];
          return `<div class="pk-sum" id="${id}-sum">${pkSumHtml(id, st)}</div><div id="${id}-wrap"${st.open ? "" : ' style="display:none"'}>${ph}</div>`; })()}
        ${scoped ? `<div class="hint">센터가 설정한 내 지정 가능 회원 범위(${tScopeLabel(DB.me.teacher)}) 안의 회원만 보여요. 기존 지정 회원은 범위 밖이어도 유지돼요.</div>` : ""}</div>`;
  }
  // ── v2.28 «수업» 탭 반복 설정 — 원본 규칙 일괄 on/off ──
  const recurRows = (role) => DB.recurs.filter((r) => {
    const c = cls(r.classId);
    if (!c || c.status === "closed") return false;
    if (r.replacedBy) return false; // v2.64: 요일 변경으로 «닫힌» 옛 규칙 — 과거 회차 참조용으로만 남는다
    return role === "t" ? c.teacherId === DB.me.teacher : classCenter(c) === DB.center.id; // v3.13: 센터는 우리 센터 수업의 반복만
  });
  // v2.42: 센터는 «설정» 탭 하위 화면(bare)에서, 선생님은 «내 수업» 인라인에서 같은 패널을 쓴다.
  function recurPanelHtml(role, bare, noTitle) {
    const rows = recurRows(role);
    const on = rows.filter((r) => r.active).length;
    return `
      ${bare || noTitle ? "" : `<div class="sec-title">🔁 반복 수업 설정 <span class="muted small" style="font-weight:var(--fw-bold,600)">매주 자동 개설</span></div>`}
      <div class="card flat">
        ${/* v2.76: «전체 켜기/끄기»·끄기 설명·공휴일 기본값 설명 3단을 걷었다 — 수업마다 켜고 끄기만. 공휴일 기본값은 맨 아래 «공휴일 기본값 ›» 안에. */ ""}
        ${rows.length ? `
        <div class="rc-top"><span class="muted small">켜짐 <b>${on}</b> / 전체 ${rows.length}건 · 앞으로 <b>${ROLL_WEEKS}주치</b>를 미리 만들어 둬요</span></div>
        ${rows.map((r) => {
          const c = cls(r.classId);
          const nx = recurNext(r);
          const cnt = recurSlots(r).filter((x) => !isPast(x)).length;
          return `<div class="toggle-row"><span class="grow"><div class="tl">${ttl(c.title)}</div>
            <div class="td"><b>${recurLabel(r)}</b> · ${recurEndLabel(r)}</div>
            <div class="td">${r.active ? `앞으로 수업 ${cnt}개 · 다음 ${nx ? `${dlabel(nx.date)} ${t12(nx.time)}` : "없음"}` : "중단했어요. 새 수업을 만들지 않아요"}${(r.skips || []).length ? ` · 쉬는 날 ${r.skips.length}일` : ""}</div></span>
            <button class="sw${r.active ? " on" : ""}" onclick="App.recurToggle('${r.id}','${role}')" aria-label="${esc(c.title)} 반복" aria-pressed="${r.active}"></button></div>
            ${r.active ? `<div class="rc-holi">${holiPickHtml(holiHits(r.startDate, r.weekdays, r.endMode, r.endDate), r.skips || [], `App.recurHoli('${r.id}','${role}',`)}</div>` : ""}`;
        }).join("")}
        `
        : `<p class="muted">아직 매주 같은 시간 수업이 없어요. 수업 만들기에서 <b>매주 같은 시간</b>을 고르면 여기에 나타나요.</p>`}
        ${bare ? `<div class="divider"></div>
        <button type="button" class="rc-more" aria-expanded="${recurHoliOpen}" onclick="App.recurHoliOpen()"><span class="grow">공휴일 기본값 · ${DB.policy.holidaySkipDefault ? "쉬는 날로 체크해 둠" : "체크 안 함"}</span><span class="chev" aria-hidden="true">${recurHoliOpen ? "⌃" : "›"}</span></button>
        ${recurHoliOpen ? `<div class="toggle-row"><span class="grow"><div class="tl">공휴일을 쉬는 날로 미리 체크해 두기</div>
          <div class="td">체크 기본값만 바뀌어요. 실제로는 직접 확인한 뒤에 빠져요.</div></span>
          <button class="sw${DB.policy.holidaySkipDefault ? " on" : ""}" onclick="App.holiDefault()" aria-label="공휴일 기본 쉬기" aria-pressed="${DB.policy.holidaySkipDefault}"></button></div>` : ""}` : ""}
      </div>`;
  }
  let recurHoliOpen = false; // v2.76: 공휴일 기본값 펼침 — 설정 화면 안에서만
  // v2.42: «수업 관리» 상단은 한 줄 요약 진입점만 — 실제 설정은 «설정» 탭(#/c/policy/recur).
  // 문법은 같은 화면의 «수업상품 관리 ›»(btn ghost) 행을 그대로 재사용한다 — 새 진입점 문법을 만들지 않는다.
  function recurSummary(role) {
    const rows = recurRows(role);
    const act = rows.filter((r) => r.active);
    const nx = act.map((r) => recurNext(r)).filter(Boolean)
      .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))[0];
    if (!rows.length) return { text: "반복 수업 없음", on: 0, total: 0 };
    if (!act.length) return { text: `반복 수업 ${rows.length}건 · 모두 꺼짐`, on: 0, total: rows.length };
    return { text: `반복 수업 ${act.length}건 켜짐${nx ? ` · 다음 ${dlabel(nx.date)} ${t12(nx.time)}` : ""}`, on: act.length, total: rows.length };
  }
  const recurEntryHtml = (role) => `<a class="btn ghost" href="#/c/policy/recur" style="margin-bottom:14px" id="recur-entry">🔁 ${esc(recurSummary(role).text)} ›</a>`;

  const canClassManage = (role, c) => !!c && c.status !== "closed" && (role !== "t" || (c.teacherId === DB.me.teacher && classAuth(teacher(DB.me.teacher)).ok));
  // v2.76: 수업 상세의 «매주 같은 시간» 칸 — 회차 상세에서 옮겨 온 «요일·시간 바꾸기»·«반복 설정»
  function recurClassHtml(c, role) {
    const r = DB.recurs.find((x) => x.classId === c.id);
    if (!r) return "";
    const anchor = DB.slots.filter((x) => x.recurId === r.id && x.status === "scheduled" && !isPast(x)).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))[0]
      || DB.slots.filter((x) => x.recurId === r.id)[0];
    return `<div class="sec-title">매주 같은 시간</div>
      <div class="card"><div class="muted small">${recurLabel(r)} · ${recurEndLabel(r)}${r.active ? "" : " · 지금은 중단됨"}</div>
        <div class="btn-row mt8">${anchor ? `<button class="btn sm ghost" onclick="App.slotEditAsk('${anchor.id}','${role}')">요일·시간 바꾸기</button>` : ""}
          <a class="btn sm ghost" href="#/${role === "t" ? "t/settings/recur" : "c/policy/recur"}">반복 설정</a></div></div>`;
  }
  // v3.04: 드물게 쓰는 «이 회차 쉬기»는 수업 상세 맨 끝 — 단발·반복, 선생님·센터 모두 이 한 곳에서 그린다.
  //   선생님은 담당 선생님만(대강으로 맡은 회차는 담당 선생님 몫). 지난·취소된 회차엔 없다.
  const skipMine = (sl, role) => sl.status === "scheduled" && !isPast(sl) && (role !== "t" || (cls(sl.classId) || {}).teacherId === DB.me.teacher);
  // v3.11: 수업 관리 권한이 없는 담당 선생님에겐 누르면 막히는 버튼 대신 안내 한 줄
  const canSkipSlot = (sl, role) => skipMine(sl, role) && (role !== "t" || classAuth(teacher(DB.me.teacher)).ok);
  const skipLastHtml = (sl, role) => skipMine(sl, role) && !canSkipSlot(sl, role) ? `<div class="card skip-last"><div class="muted">쉬려면 센터에 말해 주세요</div></div>`
    : canSkipSlot(sl, role) ? `<div class="card skip-last"><div class="btn-row"><button class="btn sm ghost" onclick="App.recurSkipAsk('${sl.id}','${role}')">이 회차 쉬기</button></div>${role === "t" ? `
        <div class="muted small mt4">이 날 하루만 쉬어요 · 예약한 회원과 센터에 알림이 가요</div>` : ""}</div>` : "";
  // v2.28: 반복 회차의 예외 처리 블록 — 회차 상세(선생님·센터 공용)
  function recurSlotHtml(sl, role) {
    const r = recurOf(sl);
    if (!r) return "";
    const editable = sl.status === "scheduled" && !isPast(sl);
    // v2.71: 담당이 아닌 선생님(대강)에겐 눌러도 «내 담당 수업만…»만 뜨던 버튼 3개를 숨기고 이유를 적는다. 막는 규칙(v2.59)은 그대로.
    const c0 = cls(sl.classId);
    const notOwner = role === "t" && c0 && c0.teacherId !== DB.me.teacher;
    return `
      <div class="card">
        <div class="row"><span class="grow"><b>🔁 매주 같은 시간 수업이에요</b>
          <div class="muted small mt4">${recurLabel(r)} · ${recurEndLabel(r)}${r.active ? "" : " · 지금은 중단됨"}</div>
          ${sl.detached ? `<div class="muted small mt4">이 수업만 따로 옮긴 수업이에요. 앞으로의 일괄 변경에 휩쓸리지 않아요.</div>` : ""}</span></div>
        ${isHoli(sl.date) ? `<div class="hint mt8"><b>${esc(holiName(sl.date))}</b> 공휴일이지만 수업은 <b>그대로 진행</b>돼요.${canSkipSlot(sl, role) ? " 쉬려면 맨 아래 '이 회차 쉬기'를 눌러 주세요." : ""}</div>` : ""}
        ${editable && notOwner ? `<div class="hint mt8">이 회차 쉬기·요일·시간 변경·반복 설정은 담당 <b>${esc(tName(c0.teacherId))} 선생님</b>만 할 수 있어요. 바꿔야 하면 담당 선생님이나 센터에 말해 주세요.</div>` : ""}
        ${/* v2.76: 회차엔 «이 회차 쉬기»만(v3.04 화면 맨 끝 skipLastHtml). 반복 전체를 바꾸는 «요일·시간 바꾸기·반복 설정»은 수업 상세로 옮겼고, 반복 설명 3줄은 뺐다. */ ""}
        ${editable && !notOwner && canClassManage(role, c0) ? `<a class="link-row mt8" href="#/${role}/class/${c0.id}">매주 수업 전체의 요일·시간 바꾸기 ›</a>` : ""}
      </div>`;
  }
  // v2.39: 수업 자체엔 날짜가 없다 — 기간 필터의 기준은 «앞으로 가장 가까운 회차»(없으면 마지막 회차)로 잡는다.
  function clsNextDate(c) {
    const ss = DB.slots.filter((x) => x.classId === c.id && x.status !== "canceled").map((x) => x.date).sort();
    return ss.find((d) => d >= DB.TODAY) || ss[ss.length - 1] || "";
  }
  // 센터·선생님 공용 수업 관리 — 선생님은 본인 수업 + classAuth 권한 필요
  function classListHtml(role) {
    const isT = role === "t";
    const auth = isT ? classAuth(teacher(DB.me.teacher)) : { ok: true };
    // v2.67: 센터는 «우리 센터 수업»만, 선생님은 «내가 담당이고 활동 중인 소속 센터»의 수업만.
    // ⛔겹침 판정(overlapSlots·teacherDaySlots·memberBusyAt)에는 절대 센터 필터를 걸지 마라 — 선생님 몸은 하나다.
    const list = isT
      ? DB.classes.filter((c) => c.teacherId === DB.me.teacher && myTeacherCenters().includes(classCenter(c)))
      : DB.classes.filter((c) => classCenter(c) === DB.center.id);
    const card = (c) => `<${auth.ok ? `button class="card card-tap" onclick="location.hash='#/${role}/class/${c.id}'"` : `div class="card"`}>
        <div class="row${isT ? "" : " fp-row"}">${isT ? "" : av("t", c.teacherId, "m")}<span class="grow"><b>${ttl(c.title)}</b>${c.status === "closed" ? ' <span class="badge b-gray">그만함</span>' : ""}
        <div class="muted small mt4">${centerTag(classCenter(c))}${esc(tName(c.teacherId))} · ${c.scheduleLabel}</div>
        <div class="mt8"><span class="badge ${c.kind === "private" ? "b-rose" : "b-blue"}">${c.kind === "private" ? "개인 1:1" : `그룹 ${c.capacity}명`}</span>
        <span class="badge b-gray say">${eligLabel(c)}</span>
        <span class="badge ${c.schedule === "fixed" ? "b-green" : "b-warn"}">${c.schedule === "fixed" ? "고정 시간표" : "일정 맞춤"}</span>${clsRecurBadge(c)}</div>
        ${c.status === "closed" ? `<div class="muted small mt4">사유: ${esc(c.closedReason)}</div>` : ""}</span>
        ${auth.ok ? `<span class="arrow" style="color:var(--text-disabled)">›</span>` : ""}</div></${auth.ok ? "button" : "div"}>`;
    const clsIt = (c) => ({ txt: `${ttl(c.title)} ${esc(tName(c.teacherId))} ${c.scheduleLabel} ${eligLabel(c)} ${c.status === "closed" ? "그만함" : ""}`, date: clsNextDate(c), html: card(c) });
    const live = list.filter((c) => c.status !== "closed");
    return `
      ${isT ? (auth.ok
        ? `<div class="fold-box">${foldNote("수업 만들기·관리 권한이 있어요", `<b>${auth.via}</b><br>내 수업의 개설·수정·그만하기가 가능해요.`)}</div>`
        : `<div class="banner warn" style="margin-bottom:14px">${icb("lock")}<span><b>수업 만들기·관리 권한이 없어요.</b> 센터관리자에게 수업 개설 권한을 요청해야 해요.</span></div>`)
        : ""}
      ${auth.ok ? `<a class="btn primary" href="#/${role}/create" style="margin-bottom:14px">${ici("plus")}수업 만들기</a>` : ""}
      ${auth.ok && !isT ? recurEntryHtml(role) : ""}${/* v2.82: 선생님 반복 설정은 «설정 › 반복 수업»에 따로 */ ""}
      <div class="sec-title">${isT ? "내 수업" : "수업 목록"}</div>
      ${/* v2.76: 검색·기간은 «그만한 수업»(기록) 칩 안에서만 — 진행 중 목록은 도구 없이 바로 */ ""}
      ${fltHtml(role + "-classes", { initial: isT && tClsInit === "closed" ? "closed" : "all", cats: [{ k: "all", label: isT ? "내 수업" : "수업 목록",
          empty: isT ? "담당 수업이 없어요. 수업 만들기로 첫 수업을 만들어 보세요." : "등록된 수업이 없어요.",
          wrap: (rows) => `<div class="cards">${rows}</div>`,   // 수업 카드 목록 — 센터 넓은 화면에선 그리드(.cards), 모바일에선 시각 무변경
          find: !isT && live.length > PICK_MAX, none: "찾는 수업이 없어요. 수업명이나 선생님 이름을 다시 확인해 주세요.", // v3.07: 센터 수업이 10개를 넘으면 위에 찾기 칸
          items: live.map((c) => Object.assign(clsIt(c), isT ? {} : { txt: `${c.title} ${tName(c.teacherId)}` })) }]
          .concat(list.some((c) => c.status === "closed") ? [{ k: "closed", label: "그만한 수업", rec: true, wrap: (rows) => `<div class="cards">${rows}</div>`,
            empty: "그만한 수업이 없어요.", items: list.filter((c) => c.status === "closed").map(clsIt) }] : []),
        ph: "수업명·선생님 검색" })}
      ${isT ? "" : ovIgnoredLinkHtml(role)}`;
  }
  // 센터·선생님 공용 수업 관리 — 선생님은 본인 수업 + classAuth 권한 필요.
  // v2.26: 선생님 목록은 «일정» 탭 하위 뷰로 이동 — 이 화면은 센터 «수업» 탭 전용.
  // ══ v2.31 — «시간이 겹친 수업» 목록 (선생님·센터 공용) ══
  // «해야 할 일» 행이 여는 화면. 무시는 «쌍» 단위라 여기서 처리한다 (요약 행 문법=1줄·단일 탭 타깃 보존).
  // v2.76: 겹친 수업 화면은 «해야 할 일»(겹침 있을 때)에서 들어간다. 처리할 겹침은 없고 «의도한 겹침»만 남았을 때의 입구 — 수업 목록 아래 한 줄.
  function ovIgnoredLinkHtml(role) {
    if (ovPairs(role).length) return "";
    const n = ovPairs(role, true).filter((p) => p.ignored).length;
    return n ? `<a class="link-row mt8" href="#/${role}/overlaps" onclick="App.ovIgnView('${role}')">의도한 겹침으로 내려 둔 수업 ${n}건 ›</a>` : "";
  }
  function vOverlaps(role, o = {}) {
    const open = ovPairs(role), ignored = ovPairs(role, true).filter((p) => p.ignored);
    const line = (s) => {
      const c = cls(s.classId) || {};
      if (otherCtr(s)) return `<div class="ov-line">${avIcon("cal", "s")}<span class="grow"><span class="t"><b>${t12(s.time)}</b> ${OTHER_CTR}</span>
        <div class="muted small mt4">${slotSpanLabel(s)}</div></span></div>`; // 누를 수 없는 줄
      const who = attendeeNames(s.id);
      return `<button type="button" class="ov-line" onclick="location.hash='#/${role}/slot/${s.id}'">
        ${avSlot(s, "s")}<span class="grow"><span class="t"><b>${t12(s.time)}</b> ${esc(c.title || "-")}</span>
        ${tCtrLine(slotCenter(s))}<div class="muted small mt4">${slotSpanLabel(s)} · ${c.duration || DEFAULT_DURATION_MIN}분 · ${who.length ? `${esc(who.join(", "))} 회원` : "예약자 없음"}</div></span>
        <span class="chev" aria-hidden="true">›</span></button>`;
    };
    const card = (p) => {
      // v2.67: 대강이면 «수업 담당»이 아니라 실제 진행자가 겹치는 사람이다(ovScope 와 같은 기준).
      // 자정 넘김 쌍은 두 회차의 날짜가 다르다 — 한 날짜만 찍으면 «왜 겹치지»가 화면에서 설명되지 않는다.
      const t = teacher(slotTeacher(p.a)) || {};
      const dl = p.a.date === p.b.date ? dlabel(p.a.date) : `${dlabel(p.a.date)} → ${dlabel(p.b.date)}`;
      return `<div class="card${p.ignored ? " flat" : ""}">
        <div class="row fp-row">${av("t", t.id, "s")}<span class="grow"><b>${dl}</b> · ${esc(t.name || "-")} 선생님</span>
          <span class="badge ${p.ignored ? "b-gray" : "b-danger"}">${p.ignored ? "의도한 겹침" : "시간 겹침"}</span></div>
        <div class="ov-pair">${line(p.a)}${line(p.b)}</div>
        <div class="btn-row">${p.ignored
          ? `<button class="btn sm ghost" onclick="App.ovIgnore('${p.a.id}','${p.b.id}','0')">해야 할 일에 다시 올리기</button>`
          : `<button class="btn sm ghost" onclick="App.ovIgnore('${p.a.id}','${p.b.id}','1')">이 겹침은 의도한 거예요</button>`}</div></div>`;
    };
    // v2.39: 겹침 쌍도 운영이 길어지면 쌓인다 — [처리 필요][의도한 겹침] 두 카테고리 + 검색·기간(전 화면 공통 문법).
    const pTxt = (x) => { const c = cls(x.a.classId) || {};
      const t = teacher(otherCtr(x.a) ? slotTeacher(x.a) : c.teacherId) || {};
      return `${t.name || ""} ${slotTitle(x.a)} ${slotTitle(x.b)} ${dlabel(x.a.date)} ${t12(x.a.time)} ${x.b.time}`; };
    const pIt = (x) => ({ txt: pTxt(x), date: x.a.date || "", html: card(x) });
    const byDate = (x, y) => (x.date || "").localeCompare(y.date || "");
    return shell(role, "시간이 겹친 수업", `
      <p class="muted" style="margin-bottom:12px">같은 선생님의 수업 시간이 서로 겹치는 수업이에요. 겹쳐도 진행은 되지만, <b>실수로 만든 겹침</b>이면 시간을 바꿔 주세요.</p>
      ${fltHtml(role + "-overlaps", { ph: "선생님·수업명 검색", initial: () => (open.length || !ignored.length ? "open" : "ign"), cats: [
        { k: "open", label: "처리 필요", items: open.map(pIt).sort(byDate), wrap: (rows) => `<div class="cards">${rows}</div>`, empty: "정리할 시간 겹침이 없어요." },
        ...(ignored.length ? [{ k: "ign", label: "의도한 겹침", rec: true, items: ignored.map(pIt).sort(byDate), wrap: (rows) => `<div class="cards">${rows}</div>`, empty: "확인하고 넘긴 시간 겹침이 없어요.",
          note: "해야 할 일에서는 내렸어요. 수업의 시간 겹침 배지는 그대로 남아 있어요." }] : []),
      ] })}
      ${open.length ? `<div class="banner">${icb("info")}<span>'이 겹침은 의도한 거예요'를 누르면 <b>그 겹침만</b> 해야 할 일에서 내려가요.</span></div>` : ""}`, { back: true, backTo: o.backTo });
  }

  function vClasses(role) {
    if (role === "c") { cClsTab = "manage"; return vCClasses(); } // v2.43: 센터 가드 폴백 — 수업 관리 세그로
    if (role === "t") tClsInit = "all"; 
    return shell(role, "내 수업", classListHtml(role), { back: true, backTo: role === "t" ? "#/t/settings" : undefined });
  }
  // 수업 수정·폐강 — 선생님은 본인 수업 + 권한 있을 때만
  // v2.74: 수업 상세 «앞으로 수업» — 매주 같은 시간 수업이 몇 주치 열려 있는지 한눈에(앞 10개 + 나머지 수)
  function futureSlotsHtml(future, role) {
    if (!future.length) return "";
    const list = future.slice().sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
    const c = cls(list[0].classId);
    const rows = list.slice(0, 10).map((s) => `<a class="slot" href="#/${role}/slot/${s.id}"><span class="grow"><b>${dlabel(s.date)} ${t12(s.time)}</b>
      ${s.recurId ? ' <span class="muted small">🔁</span>' : ""}</span><span class="badge b-blue">${seatCount(s.id)}/${c ? c.capacity : "-"}명</span></a>`).join("");
    return `<div class="sec-title">앞으로 수업 ${list.length}개</div><div class="card flat">${rows}
      ${list.length > 10 ? `<div class="muted small mt8">그 뒤로 ${list.length - 10}개 더 · 마지막 ${dlabel(list[list.length - 1].date)}</div>` : ""}</div>`;
  }
  function vClassManage(role, id) {
    const c = cls(id);
    if (!c) return vClasses(role);
    if (role === "c" && classCenter(c) !== DB.center.id) { toast(`${OTHER_CTR}이라 여기서는 볼 수 없어요.`); return vClasses(role); } 
    if (role === "t" && (c.teacherId !== DB.me.teacher || !classAuth(teacher(DB.me.teacher)).ok)) return vClasses(role);
    const future = DB.slots.filter((s) => s.classId === id && s.status === "scheduled" && !isPast(s));
    const affected = future.reduce((a, s) => a + DB.bookings.filter((b) => b.slotId === s.id && ["booked", "waitlisted"].includes(b.status)).length, 0);
    if (c.status === "closed") {
      return shell(role, c.title, `
        <div class="banner warn">${icb("ban")}<span><b>그만한 수업</b> · ${t12text(c.closedAt || "")}<br>이유: ${esc(c.closedReason)}</span></div>
        <div class="card"><div class="muted small">그만할 때 앞으로의 예약은 닫고 예약한 회원에게 알림을 보냈어요(횟수 그대로). 지난 수업 기록과 정산은 그대로 남아요.</div></div>`, { back: true });
    }
    return shell(role, c.title, `
      <div class="card flat"><div class="muted small">${tCtrTxt(classCenter(c))}${esc(tName(c.teacherId))} 선생님 · ${c.scheduleLabel} · ${c.kind === "private" ? "개인 1:1" : `그룹 정원 ${c.capacity}명`} · 예정 수업 ${future.length}개 · 예약 ${affected}건</div></div>
      ${futureSlotsHtml(future, role)}
      ${recurClassHtml(c, role)}
      ${tchPanelHtml(c, role)}
      <div class="sec-title">수업 정보 수정</div>
      <div class="card">
        <div class="field"><label for="ec-title">수업명</label><input type="text" id="ec-title" value="${c.title.replaceAll('"', "&quot;")}"></div>
        ${c.kind === "group" ? `<div class="field"><label for="ec-cap">정원</label><input type="number" id="ec-cap" value="${c.capacity}"><div class="hint">기존 예약 인원 미만으로는 줄일 수 없어요.</div></div>` : ""}
        <div class="field"><label>예약 가능 회원</label>${eligSegHtml("ec-elig", c.eligibility, "App.segElig(this,'ec')")}</div>
        ${eligExtraHtml("ec", c, role)}
        <button class="btn primary" onclick="App.updateClass('${c.id}','${role}')">수정 저장</button>
        <div class="hint mt8">종류(그룹/개인)·일정 방식은 기존 예약 보호를 위해 수정할 수 없어요. 필요하면 수업을 그만하고 새로 만들어 주세요.</div>
      </div>
      <div class="sec-title">수업 그만하기</div>
      <div class="card">
        <p class="muted small">앞으로 수업 ${future.length}개를 모두 닫아요. 예약한 ${offPeople(future)}명에게 알림이 가고 횟수는 그대로예요. 지난 수업 기록과 정산은 그대로 남아요.</p>
        <button class="btn danger-ghost mt8" onclick="App.askCloseClass('${c.id}','${role}')">수업 그만하기</button>
      </div>`, { back: true });
  }
  // v2.20: 센터 «예약 현황» — 월간 캘린더+선택 날짜 리스트 혼합(회원 예약 캘린더와 같은 문법).
  // 날짜 셀=수업 수+상태 점(예정·정원 마감·지난 수업), 일정 요청 희망일=주황 표식. 선생님·수업 필터 공통 적용.
  let cbUI = { sel: null, teacher: "all", cls: "all" };
  function cbSlots(o) { // v2.78: withOff = 달력에 쉬어요·취소 회차도 보이기
    return DB.slots.filter((s) => {
      if (s.status === "canceled" && !(o && o.withOff)) return false;
      const c = cls(s.classId);
      if (!c || c.status === "closed") return false;
      if (classCenter(c) !== DB.center.id) return false; // v2.67: 센터 화면은 우리 센터 회차만
      if (cbUI.teacher !== "all" && c.teacherId !== cbUI.teacher && slotTeacher(s) !== cbUI.teacher) return false; // v3.11: 대신 맡은 회차·퇴사한 선생님의 지난 회차도 그 이름으로 찾는다
      if (cbUI.cls !== "all" && s.classId !== cbUI.cls) return false;
      return true;
    });
  }
  function cbArrs() {
    return mArrs().filter((a) => {
      if (negoState(a) !== "pending") return false; // v2.58: 희망일이 지난 요청은 «대기»가 아니다
      const c = cls(a.classId);
      if (!c || classCenter(c) !== DB.center.id) return false; // v3.13: 다른 센터에 보낸 예약 요청은 빼고
      if (cbUI.teacher !== "all" && c.teacherId !== cbUI.teacher) return false;
      if (cbUI.cls !== "all" && a.classId !== cbUI.cls) return false;
      return true;
    });
  }
  // v2.43: 구 «예약 현황» 화면(shell) → «수업» 탭 예약 현황 세그의 본문. 구성·문구·동작은 그대로 옮겨 왔고,
  // 상단 «수업 만들기» ghost만 삭제 — 상시 진입점은 수업 관리 세그의 primary 1곳으로 정리(중복 제거).
  function cBookingsBody() {
    const sel = (cbUI.sel = takeLandDate() || cbUI.sel || DB.TODAY); // v2.59: 방금 만든 회차 날짜가 있으면 그 달·그 날로
    const ym = sel.slice(0, 7);
    const [y, m] = ym.split("-").map(Number);
    const cells = monthCells(ym);
    const all = cbSlots();
    const byDate = {};
    all.forEach((s) => (byDate[s.date] = byDate[s.date] || []).push(s));
    const arrs = cbArrs();
    const arrDates = new Set(arrs.map((a) => a.date));
    const cell = (d) => {
      if (!d) return `<span class="cb-day blank"></span>`;
      const ss = byDate[d] || [];
      const st = new Set(ss.map((s) => (s.status === "done" || isOver(s)) ? "pd" : seatCount(s.id) >= clsCap(s.classId) ? "fl" : "av"));
      return `<button type="button" class="cb-day${d === sel ? " on" : ""}${d === DB.TODAY ? " today" : ""}${d < DB.TODAY ? " past" : ""}" onclick="App.cbDay('${d}')" aria-label="${dlabel(d)}${ss.length ? ` · 수업 ${ss.length}건` : ""}${arrDates.has(d) ? " · 예약 요청 확인 필요" : ""}">
        <span class="dn">${Number(d.slice(8))}</span>
        <span class="mb-dots">${["av", "fl", "pd"].filter((k) => st.has(k)).map((k) => `<i class="${k}"></i>`).join("")}${arrDates.has(d) ? `<i class="ar"></i>` : ""}</span>
        <span class="cnt">${ss.length ? `${ss.length}건` : ""}</span></button>`;
    };
    const fchip = (label, on, fn) => `<button type="button" class="cb-chip${on ? " on" : ""}" onclick="${fn}">${label}</button>`;
    const teachers = cbTeachers();
    const item = (s) => {
      const c = cls(s.classId) || { title: "(삭제된 수업)", capacity: 0, duration: DEFAULT_DURATION_MIN };
      const carry = carryBadge(s, sel); 
      const n = seatCount(s.id); const w = waitBk(s.id).length;
      const full = n >= c.capacity;
      // v2.29: «종료»·«마감»·«상세»는 전부 같은 동작(상세 이동)이라 셰브론으로 통일.
      // 마감 여부는 정원 게이지와 «n/정원명»이 이미 말하고 있고, 종결 여부만 4계열 배지로 남긴다.
      const ended = s.status === "done" || isPast(s);
      return `<div class="slot tapable" role="button" tabindex="0" onclick="location.hash='#/c/slot/${s.id}'">${av("t", slotTeacher(s), "m")}
        <span class="grow"><span class="t"><span class="fp-time">${t12(s.time)}</span>${ttl(c.title)} ${recurBadge(s)}</span>
          <div class="cap-bar${full ? " full" : ""}"><i style="width:${Math.min(100, (n / c.capacity) * 100)}%"></i></div>
          <div class="muted small mt4">${slotTeacherName(s)}${subTag(s)} · ${n}/${c.capacity}명${w ? ` · 대기 ${w}` : ""}${full && !ended ? " · 정원 마감" : ""}</div></span>
        ${carry}${overlapBadge(s)}${ended ? slotStateBadge(s) : ""}<span class="chev" aria-hidden="true">›</span></div>`;
    };
    const arrItem = (a) => {
      const c = cls(a.classId); const bd = arrBadge(a);
      return `<div class="slot">${av("m", a.memberId, "m")}
        <span class="grow"><span class="t"><span class="fp-time">${t12(a.time)}</span>${esc(memberName(a.memberId))} · ${ttl(c.title)}</span>
        <div class="muted small">${dlabel(a.date)} 희망 · ${esc(tName(c.teacherId))} 선생님이 받은 예약 요청</div>${subHtml(bd)}</span>
        <span class="badge ${bd.badge}">${bd.label}</span></div>`;
    };
    const list = dayList(all, sel); 
    const dayArrs = arrs.filter((a) => a.date === sel).sort((a, b) => a.time.localeCompare(b.time));
    const near = list.length ? null : nearestDate(all.map((s) => s.date), sel); 
    return `
      ${/* v2.74: 센터가 할 게 없는 «선생님 답 기다림» 목록은 맨 위에서 뺐다 — 달력 점·그 날 목록에만 남는다 */ ""}
      <div class="cw2 cw-cal"><div>
      ${cbFiltersHtml(teachers)}
      <div class="card mb-cal">
        <div class="mb-head">
          <button class="mb-nav" onclick="App.cbMonth(-1)" aria-label="이전 달">‹</button>
          <button class="mb-month" onclick="App.cbMonthSheet()">${y}년 ${m}월 <span class="car">▾</span></button>
          <button class="mb-nav" onclick="App.cbMonth(1)" aria-label="다음 달">›</button>
        </div>
        <div class="cb-dow">${["월", "화", "수", "목", "금", "토", "일"].map((w) => `<span>${w}</span>`).join("")}</div>
        <div class="cb-grid">${cells.map(cell).join("")}</div>
        <div class="mb-legend cb-legend"><span><i class="av"></i>예정</span><span><i class="fl"></i>정원 마감</span><span><i class="pd"></i>지난 수업</span><span><i class="ar"></i>예약 요청 있음</span></div>
      </div></div><div>
      <div class="sec-title">${dlabel(sel)} 수업${sel === DB.TODAY ? ' <span class="badge b-rose">오늘</span>' : ""}</div>
      ${list.length ? `<div class="card flat">${list.map(item).join("")}</div>`
        : `<div class="card flat mb-empty"><div class="em">${IC.empty}</div>
            <p class="muted mt8">이 날은 수업이 없어요.</p>
            ${near ? `<button class="btn ghost mt12" onclick="App.cbDay('${near}')">수업이 있는 가장 가까운 날 ${dlabel(near)}로 이동</button>` : ""}</div>`}
      ${dayArrs.length ? `<div class="sec-title">이 날을 희망한 예약 요청</div><div class="card flat">${dayArrs.map(arrItem).join("")}</div>` : ""}</div></div>`;
  }
  // ══ v2.43: 센터 «수업» 탭 = [예약 현황 | 수업 관리] 세그 통합 화면 ══
  // 세그는 해시에서 파생한다(#/c/classes=예약 현황 · #/c/classes/manage=수업 관리) — v2.37 회원 예약 탭과
  // 같은 문법. 전역 상태로 들면 상세를 다녀온 뒤 세그가 엉뚱하게 열리는 잔류가 생긴다.
  // 세그 배지 N = 선생님 수락 대기 일정 요청 — «예약» 탭이 사라진 대신 세그 버튼이 그 노출을 보전한다(v2.36 문법).
  let cClsTab = "cal";
  function vCClsSeg() {
    const n = mArrs().filter((a) => negoState(a) === "pending").length;
    const btn = (key, label, extra) => `<button role="tab" aria-selected="${cClsTab === key}" class="${cClsTab === key ? "on" : ""}" onclick="App.cTab('${key}')">${label}${extra || ""}</button>`;
    return `<div class="seg book-seg" id="cc-seg" role="tablist">
      ${btn("cal", "예약 현황")}${/* v2.76: 센터가 할 게 없는 «선생님 답 기다림» 숫자 배지도 뺐다(달력 점으로 충분) */ ""}
      ${btn("manage", "수업 관리")}
    </div>`;
  }
  function vCClasses() {
    return shell("c", "수업", vCClsSeg() + (cClsTab === "manage" ? classListHtml("c") : calOn("c") ? cCalTab() : cBookingsBody())); // v2.78 일·주·월(끄면 v2.77 월 달력 그대로)
  }
  function vCSlot(id) {
    const s = slot(id);
    if (!s) { cClsTab = "cal"; return vCClasses(); } // v2.43: 예약 현황 세그로 폴백 (구 vCBookings)
    if (slotCenter(s) !== DB.center.id) { toast(`${OTHER_CTR}이라 여기서는 볼 수 없어요.`); cClsTab = "cal"; return vCClasses(); } 
    const c = cls(s.classId);
    const seats = seatBk(s.id);
    const w = waitBk(s.id);
    const ov = slotOverlaps(s);
    return shell("c", "수업 상세", `
      <div class="card"><b>${ttl(c.title)}</b>
        <div class="muted mt4">${dlabel(s.date)}${holiTag(s.date)} ${slotSpanLabel(s)} · ${slotTeacherName(s)} 선생님${subTag(s)}</div>
        <div class="mt8">${slotStateBadge(s)}
        <span class="badge b-blue">${seats.length}/${c.capacity}명</span>${w.length ? `<span class="badge b-warn">대기 ${w.length}명</span>` : ""}${ov.length ? `<span class="badge b-danger say">시간 겹침 ${ov.length}건</span>` : ""}${recurBadge(s)}</div></div>
      ${(() => { // v2.77 센터: 쉬기·그만하기·취소 알림이 회원에게 닿았는지 — 보낸 수·확인한 수
        if (s.status !== "canceled") return "";
        const as = (DB.alerts || []).filter((a) => a.slotId === s.id && OFF_KINDS.includes(a.kind));
        if (!as.length) return "";
        const acked = as.filter((a) => a.ack).length;
        return `<div class="banner">${icb("bell")}<span>${s.offBy === "teacher" ? `${esc(slotTeacherName(s))} 선생님이 쉬었어요 · ` : ""}회원 <b>${as.length}명</b>에게 알림이 갔어요 · <b>${acked}명</b> 확인했어요</span></div>`;
      })()}
      ${recurSlotHtml(s, "c")}
      ${subPanelHtml(s)}
      ${ov.length ? `<div class="banner warn">${icb("alert")}<span>${slotTeacherName(s)} 선생님이 같은 시간대에 <b>${ov.map((o) => `${t12(o.time)} ${ttl(slotTitle(o))}`).join(", ")}</b>${otherCtr(ov[ov.length - 1]) ? "" : " 수업"}도 맡고 있어요.</span></div>` : ""}
      <div class="sec-title">예약자</div>
      <div class="card flat">${seats.length ? seats.map((b) => {
        const bd = bkBadge(b, b.status === "booked" && isPast(s));
        return `<div class="slot${cbMovable(b) ? " slot2" : ""}">${av("m", b.memberId, "m")}<span class="grow"><b>${seatNameHtml(b)}</b><div class="muted small">${pass(b.passId) ? nbP(pass(b.passId).name) : "쓸 멤버십이 아직 안 정해졌어요"}</div>${subHtml(bd)}</span>
          <span class="badge ${bd.badge}">${bd.label}</span>
          ${cbMovable(b) ? `<button class="btn sm ghost" onclick="App.cbMoveAsk('${b.id}')">시간 바꾸기</button>` : ""}
          ${b.status === "booked" && s.status === "scheduled" && !isPast(s) ? `<button class="btn sm ghost" onclick="App.centerCancelAsk('${b.id}')">취소</button>` : ""}</div>`;
      }).join("") : `<p class="muted">예약자가 없어요.</p>`}
      ${saRowHtml(s, "c")}</div>
      ${w.length ? `<div class="sec-title">대기열</div><div class="card flat">${w.map((b) => `
        <div class="slot">${av("m", b.memberId, "s")}<span class="grow"><b>${esc(memberName(b.memberId))}</b></span><span class="badge b-warn">${offerOn(b) ? `답 기다림 · ${offerT(b)}까지` : `대기 ${b.pos}번`}</span>${DB.policy.waitlistPromote !== "auto" && !offerOn(b) && s.status === "scheduled" && !isPast(s) && seatHeld(s.id) < c.capacity ? `<button type="button" class="btn sm ghost" onclick="App.waitUp('${b.id}')">예약으로 올리기</button>` : ""}</div>`).join("")}</div>
        <p class="muted small">자리가 나면 ${DB.policy.waitlistPromote === "auto" ? "순번대로 자동 확인돼요" : "센터가 직접 예약으로 올려요"}. 무료 취소 시간이 지난 수업은 회원에게 물어보고 좋다고 해야 예약돼요.</p>` : ""}
      ${cpBtnHtml(s, "c")}
      ${skipLastHtml(s, "c")}`, { back: true });
  }
  // v2.74 (센터): «해야 할 일 › 보고 안 된 수업» — 선생님이 «수업 끝 보고»를 하면 여기서 빠진다
  function vCUnreported() {
    const list = cUnreported();
    return shell("c", "보고 안 된 수업", `
      <p class="muted" style="margin-bottom:12px">수업이 끝났는데 선생님의 수업 끝 보고가 아직 없는 수업이에요. 보고가 있어야 회원 확인·정산으로 넘어가요.</p>
      ${list.length ? `<div class="card flat">${list.map((s) => {
        const n = seatBk(s.id).filter((b) => b.status === "booked").length;
        return `<div class="slot tapable" role="button" tabindex="0" onclick="location.hash='#/c/slot/${s.id}'">${av("t", slotTeacher(s), "m")}<span class="grow"><span class="t">${ttl(clsTitle(s.classId))}</span>
          <div class="muted small">${dlabel(s.date)} ${t12(s.time)} · ${slotTeacherName(s)} 선생님 · 예약 ${n}명</div></span>
          <span class="badge b-warn">보고 기다림</span><span class="chev" aria-hidden="true">›</span></div>`;
      }).join("")}</div>
      <p class="muted small">선생님에게 보고를 부탁해 주세요. 보고가 들어오면 이 목록에서 저절로 빠져요.</p>`
        : `<div class="card flat mb-empty"><div class="em">${IC.empty}</div><p class="muted mt8">보고가 밀린 수업이 없어요.</p></div>`}`, { back: true });
  }
  // v2.76: 센터가 손댈 수강 확인 — 이의(이의·센터 판정 결석)와 자동 확인(차감 취소 검토). 홈 한 줄과 수강 확인 칩이 같은 셈을 쓴다.
  function cConfirmNeed() {
    const centerNoshow = DB.policy.noshowActor === "center_only";
    const all = DB.reports.filter(rpHere);
    return { disp: all.filter((r) => r.status === "disputed" || (r.status === "noshow_wait" && centerNoshow)), auto: all.filter((r) => r.status === "auto" && !r.autoAck) };
  }
  function vCConfirms() {
    const warns = cAutoWarns();
    // v2.29: 액션이 있는 행(이의 인정/기각 · 자동확정 취소 · 센터 노쇼 판정)이 «처리 필요»로 올라온다.
    const centerNoshow = DB.policy.noshowActor === "center_only";
    const isNeed = (r) => r.status === "disputed" || (r.status === "auto" && !r.autoAck) || (r.status === "noshow_wait" && centerNoshow);
    const cn = cConfirmNeed();
    const rest = DB.reports.filter((r) => rpHere(r) && !isNeed(r));
    // v2.52: auto·disputed는 위 isNeed가 항상 선점(액션 있음)해서 여기 못 온다 — 미확정 상태만 남긴다.
    const INPROG = ["pending", "noshow_wait"];
    const inprog = rest.filter((r) => INPROG.includes(r.status));
    const recs = rest.filter((r) => !INPROG.includes(r.status));
    const actions = (r) => `
      ${r.status === "disputed" ? (r.noshow ? `<div class="btn-row">
        <button class="btn sm primary" onclick="App.resolveDisputeAsk('${r.id}', true)">받아들임 <span class="b-sub">(결석 취소 · 차감 없음)</span></button>
        <button class="btn sm ghost" onclick="App.resolveDisputeAsk('${r.id}', false)">받아들이지 않음 <span class="b-sub">(결석 · 1회 빠짐)</span></button></div>` : `<div class="btn-row">
        <button class="btn sm primary" onclick="App.resolveDisputeAsk('${r.id}', true)">받아들임 <span class="b-sub">(횟수 복원)</span></button>
        <button class="btn sm ghost" onclick="App.resolveDisputeAsk('${r.id}', false)">받아들이지 않음 <span class="b-sub">(1회 빠짐)</span></button></div>`) : ""}
      ${r.status === "auto" && r.autoAck ? `<div class="muted small mt4">${esc(r.autoAck.by)} 확인 · ${esc(r.autoAck.at)}</div>` : ""}
      ${r.status === "auto" ? `<div class="btn-row">${r.autoAck ? "" : `<button class="btn sm primary" onclick="App.autoAck('${r.id}')">확인했어요</button>`}<button class="btn sm ghost" onclick="App.overrideAutoAsk('${r.id}')">이 수업 차감 취소 <span class="b-sub">(회원 1회 돌려줌)</span></button></div>` : ""}
      ${r.status === "pending" ? (autoConfirmHoursOf(r) > 0
        ? `<div class="demo-box"><span class="demo-cap">시연용이에요. 실서비스에선 시간이 지나면 자동 처리돼요</span><button class="btn sm demo" onclick="App.autoConfirmExpire('${r.id}')">${ici("fwd")}자동 확인 시한(${autoConfirmHoursOf(r)}시간) 경과</button></div>`
        : `<div class="muted small mt4">보고할 때 정책으로는 자동 확인을 쓰지 않아서 회원 확인 또는 센터 처리로만 종결돼요.</div>`) : ""}
      ${r.status === "noshow_wait" ? (centerNoshow ? `<div class="btn-row">
        <button class="btn sm primary" onclick="App.resolveNoshow('${r.id}', true)">결석(노쇼) 처리 <span class="b-sub">(차감)</span></button>
        <button class="btn sm ghost" onclick="App.resolveNoshow('${r.id}', false)">결석(노쇼) 취소 <span class="b-sub">(차감 없음)</span></button></div>
        <div class="muted small mt4">센터만 판정하는 정책이에요. 센터가 직접 확정·취소를 결정해요.</div>`
        : `<div class="demo-box"><span class="demo-cap">시연용이에요. 실서비스에선 기간이 지나면 자동 확인돼요</span><button class="btn sm demo" onclick="App.noshowExpire('${r.id}')">${ici("fwd")}이의기간 경과</button></div>`) : ""}`;
    const row = (r) => {
      const bd = rpBadge(r);
      return `<div class="tl-item"><span class="grow">${faceHead(av("m", rpMid(r), "m"), `<b>${esc(r.member)}</b> <span class="badge ${bd.badge}">${bd.label}</span>`, `${r.slotId ? slotDesc(slot(r.slotId)) : r.desc}`)}${subHtml(bd)}${r.status === "disputed" || r.teacherNote || r.centerNote ? dispVoicesHtml(r, "c") : ""}${actions(r)}</span></div>`;
    };
    // ══ v2.39: 확인 기록은 무한히 쌓인다 — 카테고리(처리 필요 / 진행 중 / 기록)를 먼저 고르게 한다. ══
    // 3분류 자체는 v2.29가 정한 구성 그대로다. 바꾸는 건 «한 번에 보여주는 양»뿐이다.
    const rTxt = (r) => `${esc(r.member)} ${r.slotId ? slotDesc(slot(r.slotId)) : (r.desc || "")} ${rpBadge(r).label} ${r.label || ""} ${r.disputeReason || ""}`;
    const rIt = (r) => ({ txt: rTxt(r), date: rpDate(r) || "", html: row(r) });
    const newest = (x, y) => (y.date || "").localeCompare(x.date || "");
    const cats = [
      { k: "disp", label: "이의", items: cn.disp.map(rIt).sort(newest), empty: "지금 처리할 이의가 없어요." },
      { k: "auto", label: "자동 확인", items: cn.auto.map(rIt).sort(newest), empty: "살펴볼 자동 확인이 없어요.",
        head: warns.map((x) => `<div class="banner warn">${icb("clock")}<span>${esc(x.t.name)} 선생님 자동 확인 비율 <b>${x.rate}%</b> (기준 ${DB.policy.autoWarnRate}%)<br>정산 전에 아래 수업을 살펴봐 주세요.</span></div>`).join("")
          + (cn.auto.length > 1 ? `<button type="button" class="btn ghost" style="margin-bottom:12px" onclick="App.autoAckAllAsk()">${cn.auto.length}건 모두 확인했어요</button>` : "") },
      { k: "prog", label: "진행 중", items: inprog.map(rIt).sort(newest), empty: "진행 중인 수강 확인이 없어요." },
      { k: "rec", label: "기록", rec: true, items: recs.map(rIt).sort(newest), empty: "아직 기록이 없어요." },
    ];
    return shell("c", "수강 확인", `
      ${fltHtml("c-confirms", { cats, ph: "회원·수업명 검색", initial: () => cConfCat || (cn.disp.length ? "disp" : cn.auto.length ? "auto" : inprog.length ? "prog" : "rec") })}
      <p class="muted small">모든 확인에는 시각·기기 기록이 남고, 한 번 남은 기록은 바꾸거나 지울 수 없어요.</p>`, { back: true });
  }
  // ── 엑셀(.xlsx) 생성 — 외부 라이브러리 없이 무압축 zip + 시트 XML 직접 조립 ──
  const XLSX_CRC_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
    return t;
  })();
  const xlsxCrc32 = (u) => { let c = -1; for (let i = 0; i < u.length; i++) c = XLSX_CRC_TABLE[(c ^ u[i]) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
  const xlsxXmlEsc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  // rows: (string|number|null)[][] — 숫자는 숫자 셀로 넣어 엑셀에서 합계·수식이 바로 되게 한다
  // ═══════════════════════════════════════════════════════════════════════════════
  // [구역 21] 내보내기 · 샐리 전송 경계
  //   🔴pushScope/pushBatches 가 전송 단위. 실연동 규격 = `docs/08_server.md` 7장.
  // ═══════════════════════════════════════════════════════════════════════════════
  function xlsxBytes(rows, colWidths) {
    const colRef = (i) => { let s = ""; for (i += 1; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s; return s; };
    const cell = (v, r, ci) => v == null || v === ""
      ? ""
      : typeof v === "number"
        ? `<c r="${colRef(ci)}${r}" t="n"><v>${v}</v></c>`
        : `<c r="${colRef(ci)}${r}" t="inlineStr"><is><t xml:space="preserve">${xlsxXmlEsc(v)}</t></is></c>`;
    const XMLH = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
    const sheet = `${XMLH}<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><cols>${(colWidths || []).map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols><sheetData>${rows.map((row, ri) => `<row r="${ri + 1}">${row.map((v, ci) => cell(v, ri + 1, ci)).join("")}</row>`).join("")}</sheetData></worksheet>`;
    const files = [
      ["[Content_Types].xml", `${XMLH}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`],
      ["_rels/.rels", `${XMLH}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
      ["xl/workbook.xml", `${XMLH}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="정산 내역" sheetId="1" r:id="rId1"/></sheets></workbook>`],
      ["xl/_rels/workbook.xml.rels", `${XMLH}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
      ["xl/styles.xml", `${XMLH}<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="1"><font><sz val="11"/><name val="Malgun Gothic"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/></cellXfs></styleSheet>`],
      ["xl/worksheets/sheet1.xml", sheet],
    ];
    const enc = new TextEncoder();
    const d = NOW; // 데모 고정 시각 — zip 타임스탬프도 고정해 같은 데이터=같은 파일
    const dosTime = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
    const dosDate = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    const parts = []; const central = []; let offset = 0;
    files.forEach(([name, text]) => {
      const nameB = enc.encode(name); const data = enc.encode(text); const crc = xlsxCrc32(data);
      const lh = new DataView(new ArrayBuffer(30));
      lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(10, dosTime, true); lh.setUint16(12, dosDate, true);
      lh.setUint32(14, crc, true); lh.setUint32(18, data.length, true); lh.setUint32(22, data.length, true); lh.setUint16(26, nameB.length, true);
      parts.push(new Uint8Array(lh.buffer), nameB, data);
      const ch = new DataView(new ArrayBuffer(46));
      ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(12, dosTime, true); ch.setUint16(14, dosDate, true);
      ch.setUint32(16, crc, true); ch.setUint32(20, data.length, true); ch.setUint32(24, data.length, true); ch.setUint16(28, nameB.length, true);
      ch.setUint32(42, offset, true);
      central.push(new Uint8Array(ch.buffer), nameB);
      offset += 30 + nameB.length + data.length;
    });
    const cdSize = central.reduce((a, u) => a + u.length, 0);
    const eocd = new DataView(new ArrayBuffer(22));
    eocd.setUint32(0, 0x06054b50, true); eocd.setUint16(8, files.length, true); eocd.setUint16(10, files.length, true);
    eocd.setUint32(12, cdSize, true); eocd.setUint32(16, offset, true);
    const all = [...parts, ...central, new Uint8Array(eocd.buffer)];
    const out = new Uint8Array(all.reduce((a, u) => a + u.length, 0));
    let p = 0; all.forEach((u) => { out.set(u, p); p += u.length; });
    return out;
  }
  // ══ v2.30: 정산 라인의 날짜·시각·수업명은 정식 컬럼에서 읽는다 ══
  // 예전엔 desc("8/13 (목) 19:00 PT")를 정규식으로 역파싱하고 연도를 DB.TODAY에서 가정했다 —
  // ① 12월 수업을 1월에 정산하면 연도가 틀어지고 ② 문구를 손대는 순간 월 필터·캘린더·엑셀이 조용히 깨졌다.
  // 이제 desc는 표시 전용이고, 어떤 집계도 desc를 파싱하지 않는다.
  const slineDate = (l) => l.lessonDate || null;
  // v2.67: 센터 정산이 «타센터 수업의 라인»까지 합산했다. 라인 → 회차 → 수업 → 센터로 조인한다.
  // 센터를 못 찾는 옛 라인은 운영 센터 것으로 본다(classCenter 폴백과 같은 규칙) — 기존 집계를 흔들지 않는다.
  const slineCenter = (l) => { const sl = l && l.slotId ? slot(l.slotId) : null;
    const c = cls((sl && sl.classId) || (l && l.classId)); if (c) return classCenter(c);
    // v2.99: 회차가 안 이어진 옛 줄은 «그 멤버십의 센터» 것이다 — 지금 보는 센터 것으로 세면 두 센터 정산이 합쳐졌다. 조정 줄은 원래 줄을 따른다.
    const o = l && l.origLineId ? line(l.origLineId) : null; if (o && o !== l) return slineCenter(o);
    return l && l.passId && pass(l.passId) ? passCenter(pass(l.passId)) : DB.center.id; };
  const cSlines = () => DB.slines.filter((l) => slineCenter(l) === DB.center.id);
  const slineTime = (l) => l.lessonTime || "";
  const slineTitle = (l) => l.classTitle || "";
  const slineWhen = (l) => (l.lessonDate ? `${dlabel(l.lessonDate)}${l.lessonTime ? ` ${l.lessonTime}` : ""}` : l.desc || "");
  // 노쇼 보고도 같은 규칙 — date/lessonTime/classTitle 컬럼, 회차 연결분은 회차에서 파생.
  // v2.66: 참조 회차·수업이 사라진 기록 한 건이 화면 전체를 멎게 했다(slotDesc 와 같은 원인, 다른 세 경로).
  const rpDate = (r) => r.date || (r.slotId ? (slot(r.slotId) || {}).date || null : null);
  const rpTime = (r) => r.lessonTime || (r.slotId ? (slot(r.slotId) || {}).time || "" : "");
  const rpTitle = (r) => r.classTitle || (r.slotId ? (cls((slot(r.slotId) || {}).classId) || {}).title || "" : "");
  const rpWhen = (r) => (rpDate(r) ? `${dlabel(rpDate(r))}${rpTime(r) ? ` ${rpTime(r)}` : ""}` : r.desc || "");
  // 엑셀 행 구성 — vCSettlement와 같은 집계(확정=합계 포함, 이의 보류=제외 표기, 노쇼 보상=정책 지원 시 포함)
  // v2.24: 화면에 적용된 필터(선택 월 csUI.sel · 선생님 csUI.teacher)를 그대로 반영.
  // 이전엔 전 기간·전 선생님을 무필터 집계해서, 데이터가 두 달 이상 쌓이면 화면과 다른 금액의 정산 파일이 나갔다.
  function settlementExportRows() {
    const ym = (csUI.sel || DB.TODAY).slice(0, 7);
    const tOk = (tid) => csUI.teacher === "all" || tid === csUI.teacher;
    const inYm = (d) => (d || "").slice(0, 7) === ym;
    const rows = [["수업일시", "수업명", "선생님", "회원", "멤버십", "구분", "회당 단가(원)", "정산 금액(원)"]];
    let total = 0, cnt = 0, heldN = 0, nsCnt = 0, adjN = 0;
    DB.teachers.filter((t) => tOk(t.id)).forEach((t) => {
      const lines = cSlines().filter((l) => l.teacherId === t.id && inYm(slineDate(l)) && isLesson(l));
      lines.filter((l) => l.status === "eligible").forEach((l) => {
        rows.push([slineWhen(l), slineTitle(l), t.name, l.member, l.passName || "멤버십", `수강 확인 완료 (${methodLabel(l.method)})`, l.unitPrice, l.unitPrice]);
        total += l.unitPrice; cnt++;
      });
      lines.filter((l) => l.status === "held").forEach((l) => {
        rows.push([slineWhen(l), slineTitle(l), t.name, l.member, l.passName || "멤버십", "이의 확인 중(합계에서 제외)", l.unitPrice, ""]);
        heldN++;
      });
      // v2.65: 조정 라인 — 원본 수업일·사유·전후 금액을 «구분» 칸에 같이 적는다(화면 표기와 같은 규칙).
      cSlines().filter((l) => l.teacherId === t.id && inYm(slineDate(l)) && isAdjust(l) && l.status !== "removed").forEach((l) => {
        rows.push([slineWhen(l), l.classTitle || "정산 조정", t.name, l.member || "", l.passName || "",
          `정산 조정 · ${ADJ_REASON[l.reason] || l.reason}${l.origYm ? ` (원래 ${l.origYm})` : ""}${l.origAmount != null ? ` ${l.origAmount} → ${l.origAmount + l.amount}` : ""}`,
          l.amount, l.amount]);
        total += l.amount; adjN++;
      });
      if (rewardOn()) noshowFinals(t.id).filter((r) => rpHere(r) && inYm(rpDate(r))).forEach((r) => {
        const amt = noshowAmt(r);
        rows.push([rpWhen(r), rpTitle(r), t.name, r.member, "", "결석(노쇼) 보상 (센터 정책)", amt, amt]);
        total += amt; nsCnt++;
      });
    });
    rows.push([]);
    rows.push(["합계", `수강 확인 ${cnt}회${adjN ? ` + 정산 조정 ${adjN}건` : ""}${nsCnt ? ` + 결석(노쇼) 보상 ${nsCnt}건` : ""}${heldN ? ` · 이의 확인 중 ${heldN}건은 제외` : ""}`, "", "", "", "", "", total]);
    return { rows, total, cnt, heldN, nsCnt, adjN, ym, teacherName: csUI.teacher === "all" ? null : tName(csUI.teacher) };
  }
  // ══ v2.40 (버그): 샐리 전송이 «선택한 달»을 무시하고 전 기간을 보내고 있었다 ══
  // sallyPush/Do가 teacherId로만 걸러서, 7월 화면에서 «샐리로 보내기»를 누르면 8월 미전송분까지 함께 나갔다.
  // 지금까지는 월 이동 컨트롤이 접힘 안에 숨어 있어 드러나지 않았을 뿐이다(상단 노출과 함께 반드시 고쳐야 하는 짝).
  // pushId의 "202608"도 하드코딩이었다 — 어느 달 전송인지 식별할 수 없었다.
  // 화면 집계(vCSettlement)·엑셀(settlementExportRows)과 같은 «선택 월» 하나만 본다.
  // [SERVER] 샐리 전송 대상 산출(월×선생님, held 제외). 프론트 계산은 표시용 — 서버 권위. payload 는 서버가 DB 에서 직접 뽑는다(요청은 {teacherId, ym} 만).
  function pushScope(tid) {
    const ym = (csUI.sel || DB.TODAY).slice(0, 7);
    const inYm = (d) => (d || "").slice(0, 7) === ym;
    const all0 = cSlines().filter((l) => l.teacherId === tid && inYm(slineDate(l)));
    const mine = all0.filter(isLesson);
    const adjs = all0.filter((l) => isAdjust(l) && l.status === "eligible" && !l.pushed);
    const elig = mine.filter((l) => l.status === "eligible");
    return {
      ym,
      lines: elig.filter((l) => !l.pushed),
      already: elig.filter((l) => l.pushed),
      held: mine.filter((l) => l.status === "held").length,
      // v2.65: 미전송 조정 라인도 같은 전송에 실린다 — 차액이 «다음 정산»에 반영되는 경로가 이것뿐이다.
      adjs,
      rewards: rewardOn() && DB.policy.noshowRewardPush === "auto"
        ? noshowFinals(tid).filter((r) => rpHere(r) && !r.rewardPushed && inYm(rpDate(r)) && noshowRewarded(r)) : [], // v2.59: 0원 보상 제외
    };
  }
  // ══ v2.65 ⭐ 잠금 경계 = sline.pushed ══
  // 지금까지 pushed는 일방통행이라 엑셀을 잘못 내려받아도 되돌릴 방법이 없었다. «회수(전송 취소)»를 신설한다.
  // 🔴샐리에서 이미 «승인»했다면 회수하면 안 된다 — 샐리 withdrawSettlement(승인 철회)를 먼저 해야 한다.
  // [SERVER] 전송 배치 뷰(회수 단위). 프론트 계산은 표시용 — 서버 권위. sally_push_batches(push_id PK, teacher_id, ym, status, sally_response).
  function pushBatches(tid, ym) {
    const ls = cSlines().filter((l) => l.teacherId === tid && l.pushed && l.pushId
      && (ym ? (slineDate(l) || "").slice(0, 7) === ym : true));
    const by = {};
    ls.forEach((l) => (by[l.pushId] = by[l.pushId] || []).push(l));
    const rs = DB.reports.filter((r) => r.rewardPushed && r.rewardPushId && (ym ? (rpDate(r) || "").slice(0, 7) === ym : true)
      && noshowTeacher(r) === tid && rpHere(r));
    const rby = {};
    rs.forEach((r) => (rby[r.rewardPushId] = rby[r.rewardPushId] || []).push(r));
    return [...new Set([...Object.keys(by), ...Object.keys(rby)])].sort().map((pid) => {
      const lines = by[pid] || [];
      const rewards = rby[pid] || [];
      return { pushId: pid, lines, rewards,
        amount: lines.reduce((a, l) => a + (isAdjust(l) ? l.amount : l.unitPrice), 0) + rewards.reduce((a, r) => a + (r.rewardAmount || 0), 0) };
    });
  }
  // ══ v2.71: «샐리»를 처음 보는 센터 — 이름만으론 뭔지·왜 보내는지·보내면 뭐가 되는지 알 수 없었다. ══
  // 화면이 샐리를 말할 때는 반드시 «급여 계산 (프로그램 이름 샐리)» 순서로 — 역할을 먼저, 이름은 괄호에.
  // 연결 상태는 센터별(DB.integrations.sally[centerId]) — 실제 연결 방식(센터 코드 vs 자동)은 정할 것.
  const sallyState = () => (((DB.integrations || {}).sally || {})[DB.center.id]) || null;
  const sallyLinked = () => !!(sallyState() && sallyState().linked);
  // v2.72: 연결 주체 = 니짐 운영팀. 센터는 «연결 요청»만 보내고 «연결됨 / 요청됨 / 안 됨»만 본다. 센터가 코드를 입력하는 경로는 없앴다.
  const sallyRequested = () => !!(sallyState() && sallyState().requested && !sallyState().linked);
  // v2.72: 안내 칸 기본값 — 연결 안 된 센터만 펼침, 연결된 센터는 한 줄로 접힘(«자세히»로 다시 펼 수 있다).
  const sallyPref = () => ((DB.uiPrefs = DB.uiPrefs || {}).sallyIntro || (sallyLinked() || sallySeen() > 3 ? "folded" : "open"));
  // v3.02: 연결 안 된 센터도 처음 세 번만 펼쳐 보여 준다(이 기기 기준, 센터마다 따로). 그 뒤엔 한 줄 + «자세히»
  const sallyKey = () => `nj_sally_seen_${DB.center.id}`;
  const sallySeen = () => { try { return Number(localStorage.getItem(sallyKey())) || 0; } catch (e) { return 0; } };
  const sallySee = () => { try { if (!sallyLinked() && sallySeen() <= 3) localStorage.setItem(sallyKey(), String(sallySeen() + 1)); } catch (e) { /* 저장 못 하면 늘 펼친 채 */ } };
  function sallyStatusHtml() {
    const st = sallyState();
    if (sallyLinked()) return `<span class="badge b-green">샐리 연결됨</span> <span class="muted small">${st.linkedAt ? `${st.linkedAt}부터 · ` : ""}니짐 운영팀이 연결했어요</span>`;
    if (sallyRequested()) return `<span class="badge b-blue say">연결 요청 보냄 · 운영팀 확인 중</span> <span class="muted small">${st.requestedAt} 요청 · 보통 1~2 영업일 안에 연결됨으로 바뀌어요</span>
      <div class="demo-box" style="flex-basis:100%"><span class="demo-cap">시연용이에요. 실서비스에선 니짐 운영팀이 처리해요</span><button type="button" class="btn sm demo" onclick="App.sallyLinkSim()">${ici("fwd")}운영팀이 연결 완료</button></div>`;
    return `<span class="badge b-warn">아직 연결 안 됨</span> <button type="button" class="btn sm primary" onclick="App.sallyLinkAsk()">연결 요청 보내기</button>`;
  }
  function sallyIntroHtml() {
    const pref = sallyPref();
    if (pref === "hidden") return "";
    if (pref === "folded") return `<div class="card flat sally-min"><span class="grow">${sallyLinked() ? `<span class="badge b-green">샐리 연결됨</span>` : sallyRequested() ? `<span class="badge b-blue say">연결 요청 보냄</span>` : `<span class="badge b-warn">샐리 연결 안 됨</span>`} <b>샐리</b> = 선생님 급여를 계산해 주는 프로그램 · 여기서 확정된 수업 횟수를 보내면 급여명세가 만들어져요</span>
      ${!sallyLinked() && !sallyRequested() ? `<button type="button" class="btn sm primary" onclick="App.sallyLinkAsk()">연결 요청 보내기</button>` : ""}<button type="button" class="btn sm ghost" onclick="App.sallyIntro('open')">자세히</button></div>`;
    return `<div class="card sally-intro">
      <div class="row"><span class="grow"><b>샐리가 뭔가요?</b></span><button type="button" class="btn sm ghost" onclick="App.sallyIntro('folded')">접기</button></div>
      <p class="mt8"><b>샐리는 선생님 급여를 계산해 주는 프로그램이에요.</b> 이 화면에서 <b>확정된 수업 횟수</b>를 보내면, 샐리가 배분율·공제까지 계산해서 선생님 급여명세를 만들어요.</p>
      <ul class="sally-faq">
        <li><b>왜 보내나요?</b> 수업이 실제로 있었다는 기록(횟수·회당 금액)이 샐리에 넘어가야 급여가 계산돼요.</li>
        <li><b>보내면 뭐가 되나요?</b> 보낸 수업은 잠기고(여기서 금액을 못 바꿔요) 샐리에서 급여명세로 이어져요. 같은 수업은 두 번 보내도 한 번만 반영돼요.</li>
        <li><b>안 보내면요?</b> 급여 계산에 들어가지 않아요. 샐리를 안 쓰는 센터는 아래 엑셀로 내려받기로 정산 자료만 쓰셔도 돼요.</li>
      </ul>
      <div class="sally-status"><span class="muted small">우리 센터 연결 상태</span> ${sallyStatusHtml()}</div>
      <button type="button" class="btn sm ghost mt8" onclick="App.sallyIntro('hidden')">이 안내 다시 보지 않기</button>
    </div>`;
  }
  // 묶음 이름 — «sly_t1_202607_1» 같은 내부 번호 대신 «10월 1차 전송». 달은 묶음에 든 회차의 수업 달에서 읽는다
  // (번호 속 달은 체험 데이터 날짜 이동으로 어긋날 수 있다).
  // ym 을 주면 «그 달 화면에서 본 순서»(한 묶음이 두 달에 걸쳐도 보는 달 기준으로 읽힌다).
  function pushLabel(tid, pid, ym) {
    const bts = pushBatches(tid, ym || undefined);
    const i = bts.findIndex((b) => b.pushId === pid);
    if (i < 0) return pid;
    const bt = bts[i];
    const m = ym || ((bt.lines[0] && slineDate(bt.lines[0])) || (bt.rewards[0] && rpDate(bt.rewards[0])) || "").slice(0, 7);
    return `${m ? Number(m.slice(5)) : "?"}월 ${i + 1}차 전송`;
  }
  // 정산 = 라인 동적 집계. held 제외·멱등 전송·전송 후 이의 경고
  // v2.21: 상단 월간 캘린더(날짜별 회차 수·상태 점) + 날짜 탭 시 그 날 내역 리스트.
  // 선생님 필터 칩은 캘린더·날짜 리스트·하단 선생님 카드에 공통 적용. 캘린더 문법=센터 예약(v2.20)·회원 캘린더 공용.
  const PICK_MAX = 10, PICK_MAX_CTR = 3; // v3.07: 이 수까지는 버튼, 넘으면 검색해서 고르는 창(«전체» 버튼은 안 센다)
  // 그 달 정산 내역이 있는 선생님
  const csTeachers = (ym) => { const inYm = (d) => (d || "").slice(0, 7) === ym;
    return DB.teachers.filter((t) => cSlines().some((l) => l.status !== "removed" && l.teacherId === t.id && inYm(slineDate(l)))
      || DB.reports.some((r) => r.status === "noshow_final" && rpHere(r) && noshowTeacher(r) === t.id && inYm(rpDate(r)))); };
  let csUI = { sel: null, teacher: "all", detail: false };
  function vCSettlement() {
    const sel = csUI.sel || (csUI.sel = DB.TODAY);
    const ym = sel.slice(0, 7);
    const [y, m] = ym.split("-").map(Number);
    const tOk = (tid) => csUI.teacher === "all" || tid === csUI.teacher;
    const inYm = (d) => (d || "").slice(0, 7) === ym;
    const per = DB.teachers.filter((t) => tOk(t.id)).map((t) => {
      const all = cSlines().filter((l) => l.teacherId === t.id && inYm(slineDate(l)));
      const lines = all.filter(isLesson);
      const adjs = all.filter((l) => isAdjust(l) && l.status !== "removed");
      const adjAmt = adjs.reduce((a, l) => a + l.amount, 0);
      const adjUnpushed = adjs.filter((l) => !l.pushed);
      const elig = lines.filter((l) => l.status === "eligible");
      const held = lines.filter((l) => l.status === "held");
      const unpushed = elig.filter((l) => !l.pushed);
      const pushed = elig.filter((l) => l.pushed);
      const pushedHeld = held.filter((l) => l.pushed);
      const auto = elig.filter((l) => l.auto).length;
      // 노쇼 보상은 센터별 설정 — 확정(noshow_final) 건만, 현재 정책 단가로 동적 집계
      const nsAll = noshowFinals(t.id).filter((r) => rpHere(r) && inYm(rpDate(r)));
      // v2.59: 보상 대상 = 보상 지원 ON + 금액 > 0. 0원 건은 건수·금액·전송 어디에도 들어가지 않는다.
      const ns = rewardOn() ? nsAll.filter(noshowRewarded) : [];
      const nsZero = rewardOn() ? nsAll.length - ns.length : 0;
      const nsAmt = ns.reduce((a, r) => a + noshowAmt(r), 0);
      const nsUnpushed = rewardOn() && DB.policy.noshowRewardPush === "auto" ? ns.filter((r) => !r.rewardPushed) : [];
      return { t, elig, held, unpushed, pushed, pushedHeld, auto, ns, nsAll, nsZero, nsAmt, nsUnpushed,
        adjs, adjAmt, adjUnpushed, batches: pushBatches(t.id, ym),
        amount: elig.reduce((a, l) => a + l.unitPrice, 0) + adjAmt };
    })
      // v2.7: 선생님 수십 명 규모 — 이번 달 내역(정산 라인·노쇼)이 있는 선생님만 표시
      .filter((x) => x.elig.length || x.held.length || x.nsAll.length || x.adjs.length);
    const hiddenN = Math.max(0, activeTeachers().length - per.length); // v2.58: 퇴사 프로필 제외
    // v2.40: 전 기간 집계였다 — 월 이동을 노출하는 순간 «7월 화면에 8월 노쇼 건수»가 섞여 보인다.
    const noshowN = DB.reports.filter((r) => ["noshow_wait", "noshow_final", "noshow_no_deduct"].includes(r.status) && rpHere(r) && inYm(rpDate(r))).length; // v2.59: 차감 없음 종결분도 «노쇼»다
    const rewardLabel = !rewardOn() ? "보상 없음 (기본)"
      : `보상 지원 · ${DB.policy.noshowRewardPrice === "custom" ? customPriceLabel() : "정상 단가"} · ${DB.policy.noshowRewardPush === "auto" ? "샐리 자동 전송" : "샐리에서 수동 체크"}`;
    // ── 캘린더 집계 (removed 제외 · 선생님 필터 반영) ──
    const monthLines = cSlines().filter((l) => l.status !== "removed" && tOk(l.teacherId) && inYm(slineDate(l)) && isLesson(l));
    const byDate = {};
    monthLines.forEach((l) => (byDate[slineDate(l)] = byDate[slineDate(l)] || []).push(l));
    const nsByDate = {};
    if (rewardOn()) DB.reports.filter((r) => r.status === "noshow_final" && rpHere(r) && tOk(noshowTeacher(r)) && inYm(rpDate(r)) && noshowRewarded(r))
      .forEach((r) => { (nsByDate[rpDate(r)] = nsByDate[rpDate(r)] || []).push(r); }); // v2.59: 0원 보상 제외
    const cells = monthCells(ym);
    const cell = (d) => {
      if (!d) return `<span class="cb-day blank"></span>`;
      const ls = byDate[d] || [];
      const nsl = nsByDate[d] || [];
      const n = ls.length + nsl.length;
      const st = new Set([...ls.map((l) => l.status === "held" ? "hd" : l.auto ? "au" : "cf"), ...nsl.map(() => "cf")]);
      return `<button type="button" class="cb-day${d === sel ? " on" : ""}${d === DB.TODAY ? " today" : ""}${d < DB.TODAY ? " past" : ""}" onclick="App.csDay('${d}')" aria-label="${dlabel(d)}${n ? ` · 정산 ${n}회` : ""}">
        <span class="dn">${Number(d.slice(8))}</span>
        <span class="mb-dots">${["cf", "au", "hd"].filter((k) => st.has(k)).map((k) => `<i class="${k}"></i>`).join("")}</span>
        <span class="cnt">${n ? `${n}회` : ""}</span></button>`;
    };
    const fchip = (label, on, fn) => `<button type="button" class="cb-chip${on ? " on" : ""}" onclick="${fn}">${label}</button>`;
    // v2.40: 칩도 선택한 달 기준. 단 «지금 선택된 선생님»은 그 달 내역이 없어도 칩을 남긴다 —
    //   칩이 사라지면 필터가 켜진 채 빈 화면만 보여 «고장»으로 읽힌다. 빈 상태 문구가 대신 설명한다.
    const monthTs = csTeachers(ym), csBox = monthTs.length > PICK_MAX; // 버튼·칸은 그 달 선생님 수로만 정한다
    const chipTeachers = DB.teachers.filter((t) => t.id === csUI.teacher || monthTs.includes(t));
    // ── 선택 날짜 내역 리스트 ──
    const lineItem = (l) => {
      const held = l.status === "held";
      const title = slineTitle(l) || l.desc;
      return `<div class="slot"><span class="time">${slineTime(l) || "—"}</span>
        <span class="grow"><span class="t">${title}</span>
          <div class="muted small mt4">${esc(tName(l.teacherId))} 선생님 · ${esc(l.member)} · 회당 ${won(l.unitPrice)}</div></span>
        <span class="cs-right"><span class="badge ${held ? "b-warn" : l.auto ? "b-blue" : "b-green"}">${held ? "이의 확인 중" : l.auto ? "자동 확인" : "확정"}</span>
          <b class="cs-amt${held ? " held" : ""}">${won(l.unitPrice)}</b></span></div>`;
    };
    const nsItem = (r) => {
      const title = rpTitle(r) || "결석(노쇼) 수업";
      const tm = rpTime(r);
      return `<div class="slot"><span class="time">${tm || "—"}</span>
        <span class="grow"><span class="t">${title}</span>
          <div class="muted small mt4">${(teacher(noshowTeacher(r)) || { name: "선생님" }).name} 선생님 · ${esc(r.member)} · 결석(노쇼) 보상 (센터 정책)</div></span>
        <span class="cs-right"><span class="badge b-rose">보상</span><b class="cs-amt">${won(noshowAmt(r))}</b></span></div>`;
    };
    const timeOf = (l) => slineTime(l) || "";
    const dayLines = (byDate[sel] || []).slice().sort((a, b) => timeOf(a).localeCompare(timeOf(b)));
    const dayNs = nsByDate[sel] || [];
    const dayN = dayLines.length + dayNs.length;
    const dayTotal = dayLines.filter((l) => l.status === "eligible").reduce((a, l) => a + l.unitPrice, 0) + dayNs.reduce((a, r) => a + noshowAmt(r), 0);
    const near = dayN ? null : nearestDate([...monthLines.map(slineDate), ...Object.keys(nsByDate)], sel); 
    // v2.29: 첫 화면을 월간 캘린더가 점유하던 순서를 뒤집는다 —
    // 상단 = 월 합계 + 선생님별 카드(액션 포함), 캘린더는 «날짜별 상세» 접힘 섹션으로 강등.
    const sumElig = per.reduce((a, x) => a + x.elig.length, 0);
    const sumHeld = per.reduce((a, x) => a + x.held.length, 0);
    const sumAmt = per.reduce((a, x) => a + x.amount + x.nsAmt, 0);
    const sumNsN = per.reduce((a, x) => a + x.ns.length, 0);     // v2.59: 보상으로 실제 집계된 건수·금액
    const sumNsAmt = per.reduce((a, x) => a + x.nsAmt, 0);
    const sumNsZero = per.reduce((a, x) => a + x.nsZero, 0);
    const open = !!csUI.detail;
    // v2.40: 제목이 «정산 · 2026년 8월»로 고정이라 지난 달을 볼 방법이 없었다.
    //   월은 제목이 아니라 «컨트롤»이 쥔다 — 선생님 «내 정산»과 같은 monthNav를 그대로 쓴다.
    const sumPushed = per.reduce((a, x) => a + x.pushed.length, 0);
    const sumUnpushed = per.reduce((a, x) => a + x.unpushed.length, 0);
    const isNow = ym === DB.TODAY.slice(0, 7);
    const monthWord = isNow ? "이번 달" : `${m}월`;
    // 빈 달에서 «내역이 있는 달»로 한 번에 — 날짜 빈 상태의 nearestDate와 같은 규칙을 달 단위로 적용
    const nearMonth = per.length ? null : (() => {
      const ms = settleMonths(csUI.teacher === "all" ? null : csUI.teacher, true).sort();
      return ms.find((x) => x > ym) || ms.slice().reverse().find((x) => x < ym) || null;
    })();
    // v2.71: 선생님 N명 × 2클릭 → 합계 카드에서 한 번에. 선생님별 버튼은 그대로 둔다.
    const sendables = per.filter((x) => x.unpushed.length || x.nsUnpushed.length || x.adjUnpushed.length);
    const allN = sendables.reduce((a, x) => a + x.unpushed.length, 0);
    const allExtra = sendables.reduce((a, x) => a + x.adjUnpushed.length + x.nsUnpushed.length, 0);
    return shell("c", "정산", `
      ${monthNav(sel, "cs")}
      ${sallyIntroHtml()}
      <p class="muted" style="margin-bottom:12px">회원 수강 확인이 끝난 수업만 집계돼요. 이의가 들어온 수업은 이의 확인 중으로 표시되고 전송에서 빠져요.${isNow ? "" : " 지난 달은 조회·재확인용이에요."}</p>
      <div class="cw2"><div>
      <div class="card cs-sum"><div class="k">${y}년 ${m}월 합계${csUI.teacher === "all" ? "" : ` · ${esc(tName(csUI.teacher))} 선생님`}</div>
        <div class="muted small mt4">확정 ${sumElig}회${sumHeld ? ` · <b style="color:var(--danger)">이의 확인 중 ${sumHeld}건</b>` : ""}</div>
        <div class="cs-total">${won(sumAmt)}</div>
        ${sumElig ? `<div class="cs-push">${sumUnpushed
          ? `${sumPushed ? `${icb("link")}<span>급여 계산(샐리)에 보낸 <b>${sumPushed}회</b> · 아직 안 보낸 <b>${sumUnpushed}회</b>가 남았어요.</span>` : `${icb("clock")}<span>아직 급여 계산(샐리)으로 보내지 않았어요. 확정된 수업은 <b>${sumUnpushed}회</b>예요.</span>`}`
          : monthDaysLeft(ym) > 0
            ? `${icb("link")}<span><b>지금까지 확정분 ${sumPushed}회는 다 보냈어요.</b> ${dlabel(addDays(DB.TODAY, 1))} 이후 수업은 확정되면 여기 다시 떠요.</span>`
            : `${icb("link")}<span><b>${monthWord} 확정분 ${sumPushed}회를 모두 급여 계산(샐리)으로 보냈어요.</b> 더 보낼 수업이 없어요.</span>`}</div>` : ""}
        ${sendables.length ? (sallyLinked()
          ? `<button class="btn primary mt12" onclick="App.sallyPushAllAsk()">전체 ${allN}회${allExtra ? ` + ${allExtra}건` : ""} 한 번에 급여 계산으로 보내기 (샐리)</button>
             <div class="muted small mt4">선생님 ${sendables.length}명분을 한 번에 보내요. 선생님별로 따로 보내려면 아래 카드의 버튼을 쓰세요.</div>`
          : `<button class="btn primary mt12" disabled>급여 계산으로 보내기 <span class="b-sub">(샐리 연결이 필요해요)</span></button>
             <div class="muted small mt4">${sallyRequested() ? "연결 요청을 보냈어요. 운영팀이 연결하면 보낼 수 있어요." : "위 안내에서 연결 요청을 보내면 니짐 운영팀이 연결해 드려요."} 연결 없이 쓰려면 아래 엑셀로 내려받기를 쓰세요.</div>`) : ""}</div>
      <div class="cb-filters">
        ${csBox ? `<div class="cb-frow fpk-row">${fpkBoxHtml("csT")}</div>` : `<div class="cb-frow"><span class="cb-flabel">선생님</span>${fchip("전체", csUI.teacher === "all", "App.csTeacher('all')")}${chipTeachers.map((t) => fchip(`${av("t", t.id, "s")}<span>${esc(t.name)}</span>`, csUI.teacher === t.id, `App.csTeacher('${t.id}')`).replace('class="cb-chip', `aria-label="${esc(t.name)} 선생님" class="fp-chip cb-chip`)).join("")}</div>`}
      </div>
      <div class="sec-title">선생님별 정산</div>
      ${per.map((x) => `<div class="card"><div class="row fp-row">${av("t", x.t.id, "m")}<span class="grow"><b>${esc(x.t.name)} 선생님</b>
          <div class="muted small mt4">확정 ${x.elig.length}회 (자동 확인 ${x.auto}회 포함)${x.held.length ? ` · <b style="color:var(--danger)">이의 확인 중 ${x.held.length}건</b>` : ""}${
            x.adjs.length ? ` · <b class="${x.adjAmt < 0 ? "adj-minus" : "adj-plus"}">조정 ${x.adjs.length}건 ${adjSign(x.adjAmt)}</b>` : ""}</div></span>
          <span class="cs-per">${won(x.amount)}</span></div>
        ${linesDetailHtml(x.elig, x.held)}
        ${adjustDetailHtml(x.adjs)}
        ${x.held.length ? `<div class="banner warn mt12" style="margin-bottom:0">${icb("pause")}<span>이의 확인 중 ${x.held.length}건은 집계·전송에서 제외돼요. ${x.pushedHeld.length ? `이미 급여 계산(샐리)으로 보낸 ${x.pushedHeld.length}건은 샐리에서 직접 취소해 주세요.` : ""}</span></div>` : ""}
        ${rewardOn() && x.ns.length ? `<div class="banner mt12" style="margin-bottom:0">${icb("gift")}<span>결석(노쇼) 보상 <b>${x.ns.length}건 · +${won(x.nsAmt)}</b> (${x.ns.every((r) => r.rewardPushed) ? "보낸 금액 기준" : DB.policy.noshowRewardPrice === "custom" ? customPriceLabel() : "정상 단가"})<br>${DB.policy.noshowRewardPush === "auto" ? `샐리로 자동 전송${x.ns.some((r) => r.rewardPushed) ? ` · 전송 완료 ${x.ns.filter((r) => r.rewardPushed).length}건` : ""}` : "샐리에서 수동 체크로 지급"}${x.nsZero ? ` · 보상액 0원 ${x.nsZero}건은 집계·전송에서 빠졌어요` : ""}</span></div>`
          : rewardOn() && x.nsZero ? `<div class="card flat mt12" style="margin-bottom:0"><div class="muted small">결석(노쇼) ${x.nsZero}건은 보상액이 0원이라 집계·전송에서 빠졌어요. 단가 설정을 확인해 주세요.</div></div>` : ""}
        <div class="mt12">
          ${x.pushed.length ? `<span class="badge b-green say">급여 계산에 보낸 ${x.pushed.length}회 · ${pushLabel(x.t.id, x.pushed[x.pushed.length - 1].pushId, ym)}</span> ` : ""}
          ${x.unpushed.length || x.nsUnpushed.length || x.adjUnpushed.length ? `<button class="btn sm primary" onclick="App.sallyPush('${x.t.id}')"${sallyLinked() ? "" : " disabled title=\"샐리 연결이 필요해요\""}>${(() => {
            const parts = [];
            if (x.unpushed.length) parts.push(`${x.unpushed.length}회`);
            if (x.adjUnpushed.length) parts.push(`조정 ${x.adjUnpushed.length}건`);
            if (x.nsUnpushed.length) parts.push(`보상 ${x.nsUnpushed.length}건`);
            return x.pushed.length ? `추가 ${parts.join(" + ")} 급여 계산으로 보내기` : `급여 계산으로 보내기 (샐리) · ${parts.join(" + ")}`;
          })()}</button>` : x.pushed.length ? "" : `<span class="muted small">보낼 확정 수업이 없어요.</span>`}
        </div>
        ${x.batches.length ? `<div class="sec-title sm">급여 계산으로 보낸 내역</div><div class="card flat" style="margin-bottom:0">${x.batches.map((bt) => `
          <div class="slot"><span class="grow"><b title="${bt.pushId}">${pushLabel(x.t.id, bt.pushId, ym)}</b>
            <div class="muted small">${bt.lines.filter(isLesson).length}회${bt.lines.filter(isAdjust).length ? ` · 조정 ${bt.lines.filter(isAdjust).length}건` : ""}${bt.rewards.length ? ` · 보상 ${bt.rewards.length}건` : ""} · ${won(bt.amount)}</div></span>
            <span class="wd-wrap"><button class="btn sm ghost" onclick="App.sallyWithdrawAsk('${x.t.id}','${bt.pushId}','${ym}')">회수</button><span class="muted small">보낸 걸 되돌려요</span></span></div>`).join("")}</div>` : ""}
        </div>`).join("")}
      ${per.length ? "" : `<div class="card flat mb-empty"><div class="em">${IC.won}</div>
        <p class="muted mt8"><b>${y}년 ${m}월</b>${csUI.teacher === "all" ? "" : ` · <b>${esc(tName(csUI.teacher))} 선생님</b>`} 정산 내역이 없어요.<br>
          ${csUI.teacher === "all" ? `이 달에는 수강 확인이 끝난 수업이 없어요. 위 월 이동으로 다른 달을 볼 수 있어요.` : `이 선생님은 이 달에 확정된 수업이 없어요.`}</p>
        ${csUI.teacher === "all" ? "" : `<button class="btn ghost mt12" onclick="App.csTeacher('all')">선생님 전체 보기</button>`}
        ${nearMonth ? `<button class="btn ghost mt8" onclick="App.csGoto('${nearMonth}-01')">정산 내역이 있는 ${Number(nearMonth.slice(5))}월로 이동</button>` : ""}</div>`}
      ${csUI.teacher === "all" && per.length && hiddenN > 0 ? `<div class="card flat"><div class="muted small">${y}년 ${m}월 정산 내역이 없는 선생님 <b>${hiddenN.toLocaleString("ko-KR")}명</b>은 표시하지 않아요.</div></div>` : ""}
      </div><div>
      ${per.length ? `<button type="button" class="fold-head${open ? " on" : ""}" onclick="App.csDetail()" aria-expanded="${open}">날짜별 상세<span class="chev" aria-hidden="true">›</span></button>` : ""}
      ${open && per.length ? `
      <div class="card mb-cal">
        <div class="cs-calcap muted small">${y}년 ${m}월 · 날짜를 누르면 그 날 내역을 봐요</div>
        <div class="cb-dow">${["월", "화", "수", "목", "금", "토", "일"].map((w) => `<span>${w}</span>`).join("")}</div>
        <div class="cb-grid cs-grid">${cells.map(cell).join("")}</div>
        <div class="mb-legend cb-legend"><span><i class="cf"></i>확정</span><span><i class="au"></i>자동 확인</span><span><i class="hd"></i>이의 확인 중</span></div>
      </div>
      <div class="sec-title">${dlabel(sel)} 정산 내역${dayN ? ` · ${dayN}회${dayTotal ? ` · ${won(dayTotal)}` : ""}` : ""}${sel === DB.TODAY ? ' <span class="badge b-rose">오늘</span>' : ""}</div>
      ${dayN ? `<div class="card flat">${dayLines.map(lineItem).join("")}${dayNs.map(nsItem).join("")}</div>`
        : `<div class="card flat mb-empty"><div class="em">${IC.won}</div>
            <p class="muted mt8">이 날은 정산 내역이 없어요.</p>
            ${near ? `<button class="btn ghost mt12" onclick="App.csDay('${near}')">정산 내역이 있는 가장 가까운 날 ${dlabel(near)}로 이동</button>` : ""}</div>`}` : ""}
      ${noshowN ? `<div class="card flat"><div class="muted small">${rewardOn() && sumNsN
        ? `결석(노쇼) ${noshowN}건은 수강 확인이 안 돼 <b>수업료로는 집계되지 않아요</b>. 다만 이 센터는 보상 지원 정책이라 확정된 결석(노쇼) <b>${sumNsN}건 · ${won(sumNsAmt)}</b>${joP(won(sumNsAmt), "은")} <b>결석(노쇼) 보상으로 정산에 포함</b>돼요.${sumNsZero ? ` (보상액 0원 ${sumNsZero}건 제외)` : ""}`
        : `결석(노쇼) ${noshowN}건은 수강 확인이 안 돼 정산에 포함되지 않았어요.${rewardOn() && sumNsZero ? ` (보상액 0원 ${sumNsZero}건은 집계·전송에서 빠졌어요)` : ""}`} 결석(노쇼) 보상은 현재 <b>${rewardLabel}</b>${joP(rewardLabel, "이에요")}. <a href="#/c/policy" style="color:var(--link);font-weight:var(--fw-bold,600)">설정에서 변경 ›</a></div></div>` : ""}
      ${per.length ? `<div class="card"><div class="row" style="gap:12px"><span class="grow"><b>엑셀로 내려받기</b>
        <div class="muted small mt4">지금 화면 그대로 <b>${y}년 ${m}월</b>${csUI.teacher === "all" ? "" : ` · <b>${esc(tName(csUI.teacher))} 선생님</b>`} 정산 내역을 엑셀 파일로 저장해요. 이의 확인 중인 수업은 제외 표시가 붙고, 마지막 줄에 합계가 들어 있어요.</div></span>
        <button class="btn sm" onclick="App.exportSettlement()">${ici("down")}내려받기</button></div></div>` : ""}
      <div class="banner">${icb("link")}<span>여기서는 <b>확정된 수업(횟수·회당 금액)</b>만 넘겨요. 배분율·공제·급여명세는 급여 계산 프로그램 <b>샐리</b>가 계산해요. 같은 수업은 여러 번 보내도 한 번만 반영되니 안심하고 누르세요.${sallyPref() === "hidden" ? ` <a href="javascript:void 0" onclick="App.sallyIntro('open')" style="color:var(--link);font-weight:var(--fw-bold,600)">샐리 안내 다시 보기 ›</a>` : ""}</span></div></div></div>`);
  }
  // ══ v2.29: 센터 «정책 설정» 2,707px 단일 스크롤 → 목록 → 상세 2단 ══
  // 상세 화면 문법은 기존 «회원 범위 · 박코치»(#/c/policy/scope/:tid)를 그대로 복제한다 — 새 문법을 만들지 않는다.
  // 오조작 표면이 6분의 1로 줄고, 목록 화면은 1스크롤 안에 들어온다.
  const polSw = (key, on) => `<button class="sw${on ? " on" : ""}" onclick="App.toggle('${key}')" aria-label="${key}"></button>`;
  const polSelect = (set, opts, cur, label) => selHtml(`pol-${set}`, opts, cur, { label, onChange: `${set}('{v}')` });
  const polOptLabel = (opts, cur) => (opts.find(([v]) => String(v) === String(cur)) || ["", "기본값 그대로"])[1];
  const CANCEL_HOURS = [[6, "6시간 전"], [12, "12시간 전"], [24, "24시간 전"], [48, "48시간 전 (2일)"], [72, "72시간 전 (3일)"]]; // v2.71: 회원 화면 «24시간 전»과 같은 단위
  const AUTO_HOURS = [[12, "12시간 후"], [24, "24시간 후"], [48, "48시간 후"], [0, "사용 안 함"]];
  const DISPUTE_DAYS = [[3, "3일"], [7, "7일"], [14, "14일"]];
  const QUICK_SCOPE = [["valid", "유효 멤버십 보유자만"], ["all", "전체 회원"], ["mine", "담당 회원만"]];
  // v2.59: 멤버십 유효 기준 — 센터가 고른다. 기본 class_date.
  const PASS_BASIS = [["class_date", "수업일 기준 (기본)"], ["booking_date", "예약일 기준"]];
  const PASS_BASIS_DESC = {
    class_date: "수업이 열리는 날에 멤버십이 살아 있어야 예약돼요. 만료 뒤 날짜의 수업은 예약할 수 없어요. 만료가 임박한 멤버십으로는 차감되지 않고 다음 멤버십에서 차감돼요.",
    booking_date: "예약하는 날에 유효하면 돼요. 멤버십이 만료된 뒤 날짜의 수업도 미리 예약할 수 있어요.",
  };
  const NOSHOW_ACTOR = [["teacher_report", "선생님 보고 → 자동 확인"], ["center_only", "센터만 판정"]];
  const polAuthNames = () => { const ts = activeTeachers(); return (DB.policy.classAuth.memberIds || []).map((mid) => ts.find((t) => t.memberId === mid)).filter(Boolean).map((t) => esc(t.name)); }; // v3.11: 이 센터 재직 선생님만
  const polScopedCount = () => activeTeachers().filter((t) => tScope(t.id).mode === "custom").length;
  const POL_SECTIONS = {
    booking: {
      title: "예약 · 대기",
      sum: () => `정원 마감 시 대기 ${DB.policy.waitlist ? "켜짐" : "꺼짐"} · 자동 확인 ${DB.policy.waitlistPromote === "auto" ? "켜짐" : "꺼짐"} · 멤버십 유효 기준 ${polOptLabel(PASS_BASIS, passBasis()).replace(" (기본)", "")}`,
      body: () => {
        const P = DB.policy;
        return `<div class="card flat">
        <div class="toggle-row"><span><div class="tl">정원 마감 시 예약 대기</div><div class="td">자리가 나면 순번대로 예약됨</div></span>${polSw("waitlist", P.waitlist)}</div>
        <div class="toggle-row"><span><div class="tl">대기 자동 확인</div><div class="td">끄면 자리가 나도 센터가 직접 올려줘야 해요. 무료 취소 시간이 지난 뒤 난 자리는 회원에게 먼저 물어봐요(답 기한 30분)</div></span>${polSw("waitlistAuto", P.waitlistPromote === "auto")}</div>
        <div class="toggle-row"><span><div class="tl">회원 지정 표시 범위</div><div class="td">수업 만들기에서 회원을 고를 때 보여줄 목록이에요</div></span>
          ${polSelect("setQuickScope", QUICK_SCOPE, P.quickScope, "회원 지정 표시 범위")}</div>
        <div class="toggle-row"><span><div class="tl">멤버십 유효 기준</div><div class="td">멤버십이 언제 유효해야 예약되는지 정해요</div></span>
          ${polSelect("setPassBasis", PASS_BASIS, passBasis(), "멤버십 유효 기준")}</div>
        <div class="pol-basis muted small">
          <div><b>수업일 기준</b><br>${PASS_BASIS_DESC.class_date}</div>
          <div class="mt4"><b>예약일 기준</b><br>${PASS_BASIS_DESC.booking_date}</div>
          <div class="mt4">지금 설정: <b>${polOptLabel(PASS_BASIS, passBasis())}</b></div>
        </div>
      </div>`;
      },
    },
    cancel: {
      title: "예약 취소 · 결석(노쇼)",
      sum: () => `취소 기한 ${polOptLabel(CANCEL_HOURS, DB.policy.cancelHours)} · 결석(노쇼) 시 차감 ${DB.policy.noshowDeduct ? "켜짐" : "꺼짐"}`,
      body: () => {
        const P = DB.policy;
        return `<div class="card flat">
        <div class="toggle-row"><span><div class="tl">조건부 취소 허용</div><div class="td">끄면 모든 취소 불가</div></span>${polSw("cancelCond", P.cancelMode === "conditional")}</div>
        <div class="toggle-row"><span><div class="tl">취소 기한</div><div class="td">기한 지나 취소하면 횟수 차감</div></span>
          ${polSelect("setCancelHours", CANCEL_HOURS, P.cancelHours, "취소 기한")}</div>
        <div class="toggle-row"><span><div class="tl">결석(노쇼) 시 횟수 차감</div><div class="td">끄면 결석(노쇼)여도 횟수를 차감하지 않아요</div></span>${polSw("noshowDeduct", P.noshowDeduct)}</div>
        <div class="toggle-row"><span><div class="tl">결석(노쇼) 처리</div><div class="td">선생님이 결석(노쇼)을 보고하면 회원에게 알림이 가요. 이의 기간(지금 ${P.disputeDays}일) 안에 이의가 없으면 자동 확인되고 횟수가 차감돼요. 이의가 들어온 건만 센터가 판단해요. <a href="#/c/policy/confirm" style="font-weight:var(--fw-bold,700)">이의 기간은 수강 확인에서 바꿔요 ›</a></div></span>
          ${polSelect("setNoshowActor", NOSHOW_ACTOR, P.noshowActor, "결석(노쇼) 처리")}</div>
      </div>`;
      },
    },
    confirm: {
      title: "수강 확인",
      sum: () => `개인 ${DB.policy.signPrivate ? "필수" : "선택"} · 그룹 ${DB.policy.signGroup ? "필수" : "선택"} · 수단 ${DB.policy.methodApp && DB.policy.methodQr ? "앱+QR" : DB.policy.methodApp ? "앱만" : "QR만"} · 자동 확인 ${DB.policy.autoConfirmHours ? `${DB.policy.autoConfirmHours}시간 후` : "사용 안 함"}`,
      body: () => {
        const P = DB.policy;
        return `<div class="card flat">
        <div class="toggle-row"><span><div class="tl">개인수업 확인 필수</div><div class="td">회원이 확인해야 횟수가 차감되고 정산돼요</div></span>${polSw("signPrivate", P.signPrivate)}</div>
        <div class="toggle-row"><span><div class="tl">그룹수업 확인 필수</div><div class="td">끄면 그룹수업은 출석 체크만으로 차감돼요 · 이의 기간은 그대로 유지돼요</div></span>${polSw("signGroup", P.signGroup)}</div>
        <div class="toggle-row"><span><div class="tl">회원 앱 확인</div><div class="td">회원 본인 폰에서 원탭 확인 (기본 경로) · 끄면 회원 앱의 확인 버튼이 사라지고 현장 QR로만 확인받아요</div></span>${polSw("methodApp", P.methodApp)}</div>
        <div class="toggle-row"><span><div class="tl">현장 QR 확인</div><div class="td">선생님이 띄운 일회용 QR을 회원이 본인 폰으로 스캔해요 · 그 수업 1건에만 쓸 수 있고 몇 분 뒤 만료돼요</div></span>${polSw("methodQr", P.methodQr)}</div>
        <div class="toggle-row"><span><div class="tl">무응답 자동 확인</div><div class="td">알림을 2번 보낸 뒤에도 응답이 없으면 자동 확인돼요 · 자동 확인 표시가 남아요</div></span>
          ${polSelect("setAutoConfirm", AUTO_HOURS, P.autoConfirmHours, "무응답 자동 확인")}</div>
        <div class="toggle-row"><span><div class="tl">이의 기간</div><div class="td">기간 안에 이의가 접수되면 그 수업은 이의 확인 중으로 표시되고 정산에서 빠져요</div></span>
          ${polSelect("setDispute", DISPUTE_DAYS, P.disputeDays, "이의 기간")}</div>
      </div>`;
      },
    },
    authority: {
      title: "수업 개설 권한",
      sum: () => { const n = polAuthNames(); return n.length ? `지정 ${n.length}명 (${n.slice(0, 2).join(" · ")}${n.length > 2 ? ` 외 ${n.length - 2}명` : ""})` : "지정 없음(센터만 개설 가능)"; },
      body: () => `<div class="card">
        <div class="field"><label>센터 지정 선생님</label>
          ${polEditBlock("auth", polSummary(polAuthNames(), "명"), "선생님 이름·직군 검색", `재직 선생님 총 ${activeTeachers().length.toLocaleString("ko-KR")}명이에요. 검색해서 지정하거나 해제해 주세요`)}
          <div class="hint">지정된 선생님은 본인 수업의 개설·수정·그만하기가 가능해요. 소속 선생님 추가·퇴사는 <a href="#/c/teachers" style="font-weight:var(--fw-bold,700)">선생님 관리 ›</a>에서 해요.</div></div>
        <div class="muted small">${(() => {
          const authed = activeTeachers().filter((t) => classAuth(t).ok);
          return `현재 개설 권한 보유: <b>${authed.length.toLocaleString("ko-KR")}명</b> / 재직 선생님 ${activeTeachers().length.toLocaleString("ko-KR")}명`;
        })()}<br>비워 두면 수업 개설·관리는 센터만 가능해요.</div>
      </div>`,
    },
    scope: {
      title: "선생님별 지정 가능 회원 범위",
      sum: () => `${activeTeachers().length.toLocaleString("ko-KR")}명 중 범위 지정 ${polScopedCount()}명`,
      body: () => `<div class="card">
        <div class="pk">
          <div class="pk-tools"><input type="search" placeholder="선생님 이름·직군 검색" value="${(polState().q.scope || "").replaceAll('"', "&quot;")}" oninput="App.polQuery('scope', this.value)" autocomplete="off" aria-label="선생님 검색"></div>
          <div class="pk-total">재직 선생님 총 ${activeTeachers().length.toLocaleString("ko-KR")}명이에요. 행을 누르면 범위를 설정해요</div>
          <div class="pk-results tall"><div id="pol-scope-list">${polScopeRows()}</div></div>
        </div>
        <div class="muted small mt8">범위를 설정하지 않으면 <b>전체 회원</b>이 기본이에요. 이 범위는 선생님이 수업을 만들 때 고르는 <b>지정 회원 목록</b>과 <b>바로 예약할 회원 목록</b>에 적용돼요. 전체 회원으로 두거나, 멤버십 단위로 좁히거나, 멤버십 안에서 회원을 개별로 고를 수 있어요. 이미 만들어진 수업의 지정 회원은 바뀌지 않아요.</div>
      </div>`,
    },
    settlement: {
      title: "정산 · 급여 계산(샐리) 연동",
      sum: () => (!rewardOn() ? "결석(노쇼) 보상 없음 (기본)"
        : `결석(노쇼) 보상 지원 · ${DB.policy.noshowRewardPrice === "custom" ? customPriceLabel() : "정상 단가"}`),
      body: () => {
        const P = DB.policy;
        return `<div class="card flat">
        <div class="toggle-row"><span><div class="tl">결석(노쇼) 수업 선생님 보상</div><div class="td">센터마다 방침이 달라 센터별로 설정해요 · 바꾸면 정산 미리보기에 바로 반영돼요</div></span>
          ${polSelect("setNoshowReward", [["none", "보상 없음 (기본)"], ["support", "보상 지원"]], P.noshowReward, "결석(노쇼) 수업 선생님 보상")}</div>
        ${P.noshowReward === "support" ? `
        <div class="toggle-row"><span><div class="tl">보상 단가</div><div class="td">정상 단가=해당 멤버십 회당 단가 그대로</div></span>
          ${polSelect("setNoshowRewardPrice", [["normal", "정상 단가"], ["custom", "별도 단가 지정"]], P.noshowRewardPrice, "보상 단가")}</div>
        ${P.noshowRewardPrice === "custom" ? `<div class="toggle-row"><span><div class="tl">별도 단가 방식</div><div class="td">고정 금액 또는 수업료 대비 비율</div></span>
          ${polSelect("setNoshowRewardCustomMode", [["amount", "고정 금액(원)"], ["percent", "수업료의 %"]], P.noshowRewardCustomMode || "amount", "별도 단가 방식")}</div>
        ${(P.noshowRewardCustomMode || "amount") === "percent" ? `<div class="toggle-row"><span><div class="tl">보상 비율 (%)</div><div class="td">회당 단가(정상 단가)의 n% · 0~100 · 원 단위 반올림</div></span>
          <span style="display:inline-flex;align-items:center;gap:6px"><input type="number" min="0" max="100" value="${P.noshowRewardPercent}" oninput="App.previewNoshowPct(this.value)" onchange="App.setNoshowRewardPercent(this.value)" style="width:80px;border:1px solid var(--border-strong);border-radius:10px;padding:8px 10px;text-align:right;font-weight:var(--fw-bold,700)"><b>%</b></span></div>
        <div class="muted small" id="nsPctPreview" style="padding:0 4px 10px">${pctPreviewText(P.noshowRewardPercent)}</div>` : `<div class="toggle-row"><span><div class="tl">별도 단가 (원)</div><div class="td">결석(노쇼) 1건당 보상액</div></span>
          <input type="number" value="${P.noshowRewardCustom}" onchange="App.setNoshowRewardCustom(this.value)" style="width:110px;border:1px solid var(--border-strong);border-radius:10px;padding:8px 10px;text-align:right;font-weight:var(--fw-bold,700)"></div>`}` : ""}
        <div class="toggle-row"><span><div class="tl">샐리 전달 방식</div><div class="td">자동이면 급여 계산(샐리)으로 바로 보내요 · 수동이면 샐리에서 직접 체크해 지급해요</div></span>
          ${polSelect("setNoshowRewardPush", [["auto", "자동 push"], ["manual", "샐리 수동 체크"]], P.noshowRewardPush, "샐리 전달 방식")}</div>` : ""}
      </div>
      <div class="sec-title">정산 기준 · 확정분 조정</div>
      <div class="card flat">
        <div class="toggle-row"><span><div class="tl">부가세 계산 방식</div><div class="td">제외를 고르면 카드·현금영수증 발행분만 부가세를 빼고 정산 기준 단가를 저장해요. 포함을 고르면 결제수단이 정산에 영향을 주지 않아요.<br>어느 쪽으로 바꾸든 <b>앞으로 판매하는 멤버십부터</b> 적용돼요. 이미 판 멤버십은 판매 당시 기준 그대로예요.</div></span>
          ${polSelect("setVatMode", [["included", "부가세 포함 (기본)"], ["excluded", "부가세 제외"]], P.vatMode || "included", "부가세 계산 방식")}</div>
        <div class="toggle-row"><span><div class="tl">확정분 차액 처리</div><div class="td">급여 계산(샐리)으로 <b>이미 보낸</b> 수업의 금액이 나중에 바뀌었을 때예요. 원본은 어느 쪽이든 절대 안 건드려요.</div></span>
          ${polSelect("setAdjustPolicy", [["adjust", "다음 정산에 조정 (기본)"], ["ignore", "차액 무시 (이력만)"]], P.adjustPolicy || "adjust", "확정분 차액 처리")}</div>
        <div class="toggle-row"><span><div class="tl">소액 조정 생략</div><div class="td">비대칭을 고르면 <b>깎는 건 생략하고 주는 건 항상 반영</b>해요. 오차가 늘 선생님에게 유리한 쪽으로만 기울어서 분쟁이 구조적으로 사라져요.</div></span>
          ${polSelect("setSmallAdjMode", [["asymmetric", "비대칭 (기본·권장)"], ["symmetric", "대칭 생략"], ["none", "생략 없음"]], P.smallAdjMode || "asymmetric", "소액 조정 생략")}</div>
        ${(P.smallAdjMode || "asymmetric") !== "none" ? `<div class="toggle-row"><span><div class="tl">생략 임계값 (원)</div><div class="td">멤버십 1건 <b>합계</b> 기준이에요. 수업별로 쪼개 판정하면 10회권 전체가 새어나가요.</div></span>
          <input type="number" min="0" value="${P.smallAdjThreshold || 0}" onchange="App.setSmallAdjThreshold(this.value)" style="width:110px;border:1px solid var(--border-strong);border-radius:10px;padding:8px 10px;text-align:right;font-weight:var(--fw-bold,700)"></div>` : ""}
        <div class="pol-basis muted small">
          <div><b>귀속 변경은 생략하지 않아요.</b> 대강·담당 교체처럼 받는 사람이 바뀌는 조정은 금액이 작아도 반드시 두 줄(전임 −/신임 +) 다 만들어요. 총액 변동은 0이에요.</div>
          <div class="mt4"><b>생략해도 기록은 남아요.</b> 감사 로그에 소액 생략으로 조정을 만들지 않았다고 적혀요.</div>
        </div>
      </div>`;
      },
    },
    // v2.42: «수업 관리» 최상단을 먹던 반복 설정 블록을 여기로 옮겼다. 기능·상태·데이터 무변경 — 위치만 이동.
    recur: {
      title: "반복 수업 설정",
      sum: () => recurSummary("c").text,
      body: () => recurPanelHtml("c", true),
      foot: "",  // 정책 전용 안내문은 반복 설정엔 맞지 않고, 끄기 설명은 카드 안 hint와 중복된다
    },
  };
  const POL_ORDER = ["booking", "cancel", "confirm", "authority", "scope", "settlement"];
  // v2.43: «수업상품 관리»를 «수업 관리» 상단 ghost에서 여기 「운영」 그룹으로 옮김 —
  // v2.42 반복 옮김과 같은 패턴. 비정책 항목이 들어오며 제목도 «정책 설정»→«설정», 정책 안내문은 정책 그룹에만.
  function vCPolicy() {
    const row = (go, title, sum) => `<div class="slot tapable pol-row" role="button" tabindex="0" onclick="location.hash='${go}'">
      <span class="grow"><span class="t">${title}</span><div class="muted small mt4">${sum}</div></span>
      <span class="chev" aria-hidden="true">›</span></div>`;
    return shell("c", "설정", `
      <div class="sec-title" style="margin-top:4px">운영</div>
      <div class="card flat">
        ${row("#/c/teachers", "선생님 관리", `재직 선생님 ${tAffils("active").length.toLocaleString("ko-KR")}명${tAffils("invited").length ? ` · 답 기다림 ${tAffils("invited").length}건` : ""}`)}
        ${row("#/c/policy/recur", POL_SECTIONS.recur.title, POL_SECTIONS.recur.sum())}
        ${/* v2.77 (센터): 알바·매니저 계정을 만들려는 사람이 «선생님 관리» 맨 아래까지 가야 찾던 입구 — 운영 칸에 한 줄 */ ""}
        <a class="slot tapable pol-row" href="${STAFF_MGMT_URL}" target="_blank" rel="noopener" style="text-decoration:none;color:inherit">
          <span class="grow"><span class="t">직원 관리 (센터관리자)</span><div class="muted small mt4">카운터·매니저 같은 직원 초대와 권한을 정해요. 센터관리자 화면이 새 창으로 열려요</div></span>
          <span class="chev" aria-hidden="true">↗</span></a>
      </div>
      <div class="sec-title">정책</div>
      <div class="card flat">${POL_ORDER.map((k) => row(`#/c/policy/${k}`, POL_SECTIONS[k].title, POL_SECTIONS[k].sum())).join("")}</div>
      <p class="muted small">바꿔도 이미 잡힌 예약·구매한 멤버십은 예전 규정 그대로예요.</p>`);
  }
  function vCPolicySection(key) {
    const sec = POL_SECTIONS[key];
    if (!sec) return vCPolicy();
    return shell("c", sec.title, `${sec.body()}
      ${sec.foot === undefined ? `<p class="muted small">바꿔도 이미 잡힌 예약·구매한 멤버십은 예전 규정 그대로예요.</p>` : sec.foot}
      <button class="btn ghost" onclick="location.hash='#/c/policy'">‹ 설정으로 돌아가기</button>`, { back: true });
  }
  // v2.7: 범위 편집 상세 화면 — 리스트 행 탭으로 진입 (인라인 전체 펼침 제거, 기능은 v2.3 그대로)
  function vCPolicyScope(tid) {
    const t = teacher(tid);
    // v2.67: 목록은 재직자만 거르는데 상세 라우트엔 소유권 검사가 없어 남의 센터 강사 범위가 편집됐다.
    if (!t || !teacherActive(t)) { toast("이 센터에 재직 중인 선생님이 아니에요."); return vCPolicy(); }
    const S = tScope(tid);
    return shell("c", `회원 범위 · ${esc(t.name)}`, `
      <div class="card">
        <div class="field"><label class="fp-row">${av("t", t.id, "m")}<span class="grow">${esc(t.name)} 선생님 (${esc(t.subject)})의 지정 가능 회원 범위</span></label>
          <div class="seg">
            <button${S.mode === "all" ? ' class="on"' : ""} onclick="App.scopeMode('${tid}','all')">전체 회원</button>
            <button${S.mode === "custom" ? ' class="on"' : ""} onclick="App.scopeMode('${tid}','custom')">범위 지정</button></div>
          ${S.mode === "custom" ? `<div class="scope-prod">
            <div class="muted small" style="font-weight:var(--fw-bold,700);margin-bottom:6px">멤버십 단위 (보유 회원 전체 포함)</div>
            <div class="chips">${cProducts().map((p) => {
              const full = (S.productIds || []).includes(p.id);
              return `<button class="chip${full ? " on" : ""}" onclick="App.scopeProduct('${tid}','${p.id}')">${esc(p.name)} 전체 (${holdersOf(p.id).length.toLocaleString("ko-KR")}명)</button>`;
            }).join("")}</div>
            <div class="hint">전체를 켜면 그 멤버십을 보유한 유효 회원 전체가 범위에 들어요. 일부 회원만 지정하려면 전체를 끄고 아래에서 검색해 개별 추가해 주세요.</div>
            <div class="mt8">${pickerHtml("scope-" + tid, { multi: true, selected: S.memberIds || [], pool: centerMembers(DB.center.id), commit: (mid) => App.scopeMember(tid, mid) })}</div>
          </div>` : ""}
          <div class="muted small mt4">현재 범위: <b>${tScopeLabel(tid)}</b></div>
        </div>
        <div class="muted small">범위를 설정하지 않으면 <b>전체 회원</b>이 기본이에요. 이 범위는 선생님이 수업을 만들 때 고르는 <b>지정 회원 목록</b>과 <b>바로 예약할 회원 목록</b>에 적용돼요. 이미 만들어진 수업의 지정 회원은 바뀌지 않아요.</div>
      </div>
      <button class="btn ghost" onclick="location.hash='#/c/policy/scope'">‹ 회원 범위 목록으로 돌아가기</button>`, { back: true });
  }

  // ══ v2.54 계정·소속 관리 — 센터의 선생님·직원 관리 / 선생님의 소속 센터 관리 ══
  // 데이터 모델은 data.js seedAffiliations 주석 참조. 핵심 원칙:
  //   ① 소속(affil)은 계정×센터×역할 «기간 행»이고 절대 삭제하지 않는다 — 퇴사·해제는 ended 기록만 남긴다.
  //   ② 선생님 «프로필»(DB.teachers)·수업·정산·보고 데이터는 소속 종료와 무관하게 남는다 —
  //      과거 데이터는 회원·선생님·센터 각자의 화면에서 끊김 없이 계속 조회된다.
  //   ③ «활동 중인 선생님» 목록은 언제나 affils에서 파생한다(activeTeachers) — 정책·개설 화면이 이걸 쓴다.
  //   ④ 선생님·직원 권한 부여는 상호 동의 — 센터가 초대(invited)하고 상대 계정이 수락해야 active.
  // v2.67: 선생님으로 초대받은 적 없는 계정이 #/t/* 딥링크를 열면 이 한 줄이 15개 라우트를 동시에 죽였다.
  const myAccount = () => DB.me.acct || (teacher(DB.me.teacher) || {}).memberId || null; // v2.76: 체험용 «상대 앱으로 보기»면 그 계정
  const centerOf = (cid) => DB.centers.find((c) => c.id === cid) || { id: cid, name: cid, area: "" };
  const affilById = (id) => DB.affils.find((a) => a.id === id);
  const isStaffRole = (r) => r === "teacher" || r === "staff" || r === "owner";
  const cAffils = (status) => DB.affils.filter((a) => a.centerId === DB.center.id && isStaffRole(a.role) && a.status === status);
  const hasLiveStaffAffil = (memberId) => DB.affils.some((a) => a.centerId === DB.center.id && a.memberId === memberId
    && isStaffRole(a.role) && (a.status === "active" || a.status === "invited"));
  const teacherActiveAt = (t, cid) => DB.affils.some((a) => a.centerId === (cid || DB.center.id) && a.memberId === t.memberId && a.role === "teacher" && a.status === "active");
  const teacherActive = (t) => teacherActiveAt(t); // 센터 화면(지금 센터) 전용 — 수업·멤버십 판정엔 teacherActiveAt(t, 그 센터)
  const activeTeachers = () => DB.teachers.filter(teacherActive);
  // v2.73 직원 개념 통합: 레슨 메뉴는 «선생님»만 다룬다. 직원(사장님 포함)은 센터관리자 «직원 관리» 한 곳에서.
  const STAFF_MGMT_URL = "https://yjiihwan.github.io/nijim-staff-unify-preview/#/staff";
  const tAffils = (status) => DB.affils.filter((a) => a.centerId === DB.center.id && a.role === "teacher" && a.status === status);
  const hasLiveTeacherAffil = (memberId) => DB.affils.some((a) => a.centerId === DB.center.id && a.memberId === memberId
    && a.role === "teacher" && (a.status === "active" || a.status === "invited"));
  // ══ v2.65 정리 ══
  // afInvite·tcAccept 가 DB.affils 행만 만들고 DB.teachers 행을 안 만들었다(DB.teachers.push 0건 · 시드 전용).
  // activeTeachers()가 DB.teachers 를 걸러서 «새로 수락된 선생님은 어디에도 나타나지 않았다» —
  // 후임자를 고를 수 없으니 담당 교체·대강의 선결 수정이다. 이미 행이 있으면 아무것도 하지 않는다(멱등).
  function ensureTeacherRow(a) {
    if (!a || a.role !== "teacher") return null;
    const has = DB.teachers.find((t) => t.memberId === a.memberId);
    if (has) { if (a.subject && !has.subject) has.subject = a.subject; return has; }
    const m = member(a.memberId) || { name: "선생님" };
    const t = { id: nid("t"), memberId: a.memberId, name: m.name, subject: a.subject || "" };
    DB.teachers.push(t);
    return t;
  }
  // 부팅 시 한 번 — 시드·기존 저장분에 이미 «수락됐는데 teachers 행이 없는» 소속이 있으면 메운다(마이그레이션).
  function backfillTeacherRows() {
    let n = 0;
    DB.affils.filter((a) => a.role === "teacher" && a.status === "active").forEach((a) => {
      if (!DB.teachers.some((t) => t.memberId === a.memberId)) { ensureTeacherRow(a); n++; }
    });
    return n;
  }
  const myCenterInvites = () => DB.affils.filter((a) => a.memberId === myAccount() && isStaffRole(a.role) && a.status === "invited");
  const AF_ROLE = { owner: ["사장님", "b-rose"], staff: ["직원", "b-blue"], teacher: ["선생님", "b-green"], member: ["회원", "b-gray"] };
  const afRoleBadge = (a) => `<span class="badge ${AF_ROLE[a.role][1]}">${AF_ROLE[a.role][0]}</span>`;
  const afDate = (d) => dlabel(d || "");
  const AF_ENDBY = { self: "본인 퇴사", center: "센터 권한 해제", platform: "플랫폼 해제" };
  // 계정 아이디=휴대폰번호. 카카오 연동 계정은 간편로그인 병행 표시.
  const acctLine = (m) => `계정 ${m.phone}${m.kakao ? " · 카카오 연동" : ""}`;

  // v2.82: 선생님 홈의 «내 소속 센터 N곳 · 초대 N건» 입구(tCenterEntryHtml)는 지웠다 — «설정 › 소속 센터» 한 곳으로.
  // 이 센터 소속이 해제된 뒤에도 화면·이력은 그대로 열린다 — «데이터 끊김 없음»을 배너로 설명
  function tLeftBannerHtml() {
    const acc = myAccount();
    const live = DB.affils.some((a) => a.centerId === DB.center.id && a.memberId === acc && isStaffRole(a.role) && a.status === "active");
    const past = DB.affils.some((a) => a.centerId === DB.center.id && a.memberId === acc && isStaffRole(a.role) && a.status === "left");
    return !live && past ? `<div class="banner warn">${icb("info")}<span>${esc(DB.center.name)} 소속이 해제됐어요. 과거 수업·정산·보고 이력은 계속 조회할 수 있어요.</span></div>` : "";
  }

  // ══ v2.76: 선생님 초대 = 실서버 방식 그대로 — 휴대폰 번호 한 칸 + 담당 과목 + 보내기 ══
  // 회원 검색·목록·이름 미리보기 없음(개인정보). 번호를 넣고 보내면 그 번호의 니짐내짐 계정 앱에 초대가 뜨고, 수락해야 소속된다.
  // [SERVER] teacher.invite {phone, subject} — 계정 없음 404 «그 번호로 가입한 니짐내짐 계정이 없어요», 이미 소속·초대 중 409. 응답에 상대 이름을 싣지 않는다.
  function afInviteFormHtml() {
    return `<div class="sec-title">선생님 초대</div>
      <div class="card" id="af-inv">
        <div class="field"><label for="af-phone">휴대폰 번호 (니짐내짐 계정)</label>
          <input type="tel" id="af-phone" inputmode="numeric" autocomplete="off" placeholder="010-0000-0000" maxlength="13" oninput="App.afPhoneFmt(this)"></div>
        <div class="field"><label for="af-subject">담당 과목</label><input type="text" id="af-subject" autocomplete="off" placeholder="예: PT · 필라테스 · 요가"></div>
        <button class="btn primary" onclick="App.afInvite()">선생님 초대 보내기</button>
        <p class="muted small mt8">권한 부여는 <b>상호 동의</b>로 이뤄져요. 초대를 보내면 상대 계정 앱에 뜨고, 수락해야 소속돼요.
          이미 다른 센터 소속이어도 초대할 수 있어요(한 계정이 여러 센터에 동시 소속 가능).</p>
      </div>`;
  }
  // v2.76: 선생님 상세 — 위험한 «권한 해제»는 맨 아래
  function vCTeacher(id) {
    const a = affilById(id);
    if (!a || a.centerId !== DB.center.id || a.role !== "teacher") return vCTeachers();
    const m = member(a.memberId) || { name: "(삭제된 회원)", phone: "" };
    const t = DB.teachers.find((x) => x.memberId === a.memberId);
    const live = t ? DB.classes.filter((c) => c.teacherId === t.id && c.status !== "closed" && classCenter(c) === DB.center.id) : [];
    return shell("c", `${m.name} 선생님`, `
      <div class="card fp-row">${avAcc(a, "l")}<span class="grow"><b>${esc(m.name)}</b> ${afRoleBadge(a)}${a.subject ? ` <span class="muted small">${esc(a.subject)}</span>` : ""}
        <div class="muted small mt4">${acctLine(m)} · ${dTie(a.startedAt)}부터${a.status === "left" ? ` ~ ${afDate(a.endedAt)}` : ""}</div></span></div>
      ${(() => { const L = t && a.status === "active" ? bsSlots(t.id) : []; if (!L.length) return "";
        return `<div class="sec-title">오늘·내일 수업 · ${L.length}개</div><div class="card flat">${L.map((s) => `<div class="slot tapable" role="button" tabindex="0" onclick="location.hash='#/c/slot/${s.id}'">${avSlot(s)}<span class="grow"><span class="t">${dayWord(s.date)} ${t12(s.time)} ${ttl(clsTitle(s.classId))}</span><div class="muted small">${tchPendingOfSlot(s.id) ? "대강 · 회원 답 기다리는 중" : bsWho(s)}</div></span><span class="chev" aria-hidden="true">›</span></div>`).join("")}
          <button type="button" class="btn ghost mt8" onclick="App.bsOpen('${t.id}')">못 나올 때 · 한꺼번에 맡기기</button></div>`; })()}
      <div class="sec-title">맡은 수업 · ${live.length}개</div>
      ${live.length ? `<div class="cards">${live.map((c) => `<button type="button" class="card card-tap" onclick="location.hash='#/c/class/${c.id}'"><div class="row"><span class="grow"><b>${ttl(c.title)}</b>
        <div class="muted small mt4">${esc(c.scheduleLabel)}</div></span><span class="arrow" style="color:var(--text-disabled)">›</span></div></button>`).join("")}</div>`
        : `<div class="card flat"><p class="muted" style="margin:0">맡은 수업이 없어요.</p></div>`}
      ${(() => { const L = leaveOfAffil(a.id); return L && L.status === "planned" ? `<a class="banner warn lv-link" href="#/c/leave/${a.id}">${icb("cal")}<span><b>${dTie(L.date)}까지 근무 · 퇴사 예정</b>${L.by === "self" ? " (본인 신청)" : ""}<br>퇴사 정리 ›</span></a>`
        : L && L.status === "done" ? `<a class="banner lv-link" href="#/c/leave/${a.id}">${icb("users")}<span>${dlabel(L.endedOn)} 퇴사<br>퇴사 정리 보기 ›</span></a>` : ""; })()}
      ${a.status === "active" ? `<div class="danger-zone mt16"><button class="btn danger-ghost" onclick="location.hash='#/c/leave/${a.id}'">퇴사 정리 (권한 해제)</button>
        <p class="muted small mt8">즉시 퇴사 또는 퇴사 예정일을 고르고, 수업·담당 회원·남은 예약을 넘겨요. 지난 수업·정산·보고 기록은 그대로 남아요.</p></div>` : ""}`, { back: true });
  }
  // 소속(affil) → 선생님 얼굴. 선생님 줄이 없으면 이름 첫 글자.
  const avAcc = (a, size) => { const t = DB.teachers.find((x) => x.memberId === a.memberId); return t ? av("t", t.id, size || "m") : avHtml("", (member(a.memberId) || {}).name, size || "m"); };
  function vCTeachers() {
    const act = tAffils("active");
    const inv = tAffils("invited");
    // v2.67: 거절하면 «수락 대기»에서 조용히 사라질 뿐이라 센터는 다시 초대할지 알 수 없었다.
    const declined = tAffils("declined");
    const left = tAffils("left");
    const it = (a, html) => { const m = member(a.memberId) || { name: "?", phone: "" };
      const named = a.status === "active" || a.status === "left"; // v2.76: 수락 전 초대는 번호로만 찾는다(이름 미노출)
      return { txt: `${named ? esc(m.name) : ""} ${a.subject || ""} ${a.phone || m.phone} ${AF_ROLE[a.role][0]}`, date: null, html }; };
    // v2.76: 줄마다 있던 «권한 해제»는 선생님 상세(#/c/teacher/:id) 맨 아래로 — 줄은 눌러서 상세로 간다
    const activeCard = (a) => { const m = member(a.memberId) || { name: "(삭제된 회원)", phone: "" };
      return `<button type="button" class="card card-tap" onclick="location.hash='#/c/teacher/${a.id}'"><div class="row fp-row">${avAcc(a)}<span class="grow"><b>${esc(m.name)}</b> ${afRoleBadge(a)}${a.subject ? ` <span class="muted small">${esc(a.subject)}</span>` : ""}
        <div class="muted small mt4">${acctLine(m)} · ${dTie(a.startedAt)}부터</div></span>
        <span class="arrow" style="color:var(--text-disabled)">›</span></div></button>`; };
    // v2.76: 수락 전에는 번호 주인의 이름을 띄우지 않는다 — 센터가 넣은 번호만
    const invCard = (a) => { const m = member(a.memberId) || { phone: a.phone || "" };
      return `<div class="card"><div class="row fp-row">${avIcon("users", "m")}<span class="grow"><b>${esc(a.phone || m.phone || "")}</b> ${afRoleBadge(a)}${a.subject ? ` <span class="muted small">${esc(a.subject)}</span>` : ""}
        <div class="muted small mt4">${afDate(a.invitedAt)} 초대함</div>
        <div class="muted small">상대방이 수락해야 소속돼요 <b>(상호 동의)</b></div>
        ${a.memberId ? `<div class="demo-box"><span class="demo-cap">시연용이에요. 실서비스에선 상대가 자기 니짐내짐 앱에서 수락해요</span><button type="button" class="btn sm demo" onclick="App.asInvitee('${a.id}')">${ici("phone")}상대 앱으로 보기</button></div>` : ""}</span>
        <button class="btn sm ghost" onclick="App.afInviteCancelAsk('${a.id}')">초대 취소</button></div></div>`; };
    // v2.67: 거절도 결과다 — 남겨서 «다시 초대»까지 잇는다(afReinvite 가 declined 행도 받는다).
    const declCard = (a) => { const m = member(a.memberId) || { phone: a.phone || "" };
      return `<div class="card flat"><div class="row fp-row">${avIcon("users", "m")}<span class="grow"><b>${esc(a.phone || m.phone || "")}</b> ${afRoleBadge(a)} <span class="badge b-gray">거절함${a.declinedAt ? ` · ${afDate(a.declinedAt)}` : ""}</span>
        <div class="muted small">상대가 초대를 거절했어요. 사정이 바뀌었으면 다시 보낼 수 있어요.</div></span>
        ${hasLiveTeacherAffil(a.memberId) ? `<span class="muted small">이미 소속됨</span>` : `<button class="btn sm ghost" onclick="App.afReinvite('${a.id}')">다시 초대</button>`}</div></div>`; };
    const leftCard = (a) => { const m = member(a.memberId) || { name: "(삭제된 회원)", phone: "" };
      return `<div class="card"><div class="row fp-row">${avAcc(a)}<span class="grow"><b>${esc(m.name)}</b> ${afRoleBadge(a)}${a.subject ? ` <span class="muted small">${esc(a.subject)}</span>` : ""} <span class="badge b-gray">${AF_ENDBY[a.endedBy] || "종료"}</span>
        <div class="muted small mt4">${acctLine(m)} · 재직 ${afDate(a.startedAt)} ~ ${afDate(a.endedAt)}</div>
        <div class="muted small">그동안의 수업·정산·보고 기록은 그대로 남아 있어요. 정산·보고 화면에서 기간으로 조회돼요.</div></span>
        <button class="btn sm ghost" onclick="App.afReinvite('${a.id}')">다시 초대</button></div></div>`; };
    const wrap = (rows) => `<div class="cards">${rows}</div>`;
    return shell("c", "선생님", `
      ${/* v2.77 (센터): 초대가 두 곳(여기·직원 관리)이라 헷갈리던 것 — 무엇을 어디서 하는지 한 줄 */ ""}
      <p class="muted small" style="margin:0 2px 10px">선생님 초대는 여기서 해요. 카운터·매니저 같은 직원은 <a href="${STAFF_MGMT_URL}" target="_blank" rel="noopener" style="font-weight:var(--fw-bold,700)">직원 관리 ↗</a>에서 해요.</p>
      <div class="cw2"><div>
      <div class="sec-title" style="margin-top:4px">소속 선생님</div>
      ${fltHtml("c-staff", { dated: false, ph: "이름·과목·전화 검색", cats: [
      { k: "active", label: "재직 중", wrap, items: act.map((a) => it(a, activeCard(a))),
        empty: "아직 소속된 선생님이 없어요. 초대를 보내면 상대가 수락한 뒤 여기에 나와요.",
        emptyCta: `<button class="btn primary mt12" onclick="App.focusEl('#af-phone')">선생님 초대하기</button>` },
      { k: "invited", label: "답 기다림", wrap,
        items: inv.map((a) => it(a, invCard(a))).concat(declined.map((a) => it(a, declCard(a)))),
        empty: "수락을 기다리는 초대가 없어요." },
      { k: "left", label: "지난 소속", wrap, items: left.map((a) => it(a, leftCard(a))), empty: "지난 소속 이력이 없어요.",
        note: "소속이 끝나도 데이터는 지워지지 않아요. 수업·정산·보고 기록은 계정·센터 기준으로 남아, 회원·선생님·센터 모두 자기 화면에서 계속 조회할 수 있어요." },
    ] })}
      </div><div>
      ${afInviteFormHtml()}
      <a class="card" id="af-staff-link" href="${STAFF_MGMT_URL}" target="_blank" rel="noopener" style="display:block;text-decoration:none;color:inherit">
        <div class="row"><span class="grow"><b>직원은 직원 관리에서</b>
          <div class="muted small mt4">카운터·매니저 같은 직원 초대와 직원그룹(권한)은 센터관리자의 직원 관리 한 곳에서 해요. 선생님도 거기 직원 목록에 선생님 표시로 함께 보여요.</div></span>
          <span class="muted">›</span></div></a>
      </div></div>`, { back: true });
  }

  // v2.76: 소속 센터 상세 — 위험한 «퇴사하기»는 맨 아래
  function vTCenter(id) {
    const a = affilById(id);
    if (!a || a.memberId !== myAccount() || !isStaffRole(a.role)) return vTCenters();
    const c = centerOf(a.centerId) || { name: "(삭제된 센터)", area: "" };
    const roles = DB.affils.filter((x) => x.memberId === a.memberId && x.centerId === a.centerId && x.status === "active")
      .map((x) => `${AF_ROLE[x.role][0]}${x.subject ? ` · ${esc(x.subject)}` : ""}`).join(" / ");
    const t = teacher(DB.me.teacher);
    const live = t ? DB.classes.filter((k) => k.teacherId === t.id && k.status !== "closed" && classCenter(k) === a.centerId) : [];
    return shell("t", c.name, `
      <div class="card"><b>${esc(c.name)}</b> <span class="muted small">${esc(c.area || "")}</span>
        <div class="muted small mt4">${roles || AF_ROLE[a.role][0]} · ${dTie(a.startedAt)}부터${a.status === "left" ? ` ~ ${afDate(a.endedAt)}` : ""}</div>
        ${a.hist ? `<div class="muted small">여기서 한 수업 ${a.hist.lessons}회 · 최근 ${afDate(a.hist.lastAt)}</div>` : ""}
        <div class="muted small mt4">여기서 만든 수업·예약도 내 일정에 함께 보여요. 줄마다 센터 이름이 붙어요.</div></div>
      <div class="sec-title">여기서 맡은 수업 · ${live.length}개</div>
      <div class="card flat">${live.length ? live.map((k) => `<div class="slot"><span class="grow"><span class="t">${ttl(k.title)}</span><div class="muted small">${esc(k.scheduleLabel)}</div></span></div>`).join("") : `<p class="muted" style="margin:0">맡은 수업이 없어요.</p>`}</div>
      ${(() => { const L = leaveOfAffil(a.id); return L && L.status === "planned" ? `<a class="banner warn lv-link" href="#/t/leave/${a.id}">${icb("cal")}<span><b>${dTie(L.date)}까지 근무 · 퇴사 예정</b><br>바꾸기·앞당기기·취소 ›</span></a>` : ""; })()}
      ${a.status === "active" ? `<div class="danger-zone mt16"><button class="btn danger-ghost" onclick="${a.role === "teacher" ? `location.hash='#/t/leave/${a.id}'` : `App.tcLeaveAsk('${a.id}')`}">퇴사하기</button>
        <p class="muted small mt8">퇴사해도 여기서 한 수업·정산·보고 기록은 그대로 남아요.</p></div>` : ""}`, { back: true, backTo: "#/t/settings/centers" });
  }
  function vTCenters() {
    const acc = myAccount();
    const me = member(acc) || { name: "(계정 정보 없음)", phone: "" };
    const mine = DB.affils.filter((a) => a.memberId === acc);
    const staffAt = (cid, st) => mine.filter((a) => a.centerId === cid && isStaffRole(a.role) && a.status === st);
    const rolesLine = (cid) => mine.filter((a) => a.centerId === cid && a.status === "active")
      .map((a) => `${AF_ROLE[a.role][0]}${a.subject ? ` · ${esc(a.subject)}` : ""}${a.role === "member" ? " (멤버십 이용)" : ""}`).join(" / ");
    const invCards = mine.filter((a) => isStaffRole(a.role) && a.status === "invited").map((a) => { const c = centerOf(a.centerId);
      return `<div class="card"><b>${esc(c.name)}</b> ${afRoleBadge(a)} <span class="muted small">${c.area}</span>
        <div class="muted small mt4">${afDate(a.invitedAt)} · 센터가 ${AF_ROLE[a.role][0]} 권한 부여를 제안했어요. 수락해야 소속돼요(상호 동의)</div>
        <div class="btn-row mt8"><button class="btn ghost" onclick="App.tcDeclineAsk('${a.id}')">거절</button>
        <button class="btn primary" onclick="App.tcAccept('${a.id}')">수락</button></div></div>`; });
    const activeCards = [...new Set(mine.filter((a) => isStaffRole(a.role) && a.status === "active").map((a) => a.centerId))].map((cid) => {
      const c = centerOf(cid); const a = staffAt(cid, "active")[0];
      const here = cid === DB.center.id;
      // v2.76: 바꿀 수 없는 «지금 보고 있는 센터» 표시는 뺐다 · «퇴사하기»는 센터 상세(#/t/center/:id) 맨 아래로
      void here;
      return `<button type="button" class="card card-tap" onclick="location.hash='#/t/settings/center/${a.id}'">
        <div class="row"><span class="grow"><b>${esc(c.name)}</b> <span class="muted small">${c.area}</span>
          <div class="muted small mt4">${rolesLine(cid)} · ${dTie(a.startedAt)}부터</div>
          ${a.hist ? `<div class="muted small">여기서 한 수업 ${a.hist.lessons}회 · 최근 ${afDate(a.hist.lastAt)}</div>` : ""}</span>
        <span class="arrow" style="color:var(--text-disabled)">›</span></div></button>`;
    });
    const leftCards = mine.filter((a) => isStaffRole(a.role) && a.status === "left").map((a) => { const c = centerOf(a.centerId);
      return `<div class="card"><b>${esc(c.name)}</b> ${afRoleBadge(a)} <span class="badge b-gray">${AF_ENDBY[a.endedBy] || "종료"}</span>
        <div class="muted small mt4">재직 ${afDate(a.startedAt)} ~ ${afDate(a.endedAt)}${a.hist ? ` · 수업 ${a.hist.lessons}회` : ""}</div>
        <div class="muted small">퇴사해도 여기서 한 수업·정산·보고 기록은 그대로 남아 계속 조회할 수 있어요.</div></div>`; });
    const demo = DB.me.acct ? `<div class="demo-box"><span class="demo-cap">시연용이에요. 지금 ${esc(me.phone)} 계정의 앱이에요</span><button type="button" class="btn sm demo" onclick="App.asInviteeBack()">${ici("phone")}센터 화면으로 돌아가기</button></div>` : "";
    return shell("t", "소속 센터", `${demo}
      <div class="card flat" style="margin-bottom:14px"><div class="muted small"><b>${esc(me.name)}</b> · ${acctLine(me)}</div>
        ${foldNote("한 계정으로 여러 센터에서 일할 수 있나요?", "네. 한 계정으로 여러 센터의 회원·선생님·직원·사장님 역할을 동시에 가질 수 있어요. 소속이 끝나도 그 센터에서의 기록은 끊기지 않고 남아요.")}</div>
      ${invCards.length ? `<div class="sec-title">수락을 기다리는 초대 <span class="badge b-warn">${invCards.length}</span></div><div class="cards">${invCards.join("")}</div>` : ""}
      <div class="sec-title">소속 센터 · ${activeCards.length}곳</div>
      ${activeCards.length > 1 ? `<p class="muted small" style="margin:-4px 0 10px">소속이 2곳 이상이면 일정에 모든 센터 수업이 한 화면에 모여요. 줄마다 센터 이름이 붙고, <b>시간 겹침도 센터를 넘어 함께 확인</b>해요. 몸은 하나니까요.</p>` : ""}
      ${activeCards.length ? `<div class="cards">${activeCards.join("")}</div>` : `<div class="card"><p class="muted" style="margin:0">소속된 센터가 없어요. 센터의 초대를 수락하면 여기에 나타나요.</p></div>`}
      ${leftCards.length ? `<div class="sec-title">지난 소속</div><div class="cards">${leftCards.join("")}</div>` : ""}`, { back: true, backTo: DB.me.acct && !teacher(DB.me.teacher) ? null : "#/t/settings" });
  }

  // ══ v2.82 선생님 «설정» 탭 ══
  // 흩어져 있던 설정성 기능을 한 곳에: «일정 › 내 수업»(내 수업·그만한 수업·반복 수업)·의도한 겹침·«내 소속 센터»(홈 입구)
  // + 새로 «알림 설정»·«내 정보». 문법은 센터 «설정»(vCPolicy)과 같다 — 묶음 제목(sec-title) + 목록 줄(pol-row).
  // 옮긴 원래 자리엔 입구를 남기지 않는다(의도 = 중복 없애기). 옛 주소는 REDIRECTS 로 새 자리.
  let tClsInit = "all";
  const T_NOTIFY = [
    ["book", "예약·취소", "회원이 내 수업을 예약하거나 취소했을 때"],
    ["req", "회원 요청", "예약 요청·일정 변경 요청이 왔을 때"],
    ["assign", "담당 회원·수업", "맡은 회원이나 수업, 대강이 바뀌었을 때"],
    ["report", "수업 확인·이의", "회원이 수업을 확인했거나 이의를 냈을 때"],
    ["remind", "수업 전 알림", "내 수업 시작 30분 전에"],
    ["settle", "정산", "이번 달 정산이 확정됐을 때"],
    ["center", "센터 소식", "센터의 소속 초대·수업 개설 권한이 바뀌었을 때"],
  ];
  const tNotify = () => (DB.tNotify = DB.tNotify || Object.fromEntries(T_NOTIFY.map(([k]) => [k, true])));
  function vTSettings() {
    const t = teacher(DB.me.teacher) || {};
    const me = member(myAccount()) || {};
    const row = (go, title, sum, n, face) => `<div class="slot tapable pol-row" role="button" tabindex="0" onclick="location.hash='${go}'">
      ${face || ""}<span class="grow"><span class="t">${title}</span><div class="muted small mt4">${sum}</div></span>
      ${n ? `<i class="row-n" aria-label="받은 초대 ${n}건">${n}</i>` : ""}<span class="chev" aria-hidden="true">›</span></div>`;
    const list = DB.classes.filter((c) => c.teacherId === DB.me.teacher && myTeacherCenters().includes(classCenter(c)));
    const live = list.filter((c) => c.status !== "closed").length, closed = list.length - live;
    const auth = classAuth(t);
    const ign = ovPairs("t").length ? 0 : ovPairs("t", true).filter((p) => p.ignored).length;
    const nf = tNotify(); const nfOn = T_NOTIFY.filter(([k]) => nf[k]).length;
    const acc = myAccount();
    const ctrN = new Set(DB.affils.filter((a) => a.memberId === acc && isStaffRole(a.role) && a.status === "active").map((a) => a.centerId)).size;
    const inv = myCenterInvites().length;
    return shell("t", "설정", `
      <div class="sec-title" style="margin-top:4px">내 수업 관리</div>
      <div class="card flat">
        ${row("#/t/settings/classes", "내 수업", `진행 중인 수업 ${live}개${auth.ok ? "" : "<br>수업 만들기·관리 권한이 없어요"}`)}
        ${auth.ok ? row("#/t/settings/recur", "반복 수업", esc(recurSummary("t").text)) : ""}
        ${row("#/t/settings/classes/closed", "그만한 수업", closed ? `그만한 수업 ${closed}개` : "없어요")}
        ${ign ? row("#/t/settings/overlaps", "의도한 겹침", `확인하고 넘긴 시간 겹침 ${ign}건`) : ""}
      </div>
      <div class="sec-title">알림</div>
      <div class="card flat">${row("#/t/settings/notify", "알림 설정", `${nfOn === T_NOTIFY.length ? "모두 받기" : nfOn ? `${T_NOTIFY.length}가지 중 ${nfOn}가지 받기` : "모두 끔"}`)}</div>
      <div class="sec-title">내 정보</div>
      <div class="card flat">${row("#/t/settings/profile", "내 정보", `${esc(t.name || me.name || "-")}${t.subject ? ` · ${esc(t.subject)}` : ""}<br>사진·소개·경력 고치기`, 0, av("t", t.id, "m"))}</div>
      <div class="sec-title">소속 센터</div>
      <div class="card flat">${row("#/t/settings/centers", "소속 센터", `${ctrN}곳${inv ? ` · 수락을 기다리는 초대 ${inv}건` : ""}`, inv)}</div>`);
  }
  function vTSetClasses(cat) {
    tClsInit = cat;
    return shell("t", cat === "closed" ? "그만한 수업" : "내 수업", classListHtml("t"), { back: true, backTo: "#/t/settings" });
  }
  function vTSetRecur() {
    const auth = classAuth(teacher(DB.me.teacher));
    return shell("t", "반복 수업", (auth.ok ? recurPanelHtml("t", false, true)
      : `<div class="banner warn">${icb("lock")}<span><b>수업 만들기·관리 권한이 없어요.</b> 센터관리자에게 수업 개설 권한을 요청해야 해요.</span></div>`)
      + `<p class="muted small mt8">끄면 새 수업을 더 만들지 않아요. 이미 잡힌 예약은 그대로예요.</p>`, { back: true, backTo: "#/t/settings" });
  }
  function vTSetNotify() {
    const nf = tNotify();
    return shell("t", "알림 설정", `
      <div class="card flat">${T_NOTIFY.map(([k, tl, td]) => `<div class="toggle-row"><span class="grow"><div class="tl">${tl}</div><div class="td">${td}</div></span>
        <button class="sw${nf[k] ? " on" : ""}" onclick="App.tNotifyToggle('${k}')" aria-label="${tl} 알림" aria-pressed="${!!nf[k]}"></button></div>`).join("")}</div>
      <p class="muted small mt8">니짐내짐 앱 알림으로 와요. 휴대폰 설정에서 니짐내짐 알림을 꺼 두면 여기서 켜도 오지 않아요.</p>`, { back: true, backTo: "#/t/settings" });
  }
  // ── v2.13: 현장 일회용 QR ──
  // 토큰=완료 보고(rpId) 1건 전용·발급 후 5분 만료 표기·확인 성립 즉시 무효화(used). 회원 본인 계정만 확인 가능.
  const qrTokens = {};
  const QR_TTL_MS = 5 * MS_MIN;
  const qrExpired = (t) => !!t.at && Date.now() - t.at > QR_TTL_MS; // v2.58: 안내대로 발급 5분 뒤 만료
  // [SERVER] 의사 QR 시각화(스캔 불가). 실서비스는 서버가 서명한 불투명 토큰 + 실제 QR 라이브러리 — 서버 권위.
  // ═══════════════════════════════════════════════════════════════════════════════
  // [구역 22] QR 수강 확인
  //   🔴의사 QR — 실서비스는 서버 서명 토큰. 1회차 1건 · 5분 만료 · 회원 본인 계정만.
  // ═══════════════════════════════════════════════════════════════════════════════
  function qrSvg(token) {
    // 결정적 의사 QR — 토큰 문자열 해시로 데이터 셀 생성 (시험판 시각화용, 실서비스=실제 QR 라이브러리)
    const N = 21, cell = 8;
    let h = 5381;
    for (const ch of token) h = ((h * 33) ^ ch.charCodeAt(0)) >>> 0;
    const bit = (x, y) => { const v = (h ^ (x * 73856093) ^ (y * 19349663)) >>> 0; return ((v * 2654435761) >>> 0) % 100 < 46; };
    const inFinder = (x, y) => (x < 7 && y < 7) || (x >= N - 7 && y < 7) || (x < 7 && y >= N - 7);
    const rects = [];
    const finder = (fx, fy) => {
      rects.push(`<rect x="${fx * cell}" y="${fy * cell}" width="${7 * cell}" height="${7 * cell}" fill="#16161c"/>`);
      rects.push(`<rect x="${(fx + 1) * cell}" y="${(fy + 1) * cell}" width="${5 * cell}" height="${5 * cell}" fill="#fff"/>`);
      rects.push(`<rect x="${(fx + 2) * cell}" y="${(fy + 2) * cell}" width="${3 * cell}" height="${3 * cell}" fill="#16161c"/>`);
    };
    finder(0, 0); finder(N - 7, 0); finder(0, N - 7);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++)
      if (!inFinder(x, y) && bit(x, y)) rects.push(`<rect x="${x * cell}" y="${y * cell}" width="${cell}" height="${cell}" fill="#16161c"/>`);
    return `<svg class="qr-svg" viewBox="0 0 ${N * cell} ${N * cell}" role="img" aria-label="수강 확인 QR 코드">${rects.join("")}</svg>`;
  }
  // 회원 측 QR 랜딩 (#/m/qr/:token) — 시뮬레이션: 실서비스에선 회원 폰 카메라 스캔이 이 화면을 연다
  // [SERVER] QR 랜딩 4중 검증(만료·사용·보고 pending·본인). 프론트 검사는 표시용 — 서버 권위. qr_tokens 테이블 조회 + 세션 회원 대조.
  function vMQr(token) {
    const errCard = (em, title, desc, backTo) => shell("m", "QR 수강 확인", `
      <div class="card" style="text-align:center;padding:32px 16px">
        <div class="em state-em">${em}</div><b style="font-size:var(--fs-title,17px)">${title}</b>
        <p class="muted mt8">${desc}</p></div>
      <a class="btn ghost" href="${backTo || "#/m/home"}">돌아가기</a>`, { back: true });
    const t = qrTokens[token];
    if (!t || qrExpired(t)) return errCard(IC.clock, "유효하지 않은 QR이에요", "만료됐거나 잘못된 코드예요.<br>선생님 화면에서 QR을 새로 띄워 주세요.");
    if (t.used) return errCard(IC.lock, "이미 사용된 QR이에요", "QR은 일회용이라 확인이 끝나면 바로 만료돼요.<br>다시 쓸 수 없어요.");
    const r = DB.reports.find((x) => x.id === t.rpId);
    const b = r && r.bookingId ? DB.bookings.find((x) => x.id === r.bookingId) : null;
    if (!r || !b || r.status !== "pending" || b.status !== "confirm_wait")
      return errCard(IC.clip, "이미 처리된 수업이에요", "이 수업 건은 확인·처리가 끝났어요.<br>내 예약에서 상태를 확인해 주세요.", "#/m/book/mine");
    // 확인 권한=회원 본인 계정 귀속 — 타 회원·타 수업 유용 불가
    if (b.memberId !== DB.me.member)
      return errCard(IC.ban, "내 수업의 QR이 아니에요", `이 QR은 <b>${esc(r.member)}</b> 회원의 해당 수업 1건 전용이에요.<br>다른 회원·다른 수업에는 쓸 수 없어요.`);
    const s = slot(b.slotId); const c = cls(s.classId);
    return shell("m", "QR 수강 확인", `
      <div class="card"><div class="fp-row">${av("t", slotTeacher(s), "m")}<span class="grow"><b>${ttl(c.title)}</b>
        <div class="muted">${seg([`${dlabel(s.date)} ${t12(s.time)}`, `${slotTeacherName(s)} 선생님${subTag(s)}`])}</div></span></div>
        <div class="divider"></div>
        <p style="font-size:var(--fs-body,15px)">현장에서 QR로 확인 중이에요.<br><span class="muted small">확인하면 멤버십 1회가 차감되고 수업 기록이 남아요.</span></p></div>
      <div class="banner">${icb("lock")}<span>이 QR은 <b>이 수업 1건 전용</b>이에요 · 발급 후 <b>5분 만료</b> · 확인이 끝나면 바로 만료돼 다시 쓸 수 없어요. 확인은 <b>회원 본인 계정</b>에서만 할 수 있어요.</span></div>
      <button class="btn primary" onclick="App.qrConfirm('${token}')">받았어요 (수강 확인)</button>
      <button class="btn danger-ghost mt8" onclick="App.askDispute('${b.id}')">이의 있어요</button>`, { back: true });
  }

  // ── 액션 ──
  // ═══════════════════════════════════════════════════════════════════════════════
  // [구역 23] 액션(App) — 화면에서 부르는 모든 동작
  //   인라인 onclick 276곳이 window.App 을 부른다. 이식 시 이벤트 핸들러/서버 액션으로 대체.
  // ═══════════════════════════════════════════════════════════════════════════════
  // ═══════════════════════════════════════════════════════════════════════════════
  // [구역 v2.78] 내 레슨 달력 보기 — «보기 전용»
  //   데이터·상태 판정은 새로 만들지 않는다. 회원 = myBk()·myEnded()·mBkBadge / 선생님 = tSlots()·slotStateBadge·slotNeedsReport
  //   / 센터 = cbSlots()·slotStateBadge·seatCount. 표·칸 추가 0, 쓰기 0 — 날짜로 «거르고 그리기»만 한다.
  //   켜고끄기(calOn)는 «어느 화면 함수를 부를지»만 바꾼다. 끄면 v2.77 화면 함수가 한 글자도 안 바뀐 채 그대로 그려진다.
  //   [SERVER] 실서비스: 기본값 = 원격 설정(역할별 3개), 기기별 덮어쓰기는 내부 시험용. 데이터 쪽 분기 없음.
  // ═══════════════════════════════════════════════════════════════════════════════
  // 달력 안 날짜 계산은 «기기 시간대와 무관하게 한국 날짜»로 — dlabel·monthCells·mbWeekStart 는 기기 시간대의 요일을 읽어서
  // 해외 시간대 기기에선 하루 밀린다(v2.77 공용 함수, 옛 화면은 그대로 둠). 문자열 YYYY-MM-DD 를 UTC 정오로 읽어 요일을 구한다.
  const calDow = (d) => new Date(d + "T12:00:00Z").getUTCDay();
  const calLabel = (d) => { const y = Number(d.slice(0, 4)), m = Number(d.slice(5, 7)), dd = Number(d.slice(8, 10));
    return y === Number(DB.TODAY.slice(0, 4)) ? `${m}/${dd} (${DOW[calDow(d)]})` : `${y}. ${m}. ${dd} (${DOW[calDow(d)]})`; };
  const calWeekStart = (d) => addDays(d, -((calDow(d) + 6) % 7));
  function calCells(ym) {
    const [y, m] = ym.split("-").map(Number);
    const dim = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const cells = [...Array((calDow(`${ym}-01`) + 6) % 7).fill(null), ...Array.from({ length: dim }, (_, i) => `${ym}-${String(i + 1).padStart(2, "0")}`)];
    while (cells.length % 7) cells.push(null);
    return cells;
  }
  const CAL_ROLES = ["m", "t", "c"];
  const CAL_STORE = "nijim.lesson.calendar";
  const CAL_DEFAULT = Object.assign({ m: true, t: true, c: true }, (window.LESSON_UI_FLAGS || {}).calendar || {});
  // 우선순위: 주소 ?cal= (on|off|m0,t1,c1) > 이 기기 저장값(첫 화면 스위치) > flags.js 기본값
  function calFlags() {
    const f = { ...CAL_DEFAULT };
    try {
      const s = JSON.parse(localStorage.getItem(CAL_STORE) || "null");
      if (s) CAL_ROLES.forEach((r) => { if (typeof s[r] === "boolean") f[r] = s[r]; });
    } catch (e) { /* 저장소를 못 쓰는 브라우저 = 기본값 */ }
    const q = new URLSearchParams(location.search).get("cal");
    if (q === "on" || q === "off") CAL_ROLES.forEach((r) => { f[r] = q === "on"; });
    else if (q) q.split(",").forEach((x) => { const m = /^([mtc])([01])$/.exec(x.trim()); if (m) f[m[1]] = m[2] === "1"; });
    return f;
  }
  const calOn = (role) => !!calFlags()[role];
  const calQuery = () => new URLSearchParams(location.search).get("cal");
  function calFlagsCardHtml() {
    const f = calFlags(); const q = calQuery();
    return `<div class="card flat cal-flags mt16">
      <div class="cf-head"><b>새 달력 화면</b><span class="muted small">v2.79 · 끄면 v2.77 목록 화면 그대로</span></div>
      ${CAL_ROLES.map((r) => `<div class="toggle-row"><div><div class="tl">${ROLE_LABEL[r]} 달력</div>
        <div class="td">${r === "m" ? "예약 탭의 내 예약과 예약하기 월 달력" : r === "t" ? "일정 탭·수업 만들기 1단계 월 달력" : "수업 탭의 예약 현황 일·주·월 보기"}</div></div>
        <button type="button" class="sw${f[r] ? " on" : ""}" role="switch" aria-checked="${f[r]}" aria-label="${ROLE_LABEL[r]} 달력 화면" onclick="App.calFlag('${r}')"></button></div>`).join("")}
      ${q ? `<p class="muted small mt8">지금은 주소의 <b>?cal=${esc(q)}</b> 값이 먼저 적용돼요.</p>` : ""}
    </div>`;
  }
  const calDotsHtml = (ds) => ds.slice(0, 3).map((k) => `<i class="${k}"></i>`).join("") + (ds.length > 3 ? `<b class="lc-more">+${ds.length - 3}</b>` : "");
  // 월 달력 한 장 — 회원·선생님 공용. 칸·요일 머리·월 이동 시트는 센터 월 달력(monthCells·monthSheet)을 그대로 쓴다(월요일 시작)
  function calMonthHtml(o) {
    const ym = o.sel.slice(0, 7);
    const [y, m] = ym.split("-").map(Number);
    return `<div class="card mb-cal lc-cal">
      <div class="mb-head">
        <button class="mb-nav" onclick="App.${o.fn}Month(-1)" aria-label="이전 달">‹</button>
        <button class="mb-month" onclick="App.${o.fn}MonthSheet()">${y}년 ${m}월 <span class="car">▾</span></button>
        <button class="mb-nav" onclick="App.${o.fn}Month(1)" aria-label="다음 달">›</button>
      </div>
      <div class="cb-dow">${["월", "화", "수", "목", "금", "토", "일"].map((w) => `<span>${w}</span>`).join("")}</div>
      <div class="cb-grid lc-grid ${o.fn}-grid">${calCells(ym).map((d) => {
        if (!d) return `<span class="cb-day blank"></span>`;
        const dots = o.dots(d); const n = o.count ? o.count(d) : dots.length; // 점이 «종류»인 달력(예약하기·수업 만들기)은 건수를 따로 센다
        return `<button type="button" class="cb-day${d === o.sel ? " on" : ""}${d === DB.TODAY ? " today" : ""}${d < DB.TODAY ? " past" : ""}" onclick="App.${o.fn}Day('${d}')" aria-label="${calLabel(d)}${n ? ` · 수업 ${n}건` : ""}${d === DB.TODAY ? " · 오늘" : ""}">
          <span class="dn">${Number(d.slice(8))}</span><span class="mb-dots lc-dots">${calDotsHtml(dots)}</span></button>`;
      }).join("")}</div>
      <div class="mb-legend cb-legend">${o.legend}${o.sel.slice(0, 7) !== DB.TODAY.slice(0, 7) || o.sel !== DB.TODAY ? `<button type="button" class="lc-today" onclick="App.${o.fn}Day('${DB.TODAY}')">오늘로</button>` : ""}</div>
    </div>`;
  }
  const calDayTitle = (d, what) => `<div class="sec-title">${calLabel(d)} ${what}${d === DB.TODAY ? ' <span class="badge b-rose">오늘</span>' : ""}</div>`;
  const calEmpty = (msg, near, fn) => `<div class="card flat mb-empty"><div class="em">${IC.empty}</div><p class="muted mt8">${msg}</p>
    ${near ? `<button class="btn ghost mt12" onclick="App.${fn}Day('${near}')">수업 있는 가장 가까운 날 ${calLabel(near)}로 이동</button>` : ""}</div>`;

  // ── 회원: 예약 › 내 예약 맨 위 ──
  let mCalSel = null;
  const mCalOff = (b) => ["canceled", "class_closed"].includes(b.status); // 쉬기·수업 끝·취소 = 흐리게(배지 글자는 mBkBadge)
  function mCalHtml() {
    const sel = mCalSel || (mCalSel = DB.TODAY);
    const ended = new Set(myEnded().map((b) => b.id));
    const by = {};
    myBk().forEach((b) => { const s = slot(b.slotId); if (s) (by[s.date] = by[s.date] || []).push(b); });
    const badgeOf = (b) => mBkBadge(b, ended.has(b.id));
    const dotOf = (b) => (mCalOff(b) ? "off" : badgeOf(b).tier === "bad" ? "bad" : "mine");
    const list = (by[sel] || []).slice().sort((a, b) => slot(a.slotId).time.localeCompare(slot(b.slotId).time));
    const row = (b) => {
      const s = slot(b.slotId); const c = cls(s.classId) || { title: "(삭제된 수업)", duration: DEFAULT_DURATION_MIN };
      const bd = badgeOf(b); const off = mCalOff(b);
      return `<div class="slot tapable lc-row${off ? " off" : ""}" role="button" tabindex="0" onclick="location.hash='#/m/slot/${s.id}'">
        ${mSlotAv(s, "m")}
        <span class="grow"><span class="t"><span class="fp-time">${t12(s.time)}</span>${ttl(c.title)}${mSlotGone(s) ? "" : subTag(s)} ${recurBadge(s)}</span>
          <div class="muted small">${mSlotT(s, `${slotTeacherName(s)} 선생님`)} · ${c.duration || DEFAULT_DURATION_MIN}분</div>${subHtml(bd)}</span>
        <span class="badge ${bd.badge}">${bkBadge(b, ended.has(b.id)).label}</span><span class="chev" aria-hidden="true">›</span></div>`; // 색=회원 4종(mBkBadge), 글자=상태 그대로(bkBadge) — 달력에선 «결석·늦은 취소·쉬어요»를 글자로 가른다
    };
    const near = list.length ? null : nearestDate(Object.keys(by), sel);
    return `${calMonthHtml({ fn: "mc", sel, dots: (d) => (by[d] || []).map(dotOf),
        legend: `<span><i class="mine"></i>내 수업</span><span><i class="bad"></i>결석·늦은 취소</span><span><i class="off"></i>쉬어요·취소</span>` })}
      ${calDayTitle(sel, "내 수업")}
      ${list.length ? `<div class="card flat">${list.map(row).join("")}</div>` : calEmpty("이 날은 내 수업이 없어요.", near, "mc")}
      <div class="sec-title lc-all">전체 목록</div>`;
  }

  // ── 선생님: 일정 › 달력 ──
  function tCalBody() {
    const sel = (tSchedDay = takeLandDate() || tSchedDay || DB.TODAY);
    const all = tSlots({ withOff: true });
    const onDay = (d) => dayList(all, d);
    const dotOf = (s) => (s.status === "canceled" ? "off" : slotNeedsReport(s) ? "rp" : slotOverlaps(s).length ? "ov" : "av"); // 색은 v2.77 주간 띠와 같은 뜻(av=수업 있음)
    const list = onDay(sel);
    const row = (sl) => `<div class="slot tapable lc-row${sl.status === "canceled" ? " off" : ""}" role="button" tabindex="0" onclick="location.hash='#/t/slot/${sl.id}'">${avSlot(sl)}
        ${tSlotMain(sl, { count: true })}
        ${carryBadge(sl, sel)}${sl.status === "canceled" ? "" : overlapBadge(sl)}${slotNeedsReport(sl) ? `<span class="badge b-warn">보고 필요</span>` : slotStateBadge(sl)}<span class="chev" aria-hidden="true">›</span></div>`;
    const near = list.length ? null : nearestDate(all.map((s) => s.date), sel);
    return `${calMonthHtml({ fn: "tc", sel, dots: (d) => onDay(d).filter((s) => s.date === d).map(dotOf),
        legend: `<span><i class="av"></i>수업</span><span><i class="rp"></i>보고 필요</span><span><i class="ov"></i>시간 겹침</span><span><i class="off"></i>쉬어요·취소</span>` })}
      ${calDayTitle(sel, "일정")}
      ${list.length ? `<div class="card flat">${list.map(row).join("")}</div>` : calEmpty("이 날은 잡힌 수업이 없어요.", near, "tc")}
      ${sel >= DB.TODAY ? `<button class="btn ghost mt8" onclick="App.ccFromDay('${sel}')">${ici("plus")}이 날 수업 만들기</button>` : ""}`;
  }

  // ── 센터: 수업 › 예약 현황 [일 | 주 | 월] ──
  let ccView = null; // null = 주(기본)
  const CG_HOUR_PX = 64; // 1시간 높이의 최솟값 — 실제 높이는 cgFit()이 --cg-h 로 정한다
  const cgWeekPx = () => (cgWide() ? 52 : 30); // 주 보기에서 수업 없는 시간의 높이
  const CG_NOW_PX = 42; // 휴대폰에서 «지금»이 든 시간의 최소 높이 — 이보다 낮으면 위아래 시각이 둘 다 «지금» 표시에 가린다
  const cgY = (h) => `calc(var(--cg-h, ${CG_HOUR_PX}px) * ${h})`;
  const CG_TONES = 10; // 선생님별 옅은 바탕 10가지(v3.07, 앞 5가지는 그대로) — 사방 같은 얇은 테두리만(한쪽 색 띠 없음)
  // v3.07: 색 번호는 «이 센터에서 수업을 맡은 순서»로 한 번만 정한다 — 수업 없는 선생님이 번호를 차지하면 10명 안에서도 색이 겹친다. 한 번 정한 번호는 안 바뀐다.
  // [SERVER] 센터 소속 선생님 행에 tone_no 를 저장해 쓴다(`docs/01_changes.md` 9-4)
  const cgToneNo = {};
  function cgTone(tid) {
    const m = (cgToneNo[DB.center.id] = cgToneNo[DB.center.id] || new Map());
    if (!m.has(tid)) {
      const mine = new Set(DB.classes.filter((c) => classCenter(c) === DB.center.id).map((c) => c.teacherId));
      DB.teachers.forEach((t) => { if (mine.has(t.id) && !m.has(t.id)) m.set(t.id, m.size); });
      if (!m.has(tid)) m.set(tid, m.size);
    }
    return m.get(tid) % CG_TONES;
  }
  const cgMin = (t) => { const [h, mi] = String(t || "0:0").split(":").map(Number); return h * 60 + mi; };
  // 같은 칸 안에서 시간이 겹치는 수업은 나란히 — 겹치는 묶음마다 줄 수를 따로 센다
  function cgLanes(list) {
    const items = list.map((s) => { const st = cgMin(s.time); return { s, st, en: Math.min(MIN_PER_DAY, st + ((cls(s.classId) || {}).duration || DEFAULT_DURATION_MIN)) }; })
      .sort((a, b) => a.st - b.st || a.en - b.en);
    let group = [], gEnd = -1, g = 0;
    const flush = () => { const n = Math.max(1, ...group.map((x) => x.lane + 1)); group.forEach((x) => { x.n = n; x.g = g; }); group = []; g++; };
    items.forEach((x) => {
      if (group.length && x.st >= gEnd) flush();
      const used = new Set(group.filter((g) => g.en > x.st).map((g) => g.lane));
      let lane = 0; while (used.has(lane)) lane++;
      x.lane = lane; group.push(x); gEnd = Math.max(gEnd, x.en);
    });
    if (group.length) flush();
    return items;
  }
  // ══ v3.07 많으면 «검색해서 고르기» ══ 선생님·수업은 10까지, 센터는 3까지 버튼. 넘으면 한 칸 + 창(담당 선생님 고르기와 같은 창·같은 asgFilter).
  //   버튼이냐 칸이냐는 거르기 «전» 개수로 정한다(고를 때마다 모양이 뒤바뀌지 않게).
  // v3.11: 이 센터 수업의 담당이거나, 이 센터 회차를 실제로 맡은(대강·퇴사 전 지난 수업) 선생님만. 다른 센터에서만 수업하는 선생님은 빠진다
  const cbTeachers = () => {
    const mine = new Set(), here = new Set(cbClasses().map((c) => { mine.add(c.teacherId); return c.id; }));
    DB.slots.forEach((s) => { if (s.teacherId && here.has(s.classId)) mine.add(s.teacherId); });
    return DB.teachers.filter((t) => mine.has(t.id));
  };
  const cbClasses = () => DB.classes.filter((c) => c.status !== "closed" && classCenter(c) === DB.center.id);
  const fpkTeacher = (list, cur, set) => ({ title: "선생님 고르기", all: "선생님 전체", ph: "선생님 이름 찾기", none: "찾는 선생님이 없어요.", icon: "users", cur, set,
    label: (id) => `<i class="cg-dot tone${cgTone(id)}"></i>${av("t", id, "s")}<span class="fpk-n">${esc(tName(id))} 선생님</span>`,
    items: () => list().slice().sort((a, b) => a.name.localeCompare(b.name, "ko")).map((t) => ({ id: t.id, q: `${t.name} ${t.subject || ""}`, lead: `<i class="cg-dot tone${cgTone(t.id)}"></i>${av("t", t.id, "m")}`, nm: `${esc(t.name)} 선생님`, sub: esc(t.subject || "") })) });
  const FPK = {
    cbT: () => fpkTeacher(cbTeachers, cbUI.teacher === "all" ? "" : cbUI.teacher, (id) => { cbUI.teacher = id || "all"; }),
    csT: () => fpkTeacher(() => csTeachers((csUI.sel || DB.TODAY).slice(0, 7)), csUI.teacher === "all" ? "" : csUI.teacher, (id) => { csUI.teacher = id || "all"; }),
    cbC: () => ({ title: "수업 고르기", all: "수업 전체", ph: "수업명·선생님 이름 찾기", none: "찾는 수업이 없어요.", icon: "cal", cur: cbUI.cls === "all" ? "" : cbUI.cls, set: (id) => { cbUI.cls = id || "all"; },
      label: (id) => `<span class="fpk-n">${ttl(clsTitle(id))}</span>`,
      items: () => cbClasses().slice().sort((a, b) => a.title.localeCompare(b.title, "ko", { numeric: true })).map((c) => ({ id: c.id, q: `${c.title} ${tName(c.teacherId)}`, lead: av("t", c.teacherId, "m"), nm: ttl(c.title), sub: `${esc(tName(c.teacherId))} 선생님` })) }),
    tmC: () => { const { all, cur } = tMemView(); const n = (cid) => tMemN(cid ? all.filter((x) => passCenter(x.p) === cid) : all);
      return { title: "센터 고르기", all: "센터 전체", ph: "센터 이름 찾기", none: "찾는 센터가 없어요.", icon: "home", cur: cur.ctr || "", set: (id) => { tMemCtr = id || null; }, n: (id) => `${n(id)}명`,
        label: (id) => `<span class="fpk-n">${esc(centerNameOf(id))}</span>`,
        items: () => cur.ids.map((id) => ({ id, k: n(id), q: centerNameOf(id), lead: "", nm: esc(centerNameOf(id)), side: `${n(id)}명` })).sort((a, b) => b.k - a.k) }; }, // 회원 많은 순, 0명은 맨 아래
  };
  function fpkBoxHtml(kind) {
    const f = FPK[kind](), on = !!f.cur;
    return `<span class="fpk${on ? " on" : ""}"><button type="button" class="fpk-b" id="fpk-${kind}" aria-haspopup="dialog" onclick="App.fpkOpen('${kind}')">${on ? f.label(f.cur) : `<span class="fpk-n">${f.all}</span>`}${f.n ? `<span class="fpk-c">${f.n(f.cur)}</span>` : ""}<span class="cb-fcar" aria-hidden="true">${svgIc(`<path d="m6.5 9.5 5.5 5.5 5.5-5.5"/>`)}</span></button>${
      on ? `<button type="button" class="mh-q-x" aria-label="${f.all}로 되돌리기" onclick="App.fpkPick('','${kind}')">×</button>` : ""}</span>`;
  }
  function fpkSheetHtml(kind) {
    const f = FPK[kind]();
    const row = (x) => `<button type="button" class="mh-row asg-row fpk-r${x.id === f.cur ? " on" : ""}" data-t="${x.id}" data-q="${esc((x.q || "").toLowerCase())}" role="radio" aria-checked="${x.id === f.cur}" onclick="App.fpkPick('${x.id}','${kind}')">
      ${x.lead}<span class="mh-r-main"><span class="mh-r-nm">${x.nm}</span>${x.sub ? `<span class="mh-r-sub">${x.sub}</span>` : ""}</span>${x.side ? `<span class="fpk-c">${x.side}</span>` : ""}<span class="mh-r-side"><span class="asg-ck" aria-hidden="true"></span></span></button>`;
    return `<div class="mh-sheet asg-sheet fpk-sheet"><h3>${f.title}</h3>
      <div class="mh-q-wrap"><label class="mh-q"><span class="mh-q-ic">${IC.search}</span><input class="mh-q-in" id="asg-q" type="search" inputmode="search" autocomplete="off" placeholder="${f.ph}" oninput="App.asgFilter(this.value)" aria-label="${f.ph}"></label></div>
      <div role="radiogroup" aria-label="${f.title}">${row({ id: "", q: "", lead: avIcon(f.icon, "m"), nm: f.all, side: f.n && f.n("") })}
      <div class="mh-rows" data-g="same">${f.items().map(row).join("")}</div></div>
      <p class="muted small mh-none" id="asg-none" hidden>${f.none}</p>
      <div class="btn-row mt12"><button type="button" class="btn ghost" onclick="App.closeModal()">닫기</button></div></div>`;
  }
  // v3.02: 일·주·월이 같은 칸을 쓴다. 휴대폰에선 «전체 선생님 · 전체 수업» 한 줄로 접어 두고(달력이 먼저 보이게), PC 는 늘 펼친 그대로.
  function cbFiltersHtml(teachers, dot) {
    const fchip = (label, on, fn, tone) => `<button type="button" class="cb-chip${on ? " on" : ""}" onclick="${fn}">${tone != null ? `<i class="cg-dot tone${tone}"></i>` : ""}${label}</button>`;
    const tOn = cbUI.teacher !== "all", cOn = cbUI.cls !== "all", classes = cbClasses();
    const tBox = teachers.length > PICK_MAX, cBox = classes.length > PICK_MAX;
    const tRow = tBox ? fpkBoxHtml("cbT") : `<div class="cb-frow"><span class="cb-flabel">선생님</span>${fchip("전체", !tOn, "App.cbTeacher('all')")}${teachers.map((t) => fchip(`${av("t", t.id, "s")}<span>${esc(t.name)}</span>`, cbUI.teacher === t.id, `App.cbTeacher('${t.id}')`, dot ? cgTone(t.id) : null).replace('class="cb-chip', `aria-label="${esc(t.name)} 선생님" class="fp-chip cb-chip`)).join("")}</div>`;
    const cRow = cBox ? fpkBoxHtml("cbC") : `<div class="cb-frow"><span class="cb-flabel">수업</span>${fchip("전체", !cOn, "App.cbClass('all')")}${classes.map((c) => fchip(ttl(c.title), cbUI.cls === c.id, `App.cbClass('${c.id}')`)).join("")}</div>`;
    const box = (h) => `<div class="cb-frow fpk-row">${h}</div>`;
    return `<div class="cb-filters${cbUI.open ? " open" : ""}">
      <button type="button" class="cb-fsum${tOn || cOn ? " on" : ""}" aria-expanded="${!!cbUI.open}" onclick="App.cbFold(this)"><span class="grow">${tOn ? `${esc(tName(cbUI.teacher))} 선생님` : "전체 선생님"} · ${cOn ? ttl(clsTitle(cbUI.cls)) : "전체 수업"}</span><span class="cb-fcar" aria-hidden="true">${svgIc(`<path d="m6.5 9.5 5.5 5.5 5.5-5.5"/>`)}</span></button>
      ${tBox && cBox ? box(tRow + cRow) : `${tBox ? box(tRow) : tRow}
      ${cBox ? box(cRow) : cRow}`}
    </div>`;
  }
  const cgFiltersHtml = () => cbFiltersHtml(cbTeachers(), true);
  function cgViewSegHtml(view) {
    const b = (k, l) => `<button type="button" role="tab" aria-selected="${view === k}" class="${view === k ? "on" : ""}" onclick="App.ccView('${k}')">${l}</button>`;
    return `<div class="seg cg-views" role="tablist" aria-label="보기">${b("day", "일")}${b("week", "주")}${b("month", "월")}</div>`;
  }
  function cGridBody() {
    const view = ccView || "week";
    const sel = (cbUI.sel = takeLandDate() || cbUI.sel || DB.TODAY);
    const days = view === "day" ? [sel] : Array.from({ length: 7 }, (_, i) => addDays(calWeekStart(sel), i));
    const inView = cbSlots({ withOff: true }).filter((s) => days.includes(s.date));
    // 일 보기 = 선생님별 칸, 주 보기 = 요일별 칸
    const cols = view === "day"
      ? [...new Set(inView.map(slotTeacher))].map((tid) => ({ key: tid, head: `<i class="cg-dot tone${cgTone(tid)}"></i>${av("t", tid, "s")}<span class="cg-tn" title="${esc(tName(tid))} 선생님"><span class="cg-tnm">${esc(tName(tid))}</span><span class="hon">선생님</span></span>`, list: inView.filter((s) => slotTeacher(s) === tid) }))
      : days.map((d) => {
          return { key: d, d, head: `<span class="cg-dw">${DOW[calDow(d)]}</span><span class="cg-dn">${Number(d.slice(8))}</span>${isHoli(d) ? `<span class="cg-holi">${esc(holiName(d))}</span>` : ""}`, list: inView.filter((s) => s.date === d) }; });
    let h0 = 7, h1 = 21;
    inView.forEach((s) => { const st = cgMin(s.time); h0 = Math.min(h0, Math.floor(st / 60)); h1 = Math.max(h1, Math.ceil(Math.min(MIN_PER_DAY, st + ((cls(s.classId) || {}).duration || DEFAULT_DURATION_MIN)) / 60)); });
    // v2.95 PC · v2.96 휴대폰: 주 보기는 요일 7칸 폭이 늘 같다 — 겹친 수업은 칸을 넓히지 않고 위아래로 쌓는다(cgFitWeek 이 자리를 잡는다).
    const wk = view === "week";
    // 일 보기: 겹친 수업이 있는 선생님 칸은 그만큼 넓게 — 나란히 놓인 두 수업도 글자가 잘리지 않는다
    const lanes = cols.map((c) => Math.max(1, ...cgLanes(c.list).map((x) => x.n)));
    const colMin = (n) => `max(var(--tcol), var(--lane) * ${n})`; // v3.07: 이름과 호칭이 한 줄에 들어가는 폭 밑으로는 좁아지지 않는다
    const hours = Array.from({ length: h1 - h0 }, (_, i) => h0 + i);
    const blk = (x) => {
      const s = x.s; const c = cls(s.classId) || { title: "(삭제된 수업)", capacity: 0 };
      const off = s.status === "canceled"; const ended = !off && (s.status === "done" || isOver(s));
      const len = (x.en - x.st) / 60; const h = Math.max(22, len * CG_HOUR_PX - 2);
      const n = seatCount(s.id);
      const rp = slotNeedsReport(s);
      if (wk) return `<button type="button" class="cg-blk tone${cgTone(slotTeacher(s))}${off ? " off" : ""}${ended ? " past" : ""}${rp ? " rp" : ""}" data-st="${x.st}" data-en="${x.en}" data-g="${x.g}"
        onclick="location.hash='#/c/slot/${s.id}'" aria-label="${esc(calLabel(s.date))} ${t12(s.time)} ${ttl(c.title)} ${esc(tName(slotTeacher(s)))} 선생님${off ? " 쉬어요·취소" : rp ? " 보고 기다림" : ended ? " 끝남" : ""}">
        <span class="cg-tm">${t12(s.time)}${s.recurId ? `<i class="cg-rc">🔁</i>` : ""}</span><span class="cg-t">${ttl(c.title)}</span>
        <span class="cg-s">${isSub(s) ? `<span class="badge b-rose">대강</span> ` : ""}<span>${esc(tName(slotTeacher(s)))}</span> ${off ? slotStateBadge(s) : `<span>${n}/${c.capacity}명</span>`}</span></button>`;
      return `<button type="button" class="cg-blk tone${cgTone(slotTeacher(s))}${off ? " off" : ""}${ended ? " past" : ""}${slotNeedsReport(s) ? " rp" : ""}${h < 44 ? " short" : ""}"
        data-len="${len}" style="top:${cgY((x.st - h0 * 60) / 60)};height:calc(${cgY(len)} - 2px);left:calc(${(x.lane / x.n) * 100}% + 1.5px);width:calc(${100 / x.n}% - 3px)"
        onclick="location.hash='#/c/slot/${s.id}'" aria-label="${esc(calLabel(s.date))} ${t12(s.time)} ${ttl(c.title)} ${esc(tName(slotTeacher(s)))} 선생님">
        <span class="cg-tm">${t12(s.time)}${off || ended || slotNeedsReport(s) ? ` ${slotStateBadge(s)}` : ""}</span><span class="cg-t">${ttl(c.title)}</span>
        <span class="cg-s">${isSub(s) ? `<span class="badge b-rose">대강</span> ` : ""}${off ? "" : `${n}/${c.capacity}명`}${s.recurId ? " 🔁" : ""}</span></button>`;
    };
    const step = view === "day" ? 1 : 7;
    const rangeLabel = view === "day" ? calLabel(sel) : `${calLabel(days[0])} – ${calLabel(days[6])}`;
    const nowMin = cgMin(kstTimeOf(NOW));
    const nowOn = days.includes(DB.TODAY) && nowMin >= h0 * 60 && nowMin <= h1 * 60;
    return `
      ${cgFiltersHtml()}
      <div class="card cg-card">
        <div class="cg-head">
          <button class="mb-nav" onclick="App.cgMove(-${step})" aria-label="이전">‹</button>
          <b class="cg-range">${rangeLabel}</b>
          <button class="mb-nav" onclick="App.cgMove(${step})" aria-label="다음">›</button>
          ${days.includes(DB.TODAY) ? "" : `<button type="button" class="lc-today" onclick="App.cbDay('${DB.TODAY}')">오늘로</button>`}
          <span class="cg-sum muted small">수업 ${inView.filter((s) => s.status !== "canceled").length}건${inView.some((s) => s.status === "canceled") ? ` · 쉬어요·취소 ${inView.filter((s) => s.status === "canceled").length}건` : ""}</span>
        </div>
        ${cols.length ? `<div class="cg-scroll"><div class="cg-wrap" style="${wk ? `--lanes:7;--cg-cols:repeat(7, minmax(var(--lane), 1fr))` : `min-width:calc(var(--hcol) + ${lanes.map(colMin).join(" + ")});--cg-cols:${lanes.map((n) => `minmax(${colMin(n)}, ${n}fr)`).join(" ")}`}">
          <div class="cg-colhead"><span></span>${cols.map((c) => `<button type="button" class="cg-ch${c.d === DB.TODAY ? " today" : ""}${c.d && c.d === sel && view === "week" ? " on" : ""}" ${c.d ? `onclick="App.cgDay('${c.d}')" aria-label="${calLabel(c.d)} 일 보기"` : "disabled"}>${c.head}</button>`).join("")}</div>
          <div class="cg-body${wk ? " wk" : ""}" data-h0="${h0}" data-h1="${h1}" style="height:${cgY(h1 - h0)}">
            <div class="cg-hours">${hours.map((h) => `<span data-min="${h * 60}" style="top:${cgY(h - h0)}">${t12(`${String(h).padStart(2, "0")}:00`).replace(":00", "시")}</span>`).join("")}${nowOn ? `<b class="cg-nowt" data-min="${nowMin}" style="top:${cgY((nowMin - h0 * 60) / 60)}">${kstTimeOf(NOW).replace(/^0/, "")}</b>` : ""}</div>
            ${nowOn ? `<i class="cg-nowl" data-min="${nowMin}" style="top:${cgY((nowMin - h0 * 60) / 60)}"></i>` : ""}
            ${cols.map((c) => `<div class="cg-col${c.d === DB.TODAY ? " today" : ""}">${hours.map((h) => `<i class="cg-line" data-min="${h * 60}" style="top:${cgY(h - h0)}"></i>`).join("")}
              ${nowOn && (c.d === DB.TODAY || view === "day") ? `<i class="cg-now" data-min="${nowMin}" style="top:${cgY((nowMin - h0 * 60) / 60)}"></i>` : ""}
              ${cgColHtml(c, blk, wk)}</div>`).join("")}
          </div></div></div>`
        : calEmpty(view === "day" ? "이 날은 수업이 없어요." : "이 주에는 수업이 없어요.", nearestDate(cbSlots().map((s) => s.date), sel), "cb")}
        <div class="mb-legend cb-legend"><span>칸을 누르면 수업 상세</span>${view === "week" ? "<span>· 요일을 누르면 그날 선생님별 보기</span>" + (wk ? "<span>· 겹친 수업은 위아래로 놓여요</span>" : "") : "<span>· 선생님별로 나눠 보여요</span>"}${wk ? `<span class="cg-off-lg"><i class="lg-past"></i>끝남</span><span class="cg-off-lg"><i class="lg-rp"></i>보고 기다림</span>` : ""}<span class="cg-off-lg"><i class="off"></i>쉬어요·취소</span></div>
      </div>`;
  }
  // 주 보기에서 한 시간대에 3개 이상 겹치면 칸이 좁아 글자가 안 읽힌다 — 첫 줄만 그리고 나머지는 «+N» (누르면 그날 선생님별 보기)
  function cgColHtml(c, blk, wk) {
    const items = cgLanes(c.list);
    if (!wk) return items.map(blk).join("");
    const groups = {};
    items.forEach((x) => (groups[x.g] = groups[x.g] || []).push(x));
    return Object.values(groups).map((gr) => {
      if (gr[0].n <= 2) return gr.map(blk).join("");
      const first = gr.filter((x) => x.lane === 0).map((x) => blk(Object.assign({}, x, { n: 2 }))).join("");
      const rest = gr.filter((x) => x.lane > 0);
      const st = Math.min(...rest.map((x) => x.st));
      return `${first}<button type="button" class="cg-more" data-st="${st}" data-en="${Math.max(...rest.map((x) => x.en))}" data-g="${gr[0].g}" onclick="App.cgDay('${c.d}')" aria-label="${calLabel(c.d)} 겹친 수업 ${rest.length}건 더. 그날 선생님별로 보기">+${rest.length} 더 보기</button>`;
    }).join("");
  }
  // v2.91: 시간표 칸 안 글자가 16px이 되면서 «1시간 = 64px» 고정으론 글자가 칸 밖으로 잘린다 —
  // 그린 뒤 가장 빽빽한 칸이 다 들어가는 «1시간 높이»를 재서 표 전체에 똑같이 쓴다(시각 비례는 그대로).
  const cgWide = () => window.innerWidth >= 768;
  // 주 보기: 시간마다 높이를 따로 정한다 — 수업 글자가 다 들어갈 만큼만 키우고, 빈 시간은 최솟값 그대로 둬 화면이 길어지지 않게 한다.
  // 시작·끝 시각은 시간 줄과 맞고, 겹친 수업만 앞 수업 바로 아래로 이어 놓는다.
  function cgFitWeek(body) {
    const h0 = Number(body.dataset.h0), n = Number(body.dataset.h1) - h0;
    const H = Array(n).fill(cgWeekPx());
    const now = body.querySelector(".cg-nowt"), nowI = now ? Math.floor(Number(now.dataset.min) / 60) - h0 : -1;
    if (nowI >= 0 && nowI < n) H[nowI] = Math.max(H[nowI], CG_NOW_PX);
    const share = (st, en) => H.map((_, i) => Math.max(0, Math.min(en, (h0 + i + 1) * 60) - Math.max(st, (h0 + i) * 60)) / 60);
    const Y = (min) => H.reduce((a, px, i) => a + px * Math.min(1, Math.max(0, min / 60 - h0 - i)), 0);
    const groups = [];
    body.querySelectorAll(".cg-col").forEach((col) => {
      const g = {};
      col.querySelectorAll("[data-st]").forEach((el) => {
        el.style.height = "auto";
        (g[el.dataset.g] = g[el.dataset.g] || []).push({ el, st: Number(el.dataset.st), en: Number(el.dataset.en), need: el.offsetHeight + 2 });
      });
      groups.push(...Object.values(g).map((list) => list.sort((a, b) => a.st - b.st)));
    });
    const wants = groups.flatMap((list) => {
      const en = Math.max(...list.map((x) => x.en));
      return list.map((x, i) => ({ f: share(x.st, en), need: list.slice(i).reduce((a, y) => a + y.need, 0) }));
    });
    // 한 시간 안에 드는 수업부터 맞춘다 — 걸친 시간이 많은 쪽은 이미 늘어난 높이를 나눠 쓴다
    const span = (w) => w.f.filter(Boolean).length;
    wants.sort((a, b) => span(a) - span(b)).forEach(({ f, need }) => {
      const lack = need - f.reduce((a, v, i) => a + v * H[i], 0);
      const sq = f.reduce((a, v) => a + v * v, 0);
      if (lack > 0 && sq) f.forEach((v, i) => { H[i] += (lack * v) / sq; });
    });
    H.forEach((px, i) => { H[i] = Math.ceil(px); });
    body.style.height = `${Y((h0 + n) * 60)}px`;
    body.querySelectorAll("[data-min]").forEach((el) => { el.style.top = `${Y(Number(el.dataset.min))}px`; });
    groups.forEach((list) => {
      let free = -1;
      list.forEach((x) => { x.y = Math.max(Y(x.st), free); free = x.y + x.need; });
      list.forEach((x, i) => {
        const room = i + 1 < list.length ? list[i + 1].y - x.y : Infinity;
        x.el.style.top = `${x.y}px`;
        x.el.style.height = `${Math.min(Math.max(x.need, Y(x.en) - x.y), room) - 2}px`;
      });
    });
  }
  // 지금 시각 표시와 닿는 시간 이름은 잠시 감춘다
  function cgNowLabel(body) {
    const t = body.querySelector(".cg-nowt");
    if (!t) return;
    const a = t.getBoundingClientRect();
    body.querySelectorAll(".cg-hours span").forEach((el) => { const b = el.getBoundingClientRect(); el.style.visibility = b.top < a.bottom && b.bottom > a.top ? "hidden" : ""; });
  }
  function cgFit() {
    const body = $app.querySelector(".cg-body");
    if (!body) return;
    if (body.classList.contains("wk")) { cgFitWeek(body); cgNowLabel(body); return; }
    const bs = [...body.querySelectorAll(".cg-blk")];
    bs.forEach((b) => { b.dataset.h = b.style.height; b.style.height = "auto"; });
    const px = Math.max(CG_HOUR_PX, ...bs.map((b) => (b.offsetHeight + 2) / Number(b.dataset.len)));
    bs.forEach((b) => { b.style.height = b.dataset.h; });
    body.style.setProperty("--cg-h", `${Math.ceil(px)}px`);
    cgNowLabel(body);
  }
  // v2.95 센터: 갈래 칩이 한두 개만 아랫줄로 떨어지면 → 칩 안쪽 여백을 줄이고, 그래도 넘치면(건수가 큰 센터) 이름 아래에 건수를 둔다
  // v2.96 선생님 요청 화면: 칩 세 개가 넘치면 여백만 줄이고, 다 들어오면 «옆으로 더 있다»는 오른쪽 흐림을 뺀다
  function fltFit() {
    $app.querySelectorAll("#ts-seg ~ .flt .flt-cats").forEach((box) => {
      box.classList.remove("tight", "fits");
      if (box.scrollWidth > box.clientWidth) box.classList.add("tight");
      box.classList.toggle("fits", box.scrollWidth <= box.clientWidth);
    });
    if (!$app.classList.contains("role-c")) return;
    $app.querySelectorAll(".flt-cats").forEach((box) => {
      box.classList.remove("tight", "stack");
      const k = [...box.children];
      const wraps = () => k.some((el) => el.offsetTop !== k[0].offsetTop);
      if (k.length > 4 || !wraps()) return;
      box.classList.add("tight");
      if (wraps()) box.classList.add("stack");
    });
  }
  function cCalTab() {
    const view = ccView || "week";
    return `<div class="cg-top">${cgViewSegHtml(view)}</div>${view === "month" ? cBookingsBody() : cGridBody()}`;
  }

  const CAL_APP = {
    calFlag(r) {
      const f = calFlags(); let s = {};
      try { s = JSON.parse(localStorage.getItem(CAL_STORE) || "{}") || {}; } catch (e) { s = {}; }
      s[r] = !f[r];
      try { localStorage.setItem(CAL_STORE, JSON.stringify(s)); } catch (e) { toast("이 브라우저는 설정을 저장할 수 없어요. 주소에 ?cal= 를 붙여 주세요."); }
      render();
    },
    mcDay(d) { mCalSel = d; render(); },
    mcMonth(delta) { mCalSel = monthSel(mCalSel || DB.TODAY, delta); render(); },
    mcMonthSheet() { monthSheet((mCalSel || DB.TODAY).slice(0, 7), "mcGoto", { months: myBk().map((b) => (slot(b.slotId) || {}).date).filter(Boolean).map((d) => d.slice(0, 7)) }); },
    mcGoto(d) { mCalSel = d; closeModal(); render(); },
    tcDay(d) { tSchedDay = d; render(); },
    tcMonth(delta) { tSchedDay = monthSel(tSchedDay || DB.TODAY, delta); render(); },
    tcMonthSheet() { monthSheet((tSchedDay || DB.TODAY).slice(0, 7), "tcGoto"); },
    tcGoto(d) { tSchedDay = d; closeModal(); render(); },
    ccView(v) { ccView = v; render(); },
    cgMove(n) { cbUI.sel = addDays(cbUI.sel || DB.TODAY, n); render(); },
    cgDay(d) { cbUI.sel = d; ccView = "day"; render(); },
  };

  const App = {
    closeModal,
    selTog(b, open) { const w = b.closest(".sel"), l = w.querySelector(".sel-l"), on = open == null ? l.hidden : open;
      document.querySelectorAll(".sel.open").forEach((x) => { if (x !== w) App.selTog(x.querySelector(".sel-b"), false); });
      w.classList.toggle("open", on); l.hidden = !on; b.setAttribute("aria-expanded", on);
      if (on) { App.selMove(b, [...l.children].findIndex((x) => x.getAttribute("aria-selected") === "true")); l.scrollIntoView({ block: "nearest" }); } else b.removeAttribute("aria-activedescendant"); },
    selMove(b, i) { const l = b.closest(".sel").querySelector(".sel-l"), os = [...l.children], e = os[Math.max(0, Math.min(os.length - 1, i))]; if (!e) return;
      os.forEach((x) => x.classList.toggle("at", x === e)); b.setAttribute("aria-activedescendant", e.id);
      if (e.offsetTop < l.scrollTop) l.scrollTop = e.offsetTop; else if (e.offsetTop + e.offsetHeight > l.scrollTop + l.clientHeight) l.scrollTop = e.offsetTop + e.offsetHeight - l.clientHeight; },
    selBlur(b) { if (b.isConnected && b.closest(".sel.open")) App.selTog(b, false); },
    selKey(e, b) { const l = b.closest(".sel").querySelector(".sel-l"), os = [...l.children], open = !l.hidden, at = os.findIndex((x) => x.classList.contains("at")), k = e.key, stop = () => { e.preventDefault(); e.stopPropagation(); };
      if (e.ctrlKey || e.metaKey || e.altKey && !/^Arrow/.test(k)) return;
      if (k === "Escape") { if (open) { stop(); App.selTog(b, false); } return; }
      if (k === "Tab") { if (open && os[at]) App.selPick(os[at], true); return; }
      if (k === "Enter" || (k === " " && !(selType.q && Date.now() - selType.at < 600))) { stop(); if (open && os[at]) App.selPick(os[at]); else App.selTog(b, true); return; }
      const mv = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: os.length - 1, PageDown: at + 6, PageUp: at - 6 }[k];
      if (mv != null) { stop(); if (!open) App.selTog(b, true); else App.selMove(b, mv); return; }
      if (k.length !== 1) return;
      stop(); selType = { q: (Date.now() - selType.at < 600 ? selType.q : "") + k.toLowerCase(), at: Date.now() };
      const hit = os.findIndex((x) => x.innerText.trim().toLowerCase().startsWith(selType.q)); if (hit < 0) return;
      if (!open) App.selTog(b, true); App.selMove(b, hit); },
    selPick(o, tab) { const w = o.closest(".sel"), b = w.querySelector(".sel-b"), i = w.querySelector("input"), was = i.value, v = o.dataset.v;
      App.selTog(b, false); if (!tab) b.focus({ preventScroll: true }); if (v === was) return;
      i.value = v; b.firstElementChild.innerHTML = o.firstElementChild.innerHTML; if (i.dataset.lb) b.setAttribute("aria-label", `${i.dataset.lb}, ${o.innerText.trim()}`);
      o.parentElement.querySelectorAll(".sel-o").forEach((x) => x.setAttribute("aria-selected", x === o));
      const m = /^(\w+)\((.*)\)$/.exec(i.dataset.fn || ""); if (!m) return;
      App[m[1]](...m[2].split(",").map((x) => x.trim().replace(/^'(.*)'$/, "$1").replace("{v}", v)));
      const nb = !tab && document.getElementById(b.id); if (nb && nb !== b) nb.focus({ preventScroll: true }); }, // 화면을 다시 그려도 보던 칸에 머문다
    hmPhFail(img) { hmPhBad.add(img.getAttribute("src")); render(); },
    // v2.66: 빈 상태 버튼은 «어디로 가면 되는지»까지 데려간다 — 같은 화면 안이면 그 입력으로 스크롤·포커스.
    focusEl(sel) {
      const el = document.querySelector(sel);
      if (!el) return;
      el.scrollIntoView({ behavior: REDUCE.matches ? "auto" : "smooth", block: "center" });
      const f = el.matches("input, textarea, select") ? el : el.querySelector("input, textarea, select");
      if (f) setTimeout(() => f.focus({ preventScroll: true }), REDUCE.matches ? 0 : 260);
    },
    // v2.66: 정산 «이의 심사 중(보류)»가 안내만 있고 다음 행동이 없던 막다른 길 — 절차와 갈 곳을 준다.
    heldHelp() {
      modal(`<h3>이의 확인 중인 수업은 어떻게 되나요?</h3>
        <p>회원이 수업에 이의를 내면, 센터가 판단할 때까지 그 수업은 정산 집계·전송에서 빠져요.</p>
        <div class="card flat"><div class="pd-row"><span class="grow"><b>1. 센터가 이의를 검토해요</b><div class="muted small">수강 확인에서 받아들일지 말지 정해요.</div></span></div>
          <div class="pd-row"><span class="grow"><b>2. 받아들여지지 않으면 그대로 정산에 들어와요</b><div class="muted small">이의 확인이 끝나고 이번 달 금액에 다시 합산돼요.</div></span></div>
          <div class="pd-row"><span class="grow"><b>3. 받아들여지면 회원 횟수가 복원돼요</b><div class="muted small">그 수업은 정산에서 빠지고, 기록은 남아요.</div></span></div></div>
        <p class="muted small mt8">수업을 실제로 진행했다는 근거(출석·보고 메모)가 있으면 센터에 알려 주세요. 판단 근거가 돼요.</p>
        <div class="btn-row"><button class="btn ghost" onclick="App.closeModal()">닫기</button>
          <button class="btn primary" onclick="App.closeModal();location.hash='#/t/report'">보고 현황에서 확인하기</button></div>`);
    },
    // v2.4: 검색 picker — 검색·필터·점진 로딩은 picker 서브트리만 갱신 (입력 포커스 유지, 전체 재렌더 금지)
    pkQuery(id, v) { const st = pickers[id]; if (!st) return; st.query = v; st.shown = PK_PAGE; pkRefresh(id); },
    pkProd(id, v) { const st = pickers[id]; if (!st) return; st.prod = v; st.prodOpen = false; st.shown = PK_PAGE; pkRefresh(id); pkToolsRefresh(id); },
    pkProdOpen(id) { const st = pickers[id]; if (!st) return; st.prodOpen = !st.prodOpen; pkToolsRefresh(id); },
    pkFind(id, on) { const st = pickers[id]; if (!st) return; st.find = !!on; if (!on) { st.query = ""; st.prod = ""; } st.shown = PK_PAGE; pkRefresh(id); pkToolsRefresh(id);
      const fb = document.getElementById(id + "-find"); if (fb) fb.innerHTML = pkFindBtnHtml(id, st);
      if (on) setTimeout(() => { const e = document.getElementById(id + "-q"); if (e) e.focus(); }, 30); },
    // v2.76: 수업 수정의 지정 회원은 «지정 N명 · 바꾸기 ›» 한 줄 — 누르면 피커가 펼쳐진다(같은 화면, 입력값 유지)
    pkOpen(id) { const st = pickers[id]; if (!st) return; st.open = !st.open; const w = document.getElementById(id + "-wrap"); if (w) w.style.display = st.open ? "" : "none";
      const sum = document.getElementById(id + "-sum"); if (sum) sum.innerHTML = pkSumHtml(id, st); },
    pkMore(id) { const st = pickers[id]; if (!st) return; st.shown += PK_PAGE; pkRefresh(id); },
    pkShowAll(id, v) { const st = pickers[id]; if (!st) return; st.showAll = !!v; st.shown = PK_PAGE; pkRefresh(id); },
    pkBlocked(el) { // v2.83: 담당 때문에 막힌 행은 그 이유를 말한다
      const g = el && el.dataset ? el.dataset.gate : "";
      if (el && el.dataset && el.dataset.taken) { toast(el.dataset.taken === "이미 대기 중" ? "이 수업에 이미 대기 중인 회원이에요. 자리가 나면 순서대로 예약돼요." : "이 수업을 이미 예약한 회원이에요."); return; }
      toast(g ? `1:1 레슨은 담당 선생님만 잡을 수 있어요. ${g}.` : "이 회원은 이 수업에 쓸 수 있는 멤버십이 없어서 고를 수 없어요. 멤버십을 먼저 등록해 주세요."); },
    // v2.39: 공통 검색·기간 필터 — 검색어는 결과 영역만, 카테고리·기간은 전체 render(칩·기간 입력이 함께 바뀜)
    fltQ(key, v) { const st = fltUI[key]; if (!st) return; st.q = v; fltRefresh(key); },
    // v2.80 회원 «내역» 멤버십 고르기 창
    mhOpen() {
      modal(mhSheetHtml(mhMine()));
      const list = document.getElementById("mh-list");
      // 찾는 말을 칠 때마다 창 높이가 줄었다 늘었다 하지 않게 — 처음 높이를 바닥으로 잡아 둔다(창 안에서만 줄어든다)
      if (list && document.getElementById("mh-q")) { list.dataset.mh = "1"; list.style.minHeight = list.getBoundingClientRect().height + "px"; }
    },
    mhPast() {
      const box = document.getElementById("mh-past"), tg = document.getElementById("mh-past-tg");
      if (!box || !tg) return;
      const open = box.hidden;
      const list = document.getElementById("mh-list");
      const apply = () => {
        box.hidden = !open;
        if (list && list.dataset.mh) { list.style.minHeight = ""; list.style.minHeight = list.getBoundingClientRect().height + "px"; }
      };
      tg.setAttribute("aria-expanded", String(open)); // 화살표는 바로 돌기 시작
      // 바꾼 뒤 높이를 미리 잰다(같은 작업 안에서 바꿨다 되돌려 화면엔 안 그려짐)
      const sheet = sheetCtl && sheetCtl.sheet;
      const measure = () => { const keep = [box.hidden, list ? list.style.minHeight : ""]; apply(); const h = sheet ? sheet.getBoundingClientRect().height : 0; box.hidden = keep[0]; if (list) list.style.minHeight = keep[1]; return h; };
      mhGrow(apply, measure);
    },
    mhQ(v, clear) {
      const inp = document.getElementById("mh-q");
      if (clear && inp) { inp.value = ""; inp.focus(); }
      const q = String(v || "").trim().toLowerCase();
      const x = document.getElementById("mh-q-x"); if (x) x.hidden = !q;
      let shown = 0;
      document.querySelectorAll("#mh-list .mh-row").forEach((r) => { const hit = !q || r.dataset.q.includes(q); r.hidden = !hit; if (hit) shown++; });
      // 찾는 중엔 지난 멤버십도 다 뒤진다(접힘 무시), 머리글은 걸린 줄이 있는 칸만
      const past = document.getElementById("mh-past"), tg = document.getElementById("mh-past-tg");
      if (past && tg) {
        if (q) { past.dataset.wasHidden = past.dataset.wasHidden || String(past.hidden); past.hidden = !past.querySelector(".mh-row:not([hidden])"); tg.hidden = true; }
        else { if (past.dataset.wasHidden) past.hidden = past.dataset.wasHidden === "true"; delete past.dataset.wasHidden; tg.hidden = false; }
      }
      const nowRows = document.querySelector('.mh-rows[data-grp="now"]'), nowHd = document.querySelector('.mh-grp[data-grp="now"]');
      if (nowRows && nowHd) {
        const any = !!nowRows.querySelector(".mh-row:not([hidden])"); nowRows.hidden = !any; nowHd.hidden = !any;
        if (!nowHd.dataset.full) nowHd.dataset.full = nowHd.textContent;
        nowHd.textContent = q ? "사용 중" : nowHd.dataset.full; // 찾는 중엔 전체 개수가 보이는 줄 수와 어긋나니 빼 둔다
      }
      const pastHd = document.getElementById("mh-past-hd"); if (pastHd) pastHd.hidden = !q || !past || past.hidden;
      const none = document.getElementById("mh-none"); if (none) none.hidden = shown > 0;
      const body = document.querySelector(".modal-body"); if (body) body.scrollTop = 0; // 걸린 줄을 맨 위부터 보이게
    },
    mhSel(id) {
      const st = fltUI["m-hist"];
      if (!st) { closeModal(); return; }
      const changed = st.cat !== id;
      st.cat = id;
      // 뒤 화면(칸·기록)을 먼저 바꾸고 다음 프레임에 닫기 시작 — 같은 프레임에 무거운 다시 그리기와 겹치면 닫힘 첫걸음이 튄다
      if (changed) {
        // 위 칸 높이가 바뀌면(이름 두 줄 등) 브라우저 스크롤 자동 보정이 뒤 화면을 밀어 올린다(21px) — 바꾸는 동안 끈다(내용이 짧아 그 위치를 못 담으면 브라우저가 끝까지만 올림)
        const de = document.documentElement;
        de.style.overflowAnchor = "none";
        const pick = document.getElementById("mh-pick");
        if (pick) pick.outerHTML = mhPickHtml(mhMine());
        fltRefresh("m-hist");
        setTimeout(() => { de.style.overflowAnchor = ""; }, 700);
        if (sheetCtl) sheetCtl.wrap.style.pointerEvents = "none"; // 닫히기 전 한 프레임 사이 두 번 누름 막기
        requestAnimationFrame(() => closeModal());
      } else closeModal();
    },
    fltCat(key, k) { const st = fltUI[key]; if (!st) return; st.cat = k; render(); },
    fltPeriod(key, v) { const st = fltUI[key]; if (!st) return; st.period = v; st.pOpen = false; if (v !== "custom") { st.from = ""; st.to = ""; } render(); },
    fltPOpen(key) { const st = fltUI[key]; if (!st) return; st.pOpen = !st.pOpen; render(); },
    fltSOpen(key) { const st = fltUI[key]; if (!st) return; st.qOpen = !(st.qOpen || st.q); if (!st.qOpen) st.q = ""; render(); if (st.qOpen) setTimeout(() => { const e = document.getElementById("flt-q-" + key); if (e) e.focus(); }, 30); },
    fltDate(key, which, v) { const st = fltUI[key]; if (!st) return; st[which] = v; fltRefresh(key); },
    mcMore() { mcMore = true; render(); },
    fltReset(key) { const st = fltUI[key]; if (!st) return; st.q = ""; st.period = "all"; st.from = ""; st.to = ""; render(); },
    pkScroll(id, el) {
      const st = pickers[id]; if (!st) return;
      if (el.scrollTop + el.clientHeight >= el.scrollHeight - 60 && st.shown < pkRowsOf(st).length) { st.shown += PK_PAGE; pkRefresh(id); }
    },
    pkSelView(id, k, btn) { const st = pickers[id]; if (!st) return; st[k] = !st[k]; pkRefresh(id); const b = document.getElementById(`${id}-${btn}`); if (b) b.focus({ preventScroll: true }); },
    pkToggle(id, mid, fromBar) {
      const st = pickers[id]; if (!st) return;
      if (st.opts.commit) { st.opts.commit(mid); return; } // controlled: DB가 진실 — 커밋이 재렌더
      // v2.61: 같은 회원의 다른 멤버십 행을 고르면 «교체»다 — 한 회원이 한 회차에 두 번 들어갈 수 없다.
      if (st.opts.byPass && st.opts.multi && !st.sel.has(mid)) {
        const same = pkMid(mid);
        [...st.sel].forEach((k) => { if (pkMid(k) === same) st.sel.delete(k); });
      }
      if (!st.opts.multi) st.sel = st.sel.has(mid) ? new Set() : new Set([mid]);
      else if (st.sel.has(mid)) st.sel.delete(mid);
      else {
        // opts.limit: 추가 시점마다 재평가 — 수업·회차 셀렉트에 따라 한도가 실시간으로 달라짐
        const lim = st.opts.limit ? st.opts.limit() : null;
        if (lim && st.sel.size >= lim.max) { toast(lim.msg); return; }
        st.sel.add(mid);
      }
      // v3.15: 선택 칸이 한 줄 늘거나 줄어도 누르던 명단이 손 밑에서 밀리지 않게 그만큼 화면을 옮긴다
      const el = st.opts.brief && !fromBar ? document.getElementById(id + "-list") : null, y = el ? el.getBoundingClientRect().top : 0;
      pkRefresh(id);
      if (el) (el.closest(".modal-body") || window).scrollBy(0, el.getBoundingClientRect().top - y); // 창 안이면 창 속을 옮긴다
    },
    // v2.59: 세그도 해시가 소유한다 — «반복 설정» 딥링크와 뒤로가기가 같은 탭을 가리키게
    tsTab(v) { history.replaceState(null, "", v === "cal" ? "#/t/schedule" : `#/t/schedule/${v}`); render(); },
    // ── v2.54 소속·권한: 센터 측 (초대·취소·해제·재초대) — affil 행은 삭제하지 않는다(append-only) ──
    afRoleSeg(btn) {
      App.seg(btn);
      const w = document.getElementById("af-subj-wrap");
      if (w) w.style.display = btn.dataset.v === "teacher" ? "" : "none";
    },
    afPhoneFmt(el) {
      const d = el.value.replace(/\D/g, "").slice(0, 11);
      el.value = d.length > 7 ? `${d.slice(0, 3)}-${d.slice(3, d.length - 4)}-${d.slice(-4)}` : d.length > 3 ? `${d.slice(0, 3)}-${d.slice(3)}` : d;
    },
    // v2.76: 번호로 바로 초대 — 찾은 계정의 이름은 화면에 띄우지 않는다(수락 뒤 «재직 중»에서 처음 보인다)
    afInvite() {
      const el = document.getElementById("af-phone");
      const digits = ((el || {}).value || "").replace(/\D/g, "");
      if (!/^01[016789]\d{7,8}$/.test(digits)) return toast("휴대폰 번호를 끝까지 넣어 주세요. 예: 010-1234-5678");
      const phone = `${digits.slice(0, 3)}-${digits.slice(3, digits.length - 4)}-${digits.slice(-4)}`;
      const subject = clean((document.getElementById("af-subject") || {}).value || "").trim();
      if (!subject) return toast("담당 과목을 입력해 주세요.");
      const m = DB.members.find((x) => (x.phone || "").replace(/\D/g, "") === digits);
      if (!m) return toast("그 번호로 가입한 니짐내짐 계정이 없어요. 번호를 다시 확인해 주세요.");
      if (hasLiveTeacherAffil(m.id)) return toast("이미 소속됐거나 초대를 보낸 번호예요.");
      DB.affils.push({ id: nid("afx"), centerId: DB.center.id, memberId: m.id, phone, role: "teacher",
        subject, status: "invited", invitedAt: DB.TODAY, source: "invite" });
      const st = fltUI["c-staff"]; if (st) st.cat = "invited"; // 보낸 초대가 바로 보이게
      toast(`${phone}${joP(phone, "으로")} 선생님 초대를 보냈어요. 상대가 앱에서 수락하면 소속돼요.`);
      render();
    },
    afInviteCancelAsk(id) {
      const a = affilById(id);
      modal(`<h3>초대를 취소할까요?</h3><p><b>${esc(a.phone || (member(a.memberId) || {}).phone || "")}</b> 번호로 보낸 ${AF_ROLE[a.role][0]} 초대예요. 취소하면 상대방 화면에서 사라지고, 필요하면 언제든 다시 초대할 수 있어요.</p>
        <div class="btn-row"><button class="btn ghost" onclick="App.closeModal()">돌아가기</button>
        <button class="btn primary" onclick="App.afInviteCancel('${id}')">초대 취소</button></div>`);
    },
    afInviteCancel(id) {
      const a = affilById(id);
      a.status = "canceled"; a.canceledAt = DB.TODAY; a.canceledBy = "center"; DB._affilRev = (DB._affilRev || 0) + 1;
      closeModal(); toast("초대를 취소했어요."); render();
    },
    afRemoveAsk(id) {
      const a = affilById(id);
      const m = member(a.memberId) || { name: "(삭제된 회원)", phone: "" };
      const t = DB.teachers.find((x) => x.memberId === a.memberId);
      const hisCls = t ? DB.classes.filter((c) => c.teacherId === t.id && c.status !== "closed" && classCenter(c) === a.centerId) : [], liveCls = hisCls.length;
      const futureSlots = DB.slots.filter((s) => !isPast(s) && s.status === "scheduled" && hisCls.some((c) => c.id === s.classId)).length;
      modal(`<h3>${esc(m.name)} ${AF_ROLE[a.role][0]}의 권한을 해제할까요?</h3>
        <p>해제하면 이 센터에서의 ${a.role === "teacher" ? "수업 개설·관리 권한" : "센터 화면 접근 권한"}이 바로 사라져요.
        ${liveCls ? `<br>진행 중 수업 <b>${liveCls}개</b>·앞으로 수업 <b>${futureSlots}건</b>은 자동으로 사라지지 않아요. 아래에서 담당을 넘기거나 수업을 그만해 주세요.` : ""}
        <br>지난 수업·정산·보고 <b>기록은 그대로 남아</b> 본인·회원·센터 모두 계속 조회할 수 있어요.</p>
        ${liveCls ? `<div class="banner warn">${icb("users")}<span><b>담당을 넘길 수업 ${liveCls}개</b><br>지금 넘기지 않으면 그 수업의 반복 개설이 멈추고 회원이 예약할 수 없게 돼요.</span></div>
        <div class="card flat">${hisCls.map((c) => `
          <div class="slot"><span class="grow"><b>${ttl(c.title)}</b><div class="muted small">${esc(c.scheduleLabel)} · 앞으로 수업 ${DB.slots.filter((s) => s.classId === c.id && s.status === "scheduled" && !isPast(s)).length}건</div></span>
          <button class="btn sm ghost" onclick="App.closeModal();App.tchAsk('${c.id}')">담당 넘기기</button></div>`).join("")}</div>` : ""}
        <div class="btn-row"><button class="btn ghost" onclick="App.closeModal()">돌아가기</button>
        <button class="btn primary" onclick="App.afRemove('${id}')">권한 해제</button></div>`);
    },
    afRemove(id) {
      const a = affilById(id);
      reqMove(() => { a.status = "left"; a.endedAt = DB.TODAY; a.endedBy = "center"; DB._affilRev = (DB._affilRev || 0) + 1; });
      // 개설 권한은 소속 전제 — 함께 회수(다른 센터에 재직 중이면 그대로). 이미 만든 수업·회차·정산 라인은 손대지 않는다.
      // v2.65 정리: 고아 정책 키 정리 — 퇴사 후에도 teacherScope[전임자]가 영구히 남았다
      const t0 = DB.teachers.find((x) => x.memberId === a.memberId);
      if (t0) { authGc(t0.id); tchScopeGc(t0.id, a.centerId); }
      closeModal(); toast(`${memberName(a.memberId)} 님의 권한을 해제했어요. 기록은 그대로 남아요.`); render();
    },
    afReinvite(id) {
      const a = affilById(id);
      if ((a.role === "teacher" ? hasLiveTeacherAffil(a.memberId) : hasLiveStaffAffil(a.memberId))) return toast("이미 재직 중이거나 초대가 진행 중인 계정이에요.");
      // 지난 소속 행은 그대로 두고 새 초대 행을 append — 기간 이력이 행 단위로 쌓인다
      const ph = a.phone || (member(a.memberId) || {}).phone || "";
      DB.affils.push({ id: nid("afx"), centerId: DB.center.id, memberId: a.memberId, phone: ph, role: a.role,
        subject: a.subject, status: "invited", invitedAt: DB.TODAY, source: "invite" });
      const st = fltUI["c-staff"]; if (st) st.cat = "invited";
      toast(`${a.status === "left" ? `${memberName(a.memberId)} 계정` : ph}에 다시 초대를 보냈어요.`); // v2.76: 수락한 적 없는 번호는 이름을 띄우지 않는다
      render();
    },
    // ── v2.54 소속·권한: 선생님 측 (초대 수락·거절, 퇴사) ──
    // v2.76 체험용: 초대받은 번호의 앱으로 바꿔 수락·거절을 눌러 본다(실서비스엔 없다 — 각자 자기 계정으로 로그인)
    asInvitee(id) {
      const a = affilById(id); if (!a || !a.memberId) return;
      DB.me.acctBack = DB.me.acctBack || { teacher: DB.me.teacher };
      const t = DB.teachers.find((x) => x.memberId === a.memberId);
      DB.me.acct = a.memberId; DB.me.teacher = t ? t.id : null;
      location.hash = "#/t/settings/centers";
    },
    asInviteeBack() {
      const b = DB.me.acctBack || { teacher: "t1" };
      DB.me.acct = null; DB.me.teacher = b.teacher; DB.me.acctBack = null;
      location.hash = "#/c/teachers";
    },
    tNotifyToggle(k) { const nf = tNotify(); nf[k] = !nf[k]; render(); toast(`${(T_NOTIFY.find((x) => x[0] === k) || [])[1]} 알림을 ${nf[k] ? "켰어요" : "껐어요"}.`); }, 
    tcAccept(id) {
      const a = affilById(id);
      if (!a || a.status !== "invited") { toast("이미 처리됐거나 취소된 초대예요."); render(); return; } 
      a.status = "active"; a.startedAt = DB.TODAY; DB._affilRev = (DB._affilRev || 0) + 1;
      ensureTeacherRow(a); // v2.65 정리: 수락해도 DB.teachers 행이 없어 후보 목록에 뜨지 않았다
      toast(`${centerOf(a.centerId).name} 소속이 됐어요 🎉`);
      render();
    },
    tcDeclineAsk(id) {
      const a = affilById(id);
      modal(`<h3>초대를 거절할까요?</h3><p><b>${esc(centerOf(a.centerId).name)}</b>의 ${AF_ROLE[a.role][0]} 권한 부여 제안이에요. 안 된다고 해도 그 센터의 회원 이용에는 영향이 없고, 센터가 다시 초대할 수 있어요.</p>
        <div class="btn-row"><button class="btn ghost" onclick="App.closeModal()">돌아가기</button>
        <button class="btn primary" onclick="App.tcDecline('${id}')">거절</button></div>`);
    },
    tcDecline(id) {
      const a = affilById(id);
      a.status = "declined"; a.declinedAt = DB.TODAY; DB._affilRev = (DB._affilRev || 0) + 1;
      closeModal(); toast("초대를 거절했어요."); render();
    },
    tcLeaveAsk(id) {
      const a = affilById(id);
      const c = centerOf(a.centerId) || { name: "(삭제된 센터)" };
      const here = a.centerId === DB.center.id;
      modal(`<h3>${esc(c.name)}에서 퇴사할까요?</h3>
        <p>앞으로 잡힌 수업·예약이 있다면 센터와 미리 정리해 주세요. 퇴사해도 예약·수업이 자동으로 사라지지는 않아요.
        <br>그동안의 수업·정산·보고 <b>기록은 그대로 남아</b> 언제든 다시 조회할 수 있어요.${here ? `<br><span class="muted small">지금 보고 있는 센터예요. 퇴사 처리 후에도 과거 이력 화면은 그대로 열려요.</span>` : ""}</p>
        <div class="btn-row"><button class="btn ghost" onclick="App.closeModal()">돌아가기</button>
        <button class="btn primary" onclick="App.tcLeave('${id}')">퇴사하기</button></div>`);
    },
    tcLeave(id) {
      const a = affilById(id);
      if (!a || a.status !== "active") { closeModal(); return; }
      reqMove(() => { a.status = "left"; a.endedAt = DB.TODAY; a.endedBy = "self"; DB._affilRev = (DB._affilRev || 0) + 1; });
      // v2.58: 개설 권한은 소속 전제 — 센터 해제(afRemove)와 같은 규칙으로 함께 회수
      if (a.role === "teacher") { const t0 = DB.teachers.find((x) => x.memberId === a.memberId); if (t0) { authGc(t0.id); tchScopeGc(t0.id, a.centerId); } }
      closeModal(); toast(`${centerOf(a.centerId).name} 퇴사 처리됐어요. 기록은 그대로 남아요.`); render();
    },
    seg(btn) {
      btn.parentElement.querySelectorAll("button").forEach((b) => { b.classList.remove("on"); if (b.getAttribute("role") === "radio") b.setAttribute("aria-checked", "false"); });
      btn.classList.add("on");
      if (btn.getAttribute("role") === "radio") btn.setAttribute("aria-checked", "true");
    },
    segElig(btn, prefix) {
      App.seg(btn);
      const v = btn.dataset.v;
      const pw = document.getElementById(prefix + "-prod-wrap");
      const mw = document.getElementById(prefix + "-mem-wrap");
      if (pw) pw.style.display = v === "list" ? "none" : "";
      if (mw) mw.style.display = v === "pass" ? "none" : "";
    },
    chip(btn) { btn.classList.toggle("on"); },
    // ══════════ v2.65 대강 지정 ══════════
    subAsk(sid) {
      const s = slot(sid);
      if (!s || !cls(s.classId)) return;
      const cands = subCands(s);
      if (!cands.length) { toast("대강을 맡길 수 있는 재직 선생님이 없어요. 설정의 선생님 관리에서 초대해 주세요."); return; }
      tpUI = null; sbUI = { sid, tid: (cands.find((x) => !x.busy) || cands[0]).t.id, reason: "", memo: "" };
      modal(App.subHtml());
    },
    subHtml() {
      const s = slot(sbUI.sid), c = cls(s.classId), sid = s.id;
      const seats = seatBk(s.id);
      const priv = isPrivateCls(c), ran = isPast(s); // v2.99: 이미 시작한 수업은 «누가 했는지»를 바로잡는 일 — 동의를 묻거나 취소하지 않는다
      return `<h3>${ran ? "실제로 진행한 선생님 바꾸기" : "이 수업 대강 지정"}</h3>
        <p><b>${ttl(c.title)}</b><br>${dlabel(s.date)} ${t12(s.time)} · 현재 담당 <b>${slotTeacherName(s)} 선생님</b></p>
        ${/* v2.77 (센터): 이 시간 비어 있는 선생님(같은 종목 먼저) 5명을 칩으로 — 나머지는 «다른 선생님»(v3.02 얼굴 창)에서 */ ""}
        ${(() => { const L = subCands(s), top = L.filter((x) => !x.busy).slice(0, 5), more = L.length > top.length;
          return `<div class="field"><label>${top.length ? "이 시간 비어 있는 선생님" : "대강 선생님"}</label>${top.length ? `<div class="chips" id="sb-chips" role="radiogroup" aria-label="대강 선생님">${top.map((x) =>
            `<button type="button" class="chip fp-chip${x.t.id === sbUI.tid ? " on" : ""}" role="radio" aria-checked="${x.t.id === sbUI.tid}" data-v="${x.t.id}" onclick="App.subPick(this)">${av("t", x.t.id, "s")}<span>${esc(x.t.name)}${x.t.subject ? ` · ${esc(x.t.subject)}` : ""}</span></button>`).join("")}</div>` : ""}
            <input type="hidden" id="sb-t" value="${sbUI.tid}"><div id="sb-other"${top.length ? ' class="mt8"' : ""}>${more ? sbOtherHtml(sbUI.tid) : ""}</div></div>`; })()}
        <div class="field"><label for="sb-reason-b">사유 (필수)</label>${selHtml("sb-reason", Object.entries(SUB_REASON), sbUI.reason, { label: "사유" })}</div>
        <div class="field"><label for="sb-memo">메모</label><input type="text" id="sb-memo" value="${esc(sbUI.memo)}" placeholder="예: ${slotTeacherName(s)} 선생님 병가"></div>
        <div class="banner">${icb("info")}<span><b>이 수업 수업료는 대강 선생님에게 정산돼요.</b> 금액 기준은 수업 설정값 그대로예요. 사람만 바뀌고 금액은 안 바뀌어요.<br>
          ${ran ? `이미 ${s.status === "scheduled" && slotEndAt(s) > NOW ? "시작한" : "끝난"} 수업이라 동의를 묻지 않고 바로 바꿔요. 예약·수업 기록은 그대로예요.${seats.length ? ` 회원 ${seats.length}명에게 알림이 가요.` : ""}`
            : seats.length ? priv
            ? `예약한 회원 ${seats.length}명에게 <b>동의를 요청</b>해요. 개인수업(1:1)은 회원이 동의해야 예약돼요. 수업 시작 전까지 답이 없으면 이 수업은 자동 취소돼요.`
            : `예약한 회원 ${seats.length}명에게 담당 변경 <b>알림</b>이 가요 (그룹수업은 통보로 충분해요).`
            : "이 수업엔 예약자가 없어요."}</span></div>
        <div class="btn-row"><button class="btn ghost" onclick="App.closeModal()">취소</button>
        <button class="btn primary" onclick="App.subDo('${sid}')">${ran ? "바꾸기" : priv && seats.length ? "동의 요청 보내기" : "대강 지정"}</button></div>`;
    },
    subPick(el) {
      const inp = document.getElementById("sb-t"); if (!inp || !sbUI) return;
      if (el) inp.value = el.dataset.v; sbUI.tid = inp.value;
      document.querySelectorAll("#sb-chips .chip").forEach((c) => { const on = c.dataset.v === inp.value; c.classList.toggle("on", on); c.setAttribute("aria-checked", String(on)); });
      const o = document.getElementById("sb-other"); if (o && o.innerHTML) o.innerHTML = sbOtherHtml(inp.value);
    },
    // ── v3.02 «선생님 고르기» 창(대강·담당 변경 공용) ──
    tpOpen() {
      const mb = document.querySelector(".modal-body"), sub = !!document.getElementById("sb-t"); if (!mb) return;
      sub ? sbKeep() : tcKeep();
      tpUI = { kind: sub ? "sub" : "tch", y: mb.scrollTop };
      const s = sub ? slot(sbUI.sid) : null, c = sub ? cls(s.classId) : cls(tcUI.cid), subj = (teacher(sub ? slotTeacher(s) : c.teacherId) || {}).subject;
      sheetSwap(sub ? tpHtml("대강 선생님 고르기", `${ttl(c.title)} · ${dlabel(s.date)} ${t12(s.time)}`, subCands(s), sbUI.tid, subj)
        : tpHtml("새 담당 선생님 고르기", ttl(c.title), tchCands(c), tcUI.newTid, subj));
      mb.scrollTop = 0; tpFocus();
    },
    tpPick(tid) { if (!tpUI) return; if (tpUI.kind === "sub") sbUI.tid = tid; else tcUI.newTid = tid; App.tpBack(); },
    tpBack() {
      if (!tpUI) return; const { kind, y } = tpUI; tpUI = null;
      sheetSwap(kind === "sub" ? App.subHtml() : App.tchHtml());
      const mb = document.querySelector(".modal-body"), b = document.getElementById("tp-btn"); if (mb) mb.scrollTop = y; if (b) b.focus({ preventScroll: true });
    },
    subDo(sid) {
      const s = slot(sid), n = seatBk(s.id).length, newTid = gv("sb-t");
      const res = App.subMake(s, newTid, gv("sb-reason"), clean(gv("sb-memo")).trim());
      if (!res.ok) { toast(res.msg); return; }
      closeModal(); render();
      toast(res.asked ? `대강 동의 요청을 보냈어요 (${n}명). 회원이 좋다고 하면 대강이 확정돼요. 수업 시작 전까지 답이 없으면 이 수업은 자동 취소돼요.`
        : `대강을 ${(teacher(newTid) || {}).name} 선생님으로 정했어요${res.moved ? ` · 정산 ${res.moved}건 귀속 이동` : ""}${res.adj ? ` · 전송 완료분은 조정 ${res.adj}줄로 반영` : ""}.`);
    },
    // 한 수업 맡기기 본체 — 하나씩·한꺼번에가 같이 쓴다(화면·토스트는 부르는 쪽)
    subMake(s, newTid, reason, memo) {
      const c = cls(s.classId), seats = seatBk(s.id);
      const priv = isPrivateCls(c), ran = isPast(s);
      // 1:1 은 회원 동의 전에는 아무것도 확정하지 않는다 — negos 가 그 «수락 전엔 미확정» 규약의 구현체다.
      if (priv && seats.length && !ran) {
        if (tchPendingOfSlot(s.id)) return { ok: false, msg: "이미 이 수업에 동의 요청이 진행 중이에요." };
        seats.forEach((b) => chgAsk({ id: nid("tc"), initiator: "center", kind: "teacher_change", subKind: "sub",
          classId: c.id, slotId: s.id, bookingId: b.id, memberId: b.memberId, teacherId: newTid, fromTeacherId: slotTeacher(s),
          date: s.date, time: s.time, reason, memo, at: stampOf(), status: "pending" }));
        tTell(slotTeacher(s), "sub_wait", `${sLine(s)} → ${esc(tName(newTid))} 선생님 · 회원이 좋다고 하면 정해져요`, { one: "센터가 내 수업을 맡길 선생님을 찾고 있어요", many: (n) => `센터가 내 수업 ${n}개를 맡기려고 해요`, go: "#/t/schedule", cid: slotCenter(s) });
        tTell(newTid, "sub_ask", `${sLine(s)} · ${seats.map((b) => `${esc(memberName(b.memberId))}님`).join(", ")}`, SUB_ASK_T(s));
        audit("sub_ask", `${dlabel(s.date)} ${t12(s.time)} ${ttl(c.title)} 대강 동의 요청 (${seats.length}명)`,
          { slotId: s.id, classId: c.id, to: newTid, reason, asked: seats.length });
        return { ok: true, asked: seats.length };
      }
      const res = subAssign(s, newTid, reason, memo);
      if (!res.ok) return res;
      if (ran) negoCloseSys((n) => n.kind === "teacher_change" && n.subKind === "sub" && n.slotId === s.id, "class_done");
      seats.forEach((b) => alertPush(b.memberId, "sub_teacher", ran ? "진행한 선생님을 바로잡았어요" : "이 수업은 대강 선생님이 진행해요",
        `<b>${dlabel(s.date)} ${t12(s.time)} ${ttl(c.title)}</b>${joP(c.title, "은")} <b>${esc((teacher(newTid) || {}).name || "")} 선생님</b>이 진행${ran ? "한 것으로 바로잡았어요" : "해요"}.`, { slotId: s.id }));
      return res;
    },
    // ══ v3.00: 못 나온 선생님 수업을 한꺼번에 맡기기 — 수업마다 창을 열던 것(3개에 12번)을 한 창에서 ══
    bsOpen(tid) {
      const list = bsSlots(tid); if (!list.length) { toast("오늘·내일 맡길 수업이 없어요."); return; }
      const free = list.filter((s) => !tchPendingOfSlot(s.id)), today = free.filter((s) => s.date === DB.TODAY);
      bsUI = { tid, on: new Set((today.length ? today : free).map((s) => s.id)), pick: null, reason: "sick", more: false };
      modal(bsHtml());
    },
    bsTog(sid) { if (!bsUI) return; bsUI.on.has(sid) ? bsUI.on.delete(sid) : bsUI.on.add(sid); sheetSwap(bsHtml()); },
    bsPick(tid) { if (!bsUI) return; bsUI.pick = tid; sheetSwap(bsHtml()); },
    bsReason(k) { if (!bsUI) return; bsUI.reason = k; sheetSwap(bsHtml()); },
    bsMore() { if (!bsUI) return; bsUI.more = true; sheetSwap(bsHtml()); },
    bsGo(tid) {
      if (!bsUI || !tid) return;
      let done = 0, asked = 0, bad = "";
      bsSlots(bsUI.tid).filter((s) => bsUI.on.has(s.id)).forEach((s) => {
        const own = (cls(s.classId) || {}).teacherId === tid, res = own ? subClear(s) : App.subMake(s, tid, bsUI.reason, ""); // 원래 담당에게 돌려주는 것은 «대강 해제»
        if (!res.ok) { bad = res.msg; return; }
        done++; if (res.asked) asked++;
      });
      bsUI = null; closeModal(); render();
      toast(done ? `수업 ${done}개를 ${tName(tid)} 선생님에게 맡겼어요.${asked ? ` 1:1 ${asked}개는 회원이 좋다고 하면 정해져요.` : ""}` : bad || "맡길 수업을 골라 주세요.");
    },
    subClearAsk(sid) {
      const s = slot(sid);
      modal(`<h3>대강을 해제할까요?</h3>
        <p>${dlabel(s.date)} ${t12(s.time)} · 이 수업 진행이 다시 <b>${esc((teacher((cls(s.classId) || {}).teacherId) || {}).name || "")} 선생님</b>(수업 담당)으로 돌아가요.</p>
        <div class="hint">아직 급여 계산(샐리)으로 안 보낸 정산 내역의 귀속도 함께 되돌아가요. 이미 보낸 것은 다음 전송 때 조정 줄로 되돌려서 합계가 0원이 돼요.</div>
        <div class="btn-row"><button class="btn ghost" onclick="App.closeModal()">돌아가기</button>
        <button class="btn primary" onclick="App.subClear('${sid}')">대강 해제</button></div>`);
    },
    subClear(sid) {
      const res = subClear(slot(sid));
      closeModal(); render();
      toast(`대강을 해제했어요${res.moved ? ` · 정산 ${res.moved}건 귀속 원복` : ""}${res.adj ? ` · 보낸 정산은 조정 ${res.adj}줄로 되돌림` : ""}.`);
    },
    subCancelAsk(nid0) {
      const n = DB.negos.find((x) => x.id === nid0);
      if (!n) return;
      modal(`<h3>동의 요청을 철회할까요?</h3>${faceWho("m", n.memberId)}<p>${esc(memberName(n.memberId))} 회원에게 보낸 대강 동의 요청이에요. 철회하면 이 수업은 원래 담당 선생님이 그대로 진행해요.</p>
        <div class="btn-row"><button class="btn ghost" onclick="App.closeModal()">돌아가기</button>
        <button class="btn primary" onclick="App.subCancel('${nid0}')">철회</button></div>`);
    },
    subCancel(nid0) {
      const n = DB.negos.find((x) => x.id === nid0);
      const s = slot(n.slotId), offT = new Set();
      tchNegos().filter((x) => x.slotId === n.slotId && x.status === "pending")
        .forEach((x) => { x.status = "canceled"; x.canceledBy = "center"; x.closedAt = stampOf(); x.closedBy = "canceled"; offT.add(x.teacherId);
          alertPush(x.memberId, "sub_teacher", "선생님이 바뀌지 않아요", `<b>${dlabel(s.date)} ${t12(s.time)} ${ttl(clsTitle(s.classId))}</b>${joP(clsTitle(s.classId), "은")} 원래대로 <b>${esc(tName(slotTeacher(s)))} 선생님</b>이 해요. 답하지 않아도 돼요.`, { slotId: s.id }); });
      offT.forEach((tid) => tTell(tid, "sub_closed", `${sLine(s)} · ${esc(tName(slotTeacher(s)))} 선생님이 그대로 해요`, { one: "센터가 대강 부탁을 거뒀어요", many: (k) => `대강 부탁 ${k}건을 센터가 거뒀어요`, go: "#/t/schedule", cid: slotCenter(s) }));
      closeModal(); render();
      toast("동의 요청을 철회했어요. 이 수업은 원래 담당 선생님이 진행해요.");
    },

    // ══════════ v2.65 담당 선생님 변경 ══════════
    // 🔴저장 전에 숫자로 미리 보여준다 — 되돌리기 어려운 작업에서 사고를 막는 유일한 방법이다.
    tchAsk(cid) {
      const c = cls(cid);
      if (!c) return;
      const cands = tchCands(c);
      if (!cands.length) { toast("넘길 수 있는 재직 선생님이 없어요. 설정의 선생님 관리에서 초대해 주세요."); return; }
      tcUI = { cid, newTid: cands[0].t.id, fromDate: DB.TODAY, clashMode: "keep", grantAuth: false };
      tpUI = null; modal(App.tchHtml());
    },
    // 값이 바뀔 때마다 창을 새로 띄우면 아래에서 다시 올라온다 → 열린 창 안쪽만 바꾼다
    tchRender() { const mb = document.querySelector(".modal-body"); if (!mb) { modal(App.tchHtml()); return; } const y = mb.scrollTop; sheetSwap(App.tchHtml()); mb.scrollTop = y; },
    tchHtml() {
      const c = cls(tcUI.cid);
      const im = tchImpact(c, tcUI.fromDate, tcUI.newTid);
      const newT = teacher(tcUI.newTid) || {};
      const pastBk = im.past.reduce((a, s) => a + seatCount(s.id), 0);
      return `<h3>담당 선생님 변경</h3><p>${ttl(c.title)}</p>
        <div class="field"><label>현재 담당</label><input type="text" value="${esc((teacher(c.teacherId) || {}).name || "")} 선생님" disabled></div>
        <div class="field"><label>새 담당</label>${tpBtn(tcUI.newTid, `${esc(newT.subject || "")} · 담당 회원 ${asgCount(tcUI.newTid)}명`, "선생님 고르기")}</div>
        <div class="field"><label>적용 시작일</label>${dpHtml("tc-from", { value: tcUI.fromDate, onChange: "tchSet('fromDate','{v}')", label: "적용 시작일" })}
          <div class="hint">이 날부터 새 담당이에요. 과거 날짜로 잡으면 사후 교체가 되고, 그 구간에서 이미 급여 계산(샐리)으로 보낸 정산은 조정 두 줄(전임 −/신임 +)로 반영돼요.</div></div>
        <div class="field"><label for="tc-reason-b">사유 (필수)</label>${selHtml("tc-reason", Object.entries(TCH_REASON), tcUI.reason, { label: "사유" })}</div>
        <div class="field"><label for="tc-memo">메모</label><input type="text" id="tc-memo" value="${esc(tcUI.memo || "")}" placeholder="예: ${esc((teacher(c.teacherId) || {}).name || "")} 선생님 퇴사에 따른 인수인계"></div>

        <div class="sec-title sm">이렇게 바뀌어요</div>
        <div class="card flat">
          <div class="row" style="justify-content:space-between"><span class="muted">${tcUI.fromDate} 이전 수업 ${im.past.length}건</span><b>${esc((teacher(c.teacherId) || {}).name || "")} 그대로</b></div>
          <div class="muted small">기록·정산 안 바뀜${pastBk ? ` · 예약 ${pastBk}건 유지` : ""}</div>
          <div class="row mt8" style="justify-content:space-between"><span class="muted">${tcUI.fromDate} 이후 수업 ${im.future.length}건</span><b>${esc(newT.name || "")}${joP(newT.name || "", "으로")} 넘어감</b></div>
          <div class="row mt8" style="justify-content:space-between"><span class="muted">예약</span><b>${im.bks.length}건 그대로 유지</b></div>
        </div>

        ${im.clash.length ? `<div class="banner warn">${icb("clock")}<span><b>${esc(newT.name || "")} 선생님 일정과 겹치는 수업이 ${im.clash.length}건 있어요</b><br>
          ${im.clash.slice(0, 5).map((x) => `${dlabel(x.s.date)} ${t12(x.s.time)} ${esc(newT.name || "")} 선생님의 ${ttl(slotTitle(x.hits[0]))}${joP(slotTitle(x.hits[0]), "과")} 겹침`).join("<br>")}${im.clash.length > 5 ? `<br>… 외 ${im.clash.length - 5}건` : ""}</span></div>
          <div class="seg" style="margin-bottom:12px">
            <button class="${tcUI.clashMode === "keep" ? "on" : ""}" onclick="App.tchSet('clashMode','keep')">그대로 두기</button>
            <button class="${tcUI.clashMode === "skip" ? "on" : ""}" onclick="App.tchSet('clashMode','skip')">이 회차 쉬기</button>
          </div>
          <div class="hint">그대로 두기를 고르면 겹친 채로 넘어가고 시간이 겹친 수업 목록에 남아요. 나중에 시간을 옮길 수 있어요.</div>` : ""}

        ${im.pend.length ? `<div class="banner warn">${icb("mail")}<span><b>${esc((teacher(c.teacherId) || {}).name || "")} 선생님 앞으로 답을 기다리는 예약 요청이 ${im.pend.length}건 있어요</b><br>
          ${im.private ? `회원이 보낸 요청은 <b>새 담당에게 넘어가요</b>. 회원이 담당 변경에 답하기 전이면 답할 때까지 보관해요. 선생님이 보낸 제안은 닫혀요.`
            : `<b>${esc(newT.name || "")} 선생님에게 넘겨요</b> (그룹 ${im.pend.length}건).`}</span></div>` : ""}

        ${im.authNeeded ? `<div class="banner warn">${icb("alert")}<span><b>${esc(newT.name || "")} 선생님은 아직 수업 개설·관리 권한이 없어요</b></span></div>
          <label class="check"><input type="checkbox" ${tcUI.grantAuth ? "checked" : ""} onchange="App.tchSet('grantAuth', this.checked)"> 이번에 함께 부여할게요</label>` : ""}

        <div class="sec-title sm">회원 안내</div>
        <div class="card flat"><div class="muted small">
          ${im.members.length ? (im.private
            ? `개인수업(1:1) 회원 <b>${im.members.length}명</b>에게 <b>동의를 요청</b>해요. 회원이 동의해야 그 회원 예약이 넘어가요. 적용일까지 답이 없으면 그 회원의 예약은 취소돼요(멤버십 횟수는 그대로 남아요).`
            : `그룹 수업 회원 <b>${im.members.length}명</b>에게 담당 변경을 <b>알려요</b> (통보로 충분해요).`) : "앞으로 예약된 회원이 없어요."}
          ${im.asgs.length ? `<br>이 수업을 듣는 <b>1:1 담당 회원 ${new Set(im.asgs.map((p) => p.memberId)).size}명</b>도 함께 넘겨요.${im.members.length ? " 예약이 있는 회원은 동의하면 넘어가요." : ""}` : ""}
          ${im.reports.length ? `<br>미처리 보고 <b>${im.reports.length}건</b>은 전임 선생님에게 고정해요 (퇴사했으면 센터로 이관).` : ""}
        </div></div>
        <div class="btn-row"><button class="btn ghost" onclick="App.closeModal()">취소</button>
        <button class="btn primary" onclick="App.tchDo()">변경하기</button></div>`;
    },
    tchSet(k, v) {
      tcKeep(); // 다시 그려도 적던 사유·메모가 남게
      tcUI[k] = v;
      App.tchRender();
    },
    tchDo() {
      const c = cls(tcUI.cid);
      const reason = gv("tc-reason") || tcUI.reason || "handover";
      const memo = clean(gv("tc-memo") || tcUI.memo || "").trim();
      const res = tchChange(c, tcUI.newTid, tcUI.fromDate, reason, memo, { clashMode: tcUI.clashMode, grantAuth: tcUI.grantAuth });
      if (!res.ok) { toast(res.msg); return; }
      closeModal();
      location.hash = "#/c/class/" + c.id;
      render();
      const parts = [`이전 수업 ${res.pinned}건 고정`];
      if (res.moved) parts.push(`정산 ${res.moved}건 귀속 이동`);
      if (res.adj) parts.push(`전송 완료분 조정 ${res.adj}줄`);
      if (res.skipped) parts.push(`겹친 수업 ${res.skipped}건 취소`);
      if (res.negoMoved) parts.push(`예약 요청 ${res.negoMoved}건 이관`);
      if (res.negoClosed) parts.push(`전 담당이 보낸 제안 ${res.negoClosed}건 닫음`);
      if (res.asgMoved) parts.push(`1:1 담당 ${res.asgMoved}건 함께 넘김`);
      if (res.notified) parts.push(`회원 ${res.notified}명 통보`);
      if (res.asked) parts.push(`1:1 회원 ${res.asked}명 동의 요청`);
      if (res.filled && res.filled.booked) parts.push(`대기하던 ${res.filled.booked}명 예약`);
      if (res.filled && res.filled.asked) parts.push(`대기 ${res.filled.asked}명에게 예약할지 물어봄`);
      toast(`담당을 ${(teacher(tcUI.newTid) || {}).name} 선생님으로 변경했어요. ${parts.join(" · ")}.`);
    },

    // ── 회원 쪽: 대강·담당 변경 동의 수락 / 거절 ──
    // ── v2.83 1:1 담당 정하기·바꾸기 ──
    asgAsk(pid, back) {
      const p = pass(pid);
      if (!p || passCenter(p) !== DB.center.id) { toast("이 센터 멤버십이 아니에요."); return; }
      asgUI = { pid, pick: null, move: false, back: back || null };
      modal(asgSheetHtml(p));
    },
    asgPick(tid) {
      if (!asgUI) return;
      asgUI.pick = tid;
      document.querySelectorAll(".asg-row").forEach((el) => { const on = el.dataset.t === tid; el.classList.toggle("on", on); el.setAttribute("aria-checked", String(on)); });
      const go = document.getElementById("asg-go");
      if (go) { go.disabled = false; go.textContent = `${(teacher(tid) || {}).name} 선생님으로 정하기`; }
    },
    asgFilter(q) {
      const k = String(q || "").trim().toLowerCase();
      let any = 0;
      document.querySelectorAll(".asg-row").forEach((el) => { const hit = !k || el.dataset.q.includes(k); el.hidden = !hit; if (hit) any++; });
      ["same", "other"].forEach((g) => { const vis = [...document.querySelectorAll(`.mh-rows[data-g="${g}"] .asg-row`)].some((el) => !el.hidden);
        document.querySelectorAll(`[data-g="${g}"]`).forEach((el) => (el.hidden = !vis)); });
      const none = document.getElementById("asg-none"); if (none) none.hidden = !!any;
    },
    fpkOpen(kind) { modal(fpkSheetHtml(kind)); sheetCtl.back = `#fpk-${kind}`; },
    // 고르면 바로 걸러진다. 화면을 새로 그려도 창은 그대로 남겨 두고 미끄러져 내려가게 한다.
    fpkPick(id, kind) {
      const ctl = sheetCtl, body = ctl && ctl.wrap.querySelector(".modal-body"), top = body ? body.scrollTop : 0;
      FPK[kind]().set(id); render();
      if (ctl) { $app.appendChild(ctl.wrap); body.scrollTop = top; ctl.wrap.style.pointerEvents = "none";
        // 새로 그린 화면이 한 번 칠해진 뒤에 내려가기 시작한다 — 그리는 시간 때문에 첫 움직임이 건너뛰지 않게
        requestAnimationFrame(() => requestAnimationFrame(() => { if (sheetCtl === ctl) closeModal(); })); }
      else { const el = document.getElementById(`fpk-${kind}`); if (el) el.focus({ preventScroll: true }); }
    },
    asgMove() {
      if (!asgUI) return;
      asgUI.move = !asgUI.move;
      const sw = document.getElementById("asg-mv");
      if (sw) { sw.classList.toggle("on", asgUI.move); sw.setAttribute("aria-pressed", String(asgUI.move)); }
    },
    asgDo() {
      if (!asgUI || !asgUI.pick) { toast("선생님을 골라 주세요."); return; }
      const p = pass(asgUI.pid);
      const prevTid = assigneeOf(p);
      // 잡힌 예약 넘기기 — 기존 «담당 넘기기» 규칙(1:1 회원 동의, 무응답이면 그 수업 자동 취소·횟수 안 깎임)을 회차마다 그대로 탄다
      const moving = asgUI.move && prevTid ? futureBookingsOfPass(p).filter((b) => { const s = slot(b.slotId); const c = s && cls(s.classId);
        return c && c.kind === "private" && slotTeacher(s) === prevTid && b.status === "booked" && !tchPendingOfSlot(s.id); }) : [];
      const stayN = prevTid ? futureBookingsOfPass(p).filter((b) => { const s = slot(b.slotId); const c = s && cls(s.classId);
        return c && c.kind === "private" && slotTeacher(s) === prevTid && b.status === "booked" && !moving.includes(b); }).length : 0;
      const res = assignSet(p, asgUI.pick, { byName: `${centerNameOf(passCenter(p))} 사장님`, moveN: moving.length, stayN });
      if (!res.ok) { toast(res.msg); return; }
      moving.forEach((b) => { const s = slot(b.slotId); const c = cls(s.classId);
        chgAsk({ id: nid("tc"), initiator: "center", kind: "teacher_change", subKind: "sub", classId: c.id, slotId: s.id, bookingId: b.id, memberId: b.memberId,
          teacherId: asgUI.pick, fromTeacherId: prevTid, date: s.date, time: s.time, reason: "assign", memo: `${p.name} 담당 변경`, at: stampOf(), status: "pending" }); });
      const tn = (teacher(asgUI.pick) || {}).name;
      const back = asgUI.back;
      asgUI = null;
      closeModal(); render();
      toast(`${memberName(p.memberId)} 회원 담당을 ${tn} 선생님으로 ${prevTid ? "바꿨어요" : "정했어요"} · 회원에게 알림이 갔어요.${moving.length ? ` 잡힌 예약 ${moving.length}건은 회원이 좋다고 하면 넘어가요.` : prevTid ? " 잡힌 예약은 원래 선생님이 그대로 해요." : ""}`);
      if (back && !cUnassignedRest().length) location.hash = "#/c/home";
    },
    // ── v2.84 멤버십 상태 변화(시연용) ──
    pdAsk(pid, type) {
      const p = pass(pid); if (!p || passCenter(p) !== DB.center.id) return;
      pdUI = { pid, type, opt: type === "extend" ? { days: 30 } : type === "add" ? { n: 5 } : type === "correct" ? { cutDays: 0, cut: 0 } : {} };
      modal(pdSheetHtml(p, type));
    },
    pdOpt(k, v) {
      if (!pdUI) return; pdUI.opt[k] = v;
      const mb = document.querySelector(".modal-body"); if (!mb) return;
      // 미리보기 글이 길어져 시트 높이가 바뀌면 위 끝이 한 번에 튄다 → 바뀐 만큼 transform 으로 되돌려 놓고 스프링으로 0까지(FLIP)
      const ctl = sheetCtl, sh = ctl && ctl.sheet, t0 = sh ? sh.getBoundingClientRect().top : 0;
      mb.innerHTML = pdSheetHtml(pass(pdUI.pid), pdUI.type);
      if (!sh || REDUCE.matches || ctl.anim) return;
      const d = t0 - sh.getBoundingClientRect().top;
      if (Math.abs(d) < 1) return;
      ctl.set(ctl.y + d);
      ctl.anim = spring({ from: ctl.y, to: 0, damping: 1, response: 0.3, onUpdate: ctl.set, onDone: () => (ctl.anim = null) });
    },
    pdDo() {
      if (!pdUI) return;
      const p = pass(pdUI.pid), type = pdUI.type;
      const r = pdApply(p, type, pdUI.opt);
      if (!r.ok) { toast(r.msg); return; }
      pdLast = { pid: r.np ? r.np.id : p.id, r };
      pdUI = null; closeModal();
      if (r.np) location.hash = `#/c/pass/${r.np.id}`;
      render();
      toast(`${PASS_EV[type]} 처리했어요${r.asg === "inherited" ? ". 직전 담당을 이어받았어요" : r.asg === "none" ? ". 담당이 없어 센터 할 일에 올렸어요" : r.asg === "revived" ? ". 지난 담당을 되살렸어요" : r.asg === "ended" ? ". 담당은 지난 담당으로 닫혔어요" : ""}${r.review ? ` · 정리 필요 예약 ${r.review}건` : ""}${r.canceled ? ` · 예약 ${r.canceled}건 취소` : ""}.`);
    },
    // ── v2.99 횟수가 모자란 수업 끝내기 ──
    shortAsk(rid, mode) {
      const r = DB.reports.find((x) => x.id === rid); if (!r) return;
      const b = DB.bookings.find((x) => x.id === r.bookingId), p = passForReport(r, b), s = slot(r.slotId) || slot(b.slotId);
      if (!mode) { modal(`<h3>남은 횟수가 없어요</h3>${faceWho("m", rpMid(r), `${esc(r.member)} · ${dlabel(s.date)} ${t12(s.time)} ${ttl(clsTitle(s.classId))}`)}
        <p>${esc(p.name)}에 뺄 횟수가 없어요. 어떻게 끝낼지 골라 주세요.</p>
        <button class="btn primary" onclick="App.shortDo('${rid}','add')">횟수 추가하고 끝내기</button>
        <button class="btn ghost mt8" onclick="App.shortDo('${rid}','none')">횟수 안 깎고 끝내기</button>
        <button class="btn ghost mt8" onclick="App.closeModal()">나중에</button>`); return; }
      modal(`<h3>${mode === "add" ? "횟수를 1회 추가하고 끝낼까요?" : "횟수를 안 깎고 끝낼까요?"}</h3>${faceWho("m", rpMid(r), `${esc(r.member)} · ${dlabel(s.date)} ${t12(s.time)} ${ttl(clsTitle(s.classId))}`)}
        <p>${mode === "add" ? `${esc(p.name)}에 1회를 넣고 바로 이 수업으로 1회 빼요. 추가한 1회는 기록에 남아요.` : `${esc(p.name)}의 횟수는 그대로 두고 이 수업만 끝내요.`}
          ${r.noshow ? "결석(노쇼) 처리로 끝나요." : `<b>${esc(tName(slotTeacher(s)))} 선생님 정산에는 1회가 들어가요.</b>`}</p>
        <div class="btn-row"><button class="btn ghost" onclick="App.closeModal()">돌아가기</button><button class="btn primary" onclick="App.shortDo('${rid}','${mode}')">끝내기</button></div>`);
    },
    // [SERVER] 횟수 추가·차감·정산 줄·상태 전환이 한 트랜잭션. 센터 권한만.
    shortDo(rid, mode) {
      const r = DB.reports.find((x) => x.id === rid);
      if (!r || !RP_OPEN.includes(r.status) || notMyCtr(r)) { closeModal(); render(); return; }
      const b = DB.bookings.find((x) => x.id === r.bookingId), p = passForReport(r, b);
      const from = r.status;
      if (!r.noshow && !isPast(slot(b.slotId))) { closeModal(); toast("아직 시작하지 않은 수업이에요."); return; }
      if (mode === "add" && (p.remaining <= 0 || repShort(r))) { applyLedger(p, 1, "count_add", "횟수 추가 1회 (모자란 수업 처리)"); p.total += 1; }
      let res;
      if (r.noshow && mode === "none") {
        b.cancelBy = "center"; b.cancelReason = "noshow_no_deduct";
        res = repTx(r, b, { report: { status: "noshow_no_deduct", deducted: false, label: "결석(노쇼) · 횟수 안 깎고 끝냄" }, booking: "canceled" }, { expect: from, event: "short_none", actor: "center" });
      } else if (r.noshow) {
        const led = applyLedger(p, -1, "noshow_forfeit_center", r.slotId ? slotDesc(slot(r.slotId)) : r.desc || "", { bookingId: r.bookingId, slotId: r.slotId });
        res = led.ok ? repTx(r, b, { report: { status: "noshow_final", label: "결석(노쇼) 처리 · 차감", deducted: true, method: "center_override" }, booking: "noshow_final" }, { expect: from, event: "short_add", actor: "center" }) : led;
      } else res = confirmTx(b, r, "center_override", { noDeduct: mode === "none" });
      if (!res.ok) { closeModal(); render(); toast("처리할 수 없어요. " + res.msg); return; }
      if (from === "disputed") r.disputeRejected = true;
      { const dj = from === "disputed", w = `${mode === "add" ? "센터가 1회를 넣고 이 수업으로 1회 뺐어요 · 남은 횟수 그대로" : "횟수는 빠지지 않았어요"}`;
        rpTell(r, dj ? "dispute_done" : "short_done", dj ? "이의가 받아들여지지 않았어요" : r.noshow ? "결석(노쇼)으로 끝났어요" : "수강 확인이 끝났어요", w,
          dj ? "회원 이의가 받아들여지지 않았어요" : r.noshow ? "결석(노쇼)으로 끝났어요" : "센터가 수강 확인을 끝냈어요", r.noshow ? "정산에는 안 들어가요" : "정산에 들어가요"); }
      audit("short_done", `${esc(r.member)} · ${esc(p.name)} 횟수 모자란 수업 ${mode === "add" ? "1회 추가하고 끝냄" : "횟수 안 깎고 끝냄"}`, { passId: p.id, reportId: r.id, mode });
      closeModal(); render();
      toast(`${r.member} 회원 수업을 끝냈어요. ${mode === "add" ? "1회 추가하고 뺐어요" : "횟수는 그대로예요"}${r.noshow ? "" : " · 선생님 정산에 들어갔어요"}.`);
    },
    fzSeen(id) { const l = cFreezeBks().filter((x) => !id || x.b.id === id); l.forEach(({ f, b }) => { f.seen = (f.seen || []).concat(b.id); }); render(); toast(l.length > 1 ? `${l.length}건을 취소로 두었어요.` : "취소로 두었어요."); },
    fzKeepOne(id) {
      const x = cFreezeBks().find((y) => y.b.id === id); if (!x) { render(); return; }
      const { p, f, b, s } = x;
      if (!bkRevive(p, b)) { toast("그 사이 자리가 찼거나 시간이 겹쳐 되살릴 수 없어요."); return; }
      f.canceled = f.canceled.filter((y) => y !== id); f.kept = (f.kept || []).concat(id);
      alertPush(b.memberId, "freeze", "취소됐던 수업을 그대로 하기로 했어요", `${sLine(s)}<br>멤버십은 멈춰 있지만 이 수업은 예정대로 진행해요.`, { passId: p.id, slotId: s.id });
      tTellSeat(b, s, "정지 중에도 진행");
      render(); toast("예약을 되살렸어요. 회원과 선생님에게 알림이 갔어요.");
    },
    rvKeep(id) { const b = DB.bookings.find((x) => x.id === id); if (!b || !b.review) return; b.review.done = "kept"; b.review.doneAt = stampOf(); render(); toast("그대로 두었어요. 예약은 예정대로 진행돼요."); },
    rvCancelAsk(id) {
      const b = DB.bookings.find((x) => x.id === id); if (!b) return; const s = slot(b.slotId);
      modal(`<h3>이 예약을 취소할까요?</h3>${faceWho("m", b.memberId, `${esc(memberName(b.memberId))} · ${dlabel(s.date)} ${t12(s.time)} ${ttl(clsTitle(s.classId))}`)}<p>회원에게 알림이 가고 횟수는 깎이지 않아요.</p>
        <div class="btn-row"><button class="btn ghost" onclick="App.closeModal()">돌아가기</button><button class="btn primary" onclick="App.rvCancel('${id}')">예약 취소</button></div>`);
    },
    rvCancel(id) {
      const b = DB.bookings.find((x) => x.id === id); if (!b) return; const s = slot(b.slotId);
      if (!releaseBks([b], { by: "center", reason: "pass_corrected" }).length) { closeModal(); render(); toast("이미 시작했거나 처리된 수업이라 취소할 수 없어요."); return; }
      alertPush(b.memberId, "center_cancel", "센터가 예약을 취소했어요", `${dlabel(s.date)} ${t12(s.time)} <b>${ttl(clsTitle(s.classId))}</b><br>멤버십 정정으로 쓸 수 있는 범위를 벗어났어요. 횟수는 깎이지 않았어요.`, { slotId: s.id, needAck: true });
      closeModal(); render(); toast("예약을 취소했어요. 회원에게 알림이 갔어요.");
    },
    // ── v2.84 퇴사 정리(센터) ──
    lvSet(k, v) { if (!lvUI) return; lvUI[k] = v; render(); },
    lvAll() { if (!lvUI) return; lvUI.all = !lvUI.all; render(); },
    lvPickAsk(kind, key) { if (!lvUI) return; lvUI.pk = { kind, key }; modal(lvPickHtml(kind, key)); },
    lvPick(tid) {
      if (!lvUI || !lvUI.pk) return;
      const { kind, key } = lvUI.pk;
      const a = affilById(lvUI.aid); const t = DB.teachers.find((x) => x.memberId === a.memberId); const L = leaveOfAffil(lvUI.aid);
      if (kind === "bulk") {
        const sc = L && L.status === "done" ? lvLeftovers(L, t.id) : tLeaveScope(t.id, null);
        sc.asgs.forEach((x) => { lvUI.mem[x.p.id] = tid; });
      } else if (tid) lvUI[kind][key] = tid; else delete lvUI[kind][key];
      lvUI.pk = null; closeModal(); render();
      if (kind === "bulk") toast(`담당 회원을 모두 ${tName(tid)} 선생님으로 골랐어요. 회원별로 바꿀 수 있어요.`);
    },
    lvDoAsk() {
      const a = affilById(lvUI.aid); const t = DB.teachers.find((x) => x.memberId === a.memberId);
      const sc = tLeaveScope(t.id, lvUI.mode === "date" ? lvUI.date : null);
      const nm = sc.asgs.filter((x) => lvUI.mem[x.p.id]).length, nc = sc.classes.filter((c) => lvUI.cls[c.id]).length;
      modal(`<h3>${lvUI.mode === "now" ? `${esc(t.name)} 선생님을 오늘로 퇴사 처리할까요?` : `${esc(t.name)} 선생님 ${dlabel(lvUI.date)} 퇴사 예정으로 정할까요?`}</h3>${faceWho("t", t.id)}
        <div class="card flat lv-res"><div class="pd-eff-r"><span class="muted">수업</span><b>${nc}개 넘김 · ${sc.classes.length - nc}개 담당 없음</b></div>
        <div class="pd-eff-r"><span class="muted">담당 회원</span><b>${nm}명 넘김 · ${sc.asgs.length - nm}명 담당 없음</b></div>
        <div class="pd-eff-r"><span class="muted">언제부터</span><b>${lvUI.mode === "now" ? "지금 바로" : `${dTie(addDays(lvUI.date, 1))}부터`}</b></div></div>
        <p class="muted small">${lvUI.mode === "now" ? "되돌릴 수 없어요. 못 넘긴 회원은 예약이 막히고 센터 할 일로 올라가요." : "예정일까지는 아무것도 바뀌지 않아요. 그 전에 바꾸거나 앞당기거나 취소할 수 있어요."}</p>
        <div class="btn-row"><button class="btn ghost" onclick="App.closeModal()">돌아가기</button><button class="btn primary" onclick="App.lvDo()">${lvUI.mode === "now" ? "즉시 퇴사 처리" : "퇴사 예정으로 정하기"}</button></div>`);
    },
    lvDo() {
      const a = affilById(lvUI.aid); const t = DB.teachers.find((x) => x.memberId === a.memberId);
      const L = { id: nid("lv"), affilId: a.id, teacherId: t.id, centerId: DB.center.id, mode: lvUI.mode, date: lvUI.mode === "date" ? lvUI.date : DB.TODAY, status: "planned",
        by: "center", at: stampOf(), plan: { cls: Object.assign({}, lvUI.cls), mem: Object.assign({}, lvUI.mem) }, centerSeen: true };
      leaveRows().push(L);
      if (L.mode === "now") { leaveRun(L); tAlertPush(t.id, "leave_done", `${esc(DB.center.name)}에서 퇴사 처리됐어요`, "앞으로 수업·담당 회원은 센터가 넘겨요. 지난 수업과 정산 기록은 그대로 볼 수 있어요.", "#/t/settings/centers", { info: true }); }
      else { tAlertPush(t.id, "leave_plan", `${dTie(L.date)}까지 근무로 퇴사가 잡혔어요`, `${esc(DB.center.name)} · 그날까지 수업 그대로예요.`, "#/t/settings/centers");
        audit("teacher_leave_plan", `${esc(t.name)} 선생님 퇴사 예정 (${L.date}까지 근무)`, { leaveId: L.id }); }
      closeModal(); render();
      toast(L.mode === "now" ? `${t.name} 선생님 퇴사 처리했어요. 수업 ${L.result.cls}개·회원 ${L.result.mem}명 넘김, 담당 없음 ${L.result.memNone}명.` : `${dlabel(L.date)} 퇴사 예정으로 정했어요. 그날까지는 그대로예요.`);
    },
    lvPlanSave() {
      const L = leaveOfAffil(lvUI.aid); if (!L || L.status !== "planned") return;
      L.plan = { cls: Object.assign({}, lvUI.cls), mem: Object.assign({}, lvUI.mem) }; L.centerSeen = true;
      render(); toast(`넘길 사람을 저장했어요. ${dlabel(addDays(L.date, 1))}에 이대로 넘어가요.`);
    },
    lvDateEdit() { lvUI.dateEdit = !lvUI.dateEdit; render(); },
    lvDateSave() {
      const L = leaveOfAffil(lvUI.aid); if (!L || L.status !== "planned") return;
      const old = L.date; L.date = lvUI.date; lvUI.dateEdit = false; L.centerSeen = true;
      tAlertPush(L.teacherId, "leave_plan", `퇴사 예정일이 ${dlabel(L.date)}로 바뀌었어요`, `기존 ${dlabel(old)} → ${dTie(L.date)}까지 근무`, "#/t/settings/centers");
      audit("teacher_leave_date", `${esc(tName(L.teacherId))} 선생님 퇴사 예정일 ${old} → ${L.date}`, { leaveId: L.id });
      render(); toast(`퇴사 예정일을 ${dlabel(L.date)}로 바꿨어요.`);
    },
    lvNowAsk() {
      const L = leaveOfAffil(lvUI.aid);
      modal(`<h3>즉시 퇴사로 앞당길까요?</h3><p>${dTie(L.date)}까지 기다리지 않고 <b>오늘로</b> 끝내요. 지금 이후 수업·담당 회원을 저장한 대로 바로 넘기고, 못 넘긴 회원은 담당 없음이 돼요.</p>
        <div class="btn-row"><button class="btn ghost" onclick="App.closeModal()">돌아가기</button><button class="btn primary" onclick="App.lvNow()">즉시 퇴사 처리</button></div>`);
    },
    lvNow() {
      const L = leaveOfAffil(lvUI.aid); if (!L || L.status !== "planned") return;
      L.plan = { cls: Object.assign({}, lvUI.cls), mem: Object.assign({}, lvUI.mem) };
      L.planDate = L.date; L.mode = "now"; L.date = DB.TODAY; L.centerSeen = true;
      const r = leaveRun(L);
      closeModal(); render(); toast(`즉시 퇴사로 처리했어요. 수업 ${r.cls}개·회원 ${r.mem}명 넘김, 담당 없음 ${r.memNone}명.`);
    },
    lvCancelAsk() {
      modal(`<h3>퇴사 예정을 취소할까요?</h3><p>계속 재직하는 것으로 돌아가요. 수업·담당·예약은 하나도 바뀌지 않아요.</p>
        <div class="btn-row"><button class="btn ghost" onclick="App.closeModal()">돌아가기</button><button class="btn primary" onclick="App.lvCancel()">퇴사 예정 취소</button></div>`);
    },
    lvCancel() {
      const L = leaveOfAffil(lvUI.aid); if (!L || L.status !== "planned") return;
      L.status = "canceled"; L.canceledAt = stampOf();
      tAlertPush(L.teacherId, "leave_cancel", "퇴사 예정이 취소됐어요", `${esc(DB.center.name)} · 계속 재직이에요.`, "#/t/settings/centers");
      audit("teacher_leave_cancel", `${esc(tName(L.teacherId))} 선생님 퇴사 예정 취소`, { leaveId: L.id });
      lvUI = null; closeModal(); render(); toast("퇴사 예정을 취소했어요. 계속 재직이에요.");
    },
    lvSim(which) {
      const L = leaveOfAffil(lvUI.aid); if (!L || L.status !== "planned") return;
      L.plan = { cls: Object.assign({}, lvUI.cls), mem: Object.assign({}, lvUI.mem) };
      if (which === "before") {
        const n = sweepLeaves(addDays(L.date, -1));
        const sc = tLeaveScope(L.teacherId, null);
        lvUI.simMsg = `<b>${dlabel(addDays(L.date, -1))}(예정일 전날)</b><br>넘어간 것 ${n}건. ${esc(tName(L.teacherId))} 선생님 재직 중 · 담당 회원 ${sc.asgs.length}명·수업 ${sc.classes.length}개 그대로예요.`;
        render(); return;
      }
      const day = addDays(L.date, 1);
      sweepLeaves(day);
      lvUI.simMsg = null;
      render(); toast(`${dlabel(day)}(예정일 다음 날)에 ${tName(L.teacherId)} 선생님이 퇴사 처리됐어요. 수업 ${L.result.cls}개·회원 ${L.result.mem}명 넘김, 담당 없음 ${L.result.memNone}명.`);
    },
    lvAfter() {
      const L = leaveOfAffil(lvUI.aid); if (!L || L.status !== "done") return;
      const lo = lvLeftovers(L, L.teacherId);
      const from = L.mode === "now" ? DB.TODAY : (addDays(L.endedOn, 1) > DB.TODAY ? addDays(L.endedOn, 1) : DB.TODAY);
      let nc = 0, nm = 0, nb = 0;
      const dests = lo.bks.map((b) => ({ b, d: leaveBkDest({ cls: lvUI.cls, mem: lvUI.mem }, b) }));
      lo.classes.forEach((c) => { const nt = lvUI.cls[c.id]; if (nt && tActiveById(nt, L.centerId)) { const r = tchChange(c, nt, from, "resign", `${tName(L.teacherId)} 선생님 퇴사 인계`, { cutNow: from === DB.TODAY, noAsg: true }); if (r.ok) nc++; } });
      lo.asgs.forEach(({ p }) => { const nt = lvUI.mem[p.id]; if (nt && tActiveById(nt)) { const r = assignSet(p, nt, { byName: `${centerNameOf(L.centerId)} 사장님`, note: "퇴사 인계" }); if (r.ok) nm++; } });
      dests.forEach(({ b, d }) => { if (d.kind !== "mem" || !tActiveById(d.tid) || b.status !== "booked") return; const s = slot(b.slotId);
        if (tchPendingOfSlot(s.id) || slotTeacher(s) !== L.teacherId) return;
        tTell(d.tid, "sub_ask", `${sLine(s)} · ${esc(memberName(b.memberId))}님`, SUB_ASK_T(s));
        chgAsk({ id: nid("tc"), initiator: "center", kind: "teacher_change", subKind: "sub", classId: s.classId, slotId: s.id, bookingId: b.id, memberId: b.memberId,
          teacherId: d.tid, fromTeacherId: L.teacherId, date: s.date, time: s.time, reason: "assign", memo: `${tName(L.teacherId)} 선생님이 퇴사해 새 담당에게 넘김`, at: stampOf(), status: "pending" }); nb++; });
      L.centerSeen = true; lvUI.cls = {}; lvUI.mem = {};
      L.result.cls = (L.result.cls || 0) + nc; L.result.mem = (L.result.mem || 0) + nm; L.result.memNone = Math.max(0, (L.result.memNone || 0) - nm);
      L.result.bkCls = (L.result.bkCls || 0) + dests.filter((x) => x.d.kind === "cls").length; L.result.bkMem = (L.result.bkMem || 0) + nb; L.result.bkNone = leaveOrphanBks(L).length;
      render(); toast(`넘겼어요. 수업 ${nc}개·회원 ${nm}명${nb ? `·예약 ${nb}건(회원 동의)` : ""}.`);
    },
    lvSeen() { const L = leaveOfAffil(lvUI.aid); if (L) L.centerSeen = true; render(); toast("확인했어요."); },
    // ── v2.84 선생님 본인 퇴사 ──
    tlvSet(k, v) { if (!tlvUI) return; tlvUI[k] = v; render(); },
    tlvDoAsk() {
      const U = tlvUI;
      modal(`<h3>${U.mode === "now" ? "오늘로 퇴사할까요?" : `${dTie(U.date)}까지 근무하고 퇴사할까요?`}</h3>
        <p>${U.mode === "now" ? "센터에 바로 알림이 가요. 담당 회원·남은 예약은 센터가 다른 선생님에게 넘겨요. 넘기기 전까지 회원 예약이 막혀요." : "그날까지 수업은 그대로예요. 센터에 알림이 가고, 센터가 다음 날부터 맡을 선생님을 정해요. 예정일은 나중에 바꾸거나 취소할 수 있어요."}</p>
        <div class="btn-row"><button class="btn ghost" onclick="App.closeModal()">돌아가기</button><button class="btn primary" onclick="App.tlvDo()">${U.mode === "now" ? "퇴사하기" : "퇴사 예정 신청"}</button></div>`);
    },
    tlvDo() {
      const U = tlvUI; const a = affilById(U.aid); const t = teacher(DB.me.teacher);
      if (!a || !t || a.status !== "active") { closeModal(); return; }
      const L = { id: nid("lv"), affilId: a.id, teacherId: t.id, centerId: a.centerId, mode: U.mode, date: U.mode === "date" ? U.date : DB.TODAY, status: "planned",
        by: "self", at: stampOf(), plan: { cls: {}, mem: {} }, centerSeen: false };
      leaveRows().push(L);
      cAlertPush("teacher_leave", U.mode === "now" ? `${esc(t.name)} 선생님이 오늘로 퇴사했어요` : `${esc(t.name)} 선생님이 ${dTie(L.date)}까지 근무하고 퇴사해요`,
        U.mode === "now" ? "담당 회원·남은 예약을 다른 선생님에게 넘겨 주세요. 넘기기 전까지 그 회원들은 예약이 막혀요." : "그날까지 수업은 그대로예요. 다음 날부터 맡을 선생님을 퇴사 정리에서 정해 주세요.", `#/c/leave/${a.id}`, "퇴사 정리", { centerId: a.centerId });
      if (U.mode === "now") leaveRun(L);
      else audit("teacher_leave_plan", `${esc(t.name)} 선생님 본인 퇴사 신청 (${L.date}까지 근무)`, { leaveId: L.id });
      closeModal(); render(); toast(U.mode === "now" ? "퇴사했어요. 센터에 알림이 갔어요. 기록은 그대로 남아요." : `${dTie(L.date)}까지 근무로 퇴사를 신청했어요. 센터에 알림이 갔어요.`);
    },
    tlvDateEdit() { tlvUI.dateEdit = !tlvUI.dateEdit; render(); },
    tlvDateSave() {
      const L = leaveOfAffil(tlvUI.aid); if (!L || L.status !== "planned") return;
      const old = L.date; L.date = tlvUI.date; tlvUI.dateEdit = false;
      cAlertPush("teacher_leave", `${esc(tName(L.teacherId))} 선생님 퇴사 예정일이 바뀌었어요`, `${dlabel(old)} → <b>${dTie(L.date)}</b>까지 근무`, `#/c/leave/${L.affilId}`, "퇴사 정리", { centerId: L.centerId });
      render(); toast(`퇴사 예정일을 ${dlabel(L.date)}로 바꿨어요. 센터에 알림이 갔어요.`);
    },
    tlvNowAsk() {
      modal(`<h3>오늘로 앞당겨 퇴사할까요?</h3><p>센터에 바로 알림이 가요. 센터가 정해 둔 선생님이 있으면 그대로 넘어가고, 없으면 담당 회원은 예약이 막혀요.</p>
        <div class="btn-row"><button class="btn ghost" onclick="App.closeModal()">돌아가기</button><button class="btn primary" onclick="App.tlvNow()">오늘로 퇴사</button></div>`);
    },
    tlvNow() {
      const L = leaveOfAffil(tlvUI.aid); if (!L || L.status !== "planned") return;
      L.planDate = L.date; L.mode = "now"; L.date = DB.TODAY; L.centerSeen = false;
      leaveRun(L);
      cAlertPush("teacher_leave", `${esc(tName(L.teacherId))} 선생님이 퇴사를 오늘로 앞당겼어요`, "남은 수업·담당 회원을 확인해 주세요.", `#/c/leave/${L.affilId}`, "퇴사 정리", { centerId: L.centerId });
      closeModal(); render(); toast("오늘로 퇴사했어요. 센터에 알림이 갔어요.");
    },
    tlvCancel() {
      const L = leaveOfAffil(tlvUI.aid); if (!L || L.status !== "planned") return;
      L.status = "canceled"; L.canceledAt = stampOf();
      cAlertPush("teacher_leave", `${esc(tName(L.teacherId))} 선생님이 퇴사 예정을 취소했어요`, "계속 재직이에요. 수업·담당은 그대로예요.", `#/c/teachers`, "선생님 관리", { centerId: L.centerId });
      tlvUI = null; render(); toast("퇴사 예정을 취소했어요.");
    },
    // 새 담당 회원의 첫 수업 — 그 회원·멤버십이 골라진 채로 수업 만들기가 열린다
    tFirstBook(id) { const a = (DB.tAlerts || []).find((x) => x.id === id && x.teacherId === DB.me.teacher), p = a && pass(a.pid); if (!p) return;
      ccPre = pkKey(p.memberId, p.id); location.hash = "#/t/create"; },
    tAlertAck(id) { const a = (DB.tAlerts || []).find((x) => x.id === id && x.teacherId === DB.me.teacher); if (a) { a.ack = a.seen = true; render(); toast("확인했어요."); } },
    tMemTab(k) { tMemTab = k === "done" ? "done" : "on"; tMemQ = ""; render(); },
    tMemCtr(cid) { tMemCtr = cid || null; render(); const on = document.querySelector("#tm-ctrs .chip.on"); if (on) on.focus({ preventScroll: true }); },
    tMemFind(q) {
      const k = (tMemQ = String(q || "").trim());
      let any = 0;
      document.querySelectorAll("#tm-list .asg-mem").forEach((el) => { const hit = !k || (el.dataset.q || "").includes(k); el.hidden = !hit; if (hit) any++; });
      const none = document.getElementById("tm-none"); if (none) none.hidden = !!any;
    },
    tchMemberAccept(nid0) {
      const n = DB.negos.find((x) => x.id === nid0);
      if (!n || n.memberId !== DB.me.member || n.status !== "pending") return;
      if (negoState(n) === "expired") { toast("답변 기한이 지나 종료된 요청이에요."); render(); return; }
      const c = cls(n.classId);
      if (!c || c.status === "closed") { n.status = "canceled"; n.canceledBy = "system"; render(); toast("그만한 수업이라 처리할 수 없어요."); return; }
      if (n.subKind === "sub") {
        const s = slot(n.slotId);
        if (!s || s.status !== "scheduled") { n.status = "canceled"; n.canceledBy = "system"; render(); toast("이 수업이 취소돼 처리할 수 없어요."); return; }
        const res = subAssign(s, n.teacherId, n.reason, n.memo);
        if (!res.ok) { toast(res.msg); return; }
      }
      // v2.99: 새 선생님이 좋다고 했으면 이 수업에 쓰는 1:1 멤버십의 담당도 함께 넘어간다 — 안 그러면 다음 예약이 막힌다. 보관하던 요청도 이때 새 담당에게 간다.
      let asgN = 0;
      reqMove(() => {
        n.status = "accepted"; n.closedAt = stampOf(); n.closedBy = "accepted";
        if (n.subKind === "class") tchAsgs(c, n.fromTeacherId).filter((p) => p.memberId === n.memberId && c.teacherId === n.teacherId)
          .forEach((p) => { if (assignSet(p, n.teacherId, { byName: `${centerNameOf(classCenter(c))} 사장님`, note: "수업 담당 변경 · 회원 동의" }).ok) asgN++; });
      });
      const sA = n.slotId && slot(n.slotId), nT = esc(tName(n.teacherId));
      if (n.subKind === "class" && !asgN) tTell(n.teacherId, "cls_ok", `<b>${ttl(c.title)}</b> · ${esc(memberName(n.memberId))}님`, { one: `${esc(memberName(n.memberId))} 회원이 담당 변경에 좋다고 했어요`, many: (k) => `담당 변경에 좋다고 한 회원 ${k}명`, go: "#/t/members", cid: classCenter(c) });
      cTell("tch_yes", `${esc(memberName(n.memberId))} 회원이 좋다고 했어요`, n.subKind === "sub" ? `${sLine(sA)} · ${nT} 선생님이 해요` : `<b>${ttl(c.title)}</b> · ${dTie(n.date)}부터 ${nT} 선생님이 맡아요`, sA ? `#/c/slot/${sA.id}` : `#/c/class/${c.id}`, "수업 보기", classCenter(c));
      audit("teacher_change_accepted", `${n.subKind === "sub" ? "대강" : "담당 교체"} 회원 동의 (${esc(memberName(n.memberId))} 회원)`,
        { negoId: n.id, classId: n.classId, slotId: n.slotId, memberId: n.memberId });
      render();
      toast(n.subKind === "sub" ? `좋다고 했어요. 이 수업은 ${(teacher(n.teacherId) || {}).name} 선생님이 진행해요.`
        : `좋다고 했어요. ${dTie(n.date)}부터 ${(teacher(n.teacherId) || {}).name} 선생님이 담당해요.${asgN ? " 1:1 담당 선생님도 함께 바뀌었어요." : ""}`);
    },
    tchMemberDeclineAsk(nid0) {
      const n = DB.negos.find((x) => x.id === nid0);
      if (!n || negoState(n) !== "pending") return;
      modal(`<h3>동의하지 않을까요?</h3>
        <p>${n.subKind === "sub"
          ? `안 된다고 하면 <b>이 수업 예약이 취소돼요.</b> 아직 차감 전이라 <b>횟수는 깎이지 않아요.</b> 다른 수업으로 다시 예약할 수 있어요.`
          : `안 된다고 하면 <b>${dlabel(n.date)} 이후 이 수업 예약이 취소돼요.</b> 멤버십은 그대로 남아서 다른 수업에 쓸 수 있고, 환불도 요청할 수 있어요.`}</p>
        <div class="field"><label for="tc-dr">사유 (선생님·센터에 전달돼요)</label><input type="text" id="tc-dr" placeholder="예: 담당 선생님이 바뀌면 계속하기 어려워요"></div>
        <div class="btn-row"><button class="btn ghost" onclick="App.closeModal()">돌아가기</button>
        <button class="btn primary" onclick="App.tchMemberDecline('${nid0}')">동의하지 않기</button></div>`);
    },
    tchMemberDecline(nid0) {
      const n = DB.negos.find((x) => x.id === nid0);
      if (!n || n.status !== "pending") return;
      n.declineReason = clean(gv("tc-dr")).trim() || "담당 선생님 변경에 동의하지 않았어요";
      n.status = "declined";
      sweepTeacherChange(); // 거절의 «후처리»(회차·예약 취소)는 스위퍼 한 곳에만 둔다 — 무응답과 같은 경로
      closeModal(); render();
      toast(n.subKind === "sub" ? "동의하지 않았어요. 이 수업 예약은 취소됐어요. 횟수는 깎이지 않아요."
        : "동의하지 않았어요. 이 수업의 앞으로 예약은 취소됐어요. 멤버십은 그대로 남아요.");
    },

    book(slotId) {
      const s = slot(slotId);
      if (!s || s.status === "canceled") { toast("취소된 수업이라 예약할 수 없어요."); return; } 
      const c = cls(s.classId);
      // v2.25: 회원이 «변경»으로 고른 수업권이 있으면 그것으로, 없으면 만료 임박 순 자동 선택 — v2.99: 그 멤버십의 남은 횟수까지 같은 검사로
      const pick = chosenPass(`s:${slotId}`, eligiblePasses(c, DB.me.member, s.date));
      const g = bookGuard(c, DB.me.member, { date: s.date, passId: pick ? pick.id : null });
      if (!g.ok) { toast(g.msg); return; }
      if (isPast(s)) { toast("지난 수업은 예약할 수 없어요."); return; }
      // 같은 회차 중복 예약·대기 차단
      if (DB.bookings.some((b) => b.slotId === slotId && b.memberId === DB.me.member && ACTIVE.includes(b.status))) { toast("이미 이 수업에 예약·대기가 있어요."); return; }
      if (seatHeld(slotId) >= c.capacity) { toast(seatCount(slotId) < c.capacity ? "먼저 기다린 분에게 물어보는 중이라 지금은 예약할 수 없어요." : "정원이 마감됐어요."); render(); return; }
      const up = g.pass;
      const finish = () => {
        if (passFree(up) <= 0) { toast(FULL_MSG_M); return; } // 겹침 확인 창을 띄워 둔 사이 다른 예약이 먼저 잡힌 경우
        // 취소규정을 예약 시점에 스냅샷
        const nb = { id: nid("bk"), slotId, memberId: DB.me.member, usedBy: DB.me.member, passId: up.id, status: "booked", policySnap: snapPolicy() }; // v2.72 usedBy=실사용자
        DB.bookings.push(nb); tTellSeat(nb, s);
        // v2.74: 예약 직후엔 «다가오는 예약»을 연 채 방금 예약을 맨 위에 «방금 예약»으로 — «해야 할 일»로 착지해 예약이 안 보이던 문제
        mJustBooked = nb.id; mLandCat = "act";
        toast(`예약됐어요 · ${dlabel(s.date)} ${t12(s.time)}`);
        location.hash = "#/m/book/mine";
      };
      // v2.33: 회원 본인 일정이 겹치면 경고만 — 차단하지 않는다.
      const mh = memberBusyAt(DB.me.member, s.date, s.time, c.duration, []);
      if (mh.length) { overlapAsk([], finish, { mHits: mh, anon: true }); return; }
      finish();
    },
    joinWaitlist(slotId) {
      const s = slot(slotId);
      if (!s || s.status === "canceled") { toast("취소된 수업이라 대기할 수 없어요."); return; } 
      const c = cls(s.classId);
      if (isPrivateClass(c)) { toast("1:1 수업은 대기를 받지 않아요."); return; } // v2.59: 정원 1 그룹도 동일
      if (!DB.policy.waitlist) { toast("이 센터는 대기를 받지 않아요."); return; }
      if (isPast(s)) { toast("지난 수업은 대기할 수 없어요."); return; } 
      const pick = chosenPass(`s:${slotId}`, eligiblePasses(c, DB.me.member, s.date));
      const g = bookGuard(c, DB.me.member, { date: s.date, passId: pick ? pick.id : null });
      if (!g.ok) { toast(g.msg); return; }
      if (seatHeld(slotId) < c.capacity) { toast("아직 자리가 있어요. 바로 예약해 주세요."); render(); return; } 
      if (DB.bookings.some((b) => b.slotId === slotId && b.memberId === DB.me.member && ACTIVE.includes(b.status))) { toast("이미 이 수업에 예약·대기가 있어요."); return; }
      const pos = waitBk(slotId).length + 1;
      const up = g.pass;
      const nb = { id: nid("bk"), slotId, memberId: DB.me.member, usedBy: DB.me.member, passId: up.id, status: "waitlisted", pos, policySnap: snapPolicy() };
      DB.bookings.push(nb);
      mJustBooked = nb.id; mLandCat = "act";
      toast(`대기 ${pos}번으로 등록됐어요. 자리가 나면 알려드릴게요!`);
      location.hash = "#/m/book/mine";
    },
    // 일정 요청 — 회차·예약을 만들지 않고 선생님 인박스로
    requestArrange(classId, force) {
      const c = cls(classId);
      const d = (document.getElementById("arr-date") || { value: "" }).value;
      const t = (document.getElementById("arr-time") || { value: "" }).value;
      if (!d || !t) { toast("희망 날짜와 시간을 골라 주세요."); return; }
      const g = bookGuard(c, DB.me.member, { date: d }); // v2.59: 유효 기준일 = 희망 수업일
      if (!g.ok) { toast(g.msg); return; }
      const st = arrState(c); st.date = d; st.time = t;
      const { sel: up, bad } = arrPass(c); // v2.94: 화면에 보인 멤버십 그대로 — 안 맞으면 다른 권으로 몰래 보내지 않는다
      if (!up || bad) { toast("고른 시간에는 이 멤버십을 쓸 수 없어요. 시간을 다시 골라 주세요."); return; }
      if (passFree(up) <= 0) { toast(FULL_MSG_M); return; }
      if (new Date(`${d}T${t}:00+09:00`) <= NOW) { toast("지난 일시로는 요청할 수 없어요."); return; }
      if (mArrs().some((a) => a.classId === classId && a.memberId === DB.me.member && a.status === "pending" && a.date === d && a.time === t)) { toast("같은 일시로 보낸 요청이 이미 있어요."); return; }
      // v2.77 회원: 같은 수업에 답 기다리는 요청이 이미 있으면 한 번 묻는다(막지는 않음)
      const prev = force ? null : mArrs().find((a) => a.classId === classId && a.memberId === DB.me.member && a.kind !== "change" && negoState(a) === "pending");
      if (prev) {
        modal(`<h3>이미 기다리는 요청이 있어요</h3><p>${dlabel(prev.date)} ${t12(prev.time)} 요청${mHeld(prev) ? "은 담당 선생님이 정해지면 전달돼요." : `에 ${esc(tName(c.teacherId))} 선생님이 아직 답하지 않았어요.`}<br>${dlabel(d)} ${t12(t)} 요청을 하나 더 보낼까요?</p>
          <div class="btn-row"><button class="btn ghost" onclick="App.closeModal()">안 보낼게요</button>
          <button class="btn primary" onclick="App.closeModal();App.requestArrange('${classId}',1)">하나 더 보내기</button></div>`);
        return;
      }
      const note = clean((document.getElementById("arr-note") || { value: "" }).value).trim();
      const send = () => {
        DB.negos.push({ id: nid("ar"), initiator: "member", kind: "request", classId, teacherId: c.teacherId,
          memberId: DB.me.member, passId: up.id, date: d, time: t, status: "pending", note, at: stampOf() });
        toast(`${tName(c.teacherId)} 선생님에게 예약 요청을 보냈어요. 좋다고 하면 예약돼요.`);
        mLandCat = "act"; // v2.76 (v2.71): «다가오는 예약이 없어요»로 떨어져 요청이 안 된 줄 알던 문제 — 보낸 요청 묶음에 착지
        location.hash = "#/m/book/mine";
      };
      // v2.33: 선생님 겹침·회원 본인 겹침을 한 모달에 모아 확인만 받는다 — 차단 아님.
      const hits = overlapSlots(c.teacherId, d, t, c.duration, []);
      const mh = memberBusyAt(DB.me.member, d, t, c.duration, []);
      if (hits.length || mh.length) { overlapAsk(hits, send, { mHits: mh, anon: true }); return; }
      send();
    },
    arrangeCancel(arId) {
      const a = DB.arranges.find((x) => x.id === arId);
      if (!a || negoState(a) !== "pending") { toast("이미 처리됐거나 기한이 지난 요청이에요."); render(); return; } // v2.58: 무반응 대신 안내
      a.status = "canceled"; a.canceledBy = "member"; // v2.30: 같은 canceled라도 «누가 접었는지»를 남긴다
      render();
      toast(a.kind === "change" ? "변경 요청을 취소했어요. 원래 예약은 그대로예요." : "예약 요청을 취소했어요.");
    },

    // ══ v2.36: 회원발 «일정 변경 요청» (1:1 전용) ══
    // 지금까지 회원이 확정 예약의 시간을 바꾸려면 «취소 후 재예약»밖에 없었고, 취소 기한이 지나면 횟수가 깎였다.
    // 이 기능은 그 구멍을 메우는 것이라 «어느 경로로도 횟수가 깎이지 않는다»가 첫 번째 규칙이다.
    //   보냄 → 대기 중 → 선생님 수락 시 예약이 그 시간으로 «이동»(기존 회차 정리 + 새 회차 생성, 차감 없음)
    //                 → 거절·만료·취소 시 원래 예약 그대로 유지(차감 없음)
    // 상태머신·저장소는 선생님발 «일정 변경 제안»과 같다(DB.negos · kind "change"). 방향만 initiator로 갈린다.
    mchAsk(bkId) {
      const b = DB.bookings.find((x) => x.id === bkId);
      if (!b || b.status !== "booked" || b.memberId !== DB.me.member) { toast("예약된 수업만 시간 변경을 요청할 수 있어요."); return; }
      const s = slot(b.slotId); const c = cls(s.classId);
      if (!isPrivateClass(c)) { toast(CHANGE_GROUP_HINT); return; }
      if (isPast(s)) { toast("이미 지난 수업이라 시간을 바꿀 수 없어요."); return; }
      if (pendingChangeFor(bkId)) { toast("이 예약에는 답을 기다리는 변경 요청이 이미 있어요."); return; }
      const tid = chgTid(b);
      mchCtx = { c, slotId: s.id, tid };
      // v2.57: 기본은 1쌍만 — 2·3번째는 «+ 희망 시간 추가»로 펼치고 ×로 접는다(입력값도 함께 비움).
      modal(`<h3>시간 변경 요청</h3><p><b>${ttl(c.title)}</b> · 지금 일정 ${dlabel(s.date)} ${t12(s.time)}<br>
        ${tid ? `희망하는 시간을 알려 주시면 ${esc(tName(tid))} 선생님이 확인하고 답해요.` : "담당 선생님 배정 중이에요. 희망하는 시간을 보내 두면 정해진 선생님에게 전달돼요."}</p>
        <div class="field mt12"><label>희망 일시 (최대 3개)</label>
          ${spHtml("mc", { date: s.date < DB.TODAY ? DB.TODAY : s.date, multi: 3, ins: [0, 1, 2].map((i) => ["mc-d" + i, "mc-t" + i]), teacherId: tid || c.teacherId, duration: c.duration, exclude: [s.id], onChange: "mchSync()" })}
          <div class="hint">여러 개 골라 두면 선생님이 되는 시간을 골라 예약해요. 다시 누르면 빠져요.</div></div>
        <div id="mc-ov"></div>
        <div class="field"><label>사유 (선택 · 선생님에게 전달)</label>
          <textarea id="mc-note" rows="2" placeholder="예: 그날 회사 일정이 생겼어요" style="width:100%;border:1px solid var(--border-strong);border-radius:12px;padding:12px" aria-label="취소 사유 (선택)"></textarea></div>
        <p class="muted small">선생님이 좋다고 하면 예약이 그 시간으로 옮겨져요. 안 된다고 하거나 답이 없어도 <b>지금 예약과 남은 횟수는 그대로</b>예요.</p>
        <div class="btn-row"><button class="btn ghost" onclick="App.closeModal()">돌아가기</button>
        <button class="btn primary" onclick="App.mchSend('${bkId}')">변경 요청 보내기</button></div>`);
    },
    // v2.33 규칙 재사용: 선생님 일정과 겹치면 폼 안에서 미리 알려 준다(차단 아님 — 보낼 수는 있다).
    mchSync() {
      const box = document.getElementById("mc-ov");
      if (!box || !mchCtx) return;
      const c = mchCtx.c;
      const hit = mchCtx.tid && mchRead().some((o) => overlapSlots(mchCtx.tid, o.date, o.time, c.duration, [mchCtx.slotId]).length);
      box.innerHTML = hit ? `<div class="banner warn">${icb("info")}<span>${ARR_OV_MSG}</span></div>` : "";
    },
    mchSend(bkId) {
      const b = DB.bookings.find((x) => x.id === bkId);
      if (!b || b.status !== "booked" || b.memberId !== DB.me.member) { closeModal(); toast("예약된 수업만 시간 변경을 요청할 수 있어요."); return; }
      const s = slot(b.slotId); const c = cls(s.classId);
      if (!isPrivateClass(c)) { closeModal(); toast(CHANGE_GROUP_HINT); return; }
      if (pendingChangeFor(bkId)) { closeModal(); toast("이 예약에는 답을 기다리는 변경 요청이 이미 있어요."); return; }
      const raw = mchRead();
      if (!raw.length) { toast("희망 일시를 하나 이상 입력해 주세요. 날짜와 시간을 모두 골라야 해요."); return; }
      if (raw.some((o) => new Date(`${o.date}T${o.time}:00+09:00`) <= NOW)) { toast("이미 지난 시간은 희망 일시로 보낼 수 없어요."); return; }
      if (raw.some((o) => o.date === s.date && o.time === s.time)) { toast("지금 예약과 같은 시간이 들어 있어요. 다른 시간을 골라 주세요."); return; }
      const late = raw.map((o) => moveBlock(b, o.date)).find(Boolean);
      if (late) { toast(late); return; }
      const tid = chgTid(b);
      const key = (o) => o.date + o.time;
      const opts = raw.filter((o, i) => raw.findIndex((x) => key(x) === key(o)) === i)
        .sort((x, y) => key(x).localeCompare(key(y)));
      const note = clean((document.getElementById("mc-note") || { value: "" }).value).trim();
      const send = () => {
        DB.negos.push({ id: nid("mc"), initiator: "member", kind: "change", classId: c.id, teacherId: tid || c.teacherId, memberId: DB.me.member,
          bookingId: bkId, origDesc: `${dlabel(s.date)} ${t12(s.time)}`, date: opts[0].date, time: opts[0].time, opts,
          note, status: "pending", at: stampOf() });
        closeModal(true); render();
        toast(tid ? `${tName(tid)} 선생님에게 변경 요청을 보냈어요. 답이 올 때까지 지금 예약은 그대로예요.` : "변경 요청을 보관했어요. 담당 선생님이 정해지면 그 선생님에게 전달돼요. 지금 예약은 그대로예요.");
      };
      // 겹침은 «경고 후 강행»(v2.33). 선생님 일정 + 회원 본인 다른 예약을 한 모달로 합쳐 알린다.
      const hits = [], mh = [];
      opts.forEach((o) => {
        if (tid) overlapSlots(tid, o.date, o.time, c.duration, [s.id]).forEach((x) => { if (!hits.some((y) => y.id === x.id)) hits.push(x); });
        memberBusyAt(DB.me.member, o.date, o.time, c.duration, [b.id]).forEach((x) => { if (!mh.some((y) => y.id === x.id)) mh.push(x); });
      });
      if (hits.length || mh.length) { overlapAsk(hits, send, { mHits: mh, anon: true }); return; }
      send();
    },
    // 선생님: 수락 — 희망 일시가 여러 개면 어느 시간으로 옮길지 고른다. 고른 뒤 예약이 그 시간으로 이동한다.
    mchAcceptAsk(id) {
      const a = DB.negos.find((x) => x.id === id);
      if (!a || negoState(a) !== "pending") { toast("이미 처리됐거나 기한이 지난 요청이에요."); render(); return; }
      const opts = negoOpts(a).filter((o) => new Date(`${o.date}T${o.time}:00+09:00`) > NOW);
      if (!opts.length) { toast("희망하신 시간이 모두 지났어요. 다른 시간을 제안해 주세요."); render(); return; }
      modal(`<h3>어느 시간으로 옮길까요?</h3>${tCtrLine(classCenter(cls(a.classId)))}${faceWho("m", a.memberId, `<b>${esc(memberName(a.memberId))}</b> 회원 · ${a.origDesc || "기존 일정"} → 아래 중 하나로 옮겨져요.`)}
        ${opts.map((o, i) => `<button class="fill-opt mt8" onclick="App.mchAccept('${a.id}',${i})">
          <span class="fo-dot"></span><span class="grow"><b>${dlabel(o.date)} ${t12(o.time)}</b>
          <span class="fo-d">${overlapSlots(DB.me.teacher, o.date, o.time, cls(a.classId).duration, []).length ? "이 시간엔 내 다른 수업이 있어요" : "이 시간엔 잡힌 수업이 없어요"}</span></span></button>`).join("")}
        <div class="btn-row"><button class="btn ghost" onclick="App.closeModal()">돌아가기</button></div>`);
    },
    mchAccept(id, idx) {
      const a = DB.negos.find((x) => x.id === id);
      if (!a || negoState(a) !== "pending") { closeModal(); toast("이미 처리됐거나 기한이 지난 요청이에요."); render(); return; }
      if (reqNotMine(a)) return;
      const c = cls(a.classId);
      if (!c || c.status === "closed") { a.status = "canceled"; a.canceledBy = "system"; closeModal(); render(); toast("그만한 수업이라 처리할 수 없어요."); return; }
      const b = DB.bookings.find((x) => x.id === a.bookingId);
      const s0 = b && slot(b.slotId);
      if (!b || b.status !== "booked" || !s0 || s0.status !== "scheduled") {
        a.status = "canceled"; a.canceledBy = "system"; closeModal(); render();
        toast("원래 예약이 취소되거나 바뀌어서 이 요청은 처리할 수 없어요."); return;
      }
      const opts = negoOpts(a).filter((o) => new Date(`${o.date}T${o.time}:00+09:00`) > NOW);
      const o = opts[idx || 0];
      if (!o) { closeModal(); toast("희망하신 시간이 모두 지났어요."); render(); return; }
      const late = moveBlock(b, o.date);
      if (late) { closeModal(); toast(late); render(); return; }
      const move = () => {
        const es = ensureSlot(c, o.date, o.time, DB.me.teacher); // v2.30: 같은 일시 회차가 있으면 재사용 · v2.99: 새 시간은 지금 답하는 담당의 수업
        if (!es.ok) { closeModal(true); toast(es.msg); return; }
        // 예약을 «옮기는» 것이라 새 예약을 만들지 않는다 — passId·정책 스냅샷이 그대로 따라가고 차감도 일어나지 않는다.
        const was = sLine(s0), wasT = slotTeacher(s0);
        moveBk(b, es.slot, a);
        a.date = o.date; a.time = o.time; a.answeredBy = DB.me.teacher;
        alertPush(b.memberId, "req_ok", "예약 시간이 바뀌었어요", `${ttl(c.title)} · ${dlabel(s0.date)} ${t12(s0.time)} → <b>${dlabel(o.date)} ${t12(o.time)}</b> · 횟수 그대로`, { slotId: es.slot.id, negoId: a.id });
        if (wasT !== slotTeacher(es.slot)) tTell(wasT, "bk_out", `${was} · ${esc(memberName(b.memberId))}님이 ${dlabel(o.date)} ${t12(o.time)}${joP(t12(o.time), "으로")} 옮겼어요`, { one: "대신 하기로 한 수업이 옮겨졌어요", many: (k) => `옮겨진 수업 ${k}개`, go: "#/t/schedule", cid: slotCenter(s0) });
        closeModal(true); render();
        toast(`${memberName(a.memberId)} 회원 예약을 ${dlabel(o.date)} ${t12(o.time)}${joP(t12(o.time), "으로")} 옮겼어요. 횟수 차감은 없어요.`);
      };
      const hits = overlapSlots(DB.me.teacher, o.date, o.time, c.duration, [s0.id]);
      const mh = memberBusyAt(a.memberId, o.date, o.time, c.duration, [b.id]);
      if (hits.length || mh.length) { closeModal(true); overlapAsk(hits, move, { mHits: mh }); return; }
      move();
    },
    mchDeclineAsk(id) {
      const a = DB.negos.find((x) => x.id === id);
      if (!a || negoState(a) !== "pending") { toast("이미 처리됐거나 기한이 지난 요청이에요."); render(); return; }
      modal(`<h3>변경 요청을 거절할까요?</h3><p>안 된다고 해도 <b>${a.origDesc || "기존"} 예약은 그대로 유지</b>돼요. 사유는 회원에게 그대로 전달돼요.</p>
        <div class="field mt12"><textarea id="mc-reason" rows="2" placeholder="예: 그 시간엔 다른 수업이 있어요" style="width:100%;border:1px solid var(--border-strong);border-radius:12px;padding:12px" aria-label="안 되는 이유"></textarea></div>
        <div class="btn-row"><button class="btn ghost" onclick="App.closeModal()">돌아가기</button>
        <button class="btn primary" onclick="App.mchDecline('${id}')">안 돼요 보내기</button></div>`);
    },
    mchDecline(id) {
      const a = DB.negos.find((x) => x.id === id);
      if (!a || a.status !== "pending") { closeModal(); return; }
      if (reqNotMine(a)) return;
      a.status = "declined"; a.answeredBy = DB.me.teacher;
      a.declineReason = clean((document.getElementById("mc-reason") || { value: "" }).value).trim() || "그 시간엔 수업이 어려워요";
      alertPush(a.memberId, "req_no", "시간 변경이 어렵다고 해요", `${ttl(clsTitle(a.classId))} · ${a.origDesc || "기존 예약"}${joP(a.origDesc || "기존 예약", "은")} <b>그대로</b>예요 · “${esc(a.declineReason)}”`, { negoId: a.id });
      closeModal(); render();
      toast("안 된다고 했어요. 회원 예약은 원래 시간 그대로 유지돼요.");
    },
    // «내 예약» «답변 필요» 섹션으로 스크롤 — 홈·알림·다른 섹션에서 오는 진입점이 전부 같은 곳에 닿게 한다.
    scrollToNeed(fltKey) {
      // v2.58: «지난 예약» 카테고리에서 누르면 «답변 필요»로 카테고리를 먼저 바꿔야 제안이 보인다
      const el = document.getElementById("m-need");
      if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
    },
    // v3.01: 홈의 줄을 누르면 그 화면의 그 칸·그 줄로 바로(cat = 칸, key = data-land)
    goLand(go, cat, key) { landTo = key || null; if (go === "#/m/book/mine") mLandCat = cat || null; else tRepCat = cat || null; location.hash = go; },
    cConfGo(cat) { cConfCat = cat; delete fltUI["c-confirms"]; closeModal(); if (location.hash === "#/c/confirms") render(); else location.hash = "#/c/confirms"; },
    csOpen(sel) { location.hash = "#/c/settlement"; csUI.sel = sel; },
    // v2.58: 딥링크·새 탭으로 들어와 뒤로 갈 곳이 없으면 그 역할의 홈으로
    back() {
      if (history.length > 1) { history.back(); return; }
      const role = (location.hash.split("/")[1] || "");
      location.hash = ["m", "t", "c"].includes(role) ? `#/${role}/home` : "#/";
    },
    arrangeAccept(arId) {
      const a = DB.arranges.find((x) => x.id === arId);
      if (!a || a.status !== "pending") return;
      if (reqNotMine(a)) return;
      const c = cls(a.classId);
      if (c.status === "closed") { a.status = "declined"; a.declineReason = "그만한 수업"; render(); toast("그만한 수업이라 자동으로 안 돼요 처리했어요."); return; }
      if (new Date(`${a.date}T${a.time}:00+09:00`) <= NOW) { toast("이미 지난 일시라 좋다고 할 수 없어요. 안 돼요 보낸 뒤 다시 요청받아 주세요."); return; }
      // v2.58: 예약과 같은 자격 검사(지정 회원·멤버십)를 수락 시점에 다시 한다 — 요청 뒤 자격이 바뀌었을 수 있다
      // v2.99: 요청 때 고른 멤버십을 지금 못 쓰면 다른 멤버십으로 몰래 바꾸지 않고 이유를 말한다. 답하는 사람 = 지금 담당.
      const gA = arrGuard(a);
      if (!gA.ok) { toast(gA.gate || gA.full || gA.spent ? `${gA.msg} 지금은 좋다고 할 수 없어요.` : `${memberName(a.memberId)} 회원: ${gA.msg} 지금은 좋다고 할 수 없어요.`); return; }
      const p = gA.pass, tid = isPrivateCls(c) ? DB.me.teacher : c.teacherId;
      // v2.25: 수락하면 그 시간에 회차가 생긴다 — 같은 선생님 수업과 겹치면 확인 후 강행 허용
      const accept = () => {
        if (a.status !== "pending" || passFree(p) <= 0) { closeModal(true); render(); toast(a.status !== "pending" ? "이미 처리된 요청이에요." : fullMsg(a.memberId, "t")); return; }
        const es = ensureSlot(c, a.date, a.time, tid); // v2.30: 같은 일시 회차가 있으면 재사용
        if (!es.ok) { closeModal(true); toast(es.msg); return; }
        a.answeredBy = DB.me.teacher;
        // v2.58: 재사용 회차에 같은 회원 좌석이 이미 있으면 중복 좌석을 만들지 않는다
        if (DB.bookings.some((b) => b.slotId === es.slot.id && b.memberId === a.memberId && ACTIVE.includes(b.status))) {
          a.status = "accepted"; a.slotId = es.slot.id;
          alertPush(a.memberId, "req_ok", "요청한 시간에 이미 예약이 있어요", `<b>${dlabel(a.date)} ${t12(a.time)}</b> ${ttl(c.title)} · 예약은 그대로예요`, { slotId: es.slot.id, negoId: a.id });
          closeModal(true); render();
          toast(`${memberName(a.memberId)} 회원은 그 시간 수업에 이미 예약이 있어요. 요청은 수락으로 처리하고 좌석은 그대로 뒀어요.`); return;
        }
        DB.bookings.push({ id: nid("bk"), slotId: es.slot.id, memberId: a.memberId, usedBy: a.memberId, passId: p.id, status: "booked", policySnap: snapPolicy(), fromNego: a.id });
        a.status = "accepted"; a.slotId = es.slot.id;
        alertPush(a.memberId, "req_ok", "요청한 시간으로 예약됐어요", `<b>${dlabel(a.date)} ${t12(a.time)}</b> ${ttl(c.title)} · ${esc(tName(slotTeacher(es.slot)))} 선생님`, { slotId: es.slot.id, negoId: a.id });
        closeModal(true); render();
        tJustDone = a.id;
        toast(`${dlabel(a.date)} ${t12(a.time)} ${memberName(a.memberId)}님 ${c.title} 예약됐어요 · 회원에게 알림이 갔어요.${es.reused ? " 같은 시간에 이미 있던 수업에 합류시켰어요." : ""}`);
      };
      // v2.33: 수락 시점 재검사 — 회원이 그 사이 다른 예약을 잡았을 수 있다. 모달은 하나로 합친다.
      const hits = overlapSlots(tid, a.date, a.time, c.duration, []);
      const mh = memberBusyAt(a.memberId, a.date, a.time, c.duration, []);
      if (hits.length || mh.length) { overlapAsk(hits, accept, { mHits: mh }); return; }
      // v2.77 (선생님): 한 번 누르면 바로 회원에게 예약 알림이 가던 것 — 몇 시로 잡히는지 보고 한 번 더 누른다
      arrAcceptGo = accept;
      modal(`<h3>이 시간으로 예약할까요?</h3>${tCtrLine(classCenter(c))}${faceWho("m", a.memberId, `<b>${dlabel(a.date)} ${t12(a.time)}</b> · ${ttl(c.title)} · ${esc(memberName(a.memberId))}님`)}
        ${tFreeLine(c, a.date, a.time)}
        <p class="muted small mt8">누르면 회원에게 바로 예약 알림이 가요.</p>
        <div class="btn-row"><button class="btn ghost" onclick="App.closeModal()">돌아가기</button>
        <button class="btn primary" onclick="App.arrangeAcceptGo()">좋아요 · 예약하기</button></div>`);
    },
    arrangeAcceptGo() { const f = arrAcceptGo; arrAcceptGo = null; if (f) f(); },
    // v2.29: 대안 제안은 요청 카드의 독립 버튼으로 꺼냈다 — 거절 모달은 «순수 거절»(사유만).
    arrangeDeclineAsk(arId) {
      modal(`<h3>이 요청을 거절할까요?</h3><p>안 되는 이유를 적어 주세요. 회원에게 그대로 전달돼요. 다른 시간을 제안하려면 요청 카드의 '다른 시간 제안'을 눌러 주세요.</p>
        <div class="field mt12"><textarea id="ar-reason" rows="2" placeholder="예: 그 시간엔 다른 수업이 있어요." style="width:100%;border:1px solid var(--border-strong);border-radius:12px;padding:12px" aria-label="안 되는 이유"></textarea></div>
        <div class="btn-row"><button class="btn ghost" onclick="App.closeModal()">돌아가기</button>
        <button class="btn primary" onclick="App.arrangeDecline('${arId}')">안 돼요 보내기</button></div>`);
    },
    // 대안 시간 제안 — 날짜·시간 필수. 내부 처리는 기존 alt 제안과 동일(거절 + alt 제안 1건).
    arrangeAltAsk(arId) {
      const a = DB.arranges.find((x) => x.id === arId);
      if (!a || a.status !== "pending") return;
      modal(`<h3>다른 시간을 제안할게요</h3>${tCtrLine(classCenter(cls(a.classId)))}${faceWho("m", a.memberId)}<p>${esc(memberName(a.memberId))} 회원이 희망한 <b>${dlabel(a.date)} ${t12(a.time)}</b> 대신 가능한 시간을 골라 주세요. 회원이 좋다고 하면 그 시간으로 예약돼요.</p>
        <div class="field mt12"><label>제안할 일시</label>
          ${(() => { const ac = cls(a.classId) || {}; return spHtml("aralt", { date: a.date < DB.TODAY ? DB.TODAY : a.date, time: "", teacherId: DB.me.teacher, duration: ac.duration, dateIn: "ar-alt-date", timeIn: "ar-alt-time" }); })()}</div>
        <div class="field"><label>메모 (선택 · 회원에게 전달)</label>
          <textarea id="ar-reason" rows="2" placeholder="예: 그 시간엔 다른 수업이 있어요. 이 시간은 어떠세요?" style="width:100%;border:1px solid var(--border-strong);border-radius:12px;padding:12px" aria-label="안 되는 이유"></textarea></div>
        <div class="hint">다른 시간을 보내면 원래 요청은 거절로 끝나고, 새 시간을 회원에게 제안해요.</div>
        <div class="btn-row"><button class="btn ghost" onclick="App.closeModal()">돌아가기</button>
        <button class="btn primary" onclick="App.arrangeAlt('${arId}')">제안 보내기</button></div>`);
    },
    arrangeAlt(arId) {
      const ad = (document.getElementById("ar-alt-date") || { value: "" }).value;
      const at = (document.getElementById("ar-alt-time") || { value: "" }).value;
      if (!ad || !at) { toast("제안할 날짜와 시간을 모두 입력해 주세요."); return; }
      App.arrangeDecline(arId);
    },
    // ── v2.29: 발신 단일 진입 → 분기 시트 ──
    proposeEntry() {
      const mine = DB.bookings.filter((b) => b.status === "booked" && b.memberId
        && bkTid(slotOf(b.slotId)) === DB.me.teacher
        && isPrivateClass(cls(slotOf(b.slotId).classId)) && !isPast(slot(b.slotId)));
      modal(`<h3>어떤 제안을 보낼까요?</h3>
        <button class="fill-opt mt8" onclick="App.closeModal(); location.hash='#/t/propose'">
          <span class="fo-dot"></span><span class="grow"><b>시간 제안</b><span class="fo-d">비어 있는 시간대에 회원을 지정해 시간을 제안해요. 수업은 이미 있는 수업 중에서 골라요.</span></span></button>
        ${mine.length ? `<button class="fill-opt mt8" onclick="App.proposeChangePick()">
          <span class="fo-dot"></span><span class="grow"><b>기존 예약 변경</b><span class="fo-d">이미 예약된 1:1 수업의 시간을 옮기자고 제안해요.</span></span></button>`
        : `<div class="fill-opt mt8" style="opacity:.55"><span class="fo-dot"></span><span class="grow"><b>기존 예약 변경</b>
          <span class="fo-d">${CHANGE_GROUP_MSG}</span></span></div>`}`);
    },
    proposeChangePick() {
      const mine = DB.bookings.filter((b) => b.status === "booked" && b.memberId
        && bkTid(slotOf(b.slotId)) === DB.me.teacher
        && isPrivateClass(cls(slotOf(b.slotId).classId)) && !isPast(slot(b.slotId)))
        .sort((x, y) => slotAt(slot(x.slotId)) - slotAt(slot(y.slotId)));
      modal(`<h3>어떤 예약을 옮길까요?</h3><p>예약된 1:1 수업만 시간을 옮기자고 제안할 수 있어요.</p>
        <div class="card flat mt8">${mine.map((b) => {
          const sl = slot(b.slotId);
          return `<div class="slot tapable" role="button" tabindex="0" onclick="App.propChangeAsk('${b.id}')">${av("m", b.memberId, "m")}
            <span class="grow"><span class="t"><span class="fp-time">${t12(sl.time)}</span>${esc(memberName(b.memberId))} · ${ttl(clsTitle(sl.classId))}</span>
            ${tCtrLine(slotCenter(sl))}<div class="muted small">${dlabel(sl.date)}${pendingChangeFor(b.id) ? " · 이미 답을 기다리는 변경 제안이 있어요" : ""}</div></span>
            <span class="chev" aria-hidden="true">›</span></div>`;
        }).join("")}</div>
        <div class="btn-row"><button class="btn ghost" onclick="App.closeModal()">돌아가기</button></div>`);
    },
    arrangeDecline(arId) {
      const a = DB.arranges.find((x) => x.id === arId);
      if (!a || a.status !== "pending") return;
      if (reqNotMine(a)) return;
      const reason = clean((document.getElementById("ar-reason") || { value: "" }).value).trim() || "일정이 맞지 않아요";
      // v2.22: 대안 시간이 있으면 거절과 함께 대안 제안 생성
      const ad = (document.getElementById("ar-alt-date") || { value: "" }).value;
      const at = (document.getElementById("ar-alt-time") || { value: "" }).value;
      if ((ad && !at) || (!ad && at)) { toast("다른 시간을 보내려면 날짜와 시간을 모두 입력해 주세요."); return; }
      if (ad && at && new Date(`${ad}T${at}:00+09:00`) <= NOW) { toast("지난 일시로는 다른 시간을 제안할 수 없어요."); return; }
      const altLate = ad && a.passId && passBasis() === "class_date" && pass(a.passId) && pass(a.passId).expiresAt && ad > pass(a.passId).expiresAt;
      if (altLate) { toast(lapsedMsg(pass(a.passId), ad)); return; }
      a.status = "declined"; a.declineReason = reason; a.answeredBy = DB.me.teacher;
      alertPush(a.memberId, "req_no", ad && at ? "다른 시간을 제안받았어요" : "요청한 시간이 어렵다고 해요", `${ttl(clsTitle(a.classId))} · ${dlabel(a.date)} ${t12(a.time)}${ad && at ? ` 대신 <b>${dlabel(ad)} ${t12(at)}</b>${joP(t12(at), "은")} 어떤지 물어봤어요` : ""} · “${esc(reason)}”`, { negoId: a.id });
      if (ad && at) {
        DB.negos.push({ id: nid("pp"), initiator: "teacher", kind: "alt", teacherId: DB.me.teacher, passId: a.passId || null, memberId: a.memberId,
          classId: a.classId, parentId: a.id, date: ad, time: at, note: reason, status: "pending", at: stampOf() });
        closeModal(); render();
        toast("안 된다고 하고 다른 시간을 함께 보냈어요. 회원이 좋다고 하면 그 시간으로 예약돼요.");
        return;
      }
      closeModal(); render();
      toast("안 된다고 했어요. 사유가 회원에게 전달됐어요.");
    },
    // ── v2.22: 선생님발 제안 액션 ──
    // ① 확정 예약 «일정 변경 제안» — 새 시간+사유 입력 모달
    propChangeAsk(bkId) {
      const b = DB.bookings.find((x) => x.id === bkId);
      if (!b || b.status !== "booked") { toast("예약된 수업만 변경 제안할 수 있어요."); return; }
      // v2.25: 그룹수업 거부 — UI를 숨기는 것과 별개로 액션 레벨에서도 막는다.
      if (!isPrivateClass(cls(slotOf(b.slotId).classId))) { toast(CHANGE_GROUP_MSG); return; }
      if (pendingChangeFor(bkId)) { toast("이 예약에는 답을 기다리는 변경 제안이 이미 있어요."); return; }
      const s = slot(b.slotId);
      modal(`<h3>시간 제안</h3>${tCtrLine(slotCenter(s))}${faceWho("m", b.memberId, `<b>${esc(memberName(b.memberId))}</b> 회원 · ${slotDesc(s)}`)}
        <div class="field mt12"><label>새 날짜·시간</label>
          ${(() => { const pcC = cls(s.classId) || {}; return spHtml("pc", { date: s.date < DB.TODAY ? DB.TODAY : s.date, time: "", teacherId: bkTid(s), duration: pcC.duration, exclude: [s.id], dateIn: "pc-date", timeIn: "pc-time" }); })()}</div>
        <div class="field"><label for="pc-reason">사유 (회원에게 전달)</label><textarea id="pc-reason" rows="2" placeholder="예: 그날 센터 행사가 있어 시간을 옮기고 싶어요" style="width:100%;border:1px solid var(--border-strong);border-radius:12px;padding:12px" aria-label="변경 사유"></textarea></div>
        <p class="muted small">회원이 <b>동의하면 예약이 새 시간으로 바뀌어요.</b></p>
        <div class="btn-row"><button class="btn ghost" onclick="App.closeModal()">돌아가기</button>
        <button class="btn primary" onclick="App.propChangeSend('${bkId}')">변경 제안 보내기</button></div>`);
    },
    propChangeSend(bkId) {
      const b = DB.bookings.find((x) => x.id === bkId);
      if (!b || b.status !== "booked") { closeModal(); toast("예약된 수업만 변경 제안할 수 있어요."); return; }
      const s = slot(b.slotId); const c = cls(s.classId);
      if (!isPrivateClass(c)) { closeModal(); toast(CHANGE_GROUP_MSG); return; }
      if (pendingChangeFor(bkId)) { closeModal(); toast("이 예약에는 답을 기다리는 변경 제안이 이미 있어요."); return; }
      const d = (document.getElementById("pc-date") || { value: "" }).value;
      const t = (document.getElementById("pc-time") || { value: "" }).value;
      if (!d || !t) { toast("새 날짜와 시간을 입력해 주세요."); return; }
      if (new Date(`${d}T${t}:00+09:00`) <= NOW) { toast("지난 일시로는 제안할 수 없어요."); return; }
      if (d === s.date && t === s.time) { toast("지금 일정과 같은 시간이에요. 다른 시간을 골라 주세요."); return; }
      const late = moveBlock(b, d);
      if (late) { toast(late); return; }
      const reason = (document.getElementById("pc-reason") || { value: "" }).value.trim() || "일정 조정이 필요해요";
      // v2.25: 새 시간에 내 다른 수업이 있으면 경고 후 강행 허용 (회원에게는 남의 일정이 노출되지 않게 보낼 때 확인)
      const send = () => {
        DB.negos.push({ id: nid("pp"), initiator: "teacher", kind: "change", teacherId: bkTid(s), memberId: b.memberId, classId: c.id,
          bookingId: bkId, origDesc: `${dlabel(s.date)} ${t12(s.time)}`, date: d, time: t, note: reason, status: "pending", at: stampOf() });
        closeModal(); render();
        toast(`${memberName(b.memberId)} 회원에게 변경 제안을 보냈어요. 좋다고 하면 예약이 바뀌어요.`);
      };
      const hits = overlapSlots(bkTid(s), d, t, c.duration, [s.id]);
      if (hits.length) { overlapAsk(hits, send); return; }
      send();
    },
    // ② 빈 시간 먼저 제안 — 자격은 보낼 때 + 수락 시 이중 검증
    proposeSlot() {
      const mid = pkSelected("pp-member")[0];
      if (!mid) { toast("회원을 검색해 선택해 주세요."); return; }
      const c = cls((document.getElementById("pp-class") || { value: "" }).value);
      if (!c) { toast("수업을 선택해 주세요."); return; }
      if (!inTScope(DB.me.teacher, mid)) { toast("내가 지정할 수 있는 범위 밖 회원이에요. 센터에 범위 확대를 요청해 주세요."); return; }
      const d = (document.getElementById("pp-date") || { value: "" }).value;
      const t = (document.getElementById("pp-time") || { value: "" }).value;
      if (!d || !t) { toast("날짜와 시간을 입력해 주세요."); return; }
      const g = bookGuard(c, mid, { date: d, role: "t" }); // v2.59: 유효 기준일 = 제안 일시
      if (!g.ok) { toast(`${memberName(mid)}: ${g.msg}`); return; }
      if (new Date(`${d}T${t}:00+09:00`) <= NOW) { toast("지난 일시로는 제안할 수 없어요."); return; }
      if (DB.proposals.some((p) => p.memberId === mid && p.classId === c.id && p.date === d && p.time === t && propState(p) === "pending")) { toast("같은 일시로 보낸 제안이 이미 있어요."); return; }
      const note = clean((document.getElementById("pp-note") || { value: "" }).value).trim();
      const send = () => {
        DB.negos.push({ id: nid("pp"), initiator: "teacher", kind: "slot", teacherId: DB.me.teacher, memberId: mid, classId: c.id,
          date: d, time: t, note, status: "pending", at: stampOf() });
        delete pickers["pp-member"];
        closeModal(true);
        toast(`${memberName(mid)} 회원에게 제안을 보냈어요. 좋다고 하면 예약돼요.`);
        tSchedTab = "reqs"; // v2.36: 보낸 제안은 «일정» 탭 요청 세그먼트에서 확인한다
        location.hash = "#/t/schedule";
      };
      const hits = overlapSlots(DB.me.teacher, d, t, c.duration, []);
      if (hits.length) { overlapAsk(hits, send); return; }
      send();
    },
    // v2.39: 제안 철회 — 아직 예약이 없어 «0회»지만, 회원 화면에서 제안이 사라지므로 확인을 거친다.
    propCancelAsk(ppId) {
      const p = DB.proposals.find((x) => x.id === ppId);
      if (!p || negoState(p) !== "pending") return;
      const c = cls(p.classId);
      modal(`<h3>${esc(memberName(p.memberId))} 회원에게 보낸 제안을 철회할까요?</h3>${tCtrLine(classCenter(c))}${faceWho("m", p.memberId)}
        <p>${c ? c.title : ""} · ${dlabel(p.date)} ${t12(p.time)}<br>제안이 사라지고 회원에게 알림이 가요. 아직 예약이 만들어지지 않아서 <b>멤버십 차감은 0회</b>예요.</p>
        <div class="btn-row"><button class="btn ghost" onclick="App.closeModal()">돌아가기</button>
        <button class="btn primary" onclick="App.propCancel('${ppId}')">제안 철회</button></div>`);
    },
    propCancel(ppId) {
      const p = DB.proposals.find((x) => x.id === ppId);
      if (!p || negoState(p) !== "pending") return;
      p.status = "canceled"; p.canceledBy = "teacher";
      // v2.65: 인박스에선 «철회함» 배지로 보이지만 «알림»으로도 남겨 놓쳤을 때를 막는다
      alertPush(p.memberId, "prop_canceled", "받은 시간 제안이 철회됐어요",
        `${esc((cls(p.classId) || {}).title || "")} · <b>${dlabel(p.date)} ${t12(p.time)}</b> 제안이 선생님에 의해 철회됐어요. 예약은 만들어지지 않았고 <b>횟수 차감도 없어요.</b>`,
        { classId: p.classId });
      closeModal(); render();
      toast("제안을 철회했어요. 회원에게 알림이 가요.");
    },
    // 회원: 수락 — change=예약 이동, slot·alt=예약 생성 (일정 요청 수락과 동일 검증)
    propAccept(ppId, go) {
      const p = DB.proposals.find((x) => x.id === ppId);
      if (!p || p.memberId !== DB.me.member || p.status !== "pending") return;
      if (propState(p) === "expired") { toast("제안한 시간이 이미 지나 만료됐어요."); render(); return; }
      const c = cls(p.classId);
      if (!c || c.status === "closed") { p.status = "canceled"; p.canceledBy = "system"; render(); toast("그만한 수업이라 좋다고 할 수 없어요."); return; }
      if (p.kind === "change") {
        // v2.25: 그룹수업 변경 제안은 성립하지 않는다 — 옛 제안이 남아 있어도 수락 단계에서 거부.
        if (!isPrivateClass(c)) { p.status = "canceled"; p.canceledBy = "system"; render(); toast(CHANGE_GROUP_MSG); return; }
        const b = DB.bookings.find((x) => x.id === p.bookingId);
        const s0 = b && slot(b.slotId);
        if (!b || b.status !== "booked" || !s0 || s0.status !== "scheduled") {
          p.status = "canceled"; p.canceledBy = "system"; render(); toast("원래 예약이 취소되거나 바뀌어서 이 제안은 처리할 수 없어요."); return;
        }
        // v2.77 회원: 예약을 옮기는 «좋아요»는 되돌릴 수 없다 — 한 번 더 보여 주고 바꾼다
        if (!go) {
          modal(`<h3>예약 시간을 바꿀까요?</h3><div class="pp-shift"><span class="old">${dlabel(s0.date)} ${t12(s0.time)}</span><span class="arw">→</span><span class="new">${dlabel(p.date)} ${t12(p.time)}</span></div>
            <p class="muted small mt8">바꾼 뒤 다시 바꾸려면 변경 요청을 새로 보내야 해요.</p>
            <div class="btn-row"><button class="btn ghost" onclick="App.closeModal()">돌아가기</button>
            <button class="btn primary" onclick="App.closeModal();App.propAccept('${p.id}',1)">이 시간으로 바꾸기</button></div>`);
          return;
        }
        const late = moveBlock(b, p.date);
        if (late) { toast(late); return; }
        const move = () => {
          const es = ensureSlot(c, p.date, p.time, bkTid(s0)); 
          if (!es.ok) { toast(es.msg); return; }
          tTell(p.teacherId, "prop_yes", `${ttl(c.title)} · ${dlabel(s0.date)} ${t12(s0.time)} → <b>${dlabel(p.date)} ${t12(p.time)}</b>`, { one: `${esc(memberName(b.memberId))} 회원이 시간을 바꾸기로 했어요`, many: (k) => `좋다고 한 제안 ${k}건`, go: `#/t/slot/${es.slot.id}`, cid: classCenter(c) });
          if (slotTeacher(s0) !== p.teacherId) tTell(slotTeacher(s0), "bk_out", `${sLine(s0)} · ${esc(memberName(b.memberId))}님이 다른 시간으로 옮겼어요`, { one: "대신 하기로 한 수업이 옮겨졌어요", many: (k) => `옮겨진 수업 ${k}개`, go: "#/t/schedule", cid: classCenter(c) });
          moveBk(b, es.slot, p);
          render();
          toast(`예약이 ${dlabel(p.date)} ${t12(p.time)}${joP(t12(p.time), "으로")} 변경됐어요. 선생님에게 알림이 갔어요.`);
        };
        // v2.33: 옮겨 갈 시간에 회원 본인 다른 예약이 있으면 경고 — 옮기는 예약 자신은 제외.
        const mhC = memberBusyAt(DB.me.member, p.date, p.time, c.duration, [b.id]);
        if (mhC.length) { overlapAsk([], move, { mHits: mhC, anon: true }); return; }
        move();
        return;
      }
      const pTid = isPrivateCls(c) ? p.teacherId || c.teacherId : null;
      const g = bookGuard(c, DB.me.member, { date: p.date, passId: p.passId || (negoParent(p) || {}).passId || null, teacherId: pTid });
      if (!g.ok) { toast(g.msg); return; }
      if (DB.bookings.some((x) => { const s = slot(x.slotId); return x.memberId === DB.me.member && ACTIVE.includes(x.status) && s && s.status !== "canceled" && s.date === p.date && s.time === p.time; })) { toast("같은 일시에 이미 예약이 있어요."); return; }
      const take = () => {
        if (passFree(g.pass) <= 0) { toast(FULL_MSG_M); return; }
        const es = ensureSlot(c, p.date, p.time, pTid); 
        if (!es.ok) { toast(es.msg); return; }
        DB.bookings.push({ id: nid("bk"), slotId: es.slot.id, memberId: DB.me.member, usedBy: DB.me.member, passId: g.pass.id, status: "booked", policySnap: snapPolicy(), fromNego: p.id });
        p.status = "accepted"; p.slotId = es.slot.id;
        tTell(slotTeacher(es.slot), "prop_yes", `${sLine(es.slot)} · 예약됐어요`, { one: `${esc(memberName(p.memberId))} 회원이 제안에 좋다고 했어요`, many: (k) => `좋다고 한 제안 ${k}건`, go: `#/t/slot/${es.slot.id}`, cid: classCenter(c) });
        render();
        toast(`좋다고 했어요! ${dlabel(p.date)} ${t12(p.time)} 예약됐어요.`);
      };
      // v2.33: 같은 일시 중복은 위에서 이미 막았고, 여기선 «구간이 겹치는» 본인 예약을 경고만 한다.
      const mhP = memberBusyAt(DB.me.member, p.date, p.time, c.duration, []);
      if (mhP.length) { overlapAsk([], take, { mHits: mhP, anon: true }); return; }
      take();
    },
    propDeclineAsk(ppId) {
      const p = DB.proposals.find((x) => x.id === ppId);
      if (!p || propState(p) !== "pending") return;
      modal(`<h3>제안에 안 돼요</h3><p>${p.kind === "change" ? "안 된다고 하면 기존 예약이 그대로 유지돼요." : "안 된다고 하면 이 제안은 사라져요."} 사유는 선생님에게 그대로 전달돼요.</p>
        <div class="field mt12"><textarea id="pp-reason" rows="2" placeholder="예: 그 시간엔 다른 일정이 있어요" style="width:100%;border:1px solid var(--border-strong);border-radius:12px;padding:12px" aria-label="안 되는 이유"></textarea></div>
        <div class="btn-row"><button class="btn ghost" onclick="App.closeModal()">돌아가기</button>
        <button class="btn primary" onclick="App.propDecline('${ppId}')">안 돼요 보내기</button></div>`);
    },
    propDecline(ppId) {
      const p = DB.proposals.find((x) => x.id === ppId);
      if (!p || p.status !== "pending") return;
      p.declineReason = clean((document.getElementById("pp-reason") || { value: "" }).value).trim() || "일정이 맞지 않아요";
      p.status = "declined";
      tTell(p.teacherId, "prop_no", `${ttl(clsTitle(p.classId))} · ${dlabel(p.date)} ${t12(p.time)} · “${esc(p.declineReason)}”`, { one: `${esc(memberName(p.memberId))} 회원이 그 시간은 안 된다고 했어요`, many: (k) => `안 된다고 한 제안 ${k}건`, go: "#/t/inbox", cid: classCenter(cls(p.classId)) });
      closeModal(); render();
      toast(p.kind === "change" ? "안 된다고 했어요. 기존 예약은 그대로 유지돼요." : "안 된다고 했어요. 사유가 선생님에게 전달됐어요.");
    },
    askCancel(bkId) {
      const b = DB.bookings.find((x) => x.id === bkId);
      if (!b || !["booked", "waitlisted"].includes(b.status)) { toast("이 상태에서는 취소할 수 없어요."); return; } 
      const s = slot(b.slotId);
      // v2.77 회원: 공유 멤버십 구매자가 동반자 예약을 취소할 때 — 누구 예약인지·알림이 간다는 걸 창에 적는다
      const other = b.memberId !== DB.me.member ? memberName(b.memberId) : "";
      const whoT = other ? `${esc(other)}님의 ` : "";
      const whoN = other ? `<br><b>${esc(other)}님에게 취소 알림이 가요.</b>` : "";
      if (b.status === "booked" && isPast(s)) { toast("수업 시간이 지나 취소할 수 없어요."); return; } 
      if (b.status === "waitlisted") {
        modal(`<h3>${whoT}대기를 취소할까요?</h3><p>${slotDesc(s)}<br>대기 취소는 횟수 차감이 없어요.${whoN}</p>
          <div class="btn-row"><button class="btn ghost" onclick="App.closeModal()">아니요</button>
          <button class="btn primary" onclick="App.doCancel('${bkId}', false)">대기 취소</button></div>`);
        return;
      }
      // 판정은 예약 시점 스냅샷만 사용 — 이후 정책 변경 소급 없음
      const snap = b.policySnap || snapPolicy();
      const h = hoursUntil(s);
      if (snap.cancelMode !== "conditional") {
        modal(`<h3>취소할 수 없어요</h3><p>예약 당시 규정상 취소가 불가한 예약이에요. 센터에 문의해 주세요.</p>
          <div class="btn-row"><button class="btn primary" onclick="App.closeModal()">확인</button></div>`);
        return;
      }
      if (h >= snap.cancelHours) {
        modal(`<h3>${whoT}예약을 취소할까요?</h3><p>${slotDesc(s)}<br>수업 ${snap.cancelHours}시간 전이라 <b style="color:var(--success)">무료로</b> 취소돼요. 횟수는 그대로예요.${whoN}</p>
          <div class="btn-row"><button class="btn ghost" onclick="App.closeModal()">아니요</button>
          <button class="btn primary" onclick="App.doCancel('${bkId}', false)">무료 취소</button></div>`);
      } else {
        modal(`<h3>${ici("alert")}지금 취소하면 1회 차감돼요</h3><p>${slotDesc(s)}<br>취소 기한(수업 ${snap.cancelHours}시간 전)이 지났어요. 지금 취소하면 <b style="color:var(--danger)">1회가 차감</b>돼요.${whoN}</p>
          <div class="btn-row"><button class="btn ghost" onclick="App.closeModal()">그냥 둘게요</button>
          <button class="btn danger-ghost" onclick="App.doCancel('${bkId}', true)">차감하고 취소</button></div>`);
      }
    },
    doCancel(bkId, forfeit) {
      const b = DB.bookings.find((x) => x.id === bkId);
      // v2.58: 상태 가드 — 이미 취소·보고된 예약엔 두 번 실행되지 않는다(이중 차감 방지)
      if (!b || !["booked", "waitlisted"].includes(b.status)) { closeModal(); return; }
      const s = slot(b.slotId);
      if (b.status === "booked" && isPast(s)) { closeModal(); toast("수업 시간이 지나 취소할 수 없어요."); return; }
      if (b.status === "waitlisted") {
        releaseBks([b], { by: "member" });
        toast("대기를 취소했어요.");
      } else if (forfeit) {
        const p = b.passId && pass(b.passId);
        const res = applyLedger(p, -1, "late_cancel_forfeit", slotDesc(s), { bookingId: b.id, slotId: s.id });
        if (!res.ok) b.forfeitFailed = true; // v2.58: 화면이 «1회 차감됐어요»라고 거짓말하지 않게 표식
        releaseBks([b], { status: "forfeited", by: "member" }); b.cancelBy = "member";
        toast(res.ok ? "취소됐어요. 기한이 지나 1회가 차감됐어요." : "취소됐어요. 잔여 0회라 차감 대신 센터 예외처리로 넘어가요.");
      } else {
        releaseBks([b], { by: "member" });
        toast("취소됐어요. 횟수 차감은 없어요.");
      }
      if (b.memberId !== DB.me.member) { // v2.77 회원: 동반자에게 취소 알림
        const c0 = cls(s.classId);
        alertPush(b.memberId, "companion_cancel", `${memberName(DB.me.member)}님이 예약을 취소했어요`,
          `${c0 ? ttl(c0.title) : "수업"} · ${dlabel(s.date)} ${t12(s.time)}`, { slotId: s.id });
      }
      closeModal();
      // v2.58: 내 취소로 회차가 정리되면 상세 화면이 사라진다 — «취소됐어요» 토스트를 덮지 않게 내 예약으로 보낸다
      if (s.status === "canceled" && location.hash.startsWith("#/m/slot/")) location.hash = "#/m/book/mine"; else render();
    },
    // v2.74: 쉬기·그만하기·센터 취소 통보 «확인했어요» — 누르면 «확인이 필요한 일»에서 빠진다(기록은 «알림»에 남음)
    offAck(id) {
      const ids = String(id).split(",");
      const as = (DB.alerts || []).filter((x) => ids.includes(x.id) && x.memberId === DB.me.member);
      if (!as.length) return;
      as.forEach((a) => { a.ack = true; a.seen = true; });
      render(); toast("확인했어요.");
    },
    nsDueAck(rid) { const r = DB.reports.find((x) => x.id === rid); if (!r || r.memberId !== DB.me.member && !myBk().some((b) => b.id === r.bookingId)) return;
      r.dueAck = true; (DB.alerts || []).forEach((a) => { if (a.kind === "noshow_due" && a.reportId === rid) a.seen = a.ack = true; });
      render(); toast(`확인했어요. ${dTie(noshowDeadline(r))}까지는 끝난·취소된 예약에서 이의를 낼 수 있어요.`); },
    // v2.94: 담당이 정해졌어요·바뀌었어요 «확인했어요» — 그 담당 줄에만 남긴다(다음에 또 바뀌면 새 줄이라 다시 뜬다)
    asgAck(ids) {
      const rows = (DB.assigns || []).filter((a) => String(ids).split(",").includes(a.id) && myPasses().some((p) => p.id === a.passId));
      if (!rows.length) return;
      rows.forEach((a) => { if (!(a.mAck || (a.mAck = [])).includes(DB.me.member)) a.mAck.push(DB.me.member);
        (DB.alerts || []).forEach((x) => { if (x.kind === "assign" && x.passId === a.passId && x.memberId === DB.me.member) x.seen = true; }); });
      render(); toast("확인했어요.");
    },
    cOffAck(id) {
      const a = (DB.cAlerts || []).find((x) => x.id === id && x.centerId === DB.center.id);
      if (!a) return;
      a.ack = a.seen = true; render(); toast("확인했어요.");
    },
    // v2.77 회원: 멤버십 없이 잡힌 예약 — 쓸 수 있는 멤버십 중에서 고른다(차감은 수강 확인 때)
    mBkPassAsk(bkId) {
      const b = DB.bookings.find((x) => x.id === bkId && x.memberId === DB.me.member);
      if (!b || b.passId) { render(); return; }
      const s = slot(b.slotId), c = s && cls(s.classId);
      const ps0 = c ? eligiblePasses(c, b.memberId, s.date) : [], ps = ps0.filter((p) => passFree(p) > 0);
      if (!ps.length) { toast(ps0.length ? FULL_MSG_M : "이 수업에 쓸 수 있는 멤버십이 없어요. 센터에 물어봐 주세요."); return; }
      modal(`<h3>이 예약에 쓸 멤버십</h3><p>${slotDesc(s)}<br>차감은 수업 뒤 수강 확인 때 1회 해요.</p>
        <div class="cards mt8">${ps.map((p) => `<button type="button" class="card card-tap pass-choice" onclick="App.mBkPass('${bkId}','${p.id}')"><b>${esc(passDisplayName(p))}</b><div class="muted small mt4">${passLine(p)}</div></button>`).join("")}</div>
        <div class="btn-row"><button class="btn ghost" onclick="App.closeModal()">나중에</button></div>`);
    },
    mBkPass(bkId, pid) {
      const b = DB.bookings.find((x) => x.id === bkId && x.memberId === DB.me.member);
      const s = b && slot(b.slotId), c = s && cls(s.classId);
      const p = c && eligiblePasses(c, b.memberId, s.date).find((x) => x.id === pid);
      if (!b || b.passId || !p) { closeModal(); render(); return; }
      if (passFree(p) <= 0) { closeModal(); render(); toast(FULL_MSG_M); return; }
      b.passId = p.id; closeModal(); render(); toast(`${p.name}${joP(p.name, "으로")} 정했어요.`);
    },
    // v2.77: 선생님 «내 의견 보내기» — 글 한 칸. 판단·차감·복원은 하지 않는다(센터만).
    tDispNoteAsk(rpId) {
      const r = DB.reports.find((x) => x.id === rpId);
      if (!r || r.status !== "disputed" || !rMine(r)) { toast("센터가 이미 정했거나 내 수업 이의가 아니에요."); render(); return; }
      modal(`<h3>${esc(r.member)}님 이의에 내 의견 보내기</h3>${tCtrLine(rpCenter(r))}
        ${faceWho("m", rpMid(r), rpDescOf(r))}
        <div class="dv-grid"><div class="dv"><span class="dv-h">회원 말</span>${r.disputeReason ? `<p class="dv-q">"${esc(r.disputeReason)}"</p>` : `<p class="dv-none">적은 말 없이 이의를 냈어요</p>`}</div></div>
        <div class="field mt12"><label for="dp-tnote">내 의견</label><textarea id="dp-tnote" rows="3" maxlength="200" placeholder="예: 그날 9시 30분에 와서 수업 끝까지 했어요" aria-label="내 의견">${esc(r.teacherNote || "")}</textarea></div>
        <p class="muted small">센터에 보여요. 받아들일지는 센터가 정해요.</p>
        <div class="btn-row"><button class="btn ghost" onclick="App.closeModal()">돌아가기</button>
        <button class="btn primary" onclick="App.tDispNote('${rpId}')">센터에 보내기</button></div>`);
    },
    tDispNote(rpId) {
      const r = DB.reports.find((x) => x.id === rpId);
      if (!r || r.status !== "disputed" || !rMine(r)) { closeModal(); render(); return; }
      const v = clean((document.getElementById("dp-tnote") || { value: "" }).value).trim().slice(0, 200);
      if (!v) { toast("의견을 적어 주세요."); return; }
      const first = !r.teacherNote;
      r.teacherNote = v; r.teacherNoteAt = stampOf();
      DB.repEvents.push({ id: nid("ev"), reportId: r.id, bookingId: r.bookingId || null, type: "dispute_teacher_note", from: r.status, to: r.status, actor: "teacher", at: r.teacherNoteAt });
      closeModal(); render();
      toast(first ? "센터에 의견을 보냈어요. 센터가 정하면 알려 드려요." : "의견을 고쳐 보냈어요.");
    },
    // v2.99: «대기 자동 확인»을 끈 센터 — 자리가 났을 때 센터가 직접 올린다. 자격·남은 횟수는 예약과 같은 검사.
    waitUp(bkId) {
      const b = DB.bookings.find((x) => x.id === bkId), s = b && slot(b.slotId), c = s && cls(s.classId);
      if (!c || b.status !== "waitlisted" || s.status !== "scheduled" || isPast(s)) { render(); return; }
      if (offerOn(b)) { toast(`회원 답을 기다리는 중이에요 (${offerT(b)}까지).`); return; }
      if (seatHeld(s.id) >= c.capacity) { toast("아직 빈자리가 없어요."); render(); return; }
      let g = b.passId ? bookGuard(c, b.memberId, { date: s.date, passId: b.passId, role: "c" }) : { ok: false };
      if (!g.ok) { const g2 = bookGuard(c, b.memberId, { date: s.date, role: "c" }); if (g2.ok || !g.msg) g = g2; }
      if (!g.ok) { toast(g.msg); return; }
      if (noFreeCancel(b, s)) { b.passId = g.pass.id; offerSeat(b, s); render(); toast(`무료 취소 시간이 지난 수업이라 ${memberName(b.memberId)} 회원에게 물어봤어요. ${offerT(b)}까지 좋다고 하면 예약돼요.`); return; }
      b.status = "booked"; b.promoted = true; b.passId = g.pass.id; delete b.pos;
      tTellSeat(b, s, "대기에서 예약");
      waitBk(s.id).forEach((x, i) => (x.pos = i + 1));
      alertPush(b.memberId, "waitlist_promoted", `${ttl(c.title)} 예약됐어요`, `대기하던 <b>${dlabel(s.date)} ${t12(s.time)}</b> 수업에 자리가 나서 센터가 예약으로 올렸어요.`, { slotId: s.id });
      render(); toast(`${memberName(b.memberId)} 회원을 예약으로 올렸어요. 회원에게 알림이 갔어요.`);
    },
    offerYes(bkId, go) {
      const b = DB.bookings.find((x) => x.id === bkId && x.memberId === DB.me.member), s = b && slot(b.slotId), c = s && cls(s.classId);
      if (!c || !offerOn(b) || s.status !== "scheduled") { render(); toast("답할 시간이 지나 대기가 끝났어요."); return; }
      const g = bookGuard(c, b.memberId, { date: s.date, passId: b.passId });
      if (!g.ok) { toast(g.msg); return; } // 물어본 뒤 다른 예약을 잡아 남은 횟수가 없어졌으면 여기서도 막는다
      const mh = go ? [] : memberBusyAt(b.memberId, s.date, s.time, c.duration, [b.id]);
      if (mh.length) { overlapAsk([], () => App.offerYes(bkId, 1), { mHits: mh, anon: true }); return; }
      b.status = "booked"; b.promoted = true; b.passId = g.pass.id; delete b.pos; delete b.offer;
      waitBk(s.id).forEach((x, i) => (x.pos = i + 1));
      tTellSeat(b, s, "대기에서 예약");
      (DB.alerts || []).forEach((a) => { if (a.kind === "offer" && a.slotId === s.id && a.memberId === b.memberId) a.seen = true; });
      mJustBooked = b.id; mLandCat = "act";
      if (location.hash === "#/m/book/mine") render(); else location.hash = "#/m/book/mine";
      toast(`예약됐어요 · ${dlabel(s.date)} ${t12(s.time)}`);
    },
    offerNo(bkId) {
      const b = DB.bookings.find((x) => x.id === bkId && x.memberId === DB.me.member);
      if (!b || b.status !== "waitlisted") { render(); return; }
      (DB.alerts || []).forEach((a) => { if (a.kind === "offer" && a.slotId === b.slotId && a.memberId === b.memberId) a.seen = true; });
      delete b.offer; releaseBks([b], { by: "member", reason: "offer_no" });
      render(); toast("예약하지 않았어요. 대기는 끝났고 횟수는 그대로예요.");
    },
    // ══ v3.00: 전화로 온 1:1 시간 변경 — 센터가 바로 옮긴다. 새 예약이 아니라 횟수는 다시 세지 않는다 ══
    cbMoveAsk(bkId) {
      const b = DB.bookings.find((x) => x.id === bkId), s = b && slot(b.slotId), c = s && cls(s.classId);
      if (!cbMovable(b)) { toast("이 예약은 시간을 바꿀 수 없어요."); render(); return; }
      const tid = bkTid(s), n = changeInFlight(b.id);
      modal(`<h3>예약 시간 바꾸기</h3>${faceWho("m", b.memberId, `<b>${esc(memberName(b.memberId))}</b> · ${ttl(c.title)}<br>지금 ${dlabel(s.date)} ${t12(s.time)}`)}
        <div class="field mt12"><label>새 시간 · ${esc(tName(tid))} 선생님 일정</label>
          ${spHtml("cbmv", { date: s.date < DB.TODAY ? DB.TODAY : s.date, time: "", teacherId: tid, duration: c.duration, exclude: [s.id], dateIn: "cbmv-date", timeIn: "cbmv-time" })}</div>
        ${n ? `<p class="muted small">오가던 시간 변경 ${n.initiator === "member" ? "요청" : "제안"}은 함께 닫혀요.</p>` : ""}
        <p class="muted small">누르면 바로 바뀌고 회원·선생님에게 알림이 가요. 횟수는 그대로예요.</p>
        <div class="btn-row"><button class="btn ghost" onclick="App.closeModal()">돌아가기</button>
        <button class="btn primary" onclick="App.cbMove('${b.id}')">이 시간으로 바꾸기</button></div>`);
    },
    cbMove(bkId) {
      const b = DB.bookings.find((x) => x.id === bkId), s = b && slot(b.slotId), c = s && cls(s.classId);
      if (!cbMovable(b)) { closeModal(); render(); toast("그새 예약이 바뀌어 옮길 수 없어요."); return; }
      const d = gv("cbmv-date"), t = gv("cbmv-time"), tid = bkTid(s);
      if (!d || !t) { toast("새 날짜와 시간을 골라 주세요."); return; }
      if (new Date(`${d}T${t}:00+09:00`) <= NOW) { toast("지난 시간으로는 옮길 수 없어요."); return; }
      if (d === s.date && t === s.time) { toast("지금과 같은 시간이에요."); return; }
      const late = moveBlock(b, d); if (late) { toast(late); return; }
      const hits = overlapSlots(tid, d, t, c.duration, [s.id]), mh = memberBusyAt(b.memberId, d, t, c.duration, [b.id]);
      const go = () => {
        if (!cbMovable(b)) { closeModal(true); render(); return; }
        const es = ensureSlot(c, d, t, tid); if (!es.ok) { closeModal(true); toast(es.msg); return; }
        const was = slotTeacher(s), shift = `${dlabel(s.date)} ${t12(s.time)} → <b>${dlabel(d)} ${t12(t)}</b>`;
        moveBk(b, es.slot);
        negoCloseSys((n) => n.bookingId === b.id && n.kind === "change", "moved");
        alertPush(b.memberId, "bk_move", "센터가 예약 시간을 바꿨어요", `${ttl(c.title)} · ${shift} · 횟수 그대로`, { slotId: es.slot.id });
        tTell(slotTeacher(es.slot), "bk_move", `${esc(memberName(b.memberId))}님 ${ttl(c.title)} · ${shift}`, { one: "센터가 예약 시간을 바꿨어요", many: (k) => `시간이 바뀐 예약 ${k}건`, go: `#/t/slot/${es.slot.id}`, goMany: "#/t/schedule", cid: classCenter(c) });
        if (was !== slotTeacher(es.slot)) tTell(was, "bk_out", `${sLine(s)} · ${esc(memberName(b.memberId))}님이 다른 시간으로 옮겼어요`, { one: "대신 하기로 한 수업이 옮겨졌어요", many: (k) => `옮겨진 수업 ${k}개`, go: "#/t/schedule", cid: classCenter(c) });
        closeModal(true); location.hash = `#/c/slot/${es.slot.id}`; render();
        toast(`${dlabel(d)} ${t12(t)}${joP(t12(t), "으로")} 바꿨어요. 회원과 선생님에게 알렸어요.`);
      };
      if (hits.length || mh.length) { overlapAsk(hits, go, { mHits: mh, goLabel: "그래도 바꾸기" }); return; }
      go();
    },
    centerCancelAsk(bkId) {
      const b = DB.bookings.find((x) => x.id === bkId);
      const s = slot(b.slotId);
      modal(`<h3>${esc(memberName(b.memberId))} 회원 예약을 취소할까요?</h3>${faceWho("m", b.memberId)}<p>${slotDesc(s)}<br>센터 취소는 횟수 차감이 없고, 회원에게 알림이 가요.${waitBk(s.id).length ? DB.policy.waitlistPromote === "auto" ? noFreeCancel(waitBk(s.id)[0], s) ? " 대기 1번에게 예약할지 물어봐요." : " 대기 1번이 자동으로 예약돼요." : " 빈자리는 대기 명단에서 직접 올려 주세요." : ""}</p>
        <div class="btn-row"><button class="btn ghost" onclick="App.closeModal()">아니요</button>
        <button class="btn primary" onclick="App.centerCancel('${bkId}')">센터 취소</button></div>`);
    },
    centerCancel(bkId) {
      const b = DB.bookings.find((x) => x.id === bkId);
      if (!b || b.status !== "booked") { closeModal(); return; }
      const s = slot(b.slotId);
      if (!releaseBks([b], { by: "center", reason: "center_cancel" }).length) { closeModal(); render(); toast("이미 시작한 수업이라 취소할 수 없어요."); return; }
      // v2.65: 토스트 문구뿐이던 «알림»을 실제 레코드로
      alertPush(b.memberId, "center_cancel", `${ttl(clsTitle(s.classId))} 예약이 취소됐어요`,
        `<b>${dlabel(s.date)} ${t12(s.time)}</b> 예약을 센터가 취소했어요 · <b>횟수 그대로</b>`, { slotId: s.id, needAck: true });
      closeModal(); render();
      toast(`${memberName(b.memberId)} 회원 예약을 취소했어요. 알림을 보냈어요.`);
    },
    // ══ v2.39: 횟수·정산이 움직이는 5개 액션은 «실행 전 확인» 모달을 거친다 ══
    // 되돌리기 신설이 아니라 오조작 차단이다. 문법·컴포넌트는 centerCancelAsk / recurToggle과 동일 —
    // modal(`<h3>…</h3><p>…</p><div class="btn-row">[돌아가기][실행]</div>`). 새 패턴을 만들지 않는다.
    // 본문에는 «무엇이 몇 회 움직이는지»를 숫자로 적는다(0회면 0회라고 적는다).
    confirmAttendAsk(bkId) {
      if (!DB.policy.methodApp) { toast(QR_ONLY_MSG); return; } // v2.53: 앱 원탭 확인 꺼짐 — QR로만
      const b = DB.bookings.find((x) => x.id === bkId);
      if (b && b.memberId !== DB.me.member) { toast("확인은 해당 수업 회원 본인 계정에서만 가능해요."); return; }
      const r = b && DB.reports.find((x) => x.bookingId === b.id && x.status === "pending");
      if (!b || b.status !== "confirm_wait" || !r) { toast("아직 확인할 단계가 아니에요. 수업 끝 보고 후에 확인할 수 있어요."); return; }
      if (bkShort(b)) { toast(SHORT_MSG_M); return; }
      const s = slot(b.slotId);
      const ps = b.passId ? pass(b.passId) : null;
      modal(`<h3>이 수업을 받았다고 확인할까요?</h3>
        <p>${slotDesc(s)}<br>${ps ? `${esc(ps.name)}에서 <b>1회가 차감</b>돼요. 잔여 ${ps.remaining}회 → <b>${Math.max(0, ps.remaining - 1)}회</b>.` : NO_PASS_MSG}</p>
        ${/* v2.76(회원): 회원 창의 «선생님 정산» 줄 삭제 — 없는 버튼을 누르라던 문장도 함께 */ ""}
        <div class="btn-row"><button class="btn ghost" onclick="App.closeModal()">돌아가기</button>
        <button class="btn primary" onclick="App.confirmAttend('${bkId}')">1회 차감하고 확인</button></div>
        <button type="button" class="btn danger-ghost mt8" style="width:100%" onclick="App.closeModal();App.askDispute('${bkId}')">받지 않았어요</button>`);
    },
    // 상태·보고 검증 후에만 확인 성립. v2.13: 확인 권한=회원 본인 계정 귀속 (대리 확인 불가)
    confirmAttend(bkId) {
      if (!DB.policy.methodApp) { toast(QR_ONLY_MSG); return; } // v2.53: 렌더 사이 우회 진입 이중 차단
      const b = DB.bookings.find((x) => x.id === bkId);
      if (b && b.memberId !== DB.me.member) { toast("확인은 해당 수업 회원 본인 계정에서만 가능해요."); return; }
      const r = b && DB.reports.find((x) => x.bookingId === b.id && x.status === "pending");
      if (!b || b.status !== "confirm_wait" || !r) { toast("아직 확인할 단계가 아니에요. 수업 끝 보고 후에 확인할 수 있어요."); return; }
      const res = confirmTx(b, r, "app");
      if (!res.ok) { modal(`<h3>처리할 수 없어요</h3><p>${res.short ? SHORT_MSG_M : res.msg}</p><div class="btn-row"><button class="btn primary" onclick="App.closeModal()">확인</button></div>`); return; }
      closeModal(); render();
      toast("확인 완료! 멤버십 1회가 차감됐어요.");
    },
    askDispute(bkId) {
      const b = DB.bookings.find((x) => x.id === bkId);
      if (!disputeAllowed(b)) return;
      const pre = b && ["confirm_wait", "noshow_wait"].includes(b.status);
      // v2.71: 어느 수업 건인지·무엇을 적어야 하는지가 없던 창 — 제목에 수업, 설명에 적을 것
      const s0 = slot(b.slotId), c0 = s0 && cls(s0.classId);
      const when = s0 ? `${dlabel(s0.date)} ${esc(c0 ? c0.title : "수업")}` : "이 수업";
      const isNs = b.status === "noshow_wait";
      modal(`<h3>${isNs ? "결석(노쇼)이 아니었나요?" : "받지 않은 수업인가요?"}</h3><p class="mt4">${when}<br>${pre
          ? (isNs ? "출석했거나 미리 연락했다면 적어 주세요. 센터가 확인하는 동안 횟수는 차감되지 않아요." : "수업을 받지 않았거나 내용이 다르면 적어 주세요. 센터가 확인하는 동안 횟수는 차감되지 않아요.")
          : "이미 차감된 수업이에요. 어떤 상황이었는지 적어 주시면 센터가 확인하고, 이의가 받아들여지면 횟수가 복원돼요."}</p>
        <div class="field mt12"><textarea id="dp-reason" rows="3" placeholder="${isNs ? "예: 10시에 도착해서 수업 받았어요 / 전날 선생님께 못 간다고 연락했어요" : "예: 이 수업을 받은 적이 없어요"}" style="width:100%;border:1px solid var(--border-strong);border-radius:12px;padding:12px" aria-label="이의 내용"></textarea></div>
        <div class="btn-row"><button class="btn ghost" onclick="App.closeModal()">돌아가기</button>
        <button class="btn primary" onclick="App.doDispute('${bkId}')">이의 보내기</button></div>`);
    },
    doDispute(bkId) {
      const b = DB.bookings.find((x) => x.id === bkId);
      if (!disputeAllowed(b)) { closeModal(); return; }
      const reason = clean((document.getElementById("dp-reason") || { value: "" }).value).trim();
      const r = DB.reports.find((x) => x.bookingId === bkId && ["pending", "confirmed", "auto", "noshow_wait"].includes(x.status) && !x.disputeRejected);
      if (!r) { closeModal(); toast("이의를 낼 보고 기록이 없어요. 센터에 문의해 주세요."); return; } // v2.58: 보고 없는 고아 이의 방지
      const pre = ["confirm_wait", "noshow_wait"].includes(b.status);
      if (r) {
        // v2.30: 이의도 전이 함수를 경유해 이벤트 로그에 남긴다.
        repTx(r, b, { report: { status: "disputed", label: "이의", disputeReason: reason || undefined }, booking: "disputed" },
          { event: "dispute", actor: "member" });
        // 확정 후 이의 → 정산 라인 보류
        const l = r.lineId && line(r.lineId);
        if (l && l.status === "eligible") l.status = "held";
      } else {
        b.status = "disputed";
      }
      closeModal();
      location.hash = "#/m/book/mine";
      toast(pre ? "접수됐어요. 확인·차감 없이 센터가 확인해요." : "접수됐어요. 확인하는 동안 차감이 유지되고, 이의가 받아들여지면 횟수가 복원돼요.");
    },
    // 선생님 완료 보고 — 회원별 참석/노쇼, 수강 확인 필수 정책 분기
    reportAsk(slotId) {
      const s = slot(slotId);
      if (!s || s.status === "canceled") return;
      if (!isPast(s)) { toast("수업이 시작한 뒤에 보고할 수 있어요."); return; } // v2.58: 미래 회차 보고 차단
      const c = cls(s.classId);
      const seats = DB.bookings.filter((b) => b.slotId === slotId && b.status === "booked");
      if (!seats.length) { toast("보고할 참석자가 없어요."); return; }
      // v2.59: 정원 1인 그룹 수업은 실제로 1:1이다 — 보고·수강 확인 정책도 private 정책을 따른다
      const needConfirm = isPrivateClass(c) ? DB.policy.signPrivate : DB.policy.signGroup;
      modal(`<h3>수업 끝 보고</h3>${tCtrLine(classCenter(c))}<p>${slotDesc(s)} · ${seats.length}명</p>
        ${seats.map((b) => `<div class="toggle-row fp-att"><span class="fp-row">${av("m", b.memberId, "m")}<div class="tl">${seatNameHtml(b)}</div></span>
          <div class="seg seg-sm seg-att" id="att-${b.id}" style="width:150px">
            <button class="on" data-v="attend" onclick="App.seg(this)">참석</button>
            <button data-v="noshow" onclick="App.seg(this)">결석(노쇼)</button></div></div>`).join("")}
        <p class="muted small mt8">${needConfirm
          ? (DB.policy.methodApp
            ? "보고하면 각 회원에게 수강 확인 요청이 가요. 회원이 확인해야 차감·정산돼요."
            : "보고하면 각 회원이 확인 기다림으로 바뀌어요. 이 센터는 현장 QR로만 확인을 받아요. 수업 끝 보고 현황에서 QR을 띄워 회원 폰으로 스캔받아 주세요.")
          : `이 수업은 확인 생략(출석 체크) 정책이라 보고 즉시 차감돼요. 회원에게 즉시 알림이 가고 ${DB.policy.disputeDays}일 안에 이의를 낼 수 있어요.`}
          ${DB.policy.noshowDeduct ? ` 결석(노쇼)으로 보고하면 회원에게 바로 알림이 가고, ${DB.policy.disputeDays}일 안에 이의가 없으면 자동 확인되고 횟수가 차감돼요.` : " 결석(노쇼)은 차감 없이 종결돼요."}</p>
        <div class="btn-row"><button class="btn ghost" onclick="App.closeModal()">취소</button>
        <button class="btn primary" onclick="App.reportCheck('${slotId}')">보고하기</button></div>`);
    },
    // v2.77 (선생님): 결석(노쇼)이 한 명이라도 있으면 «회원에게 바로 알림이 가요»를 한 번 더 묻고, 메모(선택)를 남긴다
    reportCheck(slotId) {
      const seats = DB.bookings.filter((b) => b.slotId === slotId && b.status === "booked");
      const picks = {};
      seats.forEach((b) => { const el = document.querySelector(`#att-${b.id} .on`); picks[b.id] = el ? el.dataset.v : "attend"; });
      rptDraft = { slotId, picks, memo: "" };
      const ns = seats.filter((b) => picks[b.id] === "noshow");
      if (!ns.length) { App.submitReport(slotId); return; }
      const names = ns.map((b) => `${esc(seatLabel(b))}님`).join(", ");
      modal(`<h3>${names}${joP(names, "을")} 결석(노쇼)으로 보고할까요?</h3>
        <p>${slotDesc(slot(slotId))}<br>${DB.policy.noshowDeduct ? `회원에게 바로 알림이 가요. ${DB.policy.disputeDays}일 안에 이의가 없으면 1회 차감돼요.` : "회원에게 바로 알림이 가요. 이 센터는 결석(노쇼)을 차감하지 않아요."}</p>
        <div class="field mt12"><label>메모 (선택 · 센터에 보여요)</label>
          <div class="chips memo-chips" role="radiogroup" aria-label="결석 메모">${NOSHOW_MEMOS.map((m) => `<button type="button" class="chip" role="radio" aria-checked="false" onclick="App.rptMemo(this)">${m}</button>`).join("")}</div></div>
        <div class="btn-row"><button class="btn ghost" onclick="App.reportAsk('${slotId}')">다시 고르기</button>
        <button class="btn primary" onclick="App.submitReport('${slotId}')">결석(노쇼)으로 보고</button></div>`);
    },
    rptMemo(el) {
      const on = el.getAttribute("aria-checked") === "true";
      el.parentElement.querySelectorAll(".chip").forEach((x) => { x.classList.remove("on"); x.setAttribute("aria-checked", "false"); });
      if (!on) { el.classList.add("on"); el.setAttribute("aria-checked", "true"); }
      if (rptDraft) rptDraft.memo = on ? "" : el.textContent;
    },
    // ══ v3.00: 1:1 수업 여러 개 한 번에 보고 — 보내기 전에 이름을 다시 보여 준다 ══
    rbOpen() {
      const L = rbSlots(); if (L.length < 2) return;
      rbUI = { picks: {}, step: 1 }; modal(rbHtml());
    },
    rbSet(id, v) { if (!rbUI) return; rbUI.picks[id] = v; sheetSwap(rbHtml()); },
    rbStep(n) { if (!rbUI) return; rbUI.step = n; sheetSwap(rbHtml()); },
    rbGo() {
      if (!rbUI) return;
      const U = rbUI, sum = { asked: 0, deducted: 0, noshow: 0, held: 0 }, L = rbSlots(); rbUI = null;
      L.forEach((s) => { rptDraft = { slotId: s.id, picks: U.picks, memo: "" }; const x = App.submitReport(s.id, true); if (x) Object.keys(sum).forEach((k) => (sum[k] += x[k])); });
      closeModal(); render();
      toast(`1:1 수업 ${L.length}개를 보고했어요. ${rptParts(sum)}.`);
    },
    submitReport(slotId, bulk) {
      const s = slot(slotId);
      if (!s || s.status === "canceled") { closeModal(); return; }
      if (!isPast(s)) { closeModal(); toast("수업이 시작한 뒤에 보고할 수 있어요."); return; } 
      const c = cls(s.classId);
      const needConfirm = isPrivateClass(c) ? DB.policy.signPrivate : DB.policy.signGroup; // v2.59: 정원 1 = private 정책
      const seats = DB.bookings.filter((b) => b.slotId === slotId && b.status === "booked");
      if (!seats.length) { closeModal(); toast("이미 보고된 수업이에요."); return; } // v2.58: 재클릭 시 빈 토스트 방지
      let asked = 0, deducted = 0, noshow = 0, held = 0;
      const dr = rptDraft && rptDraft.slotId === slotId ? rptDraft : null;
      rptDraft = null;
      for (const b of seats) {
        const segEl = document.querySelector(`#att-${b.id} .on`);
        const v = dr ? dr.picks[b.id] || "attend" : segEl ? segEl.dataset.v : "attend";
        if (v === "noshow") {
          noshow++;
          if (DB.policy.noshowDeduct) {
            b.status = "noshow_wait";
            // 확정: 보고 즉시 회원 통지 → 무이의 시 자동 확정. unitPrice=보상 정산용 스냅샷
            // v2.30: 이의기간·자동확정 시한·노쇼 차감 여부는 «보고 시점» 정책을 행에 스냅샷한다.
            const np = b.passId && pass(b.passId);
            const nr = { id: nid("rp"), slotId, bookingId: b.id, passId: np ? np.id : null, memberId: b.memberId, member: seatLabel(b), teacherId: slotTeacher(s), date: s.date, unitPrice: np ? np.unitPrice : 0, noshow: true, status: "noshow_wait", method: null, label: "결석(노쇼) 보고 · 이의기간", at: `${shortOf()} 보고`, deducted: false, lineId: null, policySnap: snapReportPolicy() };
            if (dr && dr.memo) nr.noshowMemo = dr.memo;
            DB.reports.unshift(nr);
            alertPush(b.memberId, "noshow", "결석(노쇼)으로 보고됐어요", `${sLine(s)} · 출석했다면 ${dTie(noshowDeadline(nr))}까지 이의를 낼 수 있어요 · 이의가 없으면 1회 빠져요`, { slotId, reportId: nr.id });
            DB.repEvents.push({ id: nid("ev"), reportId: nr.id, bookingId: b.id, type: "noshow_report", from: null, to: "noshow_wait", actor: "teacher", at: stampOf() });
          } else {
            // v2.59: 차감이 없어도 «노쇼가 보고됐다»는 사실은 남아야 한다(append-only·감사 원칙).
            // 예약만 조용히 취소하면 선생님·센터 어느 화면에도 보고 이력이 안 남아 분쟁 때 근거가 없다.
            b.status = "canceled"; b.cancelBy = "system"; b.cancelReason = "noshow_no_deduct";
            const np0 = b.passId && pass(b.passId);
            const nr0 = { id: nid("rp"), slotId, bookingId: b.id, passId: np0 ? np0.id : null, memberId: b.memberId,
              member: seatLabel(b), teacherId: slotTeacher(s), date: s.date, unitPrice: np0 ? np0.unitPrice : 0,
              noshow: true, status: "noshow_no_deduct", method: null, label: "결석(노쇼) 보고 · 정책상 차감 없음(종결)",
              at: `${shortOf()} 보고`, deducted: false, lineId: null, policySnap: snapReportPolicy() };
            if (dr && dr.memo) nr0.noshowMemo = dr.memo;
            DB.reports.unshift(nr0);
            alertPush(b.memberId, "noshow_done", "결석(노쇼)으로 보고됐어요", `${sLine(s)} · 횟수는 빠지지 않았어요`, { slotId, reportId: nr0.id });
            DB.repEvents.push({ id: nid("ev"), reportId: nr0.id, bookingId: b.id, type: "noshow_report_no_deduct", from: null, to: "noshow_no_deduct", actor: "teacher", at: stampOf() });
          }
          continue;
        }
        const r = { id: nid("rp"), slotId, bookingId: b.id, passId: b.passId || null, memberId: b.memberId, member: seatLabel(b), status: "pending", method: null, label: "회원 확인 기다림", at: `${shortOf()} 보고`, deducted: false, lineId: null, policySnap: snapReportPolicy() };
        DB.reports.unshift(r);
        DB.repEvents.push({ id: nid("ev"), reportId: r.id, bookingId: b.id, type: "report", from: null, to: "pending", actor: "teacher", at: stampOf() });
        if (needConfirm) {
          b.status = "confirm_wait"; asked++;
        } else {
          const res = confirmTx(b, r, "attendance_check");
          if (res.ok) { deducted++; alertPush(b.memberId, "attend_done", "수업이 끝나 1회 빠졌어요", `${sLine(s)} · 아니라면 ${DB.policy.disputeDays}일 안에 이의를 낼 수 있어요`, { slotId, reportId: r.id }); }
          else { b.status = "confirm_wait"; r.label = res.short ? "횟수 모자람 · 센터 확인 필요" : "확인 필요 (" + res.msg + ")"; held++; }
        }
      }
      negoCloseSys((n) => seats.some((b) => b.id === n.bookingId) || (n.kind === "teacher_change" && n.subKind === "sub" && n.slotId === slotId), "class_done"); // v2.99: 끝난 수업의 시간 얘기·동의 요청은 닫는다
      if (bulk) return { asked, deducted, noshow, held };
      closeModal(); render();
      toast(`수업 끝 보고했어요. ${rptParts({ asked, deducted, noshow, held })}.`);
    },
    // v2.13: 현장 일회용 QR. 선생님은 QR을 띄울 뿐, 확인 성립은 회원 계정에서만.
    // [SERVER] QR 발급. 토큰은 메모리 순번("qt"+seq)이라 추측 가능 — 서버가 HMAC 서명 토큰을 5분 만료로 발급하고 발급·사용·실패를 감사 로그에 남긴다.
    qrStart(rpId) {
      const r = DB.reports.find((x) => x.id === rpId);
      const b = r && r.bookingId && DB.bookings.find((x) => x.id === r.bookingId);
      if (!r || !b || r.status !== "pending" || b.status !== "confirm_wait") { toast("QR을 띄울 수 없는 상태예요. 이미 처리됐어요."); return; }
      const token = "qt" + seq++;
      qrTokens[token] = { rpId, used: false, at: Date.now() }; // v2.58: 발급 시각 — 5분 만료 실제 적용
      modal(`<h3>현장 QR 확인</h3>${tCtrLine(rpCenter(r))}
        ${faceWho("m", rpMid(r), `<b>${esc(r.member)}</b> 회원 · ${r.slotId ? slotDesc(slot(r.slotId)) : r.desc}`)}
        <div class="qr-wrap">${qrSvg(token)}
          <div class="qr-meta">코드 <b>${token.toUpperCase()}</b></div></div>
        <p class="muted small">${/* v2.76: 설명 4문장 → 1줄 */ ""}회원 폰 카메라로 찍어 주세요 · 5분 동안 써요</p>
        <div class="btn-row"><button class="btn ghost" onclick="App.closeModal()">닫기</button></div>
        <div class="demo-box"><span class="demo-cap">시연용이에요. 실서비스에선 회원이 폰 카메라로 스캔해요</span><button class="btn sm demo" onclick="App.qrOpen('${token}')">${ici("phone")}회원 폰 화면 열기</button></div>`);
    },
    // 시험판 시뮬레이션 — 실서비스에선 회원 폰 카메라 스캔이 이 링크를 연다
    qrOpen(token) { closeModal(true); location.hash = "#/m/qr/" + token; },
    // [SERVER] QR 수강 확인 성립. 프론트 검사는 표시용 — 서버 권위. used_at 기록은 확인 성립 tx 안에서 원자적으로(재사용 차단).
    qrConfirm(token) {
      const t = qrTokens[token];
      if (!t || t.used || qrExpired(t)) { toast("이미 사용됐거나 만료된 QR이에요."); render(); return; }
      const r = DB.reports.find((x) => x.id === t.rpId);
      const b = r && r.bookingId && DB.bookings.find((x) => x.id === r.bookingId);
      if (!r || !b || r.status !== "pending" || b.status !== "confirm_wait") { toast("이미 처리된 수업이에요."); render(); return; }
      if (b.memberId !== DB.me.member) { toast("확인은 해당 수업 회원 본인 계정에서만 가능해요."); return; }
      const res = confirmTx(b, r, "qr");
      if (!res.ok) { modal(`<h3>처리할 수 없어요</h3><p>${res.msg}</p><div class="btn-row"><button class="btn primary" onclick="App.closeModal()">확인</button></div>`); return; }
      t.used = true; // 확인 성립 즉시 무효화 — 재스캔 시 «이미 사용된 QR»
      location.hash = "#/m/confirm/" + b.id;
      toast("QR 확인 완료! 멤버십 1회가 차감됐고 QR은 만료됐어요.");
    },
    // ── v2.26 «수업 만들기» 통합 폼 액션 ──
    // 모든 상태 변경은 ccSync()로 입력값을 회수한 뒤 render — 모드별 노출이 «초기 렌더»부터 맞도록.
    ccClass(role, v) {
      ccSync();
      const U = ccState(role);
      const before = U.classId;
      U.classId = v || "new";
      if (before !== U.classId) U.copy = null; // 고른 회원은 남긴다
      const c = U.classId === "new" ? null : cls(U.classId);
      U.elig = c ? c.eligibility : "pass";
      if (before !== U.classId) delete pickers["nc-mems"]; // 수업이 바뀌면 지정 회원은 그 수업 기준으로 다시
      App.ccTrim(role);
      render();
    },
    ccFill(role, v) {
      ccSync();
      const U = ccState(role);
      U.fill = v; U.fillTouched = true;
      // v2.34: 반복은 «자리 열어두고 신청 받기» 전용 — 켠 채로 지정확정으로 넘어가면 규칙이 몰래 생긴다.
      // ccMakeRecur의 ccRepOk 재검사와 이중 방어.
      if (v === "assign") U.rep = false;
      App.ccTrim(role);
      render();
    },
    ccSeg(role, btn, key) {
      App.seg(btn);
      ccSync();
      const U0 = ccState(role);
      U0[key] = btn.dataset.v;
      // v2.74 (센터): «매주 같은 시간»을 고르면 반복이 바로 켜진다 — 따로 스위치를 찾다 한 번만 생기던 문제
      if (key === "sched") { U0.repTouched = false; U0.rep = btn.dataset.v === "fixed"; if (U0.rep && !U0.wdaysTouched) U0.wdays = [dowOf(U0.date || DB.TODAY)]; }
      App.ccTrim(role);
      render();
    },
    // 한도(1:1 전환·정원 축소·잔여석)를 넘긴 선택은 앞선 선택만 남기고 잘라낸다
    ccTrim(role) {
      ccState(role);
      const lim = ccLimit();
      const st = pickers["qk-member"];
      if (st && st.sel.size > lim.max) { st.sel = new Set([...st.sel].slice(0, lim.max)); toast(lim.msg); }
    },
    // ── v2.60 1단계 «언제 할까요?» 액션 ──
    // v2.63: 센터의 «기준 선생님» 선택. 기준이 바뀌면 타임라인·2단계 목록이 통째로 갈아끼워진다.
    ccTeacher(role, tid) {
      const U = ccState(role);
      const t = tid ? ccTeacherOpts().find((x) => x.id === tid) : null;
      U.tSel = t ? t.id : null;
      if (t) U.teacherId = t.id;
      // 기준이 바뀌면 고른 시간은 무효다 — 그 선생님 일정으로 다시 확인해야 한다(다른 사람 빈칸이 그대로 넘어가는 사고 방지).
      U.picked = false; U.band = null;
      if (U.copy) { U.copy = null; delete pickers["qk-member"]; } // 다른 선생님 수업을 복사해 온 회원은 두지 않는다
      // 2단계 수업 목록도 그 선생님 것만 남으므로, 남의 수업이 선택된 채면 첫 수업(없으면 새 수업)으로 되돌린다.
      const list = ccClasses(role);
      if (!list.some((c) => c.id === U.classId)) {
        U.classId = list[0] ? list[0].id : "new";
        U.elig = list[0] ? list[0].eligibility : "pass";
        delete pickers["nc-mems"];
      }
      render();
    },
    ccDay(d) { ccState(ccRole()).wkSel = d; render(); },
    ccWeek(delta) { const U = ccState(ccRole()); U.wkSel = addDays(U.wkSel || DB.TODAY, delta * 7); render(); },
    ccGoto(d) { ccState(ccRole()).wkSel = d; closeModal(); render(); },
    ccMonth(delta) { const U = ccState(ccRole()); U.wkSel = monthSel(U.wkSel || DB.TODAY, delta); render(); }, // v2.79 월 달력
    ccMonthSheet() { monthSheet((ccState(ccRole()).wkSel || DB.TODAY).slice(0, 7), "ccGoto"); },
    // 시간 선택 — 겹치면 «일정 탭 시간 겹침» 점과 같은 판정으로 확인 모달. 기본은 취소(모달을 닫으면 아무 일도 없다).
    ccPick(role, t) {
      const U = ccState(role);
      if (!ccWhenReady(role)) { toast("기준 선생님을 먼저 골라 주세요."); return; }
      const d = U.wkSel || DB.TODAY;
      if (ccPastAt(d, t)) { ccPastAsk(); return; }
      const go = () => { U.date = d; U.time = t; U.picked = true; U.band = { k: spTabOf(t), d };
        if (!U.wdaysTouched) U.wdays = [dowOf(d)]; // 반복 요일 기본값은 «고른 날짜의 요일»을 따른다(구 ccDate와 같은 규칙)
        render(); };
      const hits = overlapSlots(ccTeacherId(role), d, t, ccDuration(role), []);
      if (hits.length) { overlapAsk(hits, go, { goLabel: "그래도 만들기", askText: "그래도 만들까요?" }); return; }
      go();
    },
    // v3.08 시간대 바꾸기 — 고른 시간·보던 위치는 그대로, 시간대 줄과 타임라인만 바꾼다(화면을 다시 그리면 선택 표시가 미끄러지지 못한다)
    ccBand(role, k) {
      const U = ccState(role), d = U.wkSel || DB.TODAY, bar = $app.querySelector(".cc-bands"), tl = document.getElementById("cc-tl");
      if (!bar || !tl) return;
      U.band = { k, d };
      bar.style.setProperty("--i", SP_TABS.findIndex((x) => x[0] === k));
      bar.querySelectorAll(".cc-band").forEach((b) => { const on = b.dataset.band === k; b.classList.toggle("on", on); b.setAttribute("aria-selected", on); });
      tl.outerHTML = ccTlHtml(role, d, k, U.picked && U.date === d ? U.time : null);
      document.getElementById("cc-tl").classList.add("in");
    },
    // ── v2.75 «빈 시간 고르기»·날짜 고르기 — 부품 안만 다시 그린다(열린 창·다른 입력값은 그대로) ──
    spDay(key, d) { const S = SP[key]; if (!S) return; spPull(S);
      if ((S.min && d < S.min) || (S.max && d > S.max)) { toast("지난 날짜는 고를 수 없어요."); return; }
      S.view = d;
      if (!S.multi && !S.noDate) {
        S.date = d;
        // 고른 시간이 그 날엔 이미 지났으면 비운다 — 다른 시각으로 몰래 바꾸지 않는다.
        if (S.time && ccPastAt(d, S.time)) { S.time = ""; toast("그 날은 고른 시간이 이미 지났어요. 시간을 다시 골라 주세요."); }
        S.tab = S.time ? spTabOf(S.time) : null;
      } else S.tab = null;
      spRefresh(key); if (!S.multi && !S.noDate) spFire(S); },
    spWeek(key, n) { const S = SP[key]; if (!S) return; spPull(S);
      let v = addDays(spWkStart(S.view || DB.TODAY), 7 * n);
      if (S.min && addDays(v, 6) < S.min) return;
      if (S.min && v < S.min) v = S.min;
      // 주를 넘기면 그 주의 같은 요일을 보여 준다 — 고른 값(날짜·시간)은 칩을 누르기 전엔 그대로다.
      const dow = new Date((S.view || DB.TODAY) + "T12:00:00+09:00").getUTCDay();
      const same = addDays(spWkStart(v), dow);
      S.view = S.min && same < S.min ? S.min : S.max && same > S.max ? S.max : same;
      S.tab = null; spRefresh(key); },
    spTab(key, tab) { const S = SP[key]; if (!S) return; spPull(S); S.tab = tab; spRefresh(key); },
    spTime(key, t) { const S = SP[key]; if (!S) return; spPull(S);
      const d = S.noDate ? S.date : S.view;
      if (d && ccPastAt(d, t)) { toast("지난 시간은 고를 수 없어요."); return; }
      if (S.multi) {
        const i = S.picks.findIndex((p) => p.date === d && p.time === t);
        if (i >= 0) S.picks.splice(i, 1);
        else if (S.picks.length >= S.multi) { toast(`희망 시간은 ${S.multi}개까지 고를 수 있어요. 하나를 빼고 다시 골라 주세요.`); return; }
        else S.picks.push({ date: d, time: t });
        S.picks.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
      } else { if (!S.noDate) S.date = d; S.time = t; }
      S.tab = spTabOf(t); spRefresh(key); spFire(S); },
    spDur(key, classId) { const S = SP[key]; const c = cls(classId); if (!S || !c) return; spPull(S); S.duration = c.duration; spRefresh(key); },
    spDel(key, i) { const S = SP[key]; if (!S || !S.multi) return; S.picks.splice(i, 1); spRefresh(key); spFire(S); },
    dpToggle(key) { const S = DP[key]; if (!S) return; S.open = !S.open;
      // 한 번에 달력 하나만 — 기간(시작~끝)처럼 나란한 칸에서 두 달력이 겹쳐 펼쳐지지 않게
      if (S.open) Object.keys(DP).forEach((k) => { if (k !== key && DP[k].open) { DP[k].open = false; dpRefresh(k); } }); if (S.open) S.month = String(S.value || S.min || DB.TODAY).slice(0, 7); dpRefresh(key); },
    dpMonth(key, n) { const S = DP[key]; if (!S) return; S.month = addDays(S.month + "-01", n > 0 ? 40 : -1).slice(0, 7); dpRefresh(key); },
    dpPick(key, d) { const S = DP[key]; if (!S) return;
      if ((S.min && d < S.min) || (S.max && d > S.max)) { toast("고를 수 없는 날이에요."); return; }
      S.value = d; S.open = false; dpRefresh(key);
      if (S.onChange) { const fn = String(S.onChange).replace(/\{v\}/g, d); const m = fn.match(/^(\w+)\((.*)\)$/);
        if (m && typeof App[m[1]] === "function") App[m[1]](...(m[2] ? m[2].split(",").map((x) => x.trim().replace(/^'(.*)'$/, "$1")) : [])); } },
    ccNext(role) { const U = ccState(role);
      if (!ccWhenReady(role)) { toast("기준 선생님을 먼저 골라 주세요."); return; }
      if (!U.picked) { toast("시간을 먼저 골라 주세요."); return; } U.step = "form"; cpFill(role); render(); },
    // [변경] — 이미 입력한 값(수업 종류·회원 선택 등)은 ccUI·picker에 그대로 남는다. 화면만 1단계로 되돌린다.
    ccBackWhen(role) { ccSync(); const U = ccState(role); U.wkSel = U.picked ? U.date : (U.wkSel || DB.TODAY); if (U.picked) U.band = null; U.step = "when"; render(); },
    // ── v3.09 지난 수업 복사 ──
    cpAsk(role) {
      if (!cpList(role).length) { toast("불러올 지난 수업이 없어요."); return; }
      modal(`<div class="asg-sheet cp-sheet"><h3>지난 수업 불러오기</h3><p class="muted">수업 종류, 시간, 회원을 그대로 가져와요. 날짜는 바꿀 수 있어요.</p>
        <div class="mh-rows" id="cp-rows">${cpRowsHtml(role, CP_PAGE)}</div>
        <div class="btn-row mt12"><button type="button" class="btn ghost" onclick="App.closeModal()">닫기</button></div></div>`);
      sheetCtl.back = "#cp-open";
    },
    cpMore(role, n) { const e = document.getElementById("cp-rows"); if (e) e.innerHTML = cpRowsHtml(role, n); },
    cpPick(role, sid) { const s = slot(sid); if (!cpCan(s, role)) { toast("지금은 복사할 수 없는 수업이에요."); return; } closeModal(); cpStart(role, s); render(); },
    cpClear(role) { const { tSel, wkSel } = ccState(role); delete pickers["qk-member"]; ccUI = null; if (tSel) App.ccTeacher(role, tSel); ccState(role).wkSel = wkSel; render(); },
    cpFrom(role, sid) {
      const s = slot(sid);
      if (!cpCan(s, role)) { toast("지금은 복사할 수 없는 수업이에요."); return; }
      ccUI = null; ccPre = null;
      const U = ccState(role), tid = cls(s.classId).teacherId;
      if (role === "c") { U.tSel = tid; U.teacherId = tid; }
      cpStart(role, s); location.hash = `#/${role}/create`;
    },
    // ── v3.09 수업 상세 «회원 추가» ──
    saAsk(role, sid) { const s = slot(sid); tick(); if (!saCan(s, role) || !seatsToAdd(s, cls(s.classId))) { render(); toast("지금은 회원을 추가할 수 없는 수업이에요."); return; } delete pickers["sa-member"]; saSheet(role, s); },
    saGo(role, sid) {
      const s = slot(sid), c = s && cls(s.classId), keys = pkSelected("sa-member");
      tick();
      if (!saCan(s, role)) { closeModal(); render(); toast("지금은 회원을 추가할 수 없는 수업이에요."); return; }
      if (!keys.length) { toast("추가할 회원을 골라 주세요."); return; }
      const r = seatCheck(role, c, keys, s, s.date);
      if (r.errs.length) { const e = document.getElementById("sa-err"); if (e) { e.innerHTML = `<div class="banner warn">${icb("alert")}<span>${r.errs.join("<br>")}</span></div>`; e.scrollIntoView({ block: "nearest" }); } return; }
      const go = () => { const who = seatPut(role, c, s, r); delete pickers["sa-member"]; closeModal(); render(); toast(`${who} 예약했어요. 회원에게 알림을 보냈어요.`); };
      const mh = r.mids.flatMap((mid) => memberBusyAt(mid, s.date, s.time, c.duration, []));
      if (mh.length) { overlapAsk([], go, { mHits: mh, back: () => saSheet(role, s) }); return; }
      go();
    },
    // 일정 탭 «+ 이 날 수업 만들기» — 그 날짜·시각을 프리필한 채 2단계로 직행
    ccFromDay(d) {
      ccUI = null;
      const U = ccState("t");
      U.wkSel = d;
      const t = ccFirstFree("t", d);
      if (ccPastAt(d, t)) { U.step = "when"; U.picked = false; }
      else { U.date = d; U.time = t; U.picked = true; U.step = "form"; }
      location.hash = "#/t/create";
    },
    ccSubmit(role) {
      ccSync();
      const U = ccState(role);
      const isNew = U.classId === "new" || !cls(U.classId);
      // v2.60: 일시는 1단계에서만 고른다 — 안 고른 채 제출되면 조용히 기본값으로 만들지 않고 1단계로 돌려보낸다.
      if (!U.picked) { toast("언제 할지 먼저 골라 주세요."); U.step = "when"; U.wkSel = U.wkSel || DB.TODAY; render(); return; }
      let c;
      if (isNew) {
        c = ccBuildClass(role); // 아직 DB에 넣지 않는다 — 검증을 모두 통과해야 만들어진다
        if (!c) return;
      } else {
        c = cls(U.classId);
        if (role === "t" && c.teacherId !== DB.me.teacher) { toast("내 담당 수업만 만들 수 있어요."); return; }
      }
      return U.fill === "assign" ? ccAssign(role, c, isNew) : ccOpen(role, c, isNew);
    },
    // ── v2.28 «매주 반복» 폼 액션 ──
    ccRep(role) {
      ccSync();
      const U = ccState(role);
      U.rep = !U.rep; U.repTouched = true;
      if (U.rep && !U.wdaysTouched) U.wdays = [dowOf(U.date || DB.TODAY)];
      render();
    },
    ccWday(role, d) {
      ccSync();
      const U = ccState(role);
      const cur = ccWdays(U).slice();
      const i = cur.indexOf(d);
      if (i >= 0) {
        if (cur.length === 1) { toast("반복 요일은 최소 1개는 골라야 해요."); return; }
        cur.splice(i, 1);
      } else cur.push(d);
      U.wdays = cur.sort((a, b) => a - b);
      U.wdaysTouched = true; // 직접 고른 뒤로는 날짜를 바꿔도 요일이 따라가지 않는다
      render();
    },
    // v2.64: 공휴일 체크박스 — 체크한 날짜만 건너뛴다. ⛔여기 말고 어디서도 공휴일을 빼지 마라.
    ccHoli(role, d) {
      ccSync();
      const U = ccState(role);
      const cur = (U.holiSkip || []).slice();
      const i = cur.indexOf(d);
      if (i >= 0) cur.splice(i, 1); else cur.push(d);
      U.holiSkip = cur.sort();
      U.holiTouched = true; // 한 번이라도 직접 고른 뒤로는 센터 기본값이 덮어쓰지 않는다
      render();
    },
    // v2.58: 정원을 바꾸면 picker 한도가 바로 따라간다(제출 때만 거부되던 stale 한도 해소)
    ccCap(role, v) { ccSync(); ccState(role).cap = v; App.ccTrim(role); const h = document.getElementById("qk-cap-hint"); if (h) h.innerHTML = qkHintHtml(ccLimit()); },
    ccDate(role, v) {
      ccSync();
      const U = ccState(role);
      U.date = v || U.date;
      if (!U.wdaysTouched) U.wdays = [dowOf(U.date)];
      if (U.rep) render();
    },
    // ── v2.28 반복 설정 관리 (수업 탭) ──
    // v2.64: 센터 기본값 토글. ⛔«자동 제외» 스위치가 아니다 — 체크박스 기본값만 바뀐다.
    holiDefault() {
      DB.policy.holidaySkipDefault = !DB.policy.holidaySkipDefault;
      render();
      toast(DB.policy.holidaySkipDefault
        ? "공휴일을 쉬는 날로 미리 체크해 둘게요. 그래도 확인 화면을 거쳐야 실제로 빠져요."
        : "공휴일 기본 체크를 껐어요. 공휴일에도 수업이 그대로 열려요.");
    },
    // v2.64: 기존 반복 수업의 공휴일 체크박스 — 체크=그 날 쉬기, 해제=다시 열기.
    // 체크하면 예약 취소가 따르므로 확인 화면을 반드시 거친다(«말없이 빠지는 일은 없다»).
    recurHoli(rid, role, d) {
      const r = recur(rid);
      if (!r) return;
      if (!App.teachGuard(r.classId, role)) return;
      if ((r.skips || []).includes(d)) { App.recurHoliUndo(rid, role, d); return; }
      const sl = DB.slots.find((x) => x.recurId === r.id && x.date === d && x.status !== "canceled");
      const n = sl ? offPeople([sl]) : 0;
      modal(`<h3>이 회차 쉬기</h3>
        <p><b>${dlabel(d)}${sl ? ` ${t12(sl.time)}` : ""} · ${ttl(clsTitle(r.classId))}</b> 한 번만 쉬어요 (${esc(holiName(d))}). 매주 같은 시간 수업은 그대로 이어져요.</p>
        ${offImpactHtml(n, sl ? [sl] : null)}
        <div class="btn-row"><button class="btn ghost" onclick="App.closeModal()">돌아가기</button>
        <button class="btn primary" onclick="App.recurHoliGo('${rid}','${role || ""}','${d}')">이 회차 쉬기</button></div>`);
    },
    recurHoliGo(rid, role, d) {
      const r = recur(rid);
      if (!r) return;
      if (!App.teachGuard(r.classId, role)) return;
      const sl = DB.slots.find((x) => x.recurId === r.id && x.date === d && x.status !== "canceled");
      let n = 0;
      if (sl) {
        releaseBks(DB.bookings.filter((b) => b.slotId === sl.id), { by: "center", reason: "recur_skip", noPromote: true, quiet: true }).forEach((b) => {
          n++;
          alertPush(b.memberId, "recur_skip", `${ttl(clsTitle(r.classId))} 수업이 쉬어요`,
            `<b>${dlabel(d)} ${t12(sl.time)}</b> · ${esc(holiName(d))}${joP(holiName(d), "이라")} 쉬어요 · <b>횟수 그대로</b>`,
            { slotId: sl.id, classId: r.classId, needAck: true });
        });
        sl.status = "canceled"; sl.cancelReason = "공휴일 휴무";
        clsTell([slotTeacher(sl)], "slot_off", "쉬는 수업이 생겼어요", `${sLine(sl)} · ${esc(holiName(d))} · ${n ? `예약한 ${n}명에게도 알렸어요` : "예약한 사람은 없었어요"}`, cls(r.classId), "#/t/schedule", role === "t" ? null : sl.id);
        DB.notices.filter((x) => x.slotId === sl.id && !x.resolved).forEach((x) => (x.resolved = true));
      }
      if (!(r.skips || []).includes(d)) (r.skips = r.skips || []).push(d);
      closeModal(); render();
      toast(`${dlabel(d)} 수업을 쉬기로 했어요.${n ? ` 예약한 ${n}명에게 알림을 보냈어요 · 횟수 그대로.` : ""}`);
    },
    recurHoliUndo(rid, role, d) {
      const r = recur(rid);
      if (!r) return;
      if (!App.teachGuard(r.classId, role)) return;
      r.skips = (r.skips || []).filter((x) => x !== d);
      // v3.14: 쉬기를 되돌리면 «쉬기로 했어요» 확인도 할 일에서 빠진다(알림 목록에는 남는다)
      (DB.tAlerts || []).forEach((a) => { if (a.kind === "slot_off" && (a.slotIds || []).some((id) => { const s = slot(id); return s && s.recurId === r.id && s.date === d; })) a.info = true; });
      const made = recurGenerate(r).made;
      render();
      toast(`${dlabel(d)} ${holiName(d)}에도 수업을 열어 뒀어요.${made ? ` 수업 ${made}개를 만들었어요.` : ""}`);
    },
    recurToggle(id, role) {
      const r = recur(id);
      if (!r) return;
      if (!r.active) {
        r.active = true;
        const x = recurGenerate(r);
        render();
        toast(`${clsTitle(r.classId)} ${recurLabel(r)} 반복을 다시 켰어요. 수업 ${x.made}개를 채웠어요.`);
        return;
      }
      const empty = DB.slots.filter((s) => s.recurId === r.id && s.status === "scheduled" && !isPast(s) && !s.detached
        && seatCount(s.id) === 0 && waitBk(s.id).length === 0).length;
      modal(`<h3>${ttl(clsTitle(r.classId))} 반복 끄기</h3>
        <p>${recurLabel(r)} 반복 생성을 멈춰요. <b>이미 예약이 들어온 수업은 그대로 유지</b>돼요.</p>
        <p class="muted small mt8">아직 예약이 없는 앞으로의 반복 수업이 <b>${empty}개</b> 있어요. 함께 정리할까요?</p>
        <div class="btn-row"><button class="btn ghost" onclick="App.closeModal()">돌아가기</button>
        <button class="btn ghost" onclick="App.recurOff('${id}','${role}',0)">그냥 끄기</button>
        <button class="btn primary" onclick="App.recurOff('${id}','${role}',1)">정리하고 끄기</button></div>`);
    },
    recurOff(id, role, purge) {
      const r = recur(id);
      if (!r) return;
      r.active = false;
      const n = Number(purge) ? recurPurge(r) : 0;
      closeModal();
      render();
      toast(`${clsTitle(r.classId)} 반복을 껐어요.${n ? ` 예약 없는 수업 ${n}개를 정리했어요.` : " 만들어 둔 수업은 그대로 뒀어요."}`);
    },
    // v2.39: 일괄 on/off는 여러 수업의 앞으로 회차를 한 번에 움직인다 — 대상 건수·회차 수를 적고 확인받는다.
    recurAllAsk(role, on) {
      const list = recurRows(role);
      if (!list.length) { toast("반복 설정이 아직 없어요."); return; }
      const want = String(on) === "1";
      const targets = list.filter((r) => r.active !== want);
      if (!targets.length) { toast(want ? "이미 모두 켜져 있어요." : "이미 모두 꺼져 있어요."); return; }
      const keep = targets.reduce((a, r) => a + recurSlots(r).filter((x) => x.status === "scheduled" && !isPast(x)).length, 0);
      const names = targets.slice(0, 4).map((r) => `${ttl(clsTitle(r.classId))} ${recurLabel(r)}`).join("<br>")
        + (targets.length > 4 ? `<br>외 ${targets.length - 4}건` : "");
      modal(`<h3>반복 ${targets.length}건을 모두 ${want ? "켤까요" : "끌까요"}?</h3>
        <p>${names}</p>
        <p class="mt8">${want
          ? `이 <b>${targets.length}건</b>의 앞으로 <b>${ROLL_WEEKS}주치</b> 수업이 새로 만들어져요.`
          : `이 <b>${targets.length}건</b>이 새 수업을 더 만들지 않아요. 이미 만들어 둔 앞으로의 수업 <b>${keep}개</b>와 그 예약은 그대로 남아요.`}</p>
        <div class="btn-row"><button class="btn ghost" onclick="App.closeModal()">돌아가기</button>
        <button class="btn primary" onclick="App.recurAll('${role}','${want ? 1 : 0}')">${want ? "전체 켜기" : "전체 끄기"}</button></div>`);
    },
    // 일괄 on/off — 이 화면에서 보이는 규칙 전체
    recurAll(role, on) {
      const list = recurRows(role);
      if (!list.length) { toast("반복 설정이 아직 없어요."); return; }
      const want = String(on) === "1";
      let made = 0, off = 0;
      list.forEach((r) => {
        if (r.active === want) return;
        r.active = want;
        if (want) made += recurGenerate(r).made; else off++;
      });
      closeModal(); render();
      toast(want ? `반복 ${list.length}건을 모두 켰어요 · 수업 ${made}개 생성.`
                 : `반복 ${off || list.length}건을 모두 껐어요. 만들어 둔 수업은 그대로 뒀어요.`);
    },
    // ── v2.28 회차 예외: «이번만 건너뛰기» ──
    recurSkipAsk(slotId, role) {
      const sl = slot(slotId);
      const r = recurOf(sl);
      if (!sl || sl.status === "canceled" || isPast(sl)) return; // v2.77: 선생님도 단발 회차를 쉰다
      // v2.59: 회차 단위 조작도 «수업 관리»다 — 수정·폐강과 같은 권한 문을 통과해야 한다
      if (!App.teachGuard(sl.classId, role)) return;
      const n = offPeople([sl]);
      const other = DB.slots.filter((x) => x.classId === sl.classId && x.id !== sl.id && x.status === "scheduled" && !isPast(x) && openBk(x.id).length).length;
      modal(`<h3>이 회차 쉬기</h3>
        <p><b>${dlabel(sl.date)} ${t12(sl.time)} · ${ttl(clsTitle(sl.classId))}</b> 한 번만 쉬어요.${r ? " 매주 같은 시간 수업은 그대로 이어져요." : other ? ` 이 수업의 다른 날 예약 ${other}개는 그대로예요.` : ""}</p>
        ${offImpactHtml(n, [sl], role === "t")}
        ${role === "t" ? `<div class="field mt12"><label for="off-reason">사유 (선택 · 센터에만 보여요)</label><input type="text" id="off-reason" maxlength="60" placeholder="예: 병원 진료" autocomplete="off"></div>` : ""}
        <div class="btn-row"><button class="btn ghost" onclick="App.closeModal()">돌아가기</button>
        <button class="btn primary" onclick="App.recurSkip('${slotId}','${role || ""}')">이 회차 쉬기</button></div>`);
    },
    recurSkip(slotId, role) {
      const sl = slot(slotId);
      const r = recurOf(sl);
      if (!sl || sl.status === "canceled" || isPast(sl)) return; // v2.58: 재클릭 가드 · v2.74 센터·v2.77 선생님도 단발 회차
      if (!App.teachGuard(sl.classId, role)) return; // v2.59: 확정 버튼에서도 재검증
      const n = offPeople([sl]);
      const reason = role === "t" ? clean((document.getElementById("off-reason") || { value: "" }).value).trim().slice(0, 60) : "";
      releaseBks(DB.bookings.filter((b) => b.slotId === sl.id), { by: "center", reason: "recur_skip", noPromote: true, quiet: true }).forEach((b) => {
        // v2.64: 토스트 문구만 있고 회원 쪽엔 기록이 안 남던 것을 실제 알림 레코드로 바꾼다
        alertPush(b.memberId, "recur_skip", `${ttl(clsTitle(sl.classId))} 수업이 쉬어요`,
          `<b>${dlabel(sl.date)} ${t12(sl.time)}</b> · ${isHoli(sl.date) ? `${esc(holiName(sl.date))}${joP(holiName(sl.date), "이라")} 쉬어요` : role === "c" ? "센터 사정으로 쉬어요" : "선생님 사정으로 쉬어요"} · <b>횟수 그대로</b>`,
          { slotId: sl.id, classId: sl.classId, needAck: true });
      });
      sl.status = "canceled"; sl.cancelReason = "이 회차 쉬기"; sl.offBy = role === "t" ? "teacher" : "center"; sl.offAt = stampOf();
      if (r && !(r.skips || []).includes(sl.date)) (r.skips = r.skips || []).push(sl.date);
      DB.notices.filter((x) => x.slotId === sl.id && !x.resolved).forEach((x) => (x.resolved = true));
      tTell(slotTeacher(sl), "slot_off", `${sLine(sl)} · ${n ? `예약한 ${n}명에게도 알렸어요` : "예약한 사람은 없었어요"}`, { one: "센터가 이 수업을 쉬기로 했어요", many: (k) => `쉬는 수업 ${k}개`, go: "#/t/schedule", cid: slotCenter(sl), slotId: role === "t" ? null : sl.id });
      // v2.77: 선생님이 쉬면 센터 관리자에게도 알림 — 승인 절차 없음(통보)
      if (role === "t") {
        const c = cls(sl.classId);
        (DB.cAlerts = DB.cAlerts || []).push({ id: nid("ca"), centerId: classCenter(c), kind: "teacher_off", slotId: sl.id, classId: sl.classId,
          teacherId: DB.me.teacher, reason: reason || null, at: stampOf(), ack: false,
          title: `${esc(tName(DB.me.teacher))} 선생님이 이 회차를 쉬어요`,
          body: `<b>${dlabel(sl.date)} ${t12(sl.time)}</b> · ${ttl(clsTitle(sl.classId))}${reason ? ` · 사유: ${esc(reason)}` : ""} · ${n ? `예약한 ${n}명에게 알림 갔어요 · 횟수 그대로` : "예약한 사람 없음"}` });
      }
      closeModal();
      location.hash = location.hash.startsWith("#/c/") ? "#/c/classes" : "#/t/schedule"; // v2.58: 딥링크여도 갈 곳이 있게 (선생님=주간 일정에서 빈 자리를 바로 확인)
      toast(`${dlabel(sl.date)} ${t12(sl.time)} 수업을 쉬기로 했어요.${n ? ` 예약한 ${n}명에게 알림을 보냈어요 · 횟수 그대로.` : ""}`);
    },
    // ── v2.64 회차 수정 = «요일·시간 변경»(반복 전체) + «이 회차만»(하루 이동) ──
    // 🔴화면 어휘: «규칙»·«분할»·«재생성» 금지. 사용자는 «요일을 바꿨다»고만 인지한다.
    // 🔴저장 전 영향 미리보기(회차 N개·예약 N건·취소 N건)는 이 모달의 존재 이유다 — ⛔떼어내지 마라.
    //    v2.63까지 «건너뛰기»엔 예약 경고가 있는데 «시간 이동»엔 없던 비대칭을 여기서 해소한다.
    slotEditAsk(slotId, role) {
      const sl = slot(slotId);
      const r = recurOf(sl);
      if (!sl || !r) return;
      if (!App.teachGuard(sl.classId, role)) return; 
      seUI = { slotId, role: role || "", wdays: r.weekdays.slice().sort((a, b) => a - b), time: r.time,
        when: "next", date: nextWeekStart() };
      modal(`<h3>반복 수업 변경</h3>
        <p class="muted small">${ttl(clsTitle(sl.classId))} · ${recurLabel(r)} · ${recurEndLabel(r)}</p>
        <div id="se-body">${seBodyHtml()}</div>`);
    },
    seWday(d) {
      if (!seUI) return;
      seSync();
      const cur = seUI.wdays.slice();
      const i = cur.indexOf(d);
      if (i >= 0) {
        if (cur.length === 1) { toast("요일은 최소 1개는 골라야 해요."); return; }
        cur.splice(i, 1);
      } else cur.push(d);
      seUI.wdays = cur.sort((a, b) => a - b);
      seRefresh();
    },
    seWhen(v) { if (!seUI) return; seSync(); seUI.when = v; seRefresh(); },
    seTouch() { if (!seUI) return; seSync(); seRefresh(); },
    // 「요일·시간 변경」 확정 — 미리보기와 똑같은 계획(recurChangePlan)을 그대로 적용한다.
    seGo(role) {
      if (!seUI) return;
      seSync();
      const sl = slot(seUI.slotId);
      const r = recurOf(sl);
      if (!sl || !r) { closeModal(); return; }
      if (!App.teachGuard(sl.classId, role)) return; // 확정 버튼에서도 재검증
      if (!seUI.wdays.length) { toast("요일은 최소 1개는 골라야 해요."); return; }
      const D = seD();
      if (D <= DB.TODAY) { toast("적용 시점은 내일 이후로 골라 주세요."); return; }
      const plan = recurChangePlan(r, seUI.wdays, seUI.time, D);
      if (plan.mode === "time" && !plan.moves.length && !plan.keeps.some((k) => k.why === "busy")) {
        toast("바뀌는 게 없어요. 요일이나 시간을 바꿔 주세요."); return;
      }
      const res = recurApplyChange(r, plan);
      seUI = null;
      closeModal(); render();
      const parts = [`${res.newLabel}${joP(res.newLabel, "으로")} 바꿨어요.`];
      if (res.moved) parts.push(`수업 ${res.moved}개를 새 일정으로 옮겼어요${res.movedBk ? ` · 예약 ${res.movedBk}건도 함께 옮겨졌어요` : ""}.`);
      if (res.made) parts.push(`새로 만든 수업 ${res.made}개.`);
      if (res.dropped) parts.push(`옮길 수 없는 수업 ${res.dropped}개는 취소했어요${res.dropBk ? ` · 예약 ${res.dropBk}건 취소 · 회원 알림 발송 (차감 없음)` : ""}.`);
      if (res.kept) parts.push(`자리가 겹친 수업 ${res.kept}개는 그대로 뒀어요.`);
      toast(parts.join(" "));
    },
    // 「이 회차만」 — 날짜칸은 여기에만 있다(v2.63까지 «앞으로 전부»가 날짜 입력을 조용히 버리던 문제를 고침)
    slotMoveOneAsk(slotId, role) {
      const sl = slot(slotId);
      const r = recurOf(sl);
      if (!sl || !r) return;
      if (!App.teachGuard(sl.classId, role)) return;
      const n = openBk(sl.id).length;
      modal(`<h3>이 수업만 옮기기</h3>
        <p class="muted small">${ttl(clsTitle(sl.classId))} · ${dlabel(sl.date)} ${t12(sl.time)}${holiTag(sl.date)}</p>
        <div class="field mt12"><label>새 날짜·시간</label>
          ${(() => { const oc = cls(sl.classId) || {}; return spHtml("seone", { date: sl.date < DB.TODAY ? DB.TODAY : sl.date, time: ccPastAt(sl.date, sl.time) ? "" : sl.time, teacherId: oc.teacherId, duration: oc.duration, exclude: [sl.id], dateIn: "se-one-date", timeIn: "se-one-time" }); })()}</div>
        <p class="muted small">이 한 수업만 옮기고 원래 날짜는 건너뛴 것으로 둬요. 나머지 반복은 그대로예요.${n ? ` <b>예약 ${n}건은 새 일시로 함께 옮겨져요</b> (회원에게 알림이 가요).` : ""}</p>
        <div class="btn-row"><button class="btn ghost" onclick="App.closeModal()">돌아가기</button>
        <button class="btn primary" onclick="App.slotMoveOne('${slotId}','${role || ""}')">이 수업만 옮기기</button></div>`);
    },
    slotMoveOne(slotId, role) {
      const sl = slot(slotId);
      const r = recurOf(sl);
      if (!sl || !r || sl.status === "canceled") return;
      if (!App.teachGuard(sl.classId, role)) return;
      const d = (document.getElementById("se-one-date") || {}).value || sl.date;
      const t = (document.getElementById("se-one-time") || {}).value || sl.time;
      if (new Date(`${d}T${t}:00+09:00`) <= NOW) { toast("지난 일시로는 옮길 수 없어요."); return; }
      if (slotBusyAt(sl.classId, d, t, sl.id)) { toast("그 일시엔 같은 수업 수업이 이미 있어요."); return; }
      const from = sl.date, fromT = sl.time;
      const c = cls(sl.classId);
      // v2.67: 예약·일정요청이 쓰는 겹침 경고가 이 경로에만 통째로 빠져 있었다.
      // ⛔차단으로 만들지 마라 — 확정 «경고 후 강행 허용»이다. 입력값(d·t)은 모달을 바꾸기 전에 이미 읽어 뒀다.
      const ovHits = overlapSlots(slotTeacher(sl), d, t, (c && c.duration) || DEFAULT_DURATION_MIN, [sl.id]);
      const ovM = openBk(sl.id).flatMap((b) => memberBusyAt(b.memberId, d, t, (c && c.duration) || DEFAULT_DURATION_MIN, [b.id]));
      if (ovHits.length || ovM.length) { overlapAsk(ovHits, () => App.slotMoveOneGo(slotId, d, t), { mHits: ovM, goLabel: "그래도 옮기기" }); return; }
      App.slotMoveOneGo(slotId, d, t);
    },
    // v2.67: «그래도 옮기기»가 실행할 본체 — 겹침 확인 모달이 본문을 덮어써도 입력값을 잃지 않게 인자로 받는다.
    slotMoveOneGo(slotId, d, t) {
      const sl = slot(slotId);
      const r = recurOf(sl);
      if (!sl || !r || sl.status === "canceled") return;
      const from = sl.date, fromT = sl.time;
      const c = cls(sl.classId);
      sl.date = d; sl.time = t; sl.detached = true; // 규칙에서 떼어 낸 회차 — 이후 일괄 변경에 휩쓸리지 않는다
      if (!(r.skips || []).includes(from)) (r.skips = r.skips || []).push(from);
      // v2.64: 토스트 문구만 있고 회원 쪽엔 아무 기록도 안 남던 것을 실제 알림 레코드로 바꾼다
      openBk(sl.id).forEach((b) => alertPush(b.memberId, "recur_time", `${ttl(c.title)} 수업이 옮겨졌어요`,
        `<b>${dlabel(from)} ${t12(fromT)}</b> 수업이 <b>${dlabel(d)} ${t12(t)}</b>${joP(t12(t), "으로")} 옮겨졌어요.<br>예약도 함께 옮겨졌어요.`,
        { slotId: sl.id, classId: c.id }));
      clsTell([slotTeacher(sl)], "slot_move", "수업 시간이 옮겨졌어요", `${ttl(c.title)} · ${dlabel(from)} ${t12(fromT)} → <b>${dlabel(d)} ${t12(t)}</b>${openBk(sl.id).length ? ` · 예약 ${openBk(sl.id).length}건도 함께` : ""}`, c, `#/t/slot/${sl.id}`);
      closeModal(); render();
      toast(`이 수업만 ${dlabel(d)} ${t12(t)}${joP(t12(t), "으로")} 옮겼어요. 나머지 반복은 그대로예요.${openBk(sl.id).length ? " 예약한 회원에게 변경 알림을 보냈어요." : ""}`);
    },
    // v2.33: 날짜·시간 입력이 바뀔 때 안내만 갱신 — 전체 render()를 부르면 입력 포커스가 날아간다.
    arrSync(classId) {
      const c = cls(classId);
      if (!c) return;
      const d = (document.getElementById("arr-date") || {}).value || "";
      const t = (document.getElementById("arr-time") || {}).value || "";
      const dn = document.getElementById("arr-day");
      if (dn) dn.innerHTML = arrDayHtml(c, d);
      const on = document.getElementById("arr-ov");
      if (on) on.innerHTML = arrOvHtml(c, d, t);
      const st = arrState(c); st.date = d; st.time = t; 
      const ln = document.getElementById("arr-last"); if (ln) ln.innerHTML = arrLastHtml(c);
      const pn = document.getElementById("arr-pass"), go = document.getElementById("arr-go");
      if (pn) pn.innerHTML = arrPassHtml(c);
      if (go) go.disabled = arrPass(c).bad || arrPass(c).full;
    },
    arrSame(classId, d, t) { const S = SP.arr; if (!S) return;
      ["arr-date", "arr-time"].forEach((id, i) => { const el = document.getElementById(id); if (el) el.value = i ? t : d; });
      S.date = d; S.view = d; S.time = t; S.tab = spTabOf(t); spRefresh("arr"); App.arrSync(classId); },
    arrNote(v) { if (arrUI) arrUI.note = v; },
    // v2.25: 겹침 확인 모달 — [그래도 진행]은 보류해 둔 동작을 그대로 실행(차단하지 않음)
    overlapGo() {
      const fn = overlapPending; overlapPending = null;
      closeModal(true);
      if (fn) fn();
    },
    // v2.31: 겹침 «쌍» 무시 토글. 배지·모달엔 영향 없고 «해야 할 일» 노출만 바뀐다.
    ovIgnView(role) { const st = fltUI[role + "-overlaps"]; if (st) st.cat = "ign"; }, // v2.76: «내려 둔 수업 N건 ›»으로 오면 그 칸부터
    ovIgnore(aId, bId, on) {
      const a = slot(aId), b = slot(bId);
      if (!a || !b) return;
      const yes = on === "1";
      const set = (x, y) => { x.ovOk = (x.ovOk || []).filter((id) => id !== y.id); if (yes) x.ovOk.push(y.id); };
      set(a, b); set(b, a);
      render();
      toast(yes ? "의도한 겹침으로 표시하고 해야 할 일에서 내렸어요. 수업 배지는 그대로예요."
        : "해야 할 일에 다시 올렸어요.");
    },
    overlapCancel() {
      const back = overlapBack;
      overlapPending = overlapBack = null;
      if (back) { back(); return; } // 회원 추가 창으로 돌아간다(고른 회원 그대로)
      closeModal();
      toast("취소했어요. 시간을 바꿔서 다시 진행해 주세요.");
    },
    // v2.25: 예약 화면 «사용 수업권 (변경)» — 기본은 만료 임박 순, 회원이 직접 다른 권으로 교체
    passPick(key) {
      const c = passCtxClass(key);
      if (!c) return;
      const list = eligiblePasses(c, DB.me.member, passCtxDate(key));
      if (!list.length) { toast("이 수업에 쓸 수 있는 멤버십이 없어요."); return; }
      const sel = (key.startsWith("c:") && arrPass(c).sel) || chosenPass(key, list);
      modal(`<h3>사용할 멤버십 선택</h3>
        <p class="muted small">기본은 <b>만료가 가장 임박한 멤버십</b>부터 써요 (만료일이 같으면 먼저 등록한 것). 다른 멤버십으로 바꿀 수 있어요.</p>
        ${list.map((p, i) => `<button class="btn ${p.id === sel.id ? "primary" : "ghost"} mt8 pass-opt"${passFree(p) <= 0 ? " disabled" : ""} onclick="App.passChoose('${key}','${p.id}')">
          ${esc(p.name)}<span class="po-sub">${passLine(p)} · ${passFree(p) <= 0 ? "모두 예약함" : `회당 ${won(p.unitPrice)}`}${i === 0 ? " · 기본 (만료 임박)" : ""}</span></button>`).join("")}
        ${list.length === 1 ? `<p class="muted small mt12">지금 이 수업에 쓸 수 있는 멤버십은 1장이에요.</p>` : ""}
        <div class="btn-row"><button class="btn ghost" onclick="App.closeModal()">닫기</button></div>`);
    },
    mPassPick(pid) { mPassSel = pid || null; mPassMiss = null; mBookTab = "cal"; location.hash = "#/m/book"; },
    // 누른 손가락 동작 안에서 화면과 입력칸을 같이 연다 — 휴대폰 자판이 바로 올라오게
    memberFind() { history.pushState(null, "", "#/c/find"); render(); const e = document.getElementById("cf-in"); if (e) e.focus(); },
    cfQ(v) { cfUI.q = v; const o = document.getElementById("cf-out"); if (o) o.innerHTML = cfOutHtml(); const x = document.getElementById("cf-x"); if (x) x.hidden = !v; },
    cfClear() { const e = document.getElementById("cf-in"); if (e) { e.value = ""; e.focus(); } App.cfQ(""); },
    cfEnd(id) { cfUI.open[id] = !cfUI.open[id]; const o = document.getElementById("cf-out"); if (o) o.innerHTML = cfOutHtml(); },
    demoNewCenter() {
      const back = DB.center.demoNew, seed = DB.centers[0].id;
      if (back) DB.activeCenterId = back;
      else { DB.products.forEach((p) => { p.centerId = p.centerId || seed; });
        const n = DB.centers.find((c) => c.demoNew) || (DB.centers.push({ id: "ct_new", name: "새봄 필라테스", demoNew: DB.center.id }), DB.centers[DB.centers.length - 1]); DB.activeCenterId = n.id; }
      if (location.hash === "#/c/home") render(); else location.hash = "#/c/home";
    },
    toggleNext(el) { const n = el.nextElementSibling; if (!n) return; n.hidden = !n.hidden; el.setAttribute("aria-expanded", String(!n.hidden)); },
    cpSettle() { cpSettleOpen = !cpSettleOpen; render(); },
    recurHoliOpen() { recurHoliOpen = !recurHoliOpen; render(); },
    mFamToggle() { mFamOpen = !mFamOpen; fltRefresh("m-mine"); },
    passChoose(key, pid) {
      bookPass[key] = pid; bookPassAt = location.hash;
      closeModal(true); render();
      const p = pass(pid);
      if (key.startsWith("c:") && arrUI && arrPass(cls(key.slice(2))).bad) { toast("고른 시간에는 이 멤버십을 쓸 수 없어요. 시간을 다시 골라 주세요."); return; }
      if (p) toast(`${p.name}${joP(p.name, "으로")} 바꿨어요. 예약하면 이 멤버십에서 차감돼요.`);
    },
    // v2.71 → v2.72: 기존 상품의 «들을 수 있는 수업» 연결/변경 — 레슨 메뉴의 주 경로(센터 홈 경고 카드에서 연다). 이미 연결된 상품은 수업 수정에서 바꾼다
    prodLinkAsk(pid) {
      const p = DB.products.find((x) => x.id === pid);
      if (!p) return;
      const copts = prodClassOpts(p);
      modal(`<h3>${esc(p.name)}${joP(p.name, "으로")} 들을 수 있는 수업</h3>
        <p class="muted small">체크한 수업에서만 이 멤버십을 쓸 수 있어요. 상품 설정은 건드리지 않아요. 실서비스에선 이 상품의 기간(개월) 줄 전부가 함께 연결돼요.</p>
        ${copts.length ? `<div class="np-classes" id="pl-classes">${copts.map((c) => `<label class="check"><input type="checkbox" value="${c.id}"${(c.eligibleProductIds || []).includes(p.id) ? " checked" : ""}> ${ttl(c.title)} <span class="muted small">· ${esc(tName(c.teacherId))} 선생님 · ${c.kind === "private" ? "개인 1:1" : "그룹"}</span></label>`).join("")}</div>`
          : `<div class="banner warn">${icb("alert")}<span>아직 만든 수업이 없어요. 수업 탭에서 수업을 먼저 만들어 주세요.</span></div>`}
        <div class="btn-row"><button class="btn ghost" onclick="App.closeModal()">닫기</button>
          ${copts.length ? `<button class="btn primary" onclick="App.prodLinkDo('${p.id}')">저장</button>` : ""}</div>`);
    },
    prodLinkDo(pid) {
      const p = DB.products.find((x) => x.id === pid);
      if (!p) return;
      const picked = [...document.querySelectorAll("#pl-classes input:checked")].map((el) => el.value);
      prodClassOpts(p).forEach((c) => {
        c.eligibleProductIds = c.eligibleProductIds || [];
        const has = c.eligibleProductIds.includes(pid);
        if (picked.includes(c.id) && !has) c.eligibleProductIds.push(pid);
        if (!picked.includes(c.id) && has) c.eligibleProductIds = c.eligibleProductIds.filter((x) => x !== pid);
      });
      closeModal(); render();
      toast(picked.length ? `${p.name}${joP(p.name, "은")} 이제 수업 ${picked.length}개에서 쓸 수 있어요.` : `${p.name}${joP(p.name, "은")} 연결된 수업이 없어요. 이 상품을 산 회원은 아직 예약할 수업이 없어요.`);
    },
    // 선생님의 수정·폐강 가드 — 본인 수업 + 권한 보유
    teachGuard(id, role) {
      if (role !== "t") return true;
      const c = cls(id);
      if (!c || c.teacherId !== DB.me.teacher) { toast("내 담당 수업만 관리할 수 있어요."); return false; }
      if (!tActiveById(DB.me.teacher, classCenter(c))) { toast(`${centerNameOf(classCenter(c))}에서 퇴사해 이 수업은 관리할 수 없어요.`); return false; }
      if (!classAuth(teacher(DB.me.teacher)).ok) { toast("수업 관리 권한이 없어요. 센터 지정이 필요해요."); return false; }
      return true;
    },
    // 수업 수정
    updateClass(id, role) {
      if (!App.teachGuard(id, role)) return;
      const c = cls(id);
      tick(); // 화면을 오래 열어 둔 뒤 저장해도 지난 회차·답 기한은 지금 시각으로 본다
      const title = clean(document.getElementById("ec-title").value).trim() || c.title;
      let cap = c.capacity;
      if (c.kind === "group") {
        cap = parseInt(document.getElementById("ec-cap").value, 10) || c.capacity;
        // v3.05: 답을 기다리며 잡아 둔 자리도 찬 자리다
        const top = DB.slots.filter((s) => s.classId === id && s.status === "scheduled").sort((a, b) => seatHeld(b.id) - seatHeld(a.id))[0];
        const maxSeat = top ? seatHeld(top.id) : 0, asking = top ? maxSeat - seatCount(top.id) : 0;
        if (cap < c.capacity && cap < maxSeat) { toast(`정원을 ${maxSeat}명 미만으로 줄일 수 없어요 (예약 ${maxSeat - asking}명${asking ? `, 답을 기다리는 대기 ${asking}명` : " 존재"}).`); return; }
      }
      const elig = document.querySelector("#ec-elig .on").dataset.v;
      const prodIds = [...document.querySelectorAll("#ec-prods .chip.on")].map((b) => b.dataset.v);
      const memIds = pkSelected("ec-mems");
      if (elig !== "pass" && !memIds.length) { toast("지정 회원을 1명 이상 선택해 주세요."); return; }
      if (elig !== "list" && !prodIds.length && cProducts().length) { toast("사용 가능한 멤버십을 1개 이상 선택해 주세요."); return; }
      // 재검증: 신규 추가만 범위 검사 (기존 지정 회원은 소급 없이 유지)
      if (role === "t" && elig !== "pass") {
        const bad = memIds.filter((mid) => !inTScope(DB.me.teacher, mid) && !(c.memberIds || []).includes(mid));
        if (bad.length) { toast(`내가 지정할 수 있는 범위 밖 회원이에요: ${bad.map(memberName).join(", ")}. 센터에 범위 확대를 요청해 주세요.`); return; }
      }
      const grew = cap > c.capacity;
      c.title = title; c.capacity = cap;
      c.eligibility = elig;
      c.eligibleProductIds = elig === "list" ? [] : prodIds;
      c.memberIds = elig === "pass" ? [] : memIds;
      delete pickers["ec-mems"]; // 저장된 지정 회원 기준으로 picker 재초기화
      const more = grew ? fillMsg(fillSeats(c), role) : ""; // 정원·예약 조건·지정 회원을 모두 저장한 뒤에
      render();
      if (more) toast(`정원을 ${cap}명으로 늘렸어요. ${more}`, 6000);
      else toast("수업 정보를 수정했어요. 기존 예약은 그대로 유지돼요.");
    },
    // 폐강 — 사유 필수, 예정 예약 자동취소·알림, 진행분 정산 유지
    askCloseClass(id, role) {
      if (!App.teachGuard(id, role)) return;
      const c = cls(id);
      const future = DB.slots.filter((s) => s.classId === id && s.status === "scheduled" && !isPast(s));
      const n = offPeople(future);
      modal(`<h3>수업 그만하기</h3><p><b>${ttl(c.title)}</b> 앞으로 수업 ${future.length}개를 모두 닫아요. 지난 수업 기록과 정산은 그대로 남아요.</p>
        ${offImpactHtml(n, future)}
        <div class="field mt12"><label for="cc-reason">그만하는 이유 (회원에게 전달 · 꼭 적어 주세요)</label>
        <textarea id="cc-reason" rows="2" placeholder="예: 선생님 사정으로 1월부터 운영이 어려워요" style="width:100%;border:1px solid var(--border-strong);border-radius:12px;padding:12px"></textarea></div>
        <div class="btn-row"><button class="btn ghost" onclick="App.closeModal()">돌아가기</button>
        <button class="btn danger-ghost" onclick="App.closeClass('${id}','${role || "c"}')">수업 그만하기</button></div>`);
    },
    closeClass(id, role) {
      if (!App.teachGuard(id, role)) return;
      const reason = clean((document.getElementById("cc-reason") || { value: "" }).value).trim();
      if (!reason) { toast("그만하는 이유를 적어 주세요. 회원에게 전달돼요."); return; }
      const c = cls(id);
      if (!c || c.status === "closed") { closeModal(); toast("이미 그만한 수업이에요."); return; } 
      c.status = "closed"; c.closedReason = reason; c.closedAt = stampOf();
      DB.recurs.filter((r) => r.classId === id && r.active).forEach((r) => { r.active = false; }); // v2.58: 반복 규칙도 함께 중단
      const futS = DB.slots.filter((s) => s.classId === id && s.status === "scheduled" && !isPast(s)), tids = clsTeachers(c, futS), told = new Set();
      const n = offPeople(futS), futB = futS.reduce((k, s) => k + seatCount(s.id), 0);
      // v2.58: 모달이 말한 대로 «예정(앞으로의)» 회차만 취소 — 지난 미보고 회차는 보고·정산 경로를 남긴다
      for (const s of DB.slots.filter((s) => s.classId === id && s.status === "scheduled" && !isPast(s))) {
        for (const b of releaseBks(DB.bookings.filter((b) => b.slotId === s.id), { status: "class_closed", noPromote: true, quiet: true })) {
          b.closeReason = reason; told.add(b.memberId);
          // 후차감 모델 — 예정 예약은 차감 전이라 복원할 횟수 없음. 위반취소·확정분(과거)은 건드리지 않음.
          // v2.65: 지금까지 «회원에게 알림이 갔어요»는 토스트 문구뿐이었다 — 실제 레코드로 승격한다.
          alertPush(b.memberId, "class_closed", `${ttl(c.title)} 수업이 끝났어요`,
            `<b>${dlabel(s.date)} ${t12(s.time)}</b> 수업은 열리지 않아요 · <b>남은 횟수는 그대로</b><br>이유: ${esc(reason)}`,
            { slotId: s.id, classId: c.id, needAck: true, group: `cc_${c.id}_${c.closedAt}` });
        }
        s.status = "canceled"; s.cancelReason = "수업 그만하기";
      }
      clsTell(tids, "cls_closed", `${ttl(c.title)} 수업을 그만하기로 했어요`, `앞으로 수업 ${futS.length}개 · 예약 ${futB}건이 취소됐어요 · 이유: ${esc(reason)}`, c, "#/t/settings/classes/closed");
      negoCloseClass(id, reason, told); // v2.30: 조율·제안 대기 건을 한 곳에서 함께 자동 거절 (예전엔 조율만 처리)
      closeModal();
      location.hash = role === "t" ? "#/t/settings/classes" : "#/c/classes/manage"; // v2.43: 센터는 수업 관리 세그로 복귀
      toast(`수업을 그만했어요.${n ? ` 예약한 ${n}명에게 알림을 보냈어요 · 횟수 그대로.` : ""} 지난 수업 기록과 정산은 그대로예요.`);
    },
    // v2.39: 이의 인정/기각은 횟수 복원·차감이 즉시 일어난다 — 어느 멤버십이 몇 회 움직이는지 적고 확인받는다.
    resolveDisputeAsk(rpId, accept) {
      const r = DB.reports.find((x) => x.id === rpId);
      if (!r || r.status !== "disputed") return;
      const b = r.bookingId ? DB.bookings.find((x) => x.id === r.bookingId) : null;
      const acc = accept === true || String(accept) === "true";
      const ps = passForReport(r, b);
      const pn = ps ? `${esc(ps.name)}` : "연결된 멤버십";
      const desc = r.slotId ? slotDesc(slot(r.slotId)) : (r.desc || "");
      const plus = ps ? ` 잔여 ${ps.remaining}회 → <b>${ps.remaining + 1}회</b>.` : "";
      const minus = ps ? ` 잔여 ${ps.remaining}회 → <b>${Math.max(0, ps.remaining - 1)}회</b>.` : "";
      let move;
      if (r.noshow) {
        move = acc
          ? `결석(노쇼)이 취소되고 <b>차감 0회</b>로 종결돼요. 이 수업은 정산에도 들어가지 않아요.`
          : `결석(노쇼)이 확정돼 ${pn}에서 <b>1회가 차감</b>돼요.${minus}`;
      } else if (acc) {
        move = r.deducted
          ? `${pn}에 <b>1회가 복원</b>돼요.${plus} 이 수업은 정산에서 빠져요.`
          : `아직 차감 전이라 <b>복원 0회</b>로 종결돼요. 이 수업은 정산에 들어가지 않아요.`;
      } else {
        move = r.deducted
          ? `이미 차감된 <b>1회가 그대로 유지</b>되고, 이 수업이 정산에 다시 들어가요.`
          : `수강 확인이 완료 처리돼 ${pn}에서 <b>1회가 차감</b>되고 정산에 포함돼요.${minus}`;
      }
      modal(`<h3>${esc(r.member)} 회원 이의를 ${acc ? "받아들일까요" : "받아들이지 않을까요"}?</h3>${faceWho("m", rpMid(r))}
        <p>${desc}<br>${move}</p>
        ${dispVoicesHtml(r, "c")}
        <div class="field mt12"><label for="dp-cnote">회원·선생님에게 보낼 한마디 (선택)</label><textarea id="dp-cnote" rows="2" placeholder="예: 출석 기록을 확인했어요" aria-label="회원·선생님에게 보낼 한마디"></textarea></div>
        <p class="muted small">결과와 이 한마디가 회원·선생님에게 함께 가고, 기록으로 남아요.</p>
        <div class="btn-row"><button class="btn ghost" onclick="App.closeModal()">돌아가기</button>
        <button class="btn primary" onclick="App.resolveDispute('${rpId}', ${acc})">${acc ? "받아들임" : `받아들이지 않음 <span class="b-sub">(1회 빠짐)</span>`}</button></div>`);
    },
    // 기각 = 확인 성립 → 같은 tx에서 차감+정산 라인
    resolveDispute(rpId, accept) {
      const r = DB.reports.find((x) => x.id === rpId);
      if (!r || r.status !== "disputed" || notMyCtr(r)) return;
      const cn = clean((document.getElementById("dp-cnote") || { value: "" }).value).trim().slice(0, 200);
      if (cn) r.centerNote = cn; // v2.77: 센터 한마디(선택) — 결과와 함께 회원·선생님 화면 이의 줄에 남는다
      const b = r.bookingId ? DB.bookings.find((x) => x.id === r.bookingId) : null;
      // 확정: 노쇼 이의만 센터 중재 — 인용=노쇼 취소(차감 없음), 기각=노쇼 확정·차감(정산 라인은 미생성)
      if (r.noshow) {
        if (accept) {
          if (b) { b.cancelBy = "center"; b.cancelReason = "noshow_waived"; }
          repTx(r, b, { report: { status: "resolved", label: "이의 받아들임 · 결석(노쇼) 취소" }, booking: b ? "canceled" : null },
            { expect: "disputed", event: "dispute_accept", actor: "center" });
          rpTell(r, "dispute_done", "이의가 받아들여졌어요", "결석(노쇼)이 취소됐어요 · 횟수 그대로", "회원 이의가 받아들여졌어요", "결석(노쇼)이 취소됐어요 · 정산에는 안 들어가요");
          closeModal(); render();
          toast("이의를 받아들였어요. 결석(노쇼)이 취소되고 차감 없이 종결돼요. 회원·선생님에게 알림이 가요.");
        } else {
          const res = finalizeNoshow(r, "reject");
          if (res.short) { App.shortAsk(r.id); return; }
          if (!res.ok) { toast("처리할 수 없어요. " + res.msg); return; }
          rpTell(r, "dispute_done", "이의가 받아들여지지 않았어요", "결석(노쇼)으로 끝나 1회 빠졌어요", "회원 이의가 받아들여지지 않았어요", `결석(노쇼)으로 끝났어요${rewardOn() ? " · 결석 보상이 정산에 들어가요" : " · 정산에는 안 들어가요"}`);
          closeModal(); render();
          toast("이의를 받아들이지 않았어요. 결석(노쇼)으로 처리해 1회 차감돼요. 회원에게 알림이 가요." + (rewardOn() ? " (센터 정책에 따라 보상 정산에 포함)" : ""));
        }
        return;
      }
      const l = r.lineId ? line(r.lineId) : null;
      if (accept) {
        // v2.30: 차감 전(확인 대기 중) 이의를 인정하면 복원할 횟수가 없다 — «차감 없이 종결»로 라벨·상태를 분리한다.
        const wasDeducted = !!r.deducted;
        let restored = false;
        if (wasDeducted) {
          const p = passForReport(r, b);
          if (p) restored = applyLedger(p, +1, "dispute_restore", r.slotId ? slotDesc(slot(r.slotId)) : r.desc || "", { bookingId: r.bookingId, slotId: r.slotId }).ok; // v2.58: 실제 복원됐을 때만 «복원» 라벨
        }
        if (l) l.status = "removed"; // v2.99: 횟수 안 깎고 끝낸 수업도 이의가 받아들여지면 정산에서 뺀다
        if (b) b.restoreKind = restored ? "count" : "none";
        repTx(r, b, { report: { status: "resolved", deducted: false, label: restored ? "이의 받아들임 · 횟수 복원" : wasDeducted ? "이의 받아들임 · 정산 제외 (연결된 멤버십 없음 · 복원 없음)" : "이의 받아들임 · 차감 없이 종결" }, booking: "restored" },
          { expect: "disputed", event: "dispute_accept", actor: "center" });
        rpTell(r, "dispute_done", "이의가 받아들여졌어요", restored ? "1회 돌려받았어요" : "횟수는 빠지지 않았어요", "회원 이의가 받아들여졌어요", "이 수업은 정산에서 빠져요");
        closeModal(); render();
        toast(restored
          ? "이의를 받아들였어요. 횟수가 복원되고 정산에서 제외됐어요." + (l && l.pushed ? " 이미 전송된 수업은 샐리에서 정정해 주세요." : "")
          : wasDeducted ? "이의를 받아들였어요. 정산에서 제외됐고, 연결된 멤버십이 없어 횟수 복원은 없어요."
          : "이의를 받아들였어요. 아직 차감 전이라 복원할 횟수 없이 종결돼요.");
      } else {
        r.disputeRejected = true; // v2.58: 같은 회차 재이의 차단
        if (r.deducted || l) {
          if (l && l.status === "held") l.status = "eligible";
          repTx(r, b, { report: { status: isAuto(r.method) ? "auto" : "confirmed", label: "받아들이지 않음 · 그대로" }, booking: "confirmed" },
            { expect: "disputed", event: "dispute_reject", actor: "center" });
          rpTell(r, "dispute_done", "이의가 받아들여지지 않았어요", r.deducted ? "이미 빠진 1회는 그대로예요" : "수업 기록은 그대로예요 · 횟수 그대로", "회원 이의가 받아들여지지 않았어요", "이 수업은 정산에 들어가요");
          closeModal(); render();
          toast("이의를 받아들이지 않았어요. 확정·차감이 유지되고 사유가 회원에게 안내돼요.");
        } else if (b) {
          const res = confirmTx(b, r, "center_override");
          if (!res.ok) { delete r.disputeRejected; if (res.short) App.shortAsk(r.id); else toast("처리할 수 없어요. " + res.msg); return; }
          r.label = "받아들이지 않음 (1회 빠짐)";
          rpTell(r, "dispute_done", "이의가 받아들여지지 않았어요", "수업한 것으로 끝나 1회 빠졌어요", "회원 이의가 받아들여지지 않았어요", "이 수업은 정산에 들어가요");
          closeModal(); render();
          toast("이의를 받아들이지 않았어요. 수강 확인이 완료 처리돼 1회 차감되고 정산에 포함돼요. 회원에게 알림이 가요.");
        } else {
          repTx(r, null, { report: { status: "confirmed", label: "받아들이지 않음 · 그대로" } }, { expect: "disputed", event: "dispute_reject", actor: "center" });
          rpTell(r, "dispute_done", "이의가 받아들여지지 않았어요", "수업 기록은 그대로예요", "회원 이의가 받아들여지지 않았어요", "수업 기록은 그대로예요");
          closeModal(); render();
          toast("이의를 받아들이지 않았어요.");
        }
      }
    },
    // v2.30: 수강 확인 자동확정 전이 — 그동안 auto 상태는 시드로만 존재했다(호출자 0건).
    // 실서비스는 스위퍼 크론. 회원 원탭/QR과의 경합은 confirmTx의 조건부 전이가 막는다(뒤에 온 쪽 무시).
    autoConfirmExpire(rpId) {
      const r = DB.reports.find((x) => x.id === rpId);
      if (!r || r.status !== "pending") { toast("이미 처리된 확인 요청이에요."); render(); return; }
      if (!(autoConfirmHoursOf(r) > 0)) { toast("보고할 때 정책으로는 자동 확인을 쓰지 않아요. 센터가 직접 처리해요."); return; }
      const b = r.bookingId ? DB.bookings.find((x) => x.id === r.bookingId) : null;
      if (!b || b.status !== "confirm_wait") { toast("확인 기다림 상태의 예약이 아니에요."); render(); return; }
      const res = confirmTx(b, r, "auto");
      if (!res.ok) { toast(res.short ? "남은 횟수가 없어 자동 확인을 못 했어요. 센터 홈의 해야 할 일에서 어떻게 끝낼지 정해 주세요." : "자동 확인으로 처리하지 못했어요. " + res.msg); return; }
      bySystem(() => rpTell(r, "auto_done", "수강 확인이 자동으로 끝났어요", `${autoConfirmHoursOf(r)}시간 동안 답이 없어 1회 빠졌어요 · 아니라면 이의를 낼 수 있어요`, "수강 확인이 자동으로 끝났어요", "정산에 들어가요"));
      render();
      toast(`자동 확인 시한(${autoConfirmHoursOf(r)}시간)이 지나 수강 확인이 자동으로 완료 처리되고 1회 차감됐어요. 목록에는 무응답 자동 확인으로 남아요.`);
    },
    // v2.39: 자동확정 취소 = 횟수 복원 + 정산 제외. 복원 회차 수를 적고 확인받는다.
    // v3.01: 자동 확인된 수업은 센터가 «확인했어요»를 누르면 할 일에서 끝난다. 차감·정산은 그대로, 누가 언제 봤는지만 남긴다.
    // [SERVER] POST /reports/:id/ack — 센터 권한 확인 후 ack_by·ack_at 기록(되돌리지 않음). 차감 취소는 기록 칸에서도 그대로 된다.
    _autoAck(l) {
      const at = stampOf(), by = `${DB.center.name} 센터`;
      l.forEach((r) => { r.autoAck = { at, by }; });
      audit("auto_ack", `자동 확인된 수업 ${l.length}건 확인`, { reportIds: l.map((r) => r.id) });
    },
    autoAck(id) { const r = DB.reports.find((x) => x.id === id); if (!r || r.status !== "auto" || r.autoAck || notMyCtr(r)) return; App._autoAck([r]); render(); toast("확인했어요. 기록에 남아요."); },
    autoAckAllAsk() { const l = cConfirmNeed().auto; if (!l.length) return;
      modal(`<h3>자동 확인된 수업 ${l.length}건을 모두 확인했나요?</h3><p>할 일에서 빠지고 기록에 남아요. 횟수와 정산은 그대로예요.</p><p class="muted">기록에서도 한 건씩 차감을 취소할 수 있어요.</p>
        <div class="btn-row"><button class="btn ghost" onclick="App.closeModal()">돌아가기</button><button class="btn primary" onclick="App.autoAckAll()">모두 확인했어요</button></div>`); },
    autoAckAll() { const l = cConfirmNeed().auto; closeModal(); if (l.length) App._autoAck(l); render(); toast(`${l.length}건을 확인했어요. 기록에 남아요.`); },
    overrideAutoAsk(rpId) {
      const r = DB.reports.find((x) => x.id === rpId);
      if (!r || r.status !== "auto") return;
      const b = r.bookingId ? DB.bookings.find((x) => x.id === r.bookingId) : null;
      const ps = passForReport(r, b);
      const l = r.lineId ? line(r.lineId) : null;
      const desc = r.slotId ? slotDesc(slot(r.slotId)) : (r.desc || "");
      modal(`<h3>${esc(r.member)} 이 수업 차감을 취소할까요?</h3>${faceWho("m", rpMid(r))}
        <p>${desc}<br>${r.deducted
          ? `${ps ? `${esc(ps.name)}` : "연결된 멤버십"}에 <b>1회가 복원</b>돼요.${ps ? ` 잔여 ${ps.remaining}회 → <b>${ps.remaining + 1}회</b>.` : ""} 이 수업은 정산에서 빠져요.`
          : `아직 차감 전이라 <b>복원 0회</b>로 종결되고, 이 수업은 정산에 들어가지 않아요.`}</p>
        ${l && l.pushed ? `<p class="muted small mt8">이 수업은 이미 샐리로 전송됐어요. 전송분은 샐리에서 직접 정정해 주세요.</p>` : ""}
        <div class="btn-row"><button class="btn ghost" onclick="App.closeModal()">돌아가기</button>
        <button class="btn primary" onclick="App.overrideAuto('${rpId}')">이 수업 차감 취소 <span class="b-sub">(회원 1회 돌려줌)</span></button></div>`);
    },
    overrideAuto(rpId) {
      const r = DB.reports.find((x) => x.id === rpId);
      if (!r || r.status !== "auto" || notMyCtr(r)) return;
      const b = r.bookingId ? DB.bookings.find((x) => x.id === r.bookingId) : null;
      const l = r.lineId ? line(r.lineId) : null;
      if (l) l.status = "removed";
      const wasDeducted = !!r.deducted;
      let restored = false;
      if (wasDeducted) {
        const p = passForReport(r, b);
        if (p) restored = applyLedger(p, +1, "auto_cancel_restore", r.slotId ? slotDesc(slot(r.slotId)) : r.desc || "", { bookingId: r.bookingId, slotId: r.slotId }).ok;
      }
      if (b) b.restoreKind = restored ? "count" : "none"; // v2.58: 실제 복원됐을 때만 «복원»
      repTx(r, b, { report: { status: "resolved", deducted: false, label: restored ? "차감 취소 · 1회 돌려줌" : "차감 취소 · 정산 제외" }, booking: "restored" },
        { expect: "auto", event: "auto_override", actor: "center" });
      rpTell(r, "auto_undo", "센터가 이 수업 차감을 취소했어요", restored ? "1회 돌려받았어요" : "횟수 그대로", "센터가 수업 차감을 취소했어요", "이 수업은 정산에서 빠져요");
      closeModal(); render();
      toast((restored ? "차감을 취소했어요. 횟수가 복원되고 정산에서 제외돼요." : "차감을 취소했어요. 정산에서 제외됐고, 연결된 멤버십이 없어 횟수 복원은 없어요.") + (l && l.pushed ? " 이미 전송된 수업은 샐리에서 정정해 주세요." : ""));
    },
    // 확정: 이의기간 무이의 → 자동 확정·차감. 시험판은 기간 경과를 데모 버튼으로 시뮬레이션.
    noshowExpire(rpId) {
      const r = DB.reports.find((x) => x.id === rpId);
      if (!r || r.status !== "noshow_wait") return;
      const res = finalizeNoshow(r, "auto");
      if (!res.ok) { toast(res.msg); return; }
      bySystem(() => rpTell(r, "noshow_done", "결석(노쇼)으로 끝났어요", "이의 기간이 지나 1회 빠졌어요", "결석(노쇼)으로 끝났어요", rewardOn() ? "결석 보상이 정산에 들어가요" : "정산에는 안 들어가요"));
      render();
      toast("이의 기간이 지나 결석(노쇼)으로 자동 처리되고 1회 차감됐어요. 확인 목록에는 무응답 자동 확인으로 표시돼요." + (rewardOn() ? " 센터 보상 정책에 따라 정산 미리보기에 반영돼요." : ""));
    },
    // 센터만 판정(대안 옵션) 전용 — 기본 정책(무이의 자동확정)에선 노출되지 않음
    resolveNoshow(rpId, deduct) {
      const r = DB.reports.find((x) => x.id === rpId);
      if (!r || r.status !== "noshow_wait" || notMyCtr(r)) return;
      const b = r.bookingId ? DB.bookings.find((x) => x.id === r.bookingId) : null;
      if (deduct) {
        const p = passForReport(r, b);
        if (!p) { toast(NO_PASS_MSG); return; }
        const led = applyLedger(p, -1, "noshow_forfeit_center", r.slotId ? slotDesc(slot(r.slotId)) : r.desc || "", { bookingId: r.bookingId, slotId: r.slotId });
        if (!led.ok) { if (led.short && b) App.shortAsk(r.id); else toast("잔여 0회라 차감할 수 없어요."); return; }
        repTx(r, b, { report: { status: "noshow_final", label: "결석(노쇼) 처리 · 차감", deducted: true } , booking: "noshow_final" },
          { expect: "noshow_wait", event: "noshow_center_final", actor: "center" });
        rpTell(r, "noshow_done", "결석(노쇼)으로 끝났어요", "1회 빠졌어요", "결석(노쇼)으로 끝났어요", rewardOn() ? "결석 보상이 정산에 들어가요" : "정산에는 안 들어가요");
        render();
        toast("결석(노쇼)으로 처리해 1회 차감됐어요. 수강 확인이 안 된 수업이라 정산에는 포함되지 않아요. 회원에게 알림이 가요.");
      } else {
        if (b) { b.cancelBy = "center"; b.cancelReason = "noshow_waived"; }
        repTx(r, b, { report: { status: "resolved", label: "결석(노쇼) 취소 · 차감 없음" }, booking: b ? "canceled" : null },
          { expect: "noshow_wait", event: "noshow_center_waive", actor: "center" });
        rpTell(r, "noshow_done", "결석(노쇼)이 취소됐어요", "횟수 그대로", "센터가 결석(노쇼)을 취소했어요", "횟수는 안 빠지고 정산에도 안 들어가요");
        render();
        toast("결석(노쇼)을 취소 처리했어요. 차감 없이 종결돼요.");
      }
    },
    // v2.9: push 전 미리보기 모달 — 회차별 unitPrice(구매 시점 스냅샷)를 전송 페이로드 그대로 노출 (05 NormalizedSession)
    sallyPush(tid) {
      const { ym, lines, held, rewards, already, adjs } = pushScope(tid);
      if (!lines.length && !rewards.length && !adjs.length) { toast("보낼 확정 수업이 없어요." + (held ? ` (이의 확인 중 ${held}건 제외)` : "")); return; }
      const groups = unitGroups(lines);
      const total = lines.reduce((a, l) => a + l.unitPrice, 0) + rewards.reduce((a, r) => a + noshowUnit(r), 0)
        + adjs.reduce((a, l) => a + l.amount, 0);
      const [py, pm] = ym.split("-").map(Number);
      modal(`<h3>급여 계산으로 보내기 미리보기</h3>${faceWho("t", tid)}
        <p class="ps-ym"><b>${py}년 ${pm}월</b> 정산분${ym === DB.TODAY.slice(0, 7) ? "" : " (지난 달)"} · 받는 곳: 급여 계산 프로그램 샐리${autoWarnTag(tid, ym)}</p>
        ${midMonthHtml(ym, lines.length)}
        ${already.length ? `<div class="banner warn">${icb("alert")}<span>이 달은 이미 <b>${already.length}회</b>를 보냈어요 (${pushLabel(tid, already[already.length - 1].pushId, ym)}). 지금 보내는 건 <b>그 뒤에 확정된 ${lines.length}회</b>뿐이고, 이미 보낸 수업은 다시 가지 않아요.</span></div>` : ""}
        <p>수업마다 <b>구매 시점의 회당 단가</b>가 그대로 넘어가요. 배분율·공제는 샐리가 계산해요.<br>같은 수업은 두 번 보내도 한 번만 반영돼요. 보낸 뒤 정정이 필요하면 샐리에서 처리해요.</p>
        <div class="pd-list">
          ${groups.map(([u, ls]) => `<div class="pd-group"><div class="pd-ghead">회당 <b>${won(u)}</b> × ${ls.length}회</div>${ls.map(lineRowHtml).join("")}</div>`).join("")}
          ${adjs.length ? `<div class="pd-group"><div class="pd-ghead">정산 조정 ${adjs.length}건 · ${adjSign(adjs.reduce((a, l) => a + l.amount, 0))}</div>${adjs.map((l) => `<div class="pd-row"><span class="grow"><b>${esc(l.member || "—")}</b> <span class="muted small">${esc(l.desc || "")}</span><div class="muted small">${esc(ADJ_REASON[l.reason] || l.reason)}${l.origYm ? ` · 원래 ${Number(l.origYm.slice(5))}월분` : ""}</div></span><span class="pd-price ${l.amount < 0 ? "adj-minus" : "adj-plus"}">${adjSign(l.amount)}</span></div>`).join("")}</div>` : ""}
          ${rewards.length ? `<div class="pd-group"><div class="pd-ghead">결석(노쇼) 보상 ${rewards.length}건</div>${rewards.map((r) => `<div class="pd-row"><span class="grow"><b>${esc(r.member)}</b> <span class="muted small">${r.desc || (r.slotId && slot(r.slotId) ? slotDesc(slot(r.slotId)) : "")}</span><div class="muted small">결석(노쇼) 처리 · ${DB.policy.noshowRewardPrice === "custom" ? customPriceLabel() : "정상 단가"}</div></span><span class="pd-price">${won(noshowUnit(r))}</span></div>`).join("")}</div>` : ""}
        </div>
        <div class="row" style="justify-content:space-between;padding:4px 2px"><span class="muted">합계 ${lines.length}회${adjs.length ? ` + 조정 ${adjs.length}건` : ""}${rewards.length ? ` + 보상 ${rewards.length}건` : ""}${held ? ` · 이의 확인 중 ${held}건 제외` : ""}</span><b class="big">${won(total)}</b></div>
        <div class="btn-row"><button class="btn ghost" onclick="App.closeModal()">닫기</button>
          <button class="btn primary" onclick="App.sallyPushDo('${tid}')">이대로 보내기</button></div>`);
    },
    // 멱등 push — eligible & 미전송만, held 제외. auto 모드면 노쇼 보상(rewardCodes)도 함께 전송
    // [SERVER] 🔴샐리 전송. 지금은 로컬 플래그만 — 서버가 배치 생성(UUID) → POST /api/integrations/lessons/sessions → 응답 기록. 멱등키 externalId = booking_id.
    // v2.71: 선생님 1명분 전송의 실제 처리 — 개별 버튼·«전체 한 번에»가 같은 함수를 탄다(두 경로 결과가 갈리지 않게).
    _pushOne(tid) {
      const { ym, lines, held, rewards, adjs } = pushScope(tid);
      if (!lines.length && !rewards.length && !adjs.length) return null;
      const pid = "sly_" + tid + "_" + ym.replace("-", "") + "_" + seq++;
      lines.forEach((l) => { l.pushed = true; l.pushId = pid; });
      adjs.forEach((l) => { l.pushed = true; l.pushId = pid; });
      // 전송 시점 금액 스냅샷 — 현재 정책 단가(noshowUnit: 고정 금액 또는 수업료 %·원 단위 반올림)로 확정
      rewards.forEach((r) => { r.rewardPushed = true; r.rewardPushId = pid; r.rewardAmount = noshowUnit(r); });
      const parts = [];
      if (lines.length) parts.push(`${lines.length}회`);
      if (adjs.length) parts.push(`정산 조정 ${adjs.length}건 · ${adjSign(adjs.reduce((a, l) => a + l.amount, 0))}`);
      if (rewards.length) parts.push(`결석(노쇼) 보상 ${rewards.length}건 · ${won(rewards.reduce((a, r) => a + r.rewardAmount, 0))}`);
      return { ym, held, parts, n: lines.length, extra: adjs.length + rewards.length };
    },
    sallyPushDo(tid) {
      closeModal(true);
      if (!sallyLinked()) { toast(sallyRequested() ? "연결 요청을 보낸 상태예요. 운영팀이 연결하면 보낼 수 있어요." : "샐리가 아직 연결되지 않았어요. 정산 화면 위 안내에서 연결 요청을 먼저 보내 주세요."); return; }
      const r = App._pushOne(tid);
      if (!r) { toast("보낼 확정 수업이 없어요." + (pushScope(tid).held ? ` (이의 확인 중 ${pushScope(tid).held}건 제외)` : "")); return; }
      render();
      const t = teacher(tid);
      toast(`${Number(r.ym.slice(5))}월 · ${t.name} 선생님 ${r.parts.join(" + ")}${joP(r.parts.join(" + "), "을")} 급여 계산(샐리)으로 보냈어요${r.held ? ` · 이의 확인 중 ${r.held}건 제외` : ""}. 같은 수업은 다시 보내도 중복 반영되지 않아요.`);
    },
    // v2.71: 합계 카드 «전체 한 번에 보내기» — 미리보기는 선생님별로 접어 둔다.
    sallyPushAllAsk() {
      if (!sallyLinked()) { App.sallyLinkAsk(); return; }
      const ym = (csUI.sel || DB.TODAY).slice(0, 7);
      const [py, pm] = ym.split("-").map(Number);
      const tOk = (tid) => csUI.teacher === "all" || tid === csUI.teacher;
      const scopes = DB.teachers.filter((t) => tOk(t.id)).map((t) => ({ t, sc: pushScope(t.id) }))
        .filter((x) => x.sc.lines.length || x.sc.rewards.length || x.sc.adjs.length);
      if (!scopes.length) { toast("보낼 확정 수업이 없어요."); return; }
      const amt = (sc) => sc.lines.reduce((a, l) => a + l.unitPrice, 0) + sc.rewards.reduce((a, r) => a + noshowUnit(r), 0) + sc.adjs.reduce((a, l) => a + l.amount, 0);
      const total = scopes.reduce((a, x) => a + amt(x.sc), 0);
      const nAll = scopes.reduce((a, x) => a + x.sc.lines.length, 0);
      const heldAll = scopes.reduce((a, x) => a + x.sc.held, 0);
      modal(`<h3>전체 한 번에 급여 계산으로 보내기</h3>
        <p class="ps-ym"><b>${py}년 ${pm}월</b> 정산분 · 선생님 ${scopes.length}명 · 받는 곳: 급여 계산 프로그램 샐리</p>
        ${midMonthHtml(ym, nAll)}
        <p>선생님마다 따로 보내던 것을 한 번에 보내요. 내용은 아래에서 선생님별로 펼쳐 확인할 수 있어요.<br>같은 수업은 두 번 보내도 한 번만 반영돼요.</p>
        <div class="pd-list">${scopes.map((x) => `<details class="pd"><summary>${esc(x.t.name)} 선생님${autoWarnTag(x.t.id, ym)} · ${x.sc.lines.length}회${x.sc.adjs.length ? ` + 조정 ${x.sc.adjs.length}건` : ""}${x.sc.rewards.length ? ` + 보상 ${x.sc.rewards.length}건` : ""} · <b>${won(amt(x.sc))}</b>${x.sc.already.length ? ` <span class="muted small">(이미 보낸 ${x.sc.already.length}회 제외)</span>` : ""}</summary>
          ${unitGroups(x.sc.lines).map(([u, ls]) => `<div class="pd-group"><div class="pd-ghead">회당 <b>${won(u)}</b> × ${ls.length}회</div>${ls.map(lineRowHtml).join("")}</div>`).join("")}
          ${x.sc.adjs.length ? `<div class="pd-group"><div class="pd-ghead">정산 조정 ${x.sc.adjs.length}건</div>${x.sc.adjs.map((l) => `<div class="pd-row"><span class="grow"><b>${esc(l.member || "—")}</b> <span class="muted small">${esc(l.desc || "")}</span></span><span class="pd-price ${l.amount < 0 ? "adj-minus" : "adj-plus"}">${adjSign(l.amount)}</span></div>`).join("")}</div>` : ""}
          ${x.sc.rewards.length ? `<div class="pd-group"><div class="pd-ghead">결석(노쇼) 보상 ${x.sc.rewards.length}건</div>${x.sc.rewards.map((r) => `<div class="pd-row"><span class="grow"><b>${esc(r.member)}</b></span><span class="pd-price">${won(noshowUnit(r))}</span></div>`).join("")}</div>` : ""}
        </details>`).join("")}</div>
        <div class="row" style="justify-content:space-between;padding:4px 2px"><span class="muted">합계 ${nAll}회${heldAll ? ` · 이의 확인 중 ${heldAll}건 제외` : ""}</span><b class="big">${won(total)}</b></div>
        <div class="btn-row"><button class="btn ghost" onclick="App.closeModal()">닫기</button>
          <button class="btn primary" onclick="App.sallyPushAllDo()">전체 이대로 보내기</button></div>`);
    },
    sallyPushAllDo() {
      closeModal(true);
      if (!sallyLinked()) { toast("샐리가 아직 연결되지 않았어요."); return; }
      const tOk = (tid) => csUI.teacher === "all" || tid === csUI.teacher;
      const done = DB.teachers.filter((t) => tOk(t.id)).map((t) => App._pushOne(t.id)).filter(Boolean);
      render();
      if (!done.length) { toast("보낼 확정 수업이 없어요."); return; }
      const n = done.reduce((a, r) => a + r.n, 0), extra = done.reduce((a, r) => a + r.extra, 0), held = done.reduce((a, r) => a + r.held, 0);
      toast(`${Number(done[0].ym.slice(5))}월 · 선생님 ${done.length}명 · ${n}회${extra ? ` + ${extra}건을` : "를"} 급여 계산(샐리)으로 한 번에 보냈어요${held ? ` · 이의 확인 중 ${held}건 제외` : ""}.`);
    },
    // v2.71 → v2.72: 안내 칸 접기/숨기기 · «연결 요청 보내기». 연결 자체는 니짐 운영팀이 뒤에서 한다 — 센터가 코드를 입력하는 창은 없앴다.
    // [SERVER] 연결 요청 = 운영팀 큐에 «센터 id·요청자·시각» 1건. 실제 연결(니짐 센터 계정 ↔ 샐리 센터 계정 매핑)은 운영 도구에서 하고, 센터 화면은 상태만 읽는다.
    sallyIntro(v) { (DB.uiPrefs = DB.uiPrefs || {}).sallyIntro = v; render(); },
    // v2.72 체험용: 회원 계정 바꾸기(공유 멤버십 동반자 흐름 확인용). 실서비스는 로그인 세션이 정한다 — 이 함수는 옮기지 않는다.
    asMember(mid) {
      if (!DB.members.find((m) => m.id === mid)) return;
      DB.me.member = mid;
      location.hash = "#/m/home"; render();
      toast(`${memberName(mid)}님의 앱 화면이에요.`);
    },
    // v2.72: 구독·약정구독 «갱신 결제 성공» 신호 = 새 구매와 동일 처리 → 새 수업권 1장(settleBase 포함). 이전 수업권은 원래 만료일까지만, 이월 없음.
    // [SERVER] 갱신 신호 수신 지점(같은 코드 경로). 멱등키 = renewalRoot + 회차(또는 PG 결제 고유번호). 신호 누락 대비 재시도 큐(주문 테이블 폴링 1분) — 개발자 질문 Q7.
    //   약정구독 중도해지 위약금은 실서비스가 처리, 레슨은 «남은 회차 반납»(환불 경로)만.
    subRenew(pid) {
      const p = pass(pid);
      if (!p || !isSubBilling(p)) { toast("구독 멤버십이 아니에요."); return; }
      const root = p.renewalRoot || p.id;
      const cycleNo = (p.cycleNo || 1) + 1;
      const key = `${root}:${cycleNo}`;
      if (DB.passes.some((x) => x.renewalKey === key)) { toast("이미 반영된 갱신 신호예요. 같은 신호는 한 번만 처리돼요(멱등)."); return; }
      const prod = DB.products.find((x) => x.id === p.productId) || {};
      const days = prod.validityDays || 30;
      const np = { id: nid("ps"), memberId: p.memberId, centerId: passCenter(p), productId: p.productId, name: p.name, kind: p.kind, total: p.total,
        unitPrice: p.unitPrice, purchasePrice: p.purchasePrice, listPrice: p.listPrice, expiresAt: addDays(DB.TODAY, days), remaining: 0,
        billing: p.billing, cycleNo, renewalOf: p.id, renewalRoot: root, renewalKey: key };
      if (p.shared) { np.shared = true; np.companions = (p.companions || []).slice(); }
      np.settleBase = calcSettleBase(np).base; // 새 구매와 같은 계산식 — 갱신 시점 1회 스냅샷
      DB.passes.push(np);
      applyLedger(np, p.total, "purchase", `${esc(p.name)} · 구독 갱신 ${cycleNo}번째 결제 · ${won(p.purchasePrice)}`);
      passEvent(np, { type: "created" }); 
      audit("sub_renewed", `구독 갱신 ${cycleNo}번째 결제. ${esc(memberName(p.memberId))} · ${esc(p.name)}`, { from: p.id, to: np.id, key });
      render();
      toast(`갱신 결제 신호를 받아 새 멤버십(${cycleNo}번째 결제)을 만들었어요. 이전 멤버십은 ${p.expiresAt ? dTie(p.expiresAt) : "만료일"}까지 그대로, 남은 횟수는 넘어가지 않아요.`);
    },
    sallyLinkAsk() {
      modal(`<h3>샐리 연결 요청 보내기</h3>
        <p><b>샐리</b>는 선생님 급여를 계산해 주는 프로그램이에요. 연결되면 이 센터의 확정 수업을 샐리로 보낼 수 있고, 샐리가 배분율·공제까지 계산해 급여명세를 만들어요.</p>
        <p class="mt8"><b>센터에서 할 일은 요청 한 번뿐이에요.</b> 요청을 보내면 니짐 운영팀이 이 센터의 니짐내짐 계정과 샐리 계정을 뒤에서 연결해 드려요(보통 1~2 영업일). 연결되면 이 화면이 샐리 연결됨으로 바뀌어요.</p>
        <div class="hint">샐리에 센터 계정이 아직 없어도 괜찮아요. 운영팀이 개설까지 함께 처리해요. 센터가 바뀌거나 연결을 끊고 싶을 때도 같은 방법으로 요청하면 돼요.</div>
        <div class="btn-row"><button class="btn ghost" onclick="App.closeModal()">닫기</button>
          <button class="btn primary" onclick="App.sallyLinkDo()">연결 요청 보내기</button></div>`);
    },
    sallyLinkDo() {
      DB.integrations = DB.integrations || {}; DB.integrations.sally = DB.integrations.sally || {};
      DB.integrations.sally[DB.center.id] = { linked: false, requested: true, requestedAt: DB.TODAY };
      closeModal(); render();
      toast("연결 요청을 보냈어요. 운영팀이 연결하면 샐리 연결됨으로 바뀌고, 그때부터 확정 수업을 보낼 수 있어요.");
    },
    // 체험용: 운영팀이 연결을 끝낸 상태로 바꾼다(실서비스엔 이 버튼이 없다 — 운영 도구가 한다).
    sallyLinkSim() {
      DB.integrations = DB.integrations || {}; DB.integrations.sally = DB.integrations.sally || {};
      DB.integrations.sally[DB.center.id] = { linked: true, linkedAt: DB.TODAY, account: "" };
      render();
      toast("운영팀이 샐리를 연결했어요. 이제 확정 수업을 급여 계산으로 보낼 수 있어요.");
    },
    // ══ v2.65 «회수(전송 취소)» ══
    // 🔴샐리에서 이미 «승인»했다면 회수하지 말고, 샐리에서 먼저 승인 철회(withdrawSettlement)한 뒤 회수해야 한다.
    //   샐리에 실제로 withdrawSettlement가 있으므로 이 안내는 실행 가능한 지시다.
    sallyWithdrawAsk(tid, pid, viewYm) {
      // v2.99: 회수는 «보고 있는 달»만 — 한 번에 보낸 묶음에 지난달 수업이 섞여 있어도 카드에 적힌 그 달 것만 푼다
      const ym = viewYm || (csUI.sel || DB.TODAY).slice(0, 7);
      const bt = pushBatches(tid, ym).find((b) => b.pushId === pid);
      if (!bt) { toast("전송 내역을 찾을 수 없어요."); return; }
      const [py, pm] = ym.split("-").map(Number);
      modal(`<h3>${pushLabel(tid, pid, ym)}${joP(pushLabel(tid, pid, ym), "을")} 회수할까요?</h3>
        ${faceWho("t", tid, `<b>${py}년 ${pm}월</b> · ${esc(tName(tid))} 선생님 · ${bt.lines.length + bt.rewards.length}건 · ${won(bt.amount)}`)}
        <p>회수는 급여 계산(샐리)으로 보낸 걸 되돌리는 거예요. <b>${pm}월 것만</b> 회수해요. 다른 달은 그대로예요. 회수하면 이 수업들이 다시 안 보낸 상태로 돌아와 금액·담당을 고칠 수 있어요.</p>
        <div class="banner warn">${icb("alert")}<span><b>샐리에서 이미 승인했다면 회수하지 마세요.</b><br>샐리에서 먼저 승인을 철회한 뒤 회수해 주세요.</span></div>
        <div class="field"><label for="wd-reason">회수 사유 (필수)</label><input type="text" id="wd-reason" placeholder="예: 대강 입력이 빠져서 다시 계산해 보낼게요"></div>
        <div class="btn-row"><button class="btn ghost" onclick="App.closeModal()">취소</button>
        <button class="btn primary" onclick="App.sallyWithdraw('${tid}','${pid}','${ym}')">샐리 확인했어요 · 회수</button></div>`);
    },
    // [SERVER] 🔴전송 회수. 지금은 한쪽(니짐)만 되돌린다 — 서버가 샐리 DELETE /sessions/:externalId 까지 하고, approved 면 409 로 거부해야 한다(docs/08_server.md 7장).
    sallyWithdraw(tid, pid, viewYm) {
      const reason = gv("wd-reason").trim();
      if (!reason) { toast("회수 사유를 입력해 주세요."); return; }
      const ym = viewYm || (csUI.sel || DB.TODAY).slice(0, 7);
      const bt = pushBatches(tid, ym).find((b) => b.pushId === pid);
      if (!bt) { closeModal(); toast("전송 내역을 찾을 수 없어요."); return; }
      const label = pushLabel(tid, pid, ym);
      bt.lines.forEach((l) => { l.pushed = false; l.pushId = null; });
      bt.rewards.forEach((r) => { r.rewardPushed = false; r.rewardPushId = null; });
      audit("sally_withdraw", `${esc(tName(tid))} 선생님 ${pid} 전송을 회수함. ${bt.lines.length + bt.rewards.length}건 · ${won(bt.amount)}`,
        { teacherId: tid, pushId: pid, ym, reason, lines: bt.lines.length, rewards: bt.rewards.length, amount: bt.amount });
      closeModal(); render();
      toast(`${label}${joP(label, "을")} 회수했어요. ${bt.lines.length + bt.rewards.length}건이 안 보낸 상태로 돌아갔어요. 샐리에서도 승인 철회했는지 확인해 주세요.`);
    },
    // v2.19: 정산 화면 «엑셀로 내려받기» — 화면 집계 그대로 .xlsx 저장, 마지막 행=합계
    exportSettlement() {
      const { rows, total, ym, teacherName } = settlementExportRows();
      const month = ym;
      const blob = new Blob([xlsxBytes(rows, [16, 30, 12, 12, 26, 30, 14, 14])], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `니짐내짐_정산_${month}${teacherName ? `_${teacherName}` : ""}.xlsx`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      const [my, mm] = month.split("-");
      toast(`엑셀 파일을 내려받았어요. ${my}년 ${Number(mm)}월${teacherName ? ` · ${teacherName} 선생님` : ""} 합계 ${won(total)}. 지금 화면의 정산 내역이 그대로 담겨 있어요.`);
    },
    toggle(key) {
      const P = DB.policy;
      // v2.53: 확인수단(앱·QR)은 최소 1개 유지 — 마지막 남은 수단을 끄려 하면 거부하고 상태 유지
      if ((key === "methodApp" && P.methodApp && !P.methodQr) || (key === "methodQr" && P.methodQr && !P.methodApp)) {
        toast("확인수단은 최소 1개는 켜져 있어야 해요. 다른 수단을 먼저 켠 뒤 꺼 주세요."); return;
      }
      if (key === "cancelCond") P.cancelMode = P.cancelMode === "conditional" ? "none" : "conditional";
      else if (key === "waitlistAuto") P.waitlistPromote = P.waitlistPromote === "auto" ? "manual" : "auto";
      else P[key] = !P[key];
      // 스위치 썸이 먼저 움직이고(즉시 피드백) 재렌더는 그 뒤에 — 상태·문구는 동일
      const sw = typeof event !== "undefined" && event && event.target ? event.target.closest(".sw") : null;
      if (sw && !REDUCE.matches) {
        sw.classList.toggle("on");
        setTimeout(() => { render(); toast("저장됐어요. 기존 예약·멤버십에는 적용되지 않아요."); }, 200);
      } else {
        render();
        toast("저장됐어요. 기존 예약·멤버십에는 적용되지 않아요.");
      }
    },
    setCancelHours(v) { DB.policy.cancelHours = parseInt(v, 10); toast("취소 기한이 변경됐어요. 신규 예약부터 적용되고, 기존 예약은 예약 당시 조건이 유지돼요."); },
    setAutoConfirm(v) { DB.policy.autoConfirmHours = parseInt(v, 10); render(); toast("자동 확인 설정이 변경됐어요."); },
    setDispute(v) { DB.policy.disputeDays = parseInt(v, 10); toast("이의 기간이 변경됐어요."); },
    // v2.59: 멤버십 유효 기준 — 예약 가드·차감 대상 선택·회원 안내가 전부 이 값을 본다
    setPassBasis(v) {
      DB.policy.passValidBasis = v === "booking_date" ? "booking_date" : "class_date";
      render();
      toast(v === "booking_date"
        ? "멤버십 유효 기준을 예약일 기준으로 바꿨어요. 예약 시점에 유효하면 만료 뒤 수업도 예약할 수 있어요."
        : "멤버십 유효 기준을 수업일 기준으로 바꿨어요. 멤버십 만료 뒤 날짜의 수업은 예약할 수 없어요.");
    },
    setQuickScope(v) { DB.policy.quickScope = v; toast("회원 지정 표시 범위가 변경됐어요."); },
    setNoshowActor(v) { DB.policy.noshowActor = v; render(); toast(v === "center_only" ? "센터만 판정으로 변경했어요. 결석(노쇼) 처리·취소를 센터가 직접 결정해요." : "선생님 보고 후 이의가 없으면 자동 확인되는 방식이에요 (기본값)."); },
    // 노쇼 보상 센터별 설정 — 변경 즉시 정산 미리보기 재계산
    setNoshowReward(v) { DB.policy.noshowReward = v; render(); toast(v === "support" ? "결석(노쇼) 보상을 지원해요. 정산·샐리 전송 미리보기에 반영됐어요." : "결석(노쇼) 보상 없음(기본)으로 설정했어요."); },
    setNoshowRewardPrice(v) { DB.policy.noshowRewardPrice = v; render(); toast(v === "custom" ? "별도 단가로 보상해요. 아래에서 금액을 지정해 주세요." : "정상 단가(멤버십 회당 단가)로 보상해요."); },
    setNoshowRewardCustom(v) { DB.policy.noshowRewardCustom = Math.max(0, parseInt(v, 10) || 0); render(); toast(`별도 단가 ${won(DB.policy.noshowRewardCustom)}${joP(won(DB.policy.noshowRewardCustom), "으로")} 저장했어요.`); },
    setNoshowRewardCustomMode(v) { DB.policy.noshowRewardCustomMode = v; render(); toast(v === "percent" ? `수업료의 %로 보상해요. 회당 단가(정상 단가)를 기준으로 원 단위에서 반올림해요.` : `고정 금액(원)으로 보상해요.`); },
    setNoshowRewardPercent(v) { DB.policy.noshowRewardPercent = Math.min(100, Math.max(0, parseInt(v, 10) || 0)); render(); toast(`수업료의 ${DB.policy.noshowRewardPercent}%로 저장했어요. 정산 미리보기에 반영됐어요.`); },
    // oninput 실시간 예시 — 저장 전에도 미리보기 갱신 (포커스 유지 위해 부분 갱신)
    previewNoshowPct(v) { const el = document.getElementById("nsPctPreview"); if (el) el.innerHTML = pctPreviewText(v); },
    setNoshowRewardPush(v) { DB.policy.noshowRewardPush = v; render(); toast(v === "auto" ? "결석(노쇼) 보상을 샐리로 자동 전송해요." : "샐리에서 수동 체크로 지급해요. 자동 전송에 포함되지 않아요."); },
    // ── v2.65 정산 기준·조정 설정 ──
    // ⚠️설정을 바꿔도 «이미 판 멤버십»의 settleBase 스냅샷은 흔들리지 않는다 — 앞으로 판 권부터 새 기준이다.
    setVatMode(v) { DB.policy.vatMode = v; render(); toast(v === "excluded" ? "부가세 제외 계산으로 바꿨어요. 앞으로 판매하는 멤버십부터 결제수단이 정산 기준 단가에 반영돼요. 이미 판 멤버십은 판매 당시 기준 그대로예요." : "부가세 포함 계산으로 바꿨어요. 앞으로 판매하는 멤버십부터 결제수단이 정산 기준 단가에 영향을 주지 않아요. 이미 판 멤버십은 판매 당시 기준 그대로예요."); },
    setAdjustPolicy(v) { DB.policy.adjustPolicy = v; render(); toast(v === "adjust" ? "확정분 차액을 다음 정산에 조정 라인으로 반영해요." : "확정분 차액을 반영하지 않아요. 감사 로그에는 그대로 남아요."); },
    setSmallAdjMode(v) { DB.policy.smallAdjMode = v; render(); toast(v === "asymmetric" ? "비대칭 생략으로 바꿨어요. 깎는 건 임계값 미만이면 생략하고, 주는 건 금액과 상관없이 항상 반영해요." : v === "symmetric" ? "대칭 생략으로 바꿨어요. 임계값 미만이면 깎는 것도 주는 것도 생략해요." : "생략 없이 1원이라도 조정 라인을 만들어요."); },
    setSmallAdjThreshold(v) { DB.policy.smallAdjThreshold = Math.max(0, parseInt(v, 10) || 0); render(); toast(`소액 생략 임계값을 ${won(DB.policy.smallAdjThreshold)}${joP(won(DB.policy.smallAdjThreshold), "으로")} 바꿨어요. 멤버십 1건 합계 기준이에요.`); },
    // v2.7: 정책 화면 요약+편집·검색 (검색은 리스트 서브트리만 갱신 — 입력 포커스 유지)
    polOpen(k) { const U = polState(); U.open[k] = !U.open[k]; render(); },
    polQuery(k, v) {
      const U = polState(); U.q[k] = v;
      const el = document.getElementById("pol-" + k + "-list");
      if (el) el.innerHTML = polRows[k]();
    },
    // 수업 개설 권한 토글
    authMember(mid) {
      const A = DB.policy.classAuth;
      A.memberIds = (A.memberIds || []).includes(mid) ? A.memberIds.filter((x) => x !== mid) : [...(A.memberIds || []), mid];
      render(); toast("수업 개설 권한이 변경됐어요. 이미 개설된 수업은 그대로 운영돼요.");
    },
    // v2.3: 선생님별 지정 가능 회원 범위 — 모드 전환 시 기존 선택은 보존(다시 켜면 복원)
    scopeMode(tid, mode) {
      const T = DB.policy.teacherScope || (DB.policy.teacherScope = {});
      T[tid] = { ...(T[tid] || { productIds: [], memberIds: [] }), mode };
      render(); toast(mode === "all" ? "전체 회원 범위로 설정했어요 (기본값)." : "범위 지정으로 바꿨어요. 멤버십 단위 또는 하위 개별 회원을 선택해 주세요.");
    },
    scopeProduct(tid, pid) {
      const S = (DB.policy.teacherScope || {})[tid];
      if (!S) return;
      S.productIds = (S.productIds || []).includes(pid) ? S.productIds.filter((x) => x !== pid) : [...(S.productIds || []), pid];
      render(); toast("지정 가능 회원 범위가 변경됐어요. 이미 만들어진 수업의 지정 회원은 바뀌지 않아요.");
    },
    // 주간 일정 요일 탭 선택
    schedDay(d) { tSchedDay = d; render(); },
    // v2.29: 선생님 «일정» 주 이동·월 시트 — 회원 캘린더와 같은 조작 문법
    tsWeek(delta) { tSchedDay = addDays(tSchedDay || DB.TODAY, delta * 7); render(); },
    tsGoto(d) { tSchedDay = d; closeModal(); render(); },
    tsMonthSheet() { monthSheet((tSchedDay || DB.TODAY).slice(0, 7), "tsGoto"); },
    // v2.25: 예약 탭 [캘린더 | 내 예약] 전환
    mbTab(k) { history.replaceState(null, "", k === "mine" ? "#/m/book/mine" : "#/m/book"); render(); },
    // v2.44: «수업 예약하기»(예약 탭 상단 요약 아래) — 같은 화면의 캘린더로 스크롤
    // v2.43: 센터 «수업» 탭 세그 — mbTab과 같은 해시 파생 문법
    cTab(k) { history.replaceState(null, "", k === "manage" ? "#/c/classes/manage" : "#/c/classes"); render(); },
    // v2.11: 회원 예약 캘린더 — 날짜 선택·주 이동·월 이동
    mbDay(d) { mBookSel = d; render(); },
    mbToArr() { const el = document.getElementById("mb-arr"); if (el) el.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" }); },
    mbWeek(delta) { // v2.71: 주 이동 후 선택일 = 그 주의 «수업 있는 첫날»(없으면 월요일, 이번 주면 오늘) — 일요일이 잡혀 제목이 다음 달로 바뀌던 문제
      const wk = addDays(mbWeekStart(mBookSel || DB.TODAY), delta * 7);
      const days = Array.from({ length: 7 }, (_, i) => addDays(wk, i));
      const avail = days.find((d) => d >= DB.TODAY && DB.slots.some((s) => s.date === d && mbBookable(s)));
      mBookSel = avail || (days.includes(DB.TODAY) ? DB.TODAY : wk); render(); },
    mbGoto(d) { mBookSel = d; closeModal(); render(); },
    mbMonthSheet() { monthSheet((mBookSel || DB.TODAY).slice(0, 7), "mbGoto"); },
    mbMonth(delta) { mBookSel = monthSel(mBookSel || DB.TODAY, delta); render(); }, // v2.79 월 달력: 다른 달 = 1일, 이번 달 = 오늘
    // v2.20: 센터 예약 캘린더 — 날짜 선택·월 이동·월 시트·선생님/수업 필터
    cbDay(d) { cbUI.sel = d; render(); },
    cbMonth(delta) { cbUI.sel = monthSel(cbUI.sel || DB.TODAY, delta); render(); }, 
    cbGoto(d) { cbUI.sel = d; closeModal(); render(); },
    cbMonthSheet() { monthSheet((cbUI.sel || DB.TODAY).slice(0, 7), "cbGoto"); },
    // 펼치고 접을 때 아래 칸들이 한 번에 튀지 않게 — 바뀐 높이만큼 되돌려 놓고 transform 으로 잇는다
    cbFold(btn) {
      const box = btn.closest(".cb-filters"), low = []; if (!box) return;
      for (let e = box; e && e.tagName !== "MAIN" && e.id !== "app"; e = e.parentElement) for (let n = e.nextElementSibling; n; n = n.nextElementSibling) if (getComputedStyle(n).position !== "fixed") low.push(n);
      const h0 = box.offsetHeight; cbUI.open = !cbUI.open;
      box.classList.toggle("open", cbUI.open); btn.setAttribute("aria-expanded", String(cbUI.open));
      const d = h0 - box.offsetHeight; if (!d || REDUCE.matches || !box.animate) return;
      const o = { duration: 260, easing: "cubic-bezier(.22,1,.36,1)" };
      low.forEach((n) => n.animate([{ transform: `translateY(${d}px)` }, { transform: "none" }], o));
      if (cbUI.open) box.querySelectorAll(".cb-frow").forEach((n) => n.animate([{ opacity: 0 }, { opacity: 1 }], o));
    },
    cbTeacher(id) { cbUI.teacher = id; render(); },
    cbClass(id) { cbUI.cls = id; render(); },
    // v2.21: 정산 캘린더 — 날짜 선택·월 이동·월 시트·선생님 필터 (센터 예약 캘린더와 같은 문법)
    teMonth(delta) { teUI.sel = monthSelCapped(teUI.sel || DB.TODAY, delta); render(); }, // v2.30 · v2.40 미래 달 상한
    teGoto(d) { teUI.sel = d; closeModal(); render(); },
    teMonthSheet() { monthSheet((teUI.sel || DB.TODAY).slice(0, 7), "teGoto", { months: settleMonths(DB.me.teacher), maxYm: capYm() }); },
    csDay(d) { csUI.sel = d; render(); },
    csMonth(delta) { csUI.sel = monthSelCapped(csUI.sel || DB.TODAY, delta); render(); }, // v2.30 · v2.40 미래 달 상한
    csGoto(d) { csUI.sel = d; closeModal(); render(); },
    csDetail() { csUI.detail = !csUI.detail; render(); }, // «날짜별 상세» 접힘 섹션
    csMonthSheet() { monthSheet((csUI.sel || DB.TODAY).slice(0, 7), "csGoto", { months: settleMonths(csUI.teacher === "all" ? null : csUI.teacher, true), maxYm: capYm() }); },
    csTeacher(id) { csUI.teacher = id; render(); },
    scopeMember(tid, mid) {
      const S = (DB.policy.teacherScope || {})[tid];
      if (!S) return;
      S.memberIds = (S.memberIds || []).includes(mid) ? S.memberIds.filter((x) => x !== mid) : [...(S.memberIds || []), mid];
      render(); toast("지정 가능 회원 범위가 변경됐어요. 이미 만들어진 수업의 지정 회원은 바뀌지 않아요.");
    },
    // v2.14: PC 마우스 드래그 스와이프 — 터치는 네이티브 스크롤(스냅)에 맡김
  };
  Object.assign(App, CAL_APP); // v2.78 달력 보기 조작
  Object.assign(App, PF_APP);  // v2.97 프로필 사진·선생님 내 정보
  window.App = App;
  // v2.64: 롤링 수동 트리거 — 실서비스 배치(매일 04:00 KST)가 호출하는 진입점이자 확인용 입구이다.
  // 멱등이라 몇 번을 불러도 회차가 늘지 않는다. 사양 전문 = `docs/08_server.md` 5장
  App.recurRollNow = (trigger) => recurRollAll(trigger || "manual");
  // v3.06: 기존 서비스가 멤버십 상태를 바꾼 뒤 부르는 자리(연동·확인용). 화면에는 단추가 없다. 보낼 값 = `docs/07_existing_service.md` 3장
  App.passEvent = (pid, ev) => { const r = passEvent(pass(pid), ev); render(); return r; };

  // ── 라우터 ──
  // ═══════════════════════════════════════════════════════════════════════════════
  // [구역 24] 라우터 · UI 상태 레지스트리 · 부트
  //   🔴역할 가드는 선생님(#/t/*)만 — 센터(#/c/*)는 무가드(서버에서 꼭 구현).
  // ═══════════════════════════════════════════════════════════════════════════════
  const routes = [
    [/^#?\/?$/, vLanding],
    [/^#\/m\/home$/, vMHome],
    [/^#\/m\/shop(?:\/.*)?$/, () => { location.replace("#/m/home"); return vMHome(); }], // v2.81 구매 화면은 실제 앱에 있음 — 홈으로
    // v2.37: 세그먼트는 해시에서 파생한다(#/m/book=캘린더 · #/m/book/mine=내 예약).
    // 전역 상태로 들고 있으면 예약 완료 후 «내 예약»으로 보낸 뒤 예약 탭이 계속 목록으로 열리는 잔류가 생긴다.
    [/^#\/m\/book$/, () => { mBookTab = "cal"; return vMBook(); }],
    [/^#\/m\/book\/mine$/, () => { mBookTab = "mine"; return vMBook(); }],
    [/^#\/m\/book\/pick$/, vMPassPick],             // v2.76: 예약할 멤버십 고르기
    [/^#\/m\/enter(?:\?(.*))?$/, vMEnter],          // v2.76: 실제 니짐 앱 «예약하기» 입구
    [/^#\/m\/class\/(.+)$/, vMClass],
    [/^#\/m\/slot\/(.+)$/, vMSlot],
    [/^#\/m\/confirms$/, vMConfirms],
    [/^#\/m\/confirm\/(.+)$/, vMConfirm],
    [/^#\/m\/qr\/(.+)$/, vMQr],
    [/^#\/m\/history$/, vMHistory],
    [/^#\/(m|t|c)\/alerts$/, vAlerts],
    [/^#\/m\/teacher\/(.+)$/, vMTeacher], // v2.83 내 담당 선생님 // v2.64: 회원 알림 인박스(통보 전용)
    [/^#\/t\/home$/, vTHome],
    [/^#\/t\/members$/, vTMembers], // v2.83 내 회원(1:1 담당)
    [/^#\/t\/center\/(.+)$/, (id) => { location.replace(`#/t/settings/center/${id}`); return vTCenter(id); }], // v2.82: 옛 주소 → 설정 › 소속 센터
    [/^#\/t\/settings$/, vTSettings],               // v2.82 선생님 «설정» 탭
    [/^#\/t\/settings\/classes$/, () => vTSetClasses("all")],
    [/^#\/t\/settings\/classes\/closed$/, () => vTSetClasses("closed")],
    [/^#\/t\/settings\/recur$/, vTSetRecur],
    [/^#\/t\/settings\/overlaps$/, () => vOverlaps("t", { backTo: "#/t/settings" })],
    [/^#\/t\/settings\/notify$/, vTSetNotify],
    [/^#\/t\/settings\/profile$/, vTSetProfile],
    [/^#\/t\/settings\/profile\/preview$/, vTProfPreview], // v2.97 회원에게 이렇게 보여요
    [/^#\/t\/settings\/profile\/(photo|name|subject|tag|intro|certs|awards|careers|photos|insta|blog)$/, vTProfEdit],
    [/^#\/t\/settings\/centers$/, vTCenters],
    [/^#\/t\/settings\/center\/(.+)$/, vTCenter], // v2.76 → v2.82 설정 탭 안
    // v2.59: 선생님의 반복 설정 패널은
    // «일정 › 내 수업» 탭 안에 산다(recurPanelHtml). 회차 상세의 «반복 설정» 링크도 그 탭으로 착지시킨다 —
    // 세그는 해시에서 파생한다(v2.37 «내 예약»·v2.43 «수업 관리»와 같은 문법).
    [/^#\/t\/schedule$/, () => { tSchedTab = "cal"; return vTSchedule(); }],
    [/^#\/t\/schedule\/(cal|reqs)$/, (tab) => { tSchedTab = tab; return vTSchedule(); }], // v2.82: «내 수업»은 설정 탭으로(옛 주소는 REDIRECTS)
    [/^#\/t\/propose$/, vTPropose],
    [/^#\/t\/slot\/(.+)$/, vTSlot],
    [/^#\/t\/create$/, () => vCreate("t")],
    [/^#\/t\/class\/(.+)$/, (id) => vClassManage("t", id)],
    [/^#\/t\/overlaps$/, () => vOverlaps("t")],
    [/^#\/t\/report$/, vTReport],
    [/^#\/t\/earnings$/, vTEarnings],
    [/^#\/c\/home$/, vCHome],
    [/^#\/c\/assign$/, vCAssign], // v2.83 담당을 정해 주세요
    [/^#\/c\/short$/, vCShort], // v2.99 횟수가 모자란 수업
    [/^#\/c\/review$/, vCReview], // v2.84 정리 필요 예약
    [/^#\/c\/review\/freeze$/, vCFreezeBks], // v3.06 일시정지로 취소한 예약
    [/^#\/c\/leave\/(.+)$/, vCLeave], // v2.84 퇴사 정리
    [/^#\/t\/leave\/(.+)$/, vTLeave], // v2.84 본인 퇴사
    [/^#\/c\/teachers$/, vCTeachers],
    [/^#\/c\/teacher\/(.+)$/, vCTeacher], 
    // v3.06: 상품·판매·환불·일시정지 처리는 기존 서비스에 있음 — 옛 주소는 센터 홈·설정으로
    [/^#\/c\/(?:products|passes)(?:\/.*)?$/, () => { location.replace("#/c/home"); return vCHome(); }],
    [/^#\/c\/policy\/refund$/, () => { location.replace("#/c/policy"); return vCPolicy(); }],
    [/^#\/c\/find$/, vCFind], // v3.01 회원 찾기
    [/^#\/c\/pass\/(.+)$/, vCPass],
    // v2.43: 센터 «수업» 탭 세그도 해시에서 파생(#/c/classes=예약 현황 · #/c/classes/manage=수업 관리) — v2.37 문법.
    [/^#\/c\/classes$/, () => { cClsTab = "cal"; return vCClasses(); }],
    [/^#\/c\/classes\/manage$/, () => { cClsTab = "manage"; return vCClasses(); }],
    [/^#\/c\/class\/(.+)$/, (id) => vClassManage("c", id)],
    [/^#\/c\/slot\/(.+)$/, vCSlot],
    [/^#\/c\/create$/, () => vCreate("c")],
    [/^#\/c\/overlaps$/, () => vOverlaps("c")],
    [/^#\/c\/confirms$/, vCConfirms],
    [/^#\/c\/unreported$/, vCUnreported],
    [/^#\/c\/settlement$/, vCSettlement],
    [/^#\/c\/policy$/, vCPolicy],
    [/^#\/c\/policy\/scope\/(.+)$/, vCPolicyScope],
    [/^#\/c\/policy\/([a-z]+)$/, vCPolicySection],
  ];
  // ── v2.30: UI 상태 레지스트리 (키 · 유지 범위 · 초기화) ──
  // 전역 UI 상태를 여기 한 곳에 모아 «어느 화면에서 살아 있는지»를 선언으로 남긴다.
  const UI_STATE = [
    { key: "pickers", keepOn: () => true, reset: () => {} }, // 해시별 소유 — 아래 render에서 개별 정리
    { key: "fltUI", keepOn: () => true, reset: () => {} },   // v2.39 검색·기간 필터 — 해시별 소유(같은 규칙)
    { key: "polUI", keepOn: (h) => h.startsWith("#/c/policy"), reset: () => { polUI.live = false; } },
    { key: "tSchedDay", keepOn: (h) => h.startsWith("#/t/schedule"), reset: () => { tSchedDay = null; } },
    // 일정 탭 하위 뷰 — 수업 상세(수정·폐강)를 다녀와도 «내 수업»에 그대로 돌아온다
    { key: "tSchedTab", keepOn: (h) => h.startsWith("#/t/schedule") || h.startsWith("#/t/class/"), reset: () => { tSchedTab = "cal"; } },
    { key: "tMemTab", keepOn: (h) => h === "#/t/members", reset: () => { tMemTab = "on"; tMemCtr = null; tMemQ = ""; } }, // v2.83 · v2.88 센터 고르기·이름 찾기
    { key: "asgUI", keepOn: (h) => h.startsWith("#/c/pass/") || h === "#/c/assign", reset: () => { asgUI = null; } }, 
    { key: "pdUI", keepOn: (h) => h.startsWith("#/c/pass/"), reset: () => { pdUI = null; pdLast = null; } }, 
    { key: "lvUI", keepOn: (h) => h.startsWith("#/c/leave/"), reset: () => { lvUI = null; } }, 
    { key: "tlvUI", keepOn: (h) => h.startsWith("#/t/leave/"), reset: () => { tlvUI = null; } }, 
    { key: "pfUI", keepOn: (h) => !!pfUI && pfUI.hash === h, reset: pfDrop }, // v2.97 내 정보 고치는 중인 값
    { key: "ccUI", keepOn: (h) => h === "#/t/create" || h === "#/c/create", reset: () => { ccUI = null; ccPre = null; } },
    { key: "cfUI", keepOn: (h) => h === "#/c/find" || /^#\/c\/(pass|slot)\//.test(h), reset: () => { cfUI = { q: "", open: {} }; } }, // v3.01 회원 찾기
    { key: "mCalSel", keepOn: (h) => h === "#/m/book/mine" || h.startsWith("#/m/slot/") || h.startsWith("#/m/teacher/"), reset: () => { mCalSel = null; } }, 
    { key: "ccView", keepOn: (h) => h === "#/c/classes" || h === "#/c/classes/manage" || h.startsWith("#/c/slot/"), reset: () => { ccView = null; } }, 
    { key: "mBookSel", keepOn: (h) => h.startsWith("#/m/book") || h.startsWith("#/m/teacher/"), reset: () => { mBookSel = null; } }, // v2.94: 멤버십을 바꾸거나(#/m/book/pick) 담당 화면에 다녀와도 고른 날짜 유지
    { key: "mJustBooked", keepOn: (h) => h === "#/m/book/mine" || h.startsWith("#/m/slot/"), reset: () => { mJustBooked = null; } }, 
    // 센터 캘린더 — 회차 상세를 다녀와도 날짜·필터 유지, 그 밖으로 나가면 초기화
    // v2.43: 세그 전환(#/c/classes/manage)·회차 상세 왕복에도 캘린더 날짜·필터 유지 — 회원 mBookSel과 같은 범위 규칙
    { key: "cbUI", keepOn: (h) => h === "#/c/classes" || h === "#/c/classes/manage" || h.startsWith("#/c/slot/"), reset: () => { cbUI = { sel: null, teacher: "all", cls: "all" }; } },
    { key: "csUI", keepOn: (h) => h === "#/c/settlement", reset: () => { csUI = { sel: null, teacher: "all", detail: false }; } },
    { key: "teUI", keepOn: (h) => h === "#/t/earnings", reset: () => { teUI = { sel: null }; } },
    { key: "mcMore", keepOn: (h) => h.startsWith("#/m/class/"), reset: () => { mcMore = false; } }, 
    { key: "mFamOpen", keepOn: (h) => h === "#/m/book/mine", reset: () => { mFamOpen = false; } },
    { key: "cpSettleOpen", keepOn: (h) => h.startsWith("#/c/pass/"), reset: () => { cpSettleOpen = false; } },
    { key: "recurHoliOpen", keepOn: (h) => h.startsWith("#/c/policy"), reset: () => { recurHoliOpen = false; } },
    { key: "bookPass", keepOn: (h) => h === bookPassAt || h.startsWith("#/m/teacher/"), reset: () => { bookPass = {}; bookPassAt = ""; } },
    { key: "arrUI", keepOn: (h) => !!arrUI && (h === arrUI.hash || h.startsWith("#/m/teacher/")), reset: () => { arrUI = null; } }, 
    { key: "mPassSel", keepOn: (h) => h.startsWith("#/m/book") || h.startsWith("#/m/slot/") || h.startsWith("#/m/class/") || h.startsWith("#/m/enter") || h.startsWith("#/m/teacher/"), reset: () => { mPassSel = null; mPassMiss = null; } },
  ];
  let lastHash = null;
  let landTo = null, tRepCat = null, cConfCat = null; // 홈에서 누른 일이 있는 자리
  // v2.26: 통합 전 라우트(딥링크·즐겨찾기·폐강 후 복귀)는 새 화면으로 돌려보낸다.
  // «내 수업 관리»는 일정 탭 하위 뷰로 흡수됐으므로 탭까지 맞춰서 보낸다.
  // v2.36: «요청» 탭·«받은 제안» 화면을 흡수했다. 알림 딥링크·즐겨찾기가 죽지 않게 라우트는 남기고 새 자리로 보낸다.
  // v2.37: 「예약 내역」(#/m/bookings) 화면도 예약 탭 «내 예약» 세그먼트(#/m/book/mine)로 흡수 — 옛 링크는 여기로.
  // v2.41: «내 멤버십»(#/m/pass)도 홈으로 — 홈 «내 멤버십» 섹션이 그 자리를 그대로 대신한다.
  // v2.43: 센터 «예약 현황»(#/c/bookings)은 «수업» 탭 예약 현황 세그로 흡수 — 옛 링크·홈 배지는 여기로.
  // v2.82: 선생님 «내 수업»·«내 소속 센터»는 «설정» 탭으로 이사 — 옛 주소는 새 자리로.
  const REDIRECTS = { "#/t/quick": "#/t/create", "#/c/quick": "#/c/create", "#/t/classes": "#/t/settings/classes",
    "#/t/schedule/classes": "#/t/settings/classes", "#/t/centers": "#/t/settings/centers",
    "#/t/inbox": "#/t/schedule/reqs", "#/m/proposals": "#/m/book/mine", "#/m/bookings": "#/m/book/mine",
    "#/m/pass": "#/m/home", "#/c/bookings": "#/c/classes" };
  // v2.62: 시드·과거 기록의 desc/detail/scheduleLabel 안에 24시간 시각이 박혀 있다. 화면마다 감싸는 대신
  // 부팅 때 한 번 t12text로 통과시킨다(표시 전용 문자열 — 월 필터·정산은 lessonDate/lessonTime 컬럼을 읽는다).
  function normalizeSeedTimeText() {
    const fix = (o, k) => { if (o && typeof o[k] === "string") o[k] = t12text(o[k]); };
    (DB.slines || []).forEach((l) => fix(l, "desc"));
    (DB.reports || []).forEach((r) => { fix(r, "desc"); fix(r, "at"); });
    (DB.classes || []).forEach((c) => { fix(c, "scheduleLabel"); fix(c, "title"); });
    (DB.ledger || []).forEach((l) => fix(l, "detail"));
    (DB.negos || []).forEach((a) => fix(a, "origDesc"));
  }

  function render() {
    NOW = new Date(); // v2.58: 판정 기준 시각은 항상 «지금»
    bySystem(() => {
      sweepOffers();           // v3.00: 물어본 대기 자리의 답 기한이 지남 → 다음 사람에게
      sweepNoshowDue();        // v3.02: 결석 이의 마감 이틀 전 알림
      sweepExpiredWaitlists(); // v2.59: 지난 회차의 대기 자동 종료 (실서비스=스위퍼 크론)
      sweepTeacherChange();    // v2.65: 1:1 대강·담당 교체 동의의 거절·무응답 마감 (침묵을 동의로 치지 않는다)
      sweepLeaves(DB.TODAY);   // v2.84: 퇴사 예정일이 지난 선생님 → 그 다음 날부터 새 담당 (실서비스 = 서버 스위퍼)
      sweepPassAssign();       // v2.84: 저절로 만료·소진된 1:1 멤버십 담당 닫기
    });
    tFlush(); // v3.00: 방금 누른 일·저절로 된 일의 선생님 소식을 받는 사람별로 묶어 한 건씩
    const h0 = location.hash || "#/";
    if (REDIRECTS[h0]) {
      history.replaceState(null, "", REDIRECTS[h0]); // v2.59: 탭은 착지 해시가 정한다(라우트에서 파생)
      return render();
    }
    const h = location.hash || "#/";
    // ══ v2.30: 화면별 UI 상태 «유지 범위» 레지스트리 ══
    // 예전엔 화면이 늘 때마다 여기에 리셋 조건이 한 줄씩 붙었다 — 조건을 빠뜨리면 다른 화면의 선택이 살아남는
    // 상태 누수가 난다. 이제 각 상태가 «어디서 살아 있는지»(keepOn)를 한 표에 선언하고 루프가 일괄 초기화한다.
    // 이식 시엔 라우트 스코프 상태로 자연 해소되는 항목이다.
    if (h !== lastHash) {
      Object.keys(pickers).forEach((k) => { if (pickers[k].hash !== h) delete pickers[k]; }); // picker는 해시 소유 — 개별 정리
      Object.keys(fltUI).forEach((k) => { if (fltUI[k].hash !== h) delete fltUI[k]; }); // v2.39 검색·기간 필터도 해시 소유
      UI_STATE.forEach((u) => { if (!u.keepOn(h)) u.reset(); });
      if (h === "#/c/settlement") sallySee();
    }
    // v2.67: 뷰 함수가 예외를 던지면 $app.innerHTML 에 닿기 전에 render 가 끝나 «이전 화면에 멈춘 채
    // 아무 단서도 없는» 상태가 됐다(v2.66 의 증상). 개별 널가드와 별개로 마지막 안전망을 둔다.
    // ⛔이 try 를 «예외를 숨긴다»며 지우지 마라 — 예외는 console.error 로 그대로 남기고 화면만 구제한다.
    let body = null;
    // [SERVER] 🔴역할 라우트 가드. 지금은 선생님(#/t/*)만 막고 센터(#/c/*)는 무가드 — 서버 라우트 인가가 정본이고 화면 가드는 UX. 서버에서 꼭 구현한다.
    // v2.67: 선생님 행이 없는 계정의 #/t/* 딥링크는 15개 라우트를 동시에 죽였다 — 진입점에서 한 번에 막는다.
    if (/^#\/t\//.test(h) && !teacher(DB.me.teacher) && !(DB.me.acct && /^#\/t\/settings\/(centers|center\/.+)$/.test(h))) body = vNoTeacherRole();
    else for (const [re, fn] of routes) {
      const m = h.match(re);
      if (m) {
        try { body = fn(m[1]); } catch (err) {
          console.error("[render]", h, err);
          body = `<div class="screen"><div class="hd"><b>화면을 열 수 없어요</b></div>
            <div class="card"><p>이 화면을 그리는 중에 문제가 생겼어요. 연결된 자료 중 일부가 지워졌을 수 있어요.</p>
            <p class="muted small">${esc(String(err && err.message || err))}</p>
            <div class="btn-row"><button class="btn primary" onclick="location.hash='#/'">처음 화면으로</button></div></div></div>`;
        }
        break;
      }
    }
    const keepToasts = [...$app.querySelectorAll(".toast")]; // 화면 이동해도 토스트 유지
    const prevY = window.scrollY;
    // v2.10: 회원 화면 실서비스 앱 톤 → v2.25 선생님·센터도 같은 디자인 시스템(role-t/role-c)
    const roleSeg = h.split("/")[1];
    $app.classList.toggle("role-m", roleSeg === "m");
    $app.classList.toggle("role-t", roleSeg === "t");
    $app.classList.toggle("role-c", roleSeg === "c");
    $app.innerHTML = body != null ? body : vLanding();
    keepToasts.forEach((el) => $app.appendChild(el));
    cgFit(); fltFit(); hmFit(); pfMount();
    // 같은 화면 내 상태 갱신(토글·커밋)은 스크롤 유지 — 화면 이동 시에만 최상단으로
    window.scrollTo(0, h !== lastHash ? 0 : prevY);
    if (landTo) { const el = $app.querySelector(`[data-land="${landTo}"]`); landTo = null; if (el) el.scrollIntoView({ block: "start" }); }
    tRepCat = cConfCat = null;
    // 화면 진입 모션은 해시 이동 시에만 — 같은 화면 내 상태 갱신엔 재생하지 않음
    if (h !== lastHash) {
      const sc = $app.querySelector(".screen");
      if (sc) sc.classList.add("enter");
    }
    lastHash = h; hdSync();
  }
  // v2.11: 캘린더 좌우 스와이프 (수평 48px 이상 · 탭과 구분, 이후 클릭 1회 억제)
  // v2.20: 센터 월간 캘린더(.cb-grid)도 지원 — 회원 주간 스트립=주 이동, 센터=월 이동
  // v2.21: 정산 캘린더(.cs-grid)도 월 이동
  let mbSw = null, mbSwipedAt = 0;
  document.addEventListener("pointerdown", (e) => {
    const cal = e.target.closest(".mb-strip, .cb-grid");
    mbSw = cal ? { x: e.clientX, y: e.clientY, fn: cal.classList.contains("mc-grid") ? "mcMonth" : cal.classList.contains("tc-grid") ? "tcMonth" : cal.classList.contains("mb-grid") ? "mbMonth" : cal.classList.contains("cc-grid") ? "ccMonth" : cal.classList.contains("cs-grid") ? "csMonth" : cal.classList.contains("cb-grid") ? "cbMonth" : cal.classList.contains("ts-strip") ? "tsWeek" : cal.classList.contains("cc-strip") ? "ccWeek" : "mbWeek" } : null;
  }, { passive: true });
  document.addEventListener("pointerup", (e) => {
    if (!mbSw) return;
    const dx = e.clientX - mbSw.x, dy = e.clientY - mbSw.y, fn = mbSw.fn;
    mbSw = null;
    if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      mbSwipedAt = performance.now();
      App[fn](dx < 0 ? 1 : -1);
    }
  }, { passive: true });
  document.addEventListener("click", (e) => {
    if (performance.now() - mbSwipedAt < 400 && e.target.closest(".mb-strip, .cb-grid")) { e.preventDefault(); e.stopPropagation(); }
  }, true);

  // 스크롤 에지: 콘텐츠가 헤더 밑으로 흐를 때만 경계선·그림자 표시
  window.addEventListener("scroll", () => {
    const hd = document.querySelector(".hd");
    if (hd) hd.classList.toggle("scrolled", window.scrollY > 4);
    hdSync();
  }, { passive: true });
  window.addEventListener("resize", () => { cgFit(); fltFit(); });
  if (document.fonts) document.fonts.addEventListener("loadingdone", () => { cgFit(); fltFit(); });
  window.addEventListener("hashchange", () => {
    if (pfHoldBack()) return; // v2.97: 저장 전에 뒤로 가기
    pvClose(true);
    document.querySelectorAll(".toast").forEach((el) => { if (Date.now() - Number(el.dataset.at || 0) > 400) el.remove(); }); 
    closeModal(true); render(); });
  normalizeSeedTimeText(); // v2.62: 시드 문자열의 24시간 표기 → 12시간 (부팅 1회)
  backfillTeacherRows(); // v2.65 정리: 이미 수락된 소속의 teachers 행 메우기 — 롤링·후보 목록보다 먼저 돌아야 한다
  recurRollAll("boot"); // v2.28: 부팅 시 롤링 — 기준일부터 앞으로 8주치를 미리 채운다 (v2.64: 새벽 배치의 안전망)
  render();
})();
