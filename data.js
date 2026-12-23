// 더미데이터 — 기준일 고정 2026-08-17(월) 12:00. 전부 메모리, 새로고침 시 초기화.
// v2: bookings가 좌석의 단일 진실(booked/대기 수는 파생 계산), 정산은 slines(라인) 동적 집계.
// v2.9 (형 지적 08-18): 할인 등록 사례 시드(ps9·ps13=회당 24,000원) + pass에 purchasePrice·listPrice
// 스냅샷 + slines 단가를 회원별 pass 스냅샷으로 통일 — 회원별·등록시기별 단가 차이가 화면에서 확인 가능.
// v2.13 (형 확정 08-18): PIN 전면 폐지 — 회원 pin 필드 제거, 확인 수단=앱 확인(원탭)/QR 확인(현장 일회용)/자동확정.
// 회원 원장은 실서비스에선 호스트 앱(니짐내짐 CRM) 참조 — 여기선 더미로 대체(06 문서).
// v2.18 (형 지시 08-18): UI가 지원하는 전 상태를 QA로 훑을 수 있게 케이스 시드 확장 — 파일 맨 끝 seedCases() 참조.
//   수업권: 이용 정지·횟수 소진 / 예약: 노쇼 확정·이의 인정 복원·기한 위반·센터 취소·본인 취소·폐강 취소·대기 승격 /
//   일정 요청: 수락·거절·요청 취소 / 보고: 노쇼 이의 중재 대기·이의 인정 2종 / 상품: 이벤트 할인가(salePrice) / 폐강 수업.
window.DB = {
  TODAY: "2026-08-17",
  center: { id: "ct1", name: "엔짐 개봉점" },
  me: { member: "m1", teacher: "t1" },

  members: [
    { id: "m1", name: "김지은", phone: "010-7000-0001" },
    { id: "m2", name: "박서준", phone: "010-7000-0002" },
    { id: "m3", name: "이하늘", phone: "010-7000-0003" },
    { id: "m4", name: "최민아", phone: "010-7000-0004" },
    { id: "m5", name: "정우람", phone: "010-7000-0005" },
    { id: "m6", name: "한소라", phone: "010-7000-0006" },
    { id: "m7", name: "오세훈", phone: "010-7000-0007" },
    { id: "m8", name: "유나래", phone: "010-7000-0008" }, // 수업권 없음 (필터 데모)
    // 선생님의 호스트 앱 회원 계정 (staff=수강 회원 picker·«바로 확정» 목록에서 제외)
    { id: "m9", name: "박코치", phone: "010-7000-0009", staff: true },
    { id: "m10", name: "이필라", phone: "010-7000-0010", staff: true },
  ],
  // 시정①: 선생님 계정 = 호스트 앱 회원 계정(memberId) — 수업 개설 권한 판정에 사용 (02 P2-2)
  teachers: [
    { id: "t1", name: "박코치", subject: "PT", memberId: "m9" },
    { id: "t2", name: "이필라", subject: "필라테스", memberId: "m10" },
  ],

  // 수업 멤버십 상품 (validityDays=null → 유효기간 없음)
  products: [
    { id: "pr1", name: "PT 10회", kind: "private", sessions: 10, price: 1000000, validityDays: 30 },
    { id: "pr2", name: "PT 20회", kind: "private", sessions: 20, price: 1800000, validityDays: 90 },
    { id: "pr3", name: "필라테스 그룹 20회", kind: "group", sessions: 20, price: 600000, validityDays: 90 },
    { id: "pr4", name: "필라테스 그룹 10회 (무기한)", kind: "group", sessions: 10, price: 350000, validityDays: null },
    // v2.72 (형 결정 10-25 ⑤⑥): 결제방식(billing: general|sub|contract — 없으면 general)·이용 인원(shared: true=공유 멤버십, 없으면 1인).
    // 실서비스 상품 설정의 «결제방식 선택»·«그룹멤버십/1인멤버십» 칸에 대응한다. 실서비스에서 «그룹멤버십»이라 부르는 것은 화면·문서에서 «공유 멤버십»으로 쓴다(«그룹수업»과 구분).
    { id: "pr5", name: "PT 월 8회 (구독)", kind: "private", sessions: 8, price: 480000, validityDays: 30, billing: "sub" },
    { id: "pr6", name: "가족 공유 PT 20회", kind: "private", sessions: 20, price: 1800000, validityDays: 120, shared: true },
  ],

  // 보유 수업권 (전 회원 — 내역 화면은 m1 것만 표시)
  // v2.9: unitPrice=floor(실구매가÷총횟수) 구매 시점 스냅샷 (05 문서). purchasePrice=실구매가·listPrice=구매 당시 정가
  // 스냅샷 — 할인 등록이면 unitPrice가 정가 회당과 달라지고, 이후 상품가 변경에도 소급되지 않는다.
  passes: [
    // v2.18: remaining=원장 합계와 일치 (ps1: 10-5, ps2: 10-3+1 — seedCases의 8/3 노쇼·8/10 확인·복원·8/14 확인 포함)
    { id: "ps1", memberId: "m1", productId: "pr1", name: "PT 10회", kind: "private",
      total: 10, unitPrice: 100000, purchasePrice: 1000000, listPrice: 1000000, expiresAt: "2026-08-29", remaining: 5 },
    { id: "ps2", memberId: "m1", productId: "pr4", name: "필라테스 그룹 10회 (무기한)", kind: "group",
      total: 10, unitPrice: 35000, purchasePrice: 350000, listPrice: 350000, expiresAt: null, remaining: 7 },
    { id: "ps3", memberId: "m1", productId: "pr3", name: "필라테스 그룹 20회", kind: "group",
      total: 20, unitPrice: 30000, purchasePrice: 600000, listPrice: 600000, expiresAt: "2026-08-10", remaining: 2 }, // 기간 만료 데모 · 정가 등록
    // v2.72 ⑤: 구독 수업권 — 갱신 결제마다 «새 수업권 1장»이 생긴다(cycleNo 증가·renewalRoot 동일). 이월 없음.
    { id: "ps_sub1", memberId: "m1", productId: "pr5", name: "PT 월 8회 (구독)", kind: "private",
      total: 8, unitPrice: 60000, purchasePrice: 480000, listPrice: 480000, expiresAt: "2026-09-10", remaining: 8, billing: "sub", cycleNo: 1 },
    // v2.72 ⑥: 공유 멤버십 — 수업권은 구매자(m1) 1명에게 귀속, companions(동반자)는 자기 앱에서 이 수업권으로 예약할 수 있다. 차감은 이 수업권에서.
    { id: "ps_sh1", memberId: "m1", productId: "pr6", name: "가족 공유 PT 20회", kind: "private",
      total: 20, unitPrice: 90000, purchasePrice: 1800000, listPrice: 1800000, expiresAt: "2026-12-09", remaining: 20, shared: true, companions: ["m4"] },
    // v2.9 할인 재등록 데모 — 같은 상품(pr3)인데 회당 24,000원 (재등록 할인 480,000원): ps3(30,000원)과 카드에서 단가 대비
    { id: "ps13", memberId: "m1", productId: "pr3", name: "필라테스 그룹 20회", kind: "group",
      total: 20, unitPrice: 24000, purchasePrice: 480000, listPrice: 600000, expiresAt: "2026-11-12", remaining: 18 },
    // v2.65 분할결제 데모 — 카드 100만 + 현금(영수증 발행) 80만. 부가세 «포함» 센터(기본)라 settleBase = unitPrice.
    // 센터 설정을 «제외»로 바꾸면 이 권의 정산 기준 단가가 즉시 81,818원으로 갈린다(결제정보 수정 화면에서 확인).
    { id: "ps4", memberId: "m2", productId: "pr2", name: "PT 20회", kind: "private", total: 20, unitPrice: 90000, purchasePrice: 1800000, listPrice: 1800000, expiresAt: "2026-10-30", remaining: 11,
      payments: [{ method: "card", amount: 1000000, cashReceipt: null }, { method: "cash", amount: 800000, cashReceipt: true }] },
    { id: "ps5", memberId: "m2", productId: "pr4", name: "필라테스 그룹 10회 (무기한)", kind: "group", total: 10, unitPrice: 35000, purchasePrice: 350000, listPrice: 350000, expiresAt: null, remaining: 7 },
    { id: "ps6", memberId: "m3", productId: "pr1", name: "PT 10회", kind: "private", total: 10, unitPrice: 100000, purchasePrice: 1000000, listPrice: 1000000, expiresAt: "2026-08-20", remaining: 2 },
    { id: "ps7", memberId: "m3", productId: "pr3", name: "필라테스 그룹 20회", kind: "group", total: 20, unitPrice: 30000, purchasePrice: 600000, listPrice: 600000, expiresAt: "2026-09-28", remaining: 9 },
    { id: "ps8", memberId: "m4", productId: "pr3", name: "필라테스 그룹 20회", kind: "group", total: 20, unitPrice: 30000, purchasePrice: 600000, listPrice: 600000, expiresAt: "2026-09-15", remaining: 5 },
    // v2.9 할인 등록 데모 — 오픈 프로모션 480,000원 구매: 같은 pr3 정가 회원(30,000원)과 정산에서 단가가 갈린다
    { id: "ps9", memberId: "m5", productId: "pr3", name: "필라테스 그룹 20회", kind: "group", total: 20, unitPrice: 24000, purchasePrice: 480000, listPrice: 600000, expiresAt: "2026-10-05", remaining: 14 },
    { id: "ps10", memberId: "m6", productId: "pr4", name: "필라테스 그룹 10회 (무기한)", kind: "group", total: 10, unitPrice: 35000, expiresAt: null, remaining: 4 },
    { id: "ps11", memberId: "m7", productId: "pr3", name: "필라테스 그룹 20회", kind: "group", total: 20, unitPrice: 30000, expiresAt: "2026-11-01", remaining: 17 },
    { id: "ps12", memberId: "m10", productId: "pr3", name: "필라테스 그룹 20회", kind: "group", total: 20, unitPrice: 30000, purchasePrice: 600000, listPrice: 600000, expiresAt: "2026-12-31", remaining: 20 }, // 이필라(선생님 계정)도 회원으로서 수업권 보유 — 일반 회원 수업권(개설 권한과 무관)
  ],

  // 수업권 원장 (append-only) — m1 것만 시드
  ledger: [
    { passId: "ps1", delta: +10, reason: "purchase", detail: "PT 10회 · 1,000,000원", at: "2026-07-30 14:02" },
    { passId: "ps_sub1", delta: +8, reason: "purchase", detail: "PT 월 8회 (구독) · 1번째 결제 · 480,000원", at: "2026-08-11 09:30" },
    { passId: "ps_sh1", delta: +20, reason: "purchase", detail: "가족 공유 PT 20회 · 1,800,000원", at: "2026-08-11 09:35" },
    { passId: "ps1", delta: -1, reason: "attend", detail: "8/2 (일) PT · 앱 확인", at: "2026-08-02 12:10" },
    { passId: "ps1", delta: -1, reason: "attend", detail: "8/6 (목) PT · 앱 확인", at: "2026-08-06 12:05" },
    { passId: "ps1", delta: -1, reason: "late_cancel_forfeit", detail: "8/9 (일) PT · 21시간 전 취소", at: "2026-08-08 14:00" },
    { passId: "ps1", delta: -1, reason: "attend", detail: "8/13 (목) PT · QR 확인", at: "2026-08-13 12:03" },
    { passId: "ps2", delta: +10, reason: "purchase", detail: "필라테스 그룹 10회 · 350,000원", at: "2026-08-01 10:11" },
    { passId: "ps2", delta: -1, reason: "attend", detail: "8/5 (수) 필라테스 · 자동 확인", at: "2026-08-06 10:00" },
    { passId: "ps2", delta: -1, reason: "attend", detail: "8/12 (수) 필라테스 · 앱 확인", at: "2026-08-12 11:20" },
    { passId: "ps3", delta: +20, reason: "purchase", detail: "필라테스 그룹 20회 · 600,000원", at: "2026-05-12 11:00" },
    { passId: "ps13", delta: +20, reason: "purchase", detail: "필라테스 그룹 20회 · 480,000원 (정가 600,000원 · 재등록 할인)", at: "2026-08-14 10:20" },
    { passId: "ps13", delta: -1, reason: "attend", detail: "8/14 (금) 필라테스 · 앱 확인", at: "2026-08-14 11:05" },
    { passId: "ps13", delta: -1, reason: "attend", detail: "8/16 (일) 필라테스 · 앱 확인", at: "2026-08-16 11:02" },
  ],

  // 수업 정의 — eligibility: pass(수업권 보유자)/list(지정 회원)/both(혼합)
  // pass·both → eligibleProductIds, list·both → memberIds. status: active|closed
  classes: [
    { id: "c1", title: "필라테스 기구 초급", teacherId: "t2", kind: "group", capacity: 6,
      schedule: "fixed", scheduleLabel: "매주 월·수 10:00", duration: 50,
      eligibility: "pass", eligibleProductIds: ["pr3", "pr4"], memberIds: [], status: "active" },
    { id: "c2", title: "PT 1:1", teacherId: "t1", kind: "private", capacity: 1,
      schedule: "arranged", scheduleLabel: "회원과 일정 맞춤", duration: 50,
      eligibility: "list", eligibleProductIds: ["pr1", "pr2", "pr5", "pr6"], memberIds: ["m1", "m2", "m3", "m4"], status: "active" },
    { id: "c3", title: "새벽 버닝 크로스핏", teacherId: "t1", kind: "group", capacity: 4,
      schedule: "fixed", scheduleLabel: "매주 화·금 06:30", duration: 60,
      eligibility: "both", eligibleProductIds: ["pr3", "pr4"], memberIds: ["m2", "m7"], status: "active" },
    // v2.34 대체 경로 데모 — «전용 반복»은 ②자리 열어두고 신청 받기 + «예약 가능 회원 = 회원 지정»으로 만든다.
    // 지정 회원(m6)에게만 회차가 보이고 그 회원만 신청 가능 = 사실상 전용 슬롯. 수업권 검사는 예약 누르는 순간 bookGuard가 처리.
    { id: "c6", title: "고정 PT (화 19:00)", teacherId: "t1", kind: "private", capacity: 1,
      schedule: "fixed", scheduleLabel: "매주 화 19:00", duration: 50,
      eligibility: "list", eligibleProductIds: [], memberIds: ["m6"], status: "active" },
  ],

  // 회차 — 좌석·대기 수는 bookings에서 파생 (저장 안 함). adhoc=일정 요청/«수업 만들기»로 생성
  slots: [
    { id: "s1", classId: "c1", date: "2026-08-17", time: "10:00", status: "done" },
    { id: "s2", classId: "c1", date: "2026-08-19", time: "10:00", status: "scheduled" },
    { id: "s3", classId: "c1", date: "2026-08-24", time: "10:00", status: "scheduled" },
    { id: "s4", classId: "c3", date: "2026-08-18", time: "06:30", status: "scheduled" },
    { id: "s5", classId: "c3", date: "2026-08-21", time: "06:30", status: "scheduled" },
    { id: "s6", classId: "c2", date: "2026-08-18", time: "11:00", status: "scheduled", adhoc: true },
    { id: "s7", classId: "c2", date: "2026-08-16", time: "11:00", status: "done", adhoc: true },
    { id: "s8", classId: "c2", date: "2026-08-20", time: "19:00", status: "scheduled", adhoc: true },
    { id: "s9", classId: "c2", date: "2026-08-17", time: "14:00", status: "scheduled", adhoc: true },
    { id: "s10", classId: "c2", date: "2026-08-17", time: "09:00", status: "done", adhoc: true },
    { id: "s_sh1", classId: "c2", date: "2026-08-19", time: "10:00", status: "scheduled", adhoc: true }, // v2.72 ⑥ 공유 멤버십 동반자(m4) 예약 데모
  ],

  // 예약 — 전 회원 좌석의 단일 진실. policySnap=예약 시점 취소규정 스냅샷(02 문서, 소급 방지)
  bookings: [
    // s1 필라테스 8/17(종료·보고 전) 4명
    { id: "bk0", slotId: "s1", memberId: "m1", passId: "ps2", status: "booked", policySnap: { cancelHours: 24, cancelMode: "conditional" } },
    { id: "bkA1", slotId: "s1", memberId: "m2", passId: "ps5", status: "booked", policySnap: { cancelHours: 24, cancelMode: "conditional" } },
    { id: "bkA2", slotId: "s1", memberId: "m5", passId: "ps9", status: "booked", policySnap: { cancelHours: 24, cancelMode: "conditional" } },
    { id: "bkA3", slotId: "s1", memberId: "m6", passId: "ps10", status: "booked", policySnap: { cancelHours: 24, cancelMode: "conditional" } },
    // s2 필라테스 8/19 3명
    { id: "bk4", slotId: "s2", memberId: "m1", passId: "ps2", status: "booked", policySnap: { cancelHours: 24, cancelMode: "conditional" } },
    { id: "bkA4", slotId: "s2", memberId: "m5", passId: "ps9", status: "booked", policySnap: { cancelHours: 24, cancelMode: "conditional" } },
    { id: "bkA5", slotId: "s2", memberId: "m6", passId: "ps10", status: "booked", policySnap: { cancelHours: 24, cancelMode: "conditional" } },
    // s3 필라테스 8/24 만석 6명
    { id: "bkA6", slotId: "s3", memberId: "m2", passId: "ps5", status: "booked", policySnap: { cancelHours: 24, cancelMode: "conditional" } },
    { id: "bkA7", slotId: "s3", memberId: "m3", passId: "ps7", status: "booked", policySnap: { cancelHours: 24, cancelMode: "conditional" } },
    { id: "bkA8", slotId: "s3", memberId: "m4", passId: "ps8", status: "booked", policySnap: { cancelHours: 24, cancelMode: "conditional" } },
    { id: "bkA9", slotId: "s3", memberId: "m5", passId: "ps9", status: "booked", policySnap: { cancelHours: 24, cancelMode: "conditional" } },
    { id: "bkA10", slotId: "s3", memberId: "m6", passId: "ps10", status: "booked", policySnap: { cancelHours: 24, cancelMode: "conditional" } },
    { id: "bkA11", slotId: "s3", memberId: "m7", passId: "ps11", status: "booked", policySnap: { cancelHours: 24, cancelMode: "conditional" } },
    // s4 크로스핏 8/18 만석 4명 + 대기 2 (m3 1번, 나 2번)
    { id: "bkA12", slotId: "s4", memberId: "m2", passId: "ps5", status: "booked", policySnap: { cancelHours: 24, cancelMode: "conditional" } },
    { id: "bkA13", slotId: "s4", memberId: "m5", passId: "ps9", status: "booked", policySnap: { cancelHours: 24, cancelMode: "conditional" } },
    { id: "bkA14", slotId: "s4", memberId: "m6", passId: "ps10", status: "booked", policySnap: { cancelHours: 24, cancelMode: "conditional" } },
    { id: "bkA15", slotId: "s4", memberId: "m7", passId: "ps11", status: "booked", policySnap: { cancelHours: 24, cancelMode: "conditional" } },
    { id: "bkA16", slotId: "s4", memberId: "m3", passId: "ps7", status: "waitlisted", pos: 1, policySnap: { cancelHours: 24, cancelMode: "conditional" } },
    { id: "bk2", slotId: "s4", memberId: "m1", passId: "ps2", status: "waitlisted", pos: 2, policySnap: { cancelHours: 24, cancelMode: "conditional" } },
    // s5 크로스핏 8/21 2명
    { id: "bkA17", slotId: "s5", memberId: "m2", passId: "ps5", status: "booked", policySnap: { cancelHours: 24, cancelMode: "conditional" } },
    { id: "bkA18", slotId: "s5", memberId: "m4", passId: "ps8", status: "booked", policySnap: { cancelHours: 24, cancelMode: "conditional" } },
    // PT 1:1
    { id: "bk1", slotId: "s6", memberId: "m1", passId: "ps1", status: "booked", policySnap: { cancelHours: 24, cancelMode: "conditional" } },
    { id: "bk3", slotId: "s7", memberId: "m1", passId: "ps1", status: "confirm_wait", policySnap: { cancelHours: 24, cancelMode: "conditional" } },
    // v2.72 ⑥: 동반자 최민아(m4)가 김지은(m1)의 공유 멤버십 ps_sh1 로 잡은 PT 1:1 — memberId=실사용자, passId=구매자 수업권
    { id: "bk_sh1", slotId: "s_sh1", memberId: "m4", usedBy: "m4", passId: "ps_sh1", status: "booked", policySnap: { cancelHours: 24, cancelMode: "conditional" } },
    { id: "bkA19", slotId: "s8", memberId: "m4", passId: null, status: "booked", policySnap: { cancelHours: 24, cancelMode: "conditional" } },
    { id: "bkA20", slotId: "s9", memberId: "m2", passId: "ps4", status: "booked", policySnap: { cancelHours: 24, cancelMode: "conditional" } },
    { id: "bkA21", slotId: "s10", memberId: "m3", passId: "ps6", status: "confirm_wait", policySnap: { cancelHours: 24, cancelMode: "conditional" } },
  ],

  // ── v2.30 A5: 일정 협상 단일 엔티티 (ERD schedule_negotiations) ──
  // 회원발 «일정 요청»과 선생님발 «제안»은 같은 «일정 협상» 개념이라 한 테이블로 합쳤다.
  //   initiator: member | teacher · kind: request(회원 희망) | change(예약 변경) | slot(새 수업) | alt(대안)
  //   parentId: alt → 원 요청 · status: pending|accepted|declined|canceled (+ canceledBy로 행위자 구분)
  //   만료는 저장하지 않고 공통 파생(negoState) — 확정 전엔 회차·예약 미생성 (ERD 원칙, 전 kind 공통).
  // DB.arranges / DB.proposals 는 initiator로 나눈 «호환 뷰»(아래 negoViews) — 실서비스엔 negos 하나만 둔다.
  negos: [
    { id: "ar1", initiator: "member", kind: "request", classId: "c2", teacherId: "t1", memberId: "m2", passId: "ps4",
      date: "2026-08-21", time: "09:00", status: "pending", note: "출근 전 이른 시간 희망해요", at: "2026-08-16 20:30" },
  ],

  // 완료 보고·수강확인 (회차×회원 1행) — deducted=차감 성립 여부, lineId=정산 라인
  reports: [
    { id: "rp1", slotId: "s7", bookingId: "bk3", passId: "ps1", memberId: "m1", member: "김지은", status: "pending", method: null, label: "회원 확인 기다림", at: "8/16 12:01 보고", deducted: false, lineId: null },
    { id: "rp5", slotId: "s10", bookingId: "bkA21", passId: "ps6", memberId: "m3", member: "이하늘", status: "pending", method: null, label: "회원 확인 기다림", at: "8/17 10:05 보고", deducted: false, lineId: null },
    { id: "rp2", slotId: null, bookingId: null, passId: "ps4", memberId: "m2", member: "박서준", desc: "8/13 (목) 19:00 PT", status: "confirmed", method: "qr", label: "확인 완료", at: "8/13 20:12 확인", deducted: true, lineId: "sl3" },
    { id: "rp3", slotId: null, bookingId: null, passId: "ps6", memberId: "m3", member: "이하늘", desc: "8/12 (수) 18:00 PT", status: "auto", method: "auto", label: "자동 확인", at: "8/13 18:00", deducted: true, lineId: "sl4" },
    { id: "rp4", slotId: null, bookingId: null, passId: "ps8", memberId: "m4", member: "최민아", teacherId: "t1", desc: "8/11 (화) 06:30 크로스핏", status: "disputed", method: null, label: "이의", at: "8/12 09:30 접수", deducted: true, lineId: "sl12" },
    // 노쇼 데모 시드 (형 확정 08-17) — noshow=이의 시 센터 중재 분기, teacherId·date·unitPrice=보상 정산·기한 계산용
    { id: "rp6", slotId: null, bookingId: null, passId: "ps10", memberId: "m6", member: "한소라", desc: "8/5 (수) 10:00 필라테스 기구 초급", teacherId: "t2", date: "2026-08-05", lessonTime: "10:00", classTitle: "필라테스 기구 초급", unitPrice: 35000, noshow: true, status: "noshow_final", method: "auto", autoFinal: true, label: "결석(노쇼) 처리 · 이의 없이 자동 확인", at: "8/5 11:05 보고 · 8/12 이의 없이 자동 확인", deducted: true, lineId: null },
    { id: "rp7", slotId: null, bookingId: null, passId: "ps11", memberId: "m7", member: "오세훈", desc: "8/12 (수) 10:00 필라테스 기구 초급", teacherId: "t2", date: "2026-08-12", lessonTime: "10:00", classTitle: "필라테스 기구 초급", unitPrice: 30000, noshow: true, status: "noshow_wait", method: null, label: "결석(노쇼) 보고 · 이의기간", at: "8/12 11:10 보고", deducted: false, lineId: null },
  ],

  // 센터 정책 (02 문서) — 예약·수업권엔 스냅샷으로 소급 안 됨
  policy: {
    waitlist: true,             // P4-3 예약대기 허용
    waitlistPromote: "auto",    // P4-4 자동(순번)/manual
    cancelMode: "conditional",  // P5-1 불가|conditional
    cancelHours: 24,            // P5-2
    noshowDeduct: true,         // P5-4 노쇼 차감 여부
    // P5-4b 형 확정(2026-08-17): teacher_report=보고→회원 즉시 통지→이의기간(P7-4) 무이의 시 자동 확정·차감,
    // 이의 건만 센터 중재. center_only=센터만 판정(대안 옵션). 이의기간 길이는 disputeDays(센터별, 기본 7일).
    noshowActor: "teacher_report",
    quickScope: "valid",        // P6-4 «회원 지정» 표시 범위: valid(유효 수업권 보유자만)/all/mine(담당만)
    // v2.59 P5-5 형 확정(2026-09-06): 멤버십 «유효 기준»을 센터가 고른다.
    //   class_date(기본) = 수업일 기준 — 멤버십 만료 뒤 날짜의 수업은 예약 불가.
    //   booking_date    = 예약일 기준 — 예약하는 시점에 유효하면 만료 뒤 수업도 허용(v2.58까지의 동작).
    passValidBasis: "class_date",
    // v2.64 §1-C (형 확정 09-17 «공휴일 자동 제외 금지»): 이 토글은 «자동 제외»가 아니다.
    // 켜면 «수업 만들기»·«반복 설정»의 공휴일 건너뛰기 체크박스 기본값만 체크로 바뀐다 —
    // 켜져 있어도 사람이 확인 화면을 거쳐야 실제로 빠진다. ⛔여기에 자동 제외 로직을 붙이지 마라.
    holidaySkipDefault: false,
    signPrivate: true,          // P7-1 개인수업 수강확인 필수
    signGroup: false,           // P7-1 그룹수업
    methodApp: true, methodQr: true, // P7-2 (v2.13: PIN 전면 폐지 → 현장 일회용 QR)
    autoConfirmHours: 24,       // P7-3 (0=사용 안 함)
    autoWarnRate: 30,           // P7-5 자동확정 비율 경고 임계 %
    disputeDays: 7,             // P7-4
    // P9-1 형 확정(2026-08-17): 노쇼 보상은 센터별 설정 — none(없음·기본)/support(지원)
    noshowReward: "none",
    noshowRewardPrice: "normal", // 단가: normal(정상=수업권 회당 단가)/custom(별도 지정)
    noshowRewardCustom: 20000,   // 별도 단가(원) — customMode:"amount"일 때 사용
    // 별도 단가 방식: amount(고정 금액·원)/percent(수업료의 %). 키 없음=amount(v2.4까지 저장분 하위 호환).
    noshowRewardCustomMode: "amount",
    noshowRewardPercent: 30,     // percent 모드: 회당 단가(정상 단가)의 n% (0~100), 원 단위 반올림
    noshowRewardPush: "auto",    // 샐리 전달: auto(special rewardCodes push)/manual(샐리 수동 체크)
    // P2-2 수업 개설·관리 권한: 센터가 지정한 선생님만. 비우면 수업 개설·관리는 센터만 가능.
    // 2026-08-19 형 확정: «자격 멤버십»(멤버십 보유로 권한 자동 부여) 경로 폐기 — productIds 키 삭제.
    classAuth: { memberIds: ["m9"] }, // 박코치=센터 지정 (이필라=미지정 → 권한 없음 화면 데모)
    // P2-2b (v2.3) 선생님별 «지정 가능 회원 범위» — 키 없음 또는 mode:"all"=전체 회원(기본, v2.2까지 동작과 동일).
    // custom: productIds(멤버십 단위 전체) ∪ memberIds(멤버십 하위 개별 선택 회원). 수업 만들기 «지정 회원»·«바로 확정» 목록에 적용.
    teacherScope: {
      t2: { mode: "custom", productIds: ["pr3"], memberIds: ["m2"] }, // 이필라: 필라테스 그룹 20회 전체 + 개별 박서준 (데모 시드)
    },

    // ══ v2.65 정산 기준·조정 (설계서② 0-5·1-3 / 설계서① 1·2장) ══
    // 부가세 계산 방식 — included(기본) = 결제수단이 정산에 영향을 주지 않는다(settleBase = unitPrice).
    // excluded = 카드·현금영수증 발행분만 /1.1 해서 «정산 기준 회당 단가»를 판매 시점에 한 번 확정한다.
    vatMode: "included",
    // 확정분(=샐리 전송 완료) 차액 처리. adjust(기본)=다음 정산에 조정 라인 / ignore=차액 포기(이력만).
    adjustPolicy: "adjust",
    // 소액 조정 생략 — 형 확정 09-17 «비대칭»: 깎는 건 임계값 미만이면 생략, 주는 건 항상 반영.
    //   none=생략 없음 / symmetric=양방향 생략 / asymmetric=기본(깎는 것만 생략)
    // ⚠️판정 단위는 «pass 1건 합계»다 — 회차별로 쪼개 판정하면 10회권 4만원대가 전부 빠져나간다.
    smallAdjMode: "asymmetric",
    smallAdjThreshold: 10000,
    // ══ v2.65 환불 (설계서② 2-4) ══
    // 이용분 공제 기준: sale(기본·실구매 단가 = 회원에게 유리·분쟁 적음) / list(정가 단가)
    refundDeductBasis: "sale",
    refundPenaltyRate: 10,   // 위약금률 % (0~10)
    // ══ v2.65 일시정지 (설계서② 2-8 · 형 확정 09-20 «이번 범위에 포함») ══
    // 연 최대 정지 일수·최소 단위. 🔴정지는 회차를 움직이지 않으므로 정산 라인을 만들지 않는다.
    freezeMaxDays: 60,
    freezeMinDays: 7,
  },

  // v2.28 «매주 반복 수업 자동 개설» (형 확정 2026-08-19) / v2.34 «자리 열어두고 신청 받기» 전용화 (형 확정 2026-08-20)
  // 반복 «규칙»은 원본 1건, 회차는 규칙에서 파생 생성(롤링 8주). 회차를 지워도 규칙은 남는다.
  // 반복은 항상 «자리를 여는» 동작만 한다 — 예약은 회원이 «수업 예약»에서 직접 넣는다(fill·memberIds 필드 폐기).
  // endMode: until(중단할 때까지) | date(종료일 지정, endDate까지)
  // skips: «이번만 건너뛰기»한 날짜 — 재생성 때 다시 만들지 않는다(공휴일·휴무 예외).
  recurs: [
    { id: "rc1", classId: "c1", weekdays: [1, 3], time: "10:00",
      startDate: "2026-08-17", endMode: "until", endDate: null, active: true, skips: [], createdAt: "2026-08-17 12:00" },
    // 종료일 지정 데모 — 2026-09-05까지만 회차를 만든다.
    { id: "rc2", classId: "c3", weekdays: [2, 5], time: "06:30",
      startDate: "2026-08-17", endMode: "date", endDate: "2026-09-05", active: true, skips: [], createdAt: "2026-08-17 12:00" },
    // v2.34 대체 경로 데모 — c6(예약 가능 회원=한소라 지정)의 «전용 반복». 예약 시드는 없다:
    // 회원이 «수업 예약»에서 직접 신청해 채워지는 흐름이 이 시드의 요점.
    { id: "rc3", classId: "c6", weekdays: [2], time: "19:00",
      startDate: "2026-08-17", endMode: "until", endDate: null, active: true, skips: [], createdAt: "2026-08-17 12:00" },
  ],
  // v2.34: «확정 보류» 폐기로 현재 쓰는 kind가 없다. 배열 자체 제거는 형 판단 대기 — 알림 확장 여지가 있어 남겨 둔다.
  notices: [],
  // v2.64 §3 (형 확정 09-17 «통보만, 동의 없음»): 회원에게 남는 알림 레코드.
  // 지금까지는 토스트 문구뿐이라 회원 화면엔 아무것도 안 남았다. kind: recur_weekday | recur_time | recur_skip
  // ⛔동의·수락 필드를 만들지 마라 — 통보 전용이다(형 확정).
  alerts: [],
  // v2.77 (형 12-16 «A안ㄱ»): 센터 관리자에게 가는 알림 — 지금은 «선생님이 이 회차 쉬기» 한 종류(kind: teacher_off).
  // { id, centerId, kind, title, body, slotId, classId, teacherId, reason, at, ack } · 센터 홈 «해야 할 일»에 «확인했어요»까지 남는다.
  cAlerts: [],
  // v2.64 §4: 8주 롤링 실행 로그 (실행 시각·처리 규칙 수·생성 회차 수·실패 규칙 id). 최근 20건만 유지.
  rollLog: [],
  // 롤링 기준일 — 실서비스는 «오늘». 프로토타입은 데모 버튼으로 한 주씩 밀어 롤링을 눈으로 확인한다.

  // 정산 라인 (8월) — 수강확인 성립 tx마다 1행. status: eligible|held(이의 보류)|removed(인용·무효화)
  // v2.30 A2: bookingId(멱등키)·slotId·lessonDate·lessonTime·classTitle·listPrice가 정식 컬럼 (desc는 표시 전용).
  slines: [],

  // v2.30 A3: 보고·확인·이의 전이 append-only 로그 (04 원칙3의 프로토타입 대응물).
  // 실서비스는 completion_reports / attend_confirmations / disputes 3테이블 + 해시체인으로 분리한다.
  repEvents: [],

  // ══ v2.65 환불 레코드 (설계서② 2-3) — append-only ══
  // 🔴pass 본체(purchasePrice·total·unitPrice·listPrice)는 영구히 수정하지 않는다. 스냅샷 원칙 그대로다.
  // 잘못 처리한 환불은 «삭제»가 아니라 voidedAt + admin_adjust 원장 행으로 상쇄한다.
  refunds: [],

  // ══ v2.65 감사 로그 (설계서① 1장 «필수 부가사항» / 설계서② 1-4) — append-only ══
  // 조정 라인을 «생략»했을 때도 반드시 여기엔 남는다. 생략은 «없던 일로 한다»가 아니다.
  audits: [],
};

// ── v2.30 A5: 협상 호환 뷰 (⚠️ 이식 금지 — 프로토타입·기존 검증 스크립트 호환용) ──
// DB.negos 가 단일 저장소다. DB.arranges / DB.proposals 는 initiator로 나눈 라이브 투영이고,
// push는 negos로 위임된다(초기값 initiator·kind 주입). 실서비스는 schedule_negotiations 한 테이블만 둔다.
(function negoViews() {
  const D = window.DB;
  const mkView = (initiator, defKind) => new Proxy([], {
    get(_t, k) {
      if (k === "push") {
        return (...items) => {
          items.forEach((it) => D.negos.push(Object.assign({ initiator, kind: defKind }, it)));
          return D.negos.filter((n) => n.initiator === initiator).length;
        };
      }
      const arr = D.negos.filter((n) => n.initiator === initiator);
      const v = arr[k];
      return typeof v === "function" ? v.bind(arr) : v;
    },
  });
  const mView = mkView("member", "request"), tView = mkView("teacher", "slot");
  Object.defineProperty(D, "arranges", { get: () => mView, configurable: true });
  Object.defineProperty(D, "proposals", { get: () => tView, configurable: true });
})();

// 8월 기확정분 시드 — 박코치(t1): PT 11회(자동 4) + 크로스핏 1회(이의로 보류), 이필라(t2): 필라테스 18회(자동 1)
// v2.9: 라인 단가 = 각 회원 수업권(pass)의 구매 시점 스냅샷 — 회원별·등록시기별로 다르다 (일괄 단가 시드 폐기).
//   t1: PT 10회(100,000원) vs PT 20회(90,000원) 혼재. t2: 정가 30,000·35,000원 vs 할인 24,000원(ps9) 혼재.
(function seedSlines() {
  const L = window.DB.slines;
  const passOf = (pid) => window.DB.passes.find((p) => p.id === pid);
  // v2.30 A2: 라인은 lessonDate·lessonTime·classTitle·bookingId를 정식 컬럼으로 갖는다.
  //   desc는 «표시 전용»으로 강등 — 월 필터·정산 캘린더·엑셀은 전부 컬럼을 읽는다(문자열 역파싱 폐기).
  //   시드는 예약 레코드가 없는 과거분이라 bookingId=null — 실서비스에선 NOT NULL·UNIQUE(멱등키).
  // v2.30 C4: listPrice도 라인 스냅샷 — 할인 여부 판정이 라이브 pass 조회에 의존하지 않게.
  const mk = (id, tid, mid, name, pid, date, time, title, desc, method, auto, status, bookingId) => {
    const p = passOf(pid);
    L.push({ id, bookingId: bookingId || null, slotId: null, lessonDate: date, lessonTime: time, classTitle: title,
      teacherId: tid, memberId: mid, member: name, passId: pid, passName: p.name, desc,
      unitPrice: p.unitPrice, listPrice: p.listPrice != null ? p.listPrice : null,
      listUnitPrice: p.listPrice != null ? Math.floor(p.listPrice / p.total) : null,
      method, auto, status, pushed: false, pushId: null });
  };
  const t1pt = [
    ["m2", "박서준", "ps4", "2026-08-02", "11:00", "PT", "8/2 (일) 11:00 PT", "qr", false],
    ["m3", "이하늘", "ps6", "2026-08-03", "18:00", "PT", "8/3 (월) 18:00 PT", "app", false],
    ["m2", "박서준", "ps4", "2026-08-13", "19:00", "PT", "8/13 (목) 19:00 PT", "qr", false], // sl3 = rp2
    ["m3", "이하늘", "ps6", "2026-08-12", "18:00", "PT", "8/12 (수) 18:00 PT", "auto", true],  // sl4 = rp3
    ["m1", "김지은", "ps1", "2026-08-02", "11:00", "PT", "8/2 (일) PT", "app", false],
    ["m1", "김지은", "ps1", "2026-08-06", "11:00", "PT", "8/6 (목) PT", "app", false],
    ["m2", "박서준", "ps4", "2026-08-07", "19:00", "PT", "8/7 (금) 19:00 PT", "auto", true],
    ["m3", "이하늘", "ps6", "2026-08-08", "18:00", "PT", "8/8 (토) 18:00 PT", "app", false],
    ["m1", "김지은", "ps1", "2026-08-13", "11:00", "PT", "8/13 (목) PT", "qr", false],
    ["m2", "박서준", "ps4", "2026-08-14", "19:00", "PT", "8/14 (금) 19:00 PT", "auto", true],
    ["m3", "이하늘", "ps6", "2026-08-15", "18:00", "PT", "8/15 (토) 18:00 PT", "auto", true],
  ];
  t1pt.forEach(([mid, name, pid, date, time, title, desc, method, auto], i) => mk("sl" + (i + 1), "t1", mid, name, pid, date, time, title, desc, method, auto, "eligible"));
  mk("sl12", "t1", "m4", "최민아", "ps8", "2026-08-11", "06:30", "크로스핏", "8/11 (화) 06:30 크로스핏", "auto", false, "held");
  // 필라테스 기구 초급 — 실제 수강 회원 6명 로테이션 ×3주. m5(정우람)=할인 24,000원이 정가 회원들과 같은 명세에 섞인다.
  const t2roster = [
    ["m1", "김지은", "ps2"],  // 35,000
    ["m2", "박서준", "ps5"],  // 35,000
    ["m3", "이하늘", "ps7"],  // 30,000
    ["m4", "최민아", "ps8"],  // 30,000
    ["m5", "정우람", "ps9"],  // 24,000 (할인 등록)
    ["m6", "한소라", "ps10"], // 35,000
  ];
  for (let i = 0; i < 18; i++) {
    const [mid, name, pid] = t2roster[i % 6];
    const day = 3 + Math.floor(i / 3);
    // v2.77 (선생님 I10): 시간이 빠진 명세 줄이 있었다 — 체험 데이터에 수업 시각(오전 10:00)을 채움
    mk("sl" + (13 + i), "t2", mid, name, pid, `2026-08-0${day}`, "10:00", "필라테스 기구 초급",
      `8/${day} 필라테스 기구 초급`, i === 5 ? "auto" : "app", i === 5, "eligible");
  }
})();

// ══ v2.40: 지난 달 정산 시드 (2026-06·07) ══
// 왜: 정산 화면에 월 이동을 붙여도 데이터가 8월 한 달뿐이면 «이동은 되는데 늘 빈 화면»이라 검증이 불가능하다.
//   ① 07월 = 전액 샐리 전송 완료 → 다시 열었을 때 «전송 완료» 표시·버튼 없음을 확인하는 달
//   ② 06월 = 일부만 전송 → «추가 N회 보내기» + 이전 전송 이력 경고를 확인하는 달 (보류 1건 포함)
//   ③ 05월 = 데이터 없음 → 빈 상태 문구를 확인하는 달
// 주의: autoStats(자동확정 비율 경고)는 전 기간 집계다. 시드가 비율을 흔들면 센터 홈 배너가 조용히 사라진다.
//   t1은 임계 30%를 겨우 넘는 31%라, 지난 달분도 같은 비율(자동확정 3/9·2/6)로 맞춰 배너를 보존한다.
(function seedPastSettlement() {
  const DB = window.DB, L = DB.slines;
  const DOWK = ["일", "월", "화", "수", "목", "금", "토"];
  const passOf = (pid) => DB.passes.find((p) => p.id === pid);
  const mkp = (id, tid, mid, name, pid, date, time, title, method, auto, status, pushId) => {
    const p = passOf(pid);
    const d = new Date(date + "T12:00:00+09:00");
    L.push({ id, bookingId: null, slotId: null, lessonDate: date, lessonTime: time, classTitle: title,
      teacherId: tid, memberId: mid, member: name, passId: pid, passName: p.name,
      desc: `${d.getUTCMonth() + 1}/${d.getUTCDate()} (${DOWK[d.getUTCDay()]})${time ? ` ${time}` : ""} ${title}`,
      unitPrice: p.unitPrice, listPrice: p.listPrice != null ? p.listPrice : null,
      listUnitPrice: p.listPrice != null ? Math.floor(p.listPrice / p.total) : null,
      method, auto, status, pushed: !!pushId, pushId: pushId || null });
  };
  let n = 0;
  const id = () => "slp" + ++n;

  // v2.71 QA E4: 김지은 ps1 은 7/30 구매라 그 전 날짜 정산 줄이 붙으면 «구매일보다 앞선 정산»이 된다 — 지난달 PT 줄은 이하늘(ps6)로 귀속.
  // ── 2026-07 · 전액 전송 완료 ──
  const P7T1 = "sly_t1_202607_1", P7T2 = "sly_t2_202607_1";
  [["m2", "박서준", "ps4", "2026-07-02", "19:00", "app", false],
   ["m3", "이하늘", "ps6", "2026-07-03", "18:00", "app", false],
   ["m3", "이하늘", "ps6", "2026-07-07", "18:00", "qr", false],
   ["m2", "박서준", "ps4", "2026-07-09", "19:00", "auto", true],
   ["m3", "이하늘", "ps6", "2026-07-14", "18:00", "app", false],
   ["m3", "이하늘", "ps6", "2026-07-16", "18:00", "app", false],
   ["m2", "박서준", "ps4", "2026-07-21", "19:00", "auto", true],
   ["m3", "이하늘", "ps6", "2026-07-23", "18:00", "auto", true],
   ["m3", "이하늘", "ps6", "2026-07-28", "18:00", "qr", false],
  ].forEach(([mid, nm, pid, date, time, method, auto]) =>
    mkp(id(), "t1", mid, nm, pid, date, time, "PT", method, auto, "eligible", P7T1));

  const R7 = [["m1", "김지은", "ps2"], ["m2", "박서준", "ps5"], ["m3", "이하늘", "ps7"],
    ["m4", "최민아", "ps8"], ["m5", "정우람", "ps9"], ["m6", "한소라", "ps10"]];
  [6, 8, 10, 13, 15, 17, 20, 22, 24, 27, 29].forEach((day, i) => {
    const [mid, nm, pid] = R7[i % 6];
    mkp(id(), "t2", mid, nm, pid, `2026-07-${String(day).padStart(2, "0")}`, "07:00", "필라테스 기구 초급",
      i === 3 || i === 8 ? "auto" : "app", i === 3 || i === 8, "eligible", P7T2);
  });

  // ── 2026-06 · 일부만 전송 (앞 4회 전송 완료, 뒤 2회 미전송) + 보류 1건 ──
  const P6T1 = "sly_t1_202606_1";
  [["m2", "박서준", "ps4", "2026-06-03", "19:00", "app", false, P6T1],
   ["m3", "이하늘", "ps6", "2026-06-05", "18:00", "auto", true, P6T1],
   ["m3", "이하늘", "ps6", "2026-06-10", "18:00", "qr", false, P6T1],
   ["m2", "박서준", "ps4", "2026-06-12", "19:00", "app", false, P6T1],
   ["m3", "이하늘", "ps6", "2026-06-24", "18:00", "auto", true, null],
   ["m3", "이하늘", "ps6", "2026-06-26", "18:00", "app", false, null],
  ].forEach(([mid, nm, pid, date, time, method, auto, pid2]) =>
    mkp(id(), "t1", mid, nm, pid, date, time, "PT", method, auto, "eligible", pid2));
  mkp(id(), "t1", "m4", "최민아", "ps8", "2026-06-17", "06:30", "크로스핏", "app", false, "held", null);

  [4, 9, 16, 18, 25].forEach((day, i) => {
    const [mid, nm, pid] = R7[i % 6];
    mkp(id(), "t2", mid, nm, pid, `2026-06-${String(day).padStart(2, "0")}`, "07:00", "필라테스 기구 초급",
      i === 2 ? "auto" : "app", i === 2, "eligible", null);
  });
})();

// v2.4 대규모 회원 시드 — 총 3,000명 (형 지적 08-17: 수천 명 센터에서 칩 전체 나열 UI 불가 → 검색 기반 선택 UI 검증용).
// 기명 데모 회원(m1~m10)·시나리오는 그대로 유지. LCG 결정적 생성 — 새로고침·테스트 간 동일 데이터.
(function seedScaleMembers() {
  const M = window.DB.members, P = window.DB.passes, prods = window.DB.products;
  const demoNames = new Set(M.map((m) => m.name));
  const SUR = "김이박최정강조윤장임한오서신권황안송전홍고문양손배백허유남심노하곽성차주우구민류";
  const GA = "지민서예도하주윤채현수시은태정소연재영준";
  const GB = "안은호원우연아영준희린솔빈결담율찬경환";
  let rng = 20260817;
  // 상위 비트 사용 — LCG 하위 비트는 주기가 짧아 % n 시 분포가 심하게 쏠림
  const rnd = (n) => ((rng = (rng * 1103515245 + 12345) % 2147483648), Math.floor((rng / 2147483648) * n));
  const EXPIRES = ["2026-09-15", "2026-10-20", "2026-11-30", "2026-12-31"];
  for (let i = 1; i <= 2990; i++) {
    let name = SUR[rnd(SUR.length)] + GA[rnd(GA.length)] + GB[rnd(GB.length)];
    while (demoNames.has(name)) name = SUR[rnd(SUR.length)] + GA[rnd(GA.length)] + GB[rnd(GB.length)];
    const s7 = String(i).padStart(7, "0");
    const m = { id: "gm" + i, name, phone: "010-7000-" + String(1000 + i).padStart(4, "0") }; // 시안 번호는 가짜 규칙(010-7000-…) 1001~3990
    M.push(m);
    const roll = rnd(100);
    if (roll < 28) continue; // 28%는 수업권 미보유 (유효 수업권 필터 검증용)
    const npass = roll >= 88 ? 2 : 1;
    for (let k = 0; k < npass; k++) {
      // v2.72: 대량 시드는 기본 상품 4종(pr1~pr4)만 — 구독·공유 상품(pr5·pr6)은 기명 데모 수업권(ps_sub1·ps_sh1)으로만 보여준다(결정적 난수열도 v2.71 과 동일하게 유지).
      const basePr = prods.filter((x) => !x.billing && !x.shared);
      const pr = basePr[rnd(basePr.length)];
      const expired = rnd(100) < 6; // 일부는 기간 만료 (만료 필터 검증용)
      const expiresAt = pr.validityDays == null ? null : expired ? "2026-08-01" : EXPIRES[rnd(EXPIRES.length)];
      P.push({ id: "gps" + i + "_" + k, memberId: m.id, productId: pr.id, name: pr.name, kind: pr.kind,
        total: pr.sessions, unitPrice: Math.floor(pr.price / pr.sessions), purchasePrice: pr.price, listPrice: pr.price, expiresAt, remaining: 1 + rnd(pr.sessions) });
    }
  }
})();

// v2.7 선생님 대규모 시드 — 32명 추가(총 34명, 직군 혼합. 형 지적 08-17: 선생님 수십 명 센터에서
// 정책 화면 P2-2·P2-2b가 표현 불가 → 검색·요약형 UI 검증용). 기명 데모(박코치 t1·이필라 t2)와
// 시나리오 시드(classAuth·teacherScope t2)는 그대로 유지. LCG 결정적 생성 — 새로고침·테스트 간 동일.
(function seedScaleTeachers() {
  const T = window.DB.teachers, M = window.DB.members, P = window.DB.passes;
  const used = new Set(M.map((m) => m.name));
  T.forEach((t) => used.add(t.name));
  const SUBJ = ["PT", "필라테스", "요가", "크로스핏", "수영", "GX"];
  const SUR = "김이박최정강조윤장임한오서신권황안송전홍고문양손배백허유남심노하곽성차주우구민류";
  const GA = "지민서예도하주윤채현수시은태정소연재영준";
  const GB = "안은호원우연아영준희린솔빈결담율찬경환";
  let rng = 20260818;
  // 상위 비트 사용 — LCG 하위 비트는 주기가 짧아 % n 시 분포가 심하게 쏠림
  const rnd = (n) => ((rng = (rng * 1103515245 + 12345) % 2147483648), Math.floor((rng / 2147483648) * n));
  for (let i = 3; i <= 34; i++) {
    let name = SUR[rnd(SUR.length)] + GA[rnd(GA.length)] + GB[rnd(GB.length)];
    while (used.has(name)) name = SUR[rnd(SUR.length)] + GA[rnd(GA.length)] + GB[rnd(GB.length)];
    used.add(name);
    const s4 = String(i).padStart(4, "0");
    const mid = "gtm" + i;
    M.push({ id: mid, name, phone: "010-7000-" + String(100 + i).padStart(4, "0"), staff: true }); // 0103~0134
    T.push({ id: "gt" + i, name, subject: SUBJ[rnd(SUBJ.length)], memberId: mid });
    // 일부 선생님 계정도 회원으로서 수업권(pr3) 보유 — 정산·예약 자격 데모용(개설 권한과 무관)
    if (i % 11 === 0) P.push({ id: "gtps" + i, memberId: mid, productId: "pr3", name: "필라테스 그룹 20회", kind: "group",
      total: 20, unitPrice: 30000, purchasePrice: 600000, listPrice: 600000, expiresAt: "2026-12-31", remaining: 20 });
  }
  // P2-2b 범위 시드 — 리스트 요약 표기가 다양하게 보이도록 (gt5=멤버십 2개, gt12=개별 회원 5명)
  const TS = window.DB.policy.teacherScope;
  TS.gt5 = { mode: "custom", productIds: ["pr1", "pr2"], memberIds: [] };
  TS.gt12 = { mode: "custom", productIds: [], memberIds: ["gm1", "gm2", "gm3", "gm4", "gm5"] };
})();

// ── v2.18 케이스 시드 (형 지시 08-18: 최대한 여러 케이스 더미 데이터 → QA 검증) ──
// UI가 지원하지만 그동안 시드에 없어 화면으로 확인 불가였던 상태를 전부 노출한다.
// ⚠️ 대규모 LCG 시드(위 2개 IIFE) 뒤에서 실행 — products/members 배열 길이를 앞에서 바꾸면
// 난수 소비가 달라져 3,000명 데이터가 통째로 바뀌므로 반드시 이 위치에 append만 한다.
(function seedCases() {
  const D = window.DB;

  // 상품: 이벤트 할인가(salePrice) — 구매 화면 §2-3 조건부 이벤트 문법(빨간 캡·취소선·원형 배지) 실데이터
  D.products.push({ id: "pr5", name: "PT 30회 (이벤트)", kind: "private", sessions: 30,
    price: 2700000, salePrice: 2400000, validityDays: 180 });

  // 수업권(m1): 이용 정지(frozen) · 횟수 소진(exhausted) — 카드 «예약에 쓸 수 없어요» 상태 2종
  D.passes.push(
    // v2.65: 정지 «중»인 권 — freezes[] 마지막 행이 열려 있고(endedAt 없음), expiresAt은 아직 안 밀렸다.
    // 연장은 «해제 시점»에 실제 정지 일수만큼 한 번만 일어난다(planTo는 예정일일 뿐 근거가 아니다).
    { id: "ps14", memberId: "m1", productId: "pr2", name: "PT 20회", kind: "private", status: "frozen",
      total: 20, unitPrice: 90000, purchasePrice: 1800000, listPrice: 1800000, expiresAt: "2026-12-01", remaining: 19,
      freezes: [{ id: "fz0", from: "2026-09-10", planTo: "2026-10-09", days: 30, reason: "health",
        memo: "무릎 재활 기간", at: "2026-09-10 11:20", by: "center", endedAt: null, extendedDays: 0 }] },
    { id: "ps15", memberId: "m1", productId: "pr4", name: "필라테스 그룹 10회 (무기한)", kind: "group",
      total: 10, unitPrice: 35000, purchasePrice: 350000, listPrice: 350000, expiresAt: null, remaining: 0 },
  );

  // 폐강 수업 — 수업 관리 «폐강» 배지·사유, 회원 예약엔 «폐강으로 취소» 케이스로 연결
  D.classes.push({ id: "c4", title: "저녁 스트레칭 클래스", teacherId: "t2", kind: "group", capacity: 8,
    schedule: "fixed", scheduleLabel: "매주 금 19:00", duration: 50,
    eligibility: "pass", eligibleProductIds: ["pr3", "pr4"], memberIds: [], status: "closed",
    closedReason: "선생님 사정으로 수업 종료", closedAt: "2026-08-13 18:00" });

  // 지난 회차 — 회원(m1) «지난 예약» 상태 전 종류용 (센터 예약현황의 하드코딩 날짜 밖이라 다른 화면 영향 없음)
  D.slots.push(
    { id: "s11", classId: "c1", date: "2026-08-03", time: "10:00", status: "done" },
    { id: "s12", classId: "c1", date: "2026-08-10", time: "10:00", status: "done" },
    { id: "s13", classId: "c2", date: "2026-08-14", time: "11:00", status: "done", adhoc: true },
    { id: "s14", classId: "c2", date: "2026-08-09", time: "11:00", status: "done", adhoc: true },
    { id: "s15", classId: "c1", date: "2026-08-12", time: "10:00", status: "done" },
    { id: "s16", classId: "c1", date: "2026-08-05", time: "10:00", status: "done" },
    { id: "s17", classId: "c4", date: "2026-08-22", time: "19:00", status: "scheduled" },
    { id: "s18", classId: "c3", date: "2026-08-14", time: "06:30", status: "done" },
    { id: "s19", classId: "c3", date: "2026-08-25", time: "06:30", status: "scheduled" }, // 대기 승격(bkB9)용 — 기존 회차 좌석 불변
  );
  const SNAP = { cancelHours: 24, cancelMode: "conditional" };
  D.bookings.push(
    { id: "bkB1", slotId: "s11", memberId: "m1", passId: "ps2", status: "noshow_final", policySnap: SNAP },   // 노쇼 확정 (-1회)
    { id: "bkB2", slotId: "s12", memberId: "m1", passId: "ps2", status: "restored", policySnap: SNAP },      // 이의 인정 · 복원
    { id: "bkB3", slotId: "s13", memberId: "m1", passId: "ps1", status: "confirmed", policySnap: SNAP },     // 수강 완료 (이의기간 내 → «이의» 버튼)
    { id: "bkB4", slotId: "s14", memberId: "m1", passId: "ps1", status: "forfeited", policySnap: SNAP },     // 기한 위반 취소 (-1회)
    { id: "bkB5", slotId: "s15", memberId: "m1", passId: "ps2", status: "canceled", cancelBy: "center", policySnap: SNAP }, // 센터 취소
    { id: "bkB6", slotId: "s16", memberId: "m1", passId: "ps2", status: "canceled", policySnap: SNAP },      // 본인 취소
    { id: "bkB7", slotId: "s17", memberId: "m1", passId: "ps2", status: "class_closed", closeReason: "선생님 사정으로 수업 종료", policySnap: SNAP }, // 폐강으로 취소
    { id: "bkB8", slotId: "s18", memberId: "m1", passId: "ps2", status: "noshow_wait", policySnap: SNAP },   // 노쇼 보고됨 · 이의 가능 (홈 배너·탭 배지)
    { id: "bkB9", slotId: "s19", memberId: "m1", passId: "ps2", status: "booked", promoted: true, policySnap: SNAP }, // 예약 확정 (대기 승격)
  );

  // 일정 요청(m1·PT 1:1): 대기 · 수락 · 거절(사유) · 요청 취소 — 회원 화면에서 4상태 전부
  // v2.30 A5: 협상 단일 엔티티 — kind/teacherId 명시, 거절 사유는 declineReason(제안과 같은 어휘), 철회는 canceledBy
  D.arranges.push(
    { id: "ar5", kind: "request", classId: "c2", teacherId: "t1", memberId: "m1", passId: "ps1", date: "2026-08-20", time: "18:00",
      status: "pending", note: "퇴근 후 저녁 시간 희망해요", at: "2026-08-16 18:20" },
    // v2.29 §A1-5: 답변이 도착한 조율은 «해야 할 일»에 뜬다 — 시드분은 이미 본 이력이므로 seen 처리
    { id: "ar2", kind: "request", classId: "c2", teacherId: "t1", memberId: "m1", passId: "ps1", date: "2026-08-22", time: "10:00",
      status: "accepted", seen: true, note: "주말 오전이면 좋아요", at: "2026-08-15 09:10" },
    { id: "ar3", kind: "request", classId: "c2", teacherId: "t1", memberId: "m1", passId: "ps1", date: "2026-08-19", time: "07:00",
      status: "declined", seen: true, declineReason: "이른 시간엔 다른 수업이 있어요", at: "2026-08-14 18:40" },
    { id: "ar4", kind: "request", classId: "c2", teacherId: "t1", memberId: "m1", passId: "ps1", date: "2026-08-13", time: "20:00",
      status: "canceled", canceledBy: "member", at: "2026-08-12 21:00" },
    // v2.36 §3 데모 — 회원발 «일정 변경 요청»(1:1 전용). 최민아(m4)가 확정 예약 bkA19(8/20 19:00 PT)를
    // 옮겨 달라고 희망 일시 2개를 보낸 상태. 수락하면 예약이 «이동»할 뿐 회차·횟수는 새로 만들어지지 않는다.
    { id: "mc1", kind: "change", classId: "c2", teacherId: "t1", memberId: "m4", bookingId: "bkA19",
      origDesc: "8/20 (목) 19:00", date: "2026-08-21", time: "19:00",
      opts: [{ date: "2026-08-21", time: "19:00" }, { date: "2026-08-22", time: "14:00" }],
      status: "pending", note: "그날 야근이 잡혔어요. 하루만 미룰 수 있을까요?", at: "2026-08-16 22:40" },
  );

  // 보고·수강확인: 노쇼 이의 중재 대기 / 이의 인정 2종(횟수 복원·노쇼 취소) / m1 노쇼 확정·이의기간
  D.reports.push(
    { id: "rp8", slotId: null, bookingId: null, passId: "ps8", memberId: "m4", member: "최민아", desc: "8/13 (목) 10:00 필라테스 기구 초급",
      teacherId: "t2", date: "2026-08-13", lessonTime: "10:00", classTitle: "필라테스 기구 초급", unitPrice: 30000, noshow: true, status: "disputed", method: null,
      disputeReason: "당일 아침에 미리 연락드렸어요", label: "결석(노쇼) 이의 · 센터 판단 대기",
      at: "8/13 11:00 보고 · 8/14 09:12 이의 접수", deducted: false, lineId: null },
    { id: "rp9", slotId: null, bookingId: null, passId: "ps5", memberId: "m2", member: "박서준", desc: "8/4 (화) 06:30 새벽 버닝 크로스핏",
      status: "resolved", method: null, label: "이의 받아들임 · 횟수 복원", at: "8/4 10:12 이의 접수 · 8/5 이의 받아들임",
      deducted: false, lineId: "sl31" },
    { id: "rp10", slotId: null, bookingId: null, passId: "ps9", memberId: "m5", member: "정우람", desc: "8/7 (금) 10:00 필라테스 기구 초급",
      teacherId: "t2", date: "2026-08-07", lessonTime: "10:00", classTitle: "필라테스 기구 초급", unitPrice: 24000, noshow: true, status: "resolved", method: null,
      label: "이의 받아들임 · 결석(노쇼) 취소", at: "8/7 11:20 보고 · 8/9 이의 받아들임", deducted: false, lineId: null },
    { id: "rp11", slotId: "s11", bookingId: "bkB1", passId: "ps2", memberId: "m1", member: "김지은", teacherId: "t2",
      date: "2026-08-03", unitPrice: 35000, noshow: true, status: "noshow_final", method: "auto", autoFinal: true,
      label: "결석(노쇼) 처리 · 이의 없이 자동 확인", at: "8/3 11:02 보고 · 8/10 이의 없이 자동 확인", deducted: true, lineId: null },
    { id: "rp12", slotId: "s18", bookingId: "bkB8", passId: "ps2", memberId: "m1", member: "김지은", teacherId: "t1",
      date: "2026-08-14", unitPrice: 35000, noshow: true, status: "noshow_wait", method: null,
      label: "결석(노쇼) 보고 · 이의기간", at: "8/14 07:40 보고", deducted: false, lineId: null },
    // bkB3(수강 완료)의 확인 기록 — 이의기간 내 이의 시 lineId(sl32)로 정산 라인 보류가 걸리는 경로용
    { id: "rp13", slotId: "s13", bookingId: "bkB3", passId: "ps1", memberId: "m1", member: "김지은",
      status: "confirmed", method: "app", label: "확인 완료", at: "8/14 12:30 확인", deducted: true, lineId: "sl32" },
  );

  // 정산 라인: 이의 인정으로 무효화된 라인(removed — 집계·화면 전 구간 제외) + bkB3 수강 완료분(eligible)
  D.slines.push(
    { id: "sl31", bookingId: null, slotId: null, lessonDate: "2026-08-04", lessonTime: "06:30", classTitle: "새벽 버닝 크로스핏",
      teacherId: "t1", memberId: "m2", member: "박서준", passId: "ps5", passName: "필라테스 그룹 10회 (무기한)",
      desc: "8/4 (화) 06:30 새벽 버닝 크로스핏", unitPrice: 35000, listPrice: 350000, listUnitPrice: 35000, method: "app", auto: false, status: "removed", pushed: false, pushId: null },
    { id: "sl32", bookingId: "bkB3", slotId: "s13", lessonDate: "2026-08-14", lessonTime: "11:00", classTitle: "PT",
      teacherId: "t1", memberId: "m1", member: "김지은", passId: "ps1", passName: "PT 10회",
      desc: "8/14 (금) 11:00 PT", unitPrice: 100000, listPrice: 1000000, listUnitPrice: 100000, method: "app", auto: false, status: "eligible", pushed: false, pushId: null },
  );

  // 원장(m1): 위 케이스와 잔여 횟수가 맞아떨어지게 — ps1=10-5, ps2=10-3+1, ps15=10-10 (전 회차 기록)
  D.ledger.push(
    { passId: "ps2", delta: -1, reason: "noshow_forfeit_auto", detail: "8/3 (월) 필라테스 기구 초급 · 이의 없이 자동 확인", at: "2026-08-10 10:00" },
    { passId: "ps2", delta: -1, reason: "attend", detail: "8/10 (월) 필라테스 기구 초급 · 앱 확인", at: "2026-08-10 11:05" },
    { passId: "ps2", delta: +1, reason: "dispute_restore", detail: "8/10 (월) 필라테스 기구 초급 · 센터 판단", at: "2026-08-12 15:30" },
    { passId: "ps1", delta: -1, reason: "attend", detail: "8/14 (금) PT · 앱 확인", at: "2026-08-14 12:30" },
    { passId: "ps14", delta: +20, reason: "purchase", detail: "PT 20회 · 1,800,000원", at: "2026-07-01 10:00" },
    { passId: "ps14", delta: -1, reason: "attend", detail: "7/15 (수) PT · 앱 확인", at: "2026-07-15 12:00" },
    { passId: "ps15", delta: +10, reason: "purchase", detail: "필라테스 그룹 10회 · 350,000원", at: "2026-06-01 10:00" },
  );
  // v2.30 B1: 잔여 = 원장 합 (검증 게이트) — ps3는 구매 +20만 있고 사용 이력이 없어 잔여 2와 어긋나 있었다.
  // 5/13~8/9 주 2회 수강 18회를 채워 «잔여=Σ원장»을 m1 전 수업권에서 성립시킨다(기간 만료 데모는 그대로).
  ["05-13", "05-17", "05-20", "05-24", "05-27", "05-31", "06-03", "06-07", "06-10",
   "06-14", "06-17", "06-21", "06-24", "06-28", "07-01", "07-05", "07-08", "07-12"].forEach((d) => {
    D.ledger.push({ passId: "ps3", delta: -1, reason: "attend",
      detail: `${Number(d.slice(0, 2))}/${Number(d.slice(3))} 필라테스 그룹 · 앱 확인`, at: `2026-${d} 11:00` });
  });
  // ps15 소진 이력 — 6/3~8/5 주 1회 수강 10회 전부 기록 (마지막 회차에 소진 표기)
  ["06-03", "06-10", "06-17", "06-24", "07-01", "07-08", "07-15", "07-22", "07-29", "08-05"].forEach((d, i) => {
    D.ledger.push({ passId: "ps15", delta: -1, reason: "attend",
      detail: `${Number(d.slice(0, 2))}/${Number(d.slice(3))} 필라테스 · 앱 확인${i === 9 ? " — 마지막 수업, 횟수 소진" : ""}`,
      at: `2026-${d} 11:00` });
  });
})();

// ── v2.22 선생님발 제안 시드 (운영자 확정 08-18: 3기능 전부) ──
// 상태 4종(대기/수락/거절/만료)이 회원·선생님 양쪽 인박스에 모두 보이도록 구성.
// ⚠️ 기존 시드(회차·예약·정산·원장)는 불변 — 수락 시에만 런타임으로 회차·예약이 생긴다.
//    pp5(수락됨)는 기존 s9/bkA20(8/17 14:00 즉석 PT)을 결과 회차로 참조해 데이터 정합 유지.
//    pp6은 제안 일시가 기준 시각(8/17 12:00)보다 과거라 «기한 만료»로 파생 표시된다.
(function seedProposals() {
  window.DB.proposals.push(
    // ① 확정 예약 변경 제안 — bk1(내일 11:00 PT)을 16:00로 (회원 수락 시 예약 이동, 거절 시 기존 유지)
    { id: "pp1", kind: "change", teacherId: "t1", memberId: "m1", classId: "c2", bookingId: "bk1",
      origDesc: "8/18 (화) 11:00", date: "2026-08-18", time: "16:00",
      note: "오전에 센터 행사가 있어 시간을 옮기고 싶어요", status: "pending", at: "2026-08-16 21:10" },
    // ② 빈 시간 새 수업 제안 — 회원 수락 시 예약 생성
    { id: "pp2", kind: "slot", teacherId: "t1", memberId: "m1", classId: "c2",
      date: "2026-08-21", time: "16:00", note: "이 시간이 비어 있어요. 어떠세요?", status: "pending", at: "2026-08-16 21:20" },
    // ③ 일정 요청 거절 + 대안 역제안 — ar3(8/19 07:00 희망 거절) 건의 대안 13:00
    { id: "pp3", kind: "alt", teacherId: "t1", memberId: "m1", classId: "c2", parentId: "ar3",
      date: "2026-08-19", time: "13:00", note: "이른 시간은 어렵고, 점심시간은 가능해요", status: "pending", at: "2026-08-14 18:41" },
    // 거절된 변경 제안 (회원 사유 회신) — 회원·선생님 «처리됨» 표시용
    { id: "pp4", kind: "change", teacherId: "t2", memberId: "m1", classId: "c1", bookingId: "bk4",
      origDesc: "8/19 (수) 10:00", date: "2026-08-19", time: "12:00",
      note: "기구 점검 일정이 잡혀 시간을 옮기려 했어요", status: "declined", declineReason: "그 시간엔 회사에 있어요", at: "2026-08-13 10:00" },
    // 수락된 새 수업 제안 — 결과 회차=기존 s9(오늘 14:00 PT·박서준)
    { id: "pp5", kind: "slot", teacherId: "t1", memberId: "m2", classId: "c2", slotId: "s9",
      date: "2026-08-17", time: "14:00", note: "낮 시간이 비어 있어요. 어떠세요?", status: "accepted", at: "2026-08-15 13:00" },
    // 응답 없이 제안 시간이 지난 건 — «기한 만료» 파생 상태
    { id: "pp6", kind: "slot", teacherId: "t1", memberId: "m1", classId: "c2",
      date: "2026-08-16", time: "18:00", note: "저녁 시간이 비어 있어요.", status: "pending", at: "2026-08-15 20:00" },
    // 거절된 새 수업 제안 (타 회원) — 선생님 «처리됨» 표시용
    { id: "pp7", kind: "slot", teacherId: "t1", memberId: "m3", classId: "c2",
      date: "2026-08-20", time: "15:00", note: "오후 시간이 비어 있어요.", status: "declined", declineReason: "그 주는 휴가예요", at: "2026-08-15 11:00" },
  );
})();

// ── v2.47 커버리지 시드 (운영자 지시 08-29: 구현된 기능을 기본 데이터만으로 전부 육안 확인) ──
// 배경: 회원 화면 [변경 요청] 버튼이 뜨는 «깨끗한 확정 1:1»(진행 중 변경 건 없음)이 시드에 없어
// 형이 버튼을 못 찾는 사고가 있었다. 버튼이 «뜨는» 케이스와 «안 뜨는» 케이스를 나란히 둔다.
//   회원 확정 1:1 3종 대비: bkE1=깨끗([변경 요청]+[취소]) / bk1=선생님 제안 진행 중(안내문) / bkE2=내가 보낸 변경 요청 진행 중(안내문)
//   그 외: bkE3=이의기간 지난 수강완료(이의 버튼 없음, bkB3과 대비) · ar6=만료된 일정 요청 · pp8=철회된 제안 · pp9=수락된 제안(→bkE1)
//   선생님: s43=완료 보고 대기 회차([수업 완료 보고]) · c7=폐강 수업 · rc4=중단된 반복 · s44=따로 옮긴 회차(rc2 8/28→8/27) · s45↔s8=의도한 겹침
//   센터/정산: sl40=할인 재등록+자동확정(t1) · sl41=보류+전송완료(6월 «샐리에서 직접 취소» 배너) · rp14/sl42=이의 기각·센터 확정 · gt20=빈 범위
// ⚠️ LCG 시드 뒤 append 원칙 동일. 기존 항목은 필드 추가(ovOk·skips)만 하고 삭제·수정하지 않는다.
// ⚠️ autoStats 주의: t1 자동확정 비율은 sl40·sl41이 둘 다 auto=true라 31%→35%로 오히려 올라 배너 보존.
(function seedCoverage() {
  const D = window.DB, SNAP = { cancelHours: 24, cancelMode: "conditional" };

  D.slots.push(
    { id: "s40", classId: "c2", date: "2026-08-22", time: "11:00", status: "scheduled", adhoc: true }, // bkE1 (pp9 수락 결과)
    { id: "s41", classId: "c2", date: "2026-08-24", time: "19:00", status: "scheduled", adhoc: true }, // bkE2 (mc2 진행 중)
    { id: "s42", classId: "c2", date: "2026-08-06", time: "11:00", status: "done", adhoc: true },      // bkE3 — 기존 원장 8/6 attend와 결부
    { id: "s43", classId: "c2", date: "2026-08-17", time: "08:00", status: "done", adhoc: true },      // 오늘 아침 종료 · 미보고 → [수업 완료 보고]
    { id: "s44", classId: "c3", date: "2026-08-27", time: "07:30", status: "scheduled", recurId: "rc2", detached: true }, // rc2 8/28(금) 회차를 «이번만» 목 07:30로 옮김
    { id: "s45", classId: "c3", date: "2026-08-20", time: "19:30", status: "scheduled", adhoc: true, ovOk: ["s8"] }, // s8(PT 19:00)과 «의도한 겹침»
  );
  // 의도한 겹침은 양쪽 회차에 기록 (v2.31 §D-2) — 배지·경고는 남고 «해야 할 일»에서만 빠진다
  const s8 = D.slots.find((s) => s.id === "s8");
  s8.ovOk = (s8.ovOk || []).concat("s45");

  D.bookings.push(
    { id: "bkE1", slotId: "s40", memberId: "m1", passId: "ps1", status: "booked", policySnap: SNAP },    // ★ 깨끗한 확정 1:1 — [변경 요청]+[취소]
    { id: "bkE2", slotId: "s41", memberId: "m1", passId: "ps1", status: "booked", policySnap: SNAP },    // 내가 변경 요청 보낸 상태 (mc2)
    { id: "bkE3", slotId: "s42", memberId: "m1", passId: "ps1", status: "confirmed", policySnap: SNAP }, // 이의기간(7일) 지난 수강완료 — 버튼 없음
    { id: "bkE4", slotId: "s43", memberId: "m2", passId: "ps4", status: "booked", policySnap: SNAP },    // 종료 후 미보고 좌석 → 보고 필요
    { id: "bkE5", slotId: "s45", memberId: "m7", passId: "ps11", status: "booked", policySnap: SNAP },
  );

  D.negos.push(
    // 회원발 «일정 변경 요청» 진행 중 (m1·bkE2) — «보낸 요청» 카테고리 + 선생님 «받은 일정 변경 요청»
    { id: "mc2", initiator: "member", kind: "change", classId: "c2", teacherId: "t1", memberId: "m1", bookingId: "bkE2",
      origDesc: "8/24 (월) 19:00", date: "2026-08-25", time: "19:00",
      opts: [{ date: "2026-08-25", time: "19:00" }, { date: "2026-08-26", time: "20:00" }],
      status: "pending", note: "월요일 저녁 회의가 생겼어요. 하루나 이틀 미룰 수 있을까요?", at: "2026-08-16 21:40" },
    // 만료된 일정 요청 — 저장값은 pending, 희망 시각이 지나 «기한 만료»로 파생 표시
    { id: "ar6", initiator: "member", kind: "request", classId: "c2", teacherId: "t1", memberId: "m1", passId: "ps1",
      date: "2026-08-15", time: "15:00", status: "pending", note: "토요일 오후 가능하실까요?", at: "2026-08-13 10:00" },
    // 선생님이 철회한 제안 — 회원 «지난 예약»의 «선생님이 제안을 철회했어요»
    { id: "pp8", initiator: "teacher", kind: "slot", teacherId: "t1", memberId: "m1", classId: "c2",
      date: "2026-08-23", time: "10:00", note: "일요일 오전이 비어 있어요.", status: "canceled", canceledBy: "teacher", at: "2026-08-15 17:00" },
    // 수락된 제안 — 결과 회차 s40(bkE1). «수락해서 예약이 잡혔어요» 이력
    { id: "pp9", initiator: "teacher", kind: "slot", teacherId: "t1", memberId: "m1", classId: "c2", slotId: "s40",
      date: "2026-08-22", time: "11:00", note: "토요일 낮이 비어 있어요. 어떠세요?", status: "accepted", at: "2026-08-15 12:00" },
  );

  // 선생님(t1) 폐강 수업 — «내 수업» 폐강 배지·사유·폐강 화면 (기존 c4는 t2 담당이라 선생님 화면에 안 보였다)
  D.classes.push({ id: "c7", title: "점심 스트레칭 PT", teacherId: "t1", kind: "private", capacity: 1,
    schedule: "arranged", scheduleLabel: "회원과 일정 맞춤", duration: 30,
    eligibility: "list", eligibleProductIds: [], memberIds: ["m3"], status: "closed",
    closedReason: "수요가 적어 종료", closedAt: "2026-08-15 12:00" });

  // 중단된 반복 (rc4) + «이번만 건너뛰기» 이력 (rc2 8/28 → s44로 이동)
  D.recurs.push({ id: "rc4", classId: "c3", weekdays: [4], time: "07:00",
    startDate: "2026-08-17", endMode: "until", endDate: null, active: false, skips: [], createdAt: "2026-08-17 12:00" });
  D.recurs.find((r) => r.id === "rc2").skips.push("2026-08-28");

  // m3 재등록 할인 수업권 — 선생님(t1) 정산 명세에 «할인 구매» 라벨이 실데이터로 보이게 (ps6 만료 임박 재등록 서사)
  D.passes.push({ id: "ps16", memberId: "m3", productId: "pr2", name: "PT 20회", kind: "private",
    total: 20, unitPrice: 81000, purchasePrice: 1620000, listPrice: 1800000, expiresAt: "2026-12-15", remaining: 19 });

  D.slines.push(
    // t1 8월 — 할인 구매 + 자동확정 겸용 라인 (검토 대상·할인 라벨을 같은 행에서)
    { id: "sl40", bookingId: null, slotId: null, lessonDate: "2026-08-16", lessonTime: "18:00", classTitle: "PT",
      teacherId: "t1", memberId: "m3", member: "이하늘", passId: "ps16", passName: "PT 20회",
      desc: "8/16 (일) 18:00 PT", unitPrice: 81000, listPrice: 1800000, listUnitPrice: 90000,
      method: "auto", auto: true, status: "eligible", pushed: false, pushId: null },
    // t1 6월 — 보류인데 이미 전송된 라인 → 정산 «이미 전송된 N건은 샐리에서 직접 취소» 경고
    { id: "sl41", bookingId: null, slotId: null, lessonDate: "2026-06-19", lessonTime: "06:30", classTitle: "크로스핏",
      teacherId: "t1", memberId: "m4", member: "최민아", passId: "ps8", passName: "필라테스 그룹 20회",
      desc: "6/19 (금) 06:30 크로스핏", unitPrice: 30000, listPrice: 600000, listUnitPrice: 30000,
      method: "auto", auto: true, status: "held", pushed: true, pushId: "sly_t1_202606_1" },
    // t2 8월 — «센터 기각 확정»(center_override) 수단 라인 (rp14와 짝)
    { id: "sl42", bookingId: null, slotId: null, lessonDate: "2026-08-16", lessonTime: "10:00", classTitle: "필라테스 기구 초급",
      teacherId: "t2", memberId: "m6", member: "한소라", passId: "ps10", passName: "필라테스 그룹 10회 (무기한)",
      desc: "8/16 (일) 10:00 필라테스 기구 초급", unitPrice: 35000, listPrice: 350000, listUnitPrice: 35000,
      method: "center_override", auto: false, status: "eligible", pushed: false, pushId: null },
  );

  // 이의 기각 후 센터가 확정한 기록 — 보고 «기록» 카테고리의 빨간 «기각» 배지 + 수단 «센터 기각 확정»
  D.reports.push({ id: "rp14", slotId: null, bookingId: null, passId: "ps10", memberId: "m6", member: "한소라",
    desc: "8/16 (일) 10:00 필라테스 기구 초급", status: "confirmed", method: "center_override",
    label: "확인 완료 · 이의 받아들이지 않음", at: "8/16 14:20 센터 처리", deducted: true, lineId: "sl42" });

  // 원장(m1·ps2): 자동확정 차감 → 센터가 자동확정 취소 · 복원 — 합계 0이라 잔여 7 불변 («잔여=Σ원장» 유지)
  D.ledger.push(
    { passId: "ps2", delta: -1, reason: "attend", detail: "8/7 (금) 필라테스 기구 초급 · 자동 확인", at: "2026-08-08 10:00" },
    { passId: "ps2", delta: +1, reason: "auto_cancel_restore", detail: "8/7 (금) 필라테스 기구 초급 · 센터가 이 수업 차감 취소 (회원 1회 돌려줌)", at: "2026-08-09 15:20" },
  );

  // P2-2b «빈 범위 — 지정 가능 회원 없음» 라벨 (범위만 custom이고 아무도 안 고른 상태)
  D.policy.teacherScope.gt20 = { mode: "custom", productIds: [], memberIds: [] };
})();

// ── v2.23 확인 요청 스태킹 검증 프리셋 (형 확정 1안 08-18) ──
// ?case=confirmstack 으로 열면 m1 확인 대기 3건을 추가 — 기존 bk3 포함 총 4건이 되어
// 홈 요약 카드 접힘 → 목록 건별 확인 → 잔여 2건 이하 시 개별 카드 복귀 흐름을 화면으로 검증한다.
// 기본(파라미터 없음)=기존 1건 시드 그대로 — 개별 카드 모드·탭 배지·기존 회귀 기대값 전부 불변.
// ⚠️ LCG 시드 뒤 append 원칙 동일. 추가 회차는 전부 과거 done — 예약 가능 목록·정산 라인에 안 잡힌다.
//    수업은 며칠 전, 보고가 어제 저녁~오늘 아침에 몰려 온 상황(자동확정 24시간 창 안이라 아직 대기).
//    그룹수업 확인 건은 «그룹수업 확인 필수»를 켰던 기간의 보고분 가정 — myConfirmWait 판정과 무관.
(function seedConfirmStack() {
  if (new URLSearchParams(location.search).get("case") !== "confirmstack") return;
  const D = window.DB, SNAP = { cancelHours: 24, cancelMode: "conditional" };
  D.slots.push(
    { id: "s20", classId: "c2", date: "2026-08-13", time: "17:00", status: "done", adhoc: true }, // PT
    { id: "s21", classId: "c1", date: "2026-08-13", time: "10:00", status: "done" },              // 필라테스 보강
    { id: "s22", classId: "c3", date: "2026-08-11", time: "06:30", status: "done" },              // 크로스핏
  );
  D.bookings.push(
    { id: "bkC1", slotId: "s20", memberId: "m1", passId: "ps1", status: "confirm_wait", policySnap: SNAP },
    { id: "bkC2", slotId: "s21", memberId: "m1", passId: "ps2", status: "confirm_wait", policySnap: SNAP },
    { id: "bkC3", slotId: "s22", memberId: "m1", passId: "ps2", status: "confirm_wait", policySnap: SNAP },
  );
  D.reports.push(
    { id: "rpC1", slotId: "s20", bookingId: "bkC1", memberId: "m1", member: "김지은", status: "pending", method: null, label: "회원 확인 기다림", at: "8/16 18:40 보고", deducted: false, lineId: null },
    { id: "rpC2", slotId: "s21", bookingId: "bkC2", memberId: "m1", member: "김지은", status: "pending", method: null, label: "회원 확인 기다림", at: "8/16 20:10 보고", deducted: false, lineId: null },
    { id: "rpC3", slotId: "s22", bookingId: "bkC3", memberId: "m1", member: "김지은", status: "pending", method: null, label: "회원 확인 기다림", at: "8/17 08:30 보고", deducted: false, lineId: null },
  );
})();

// ── v2.25 ② 선생님 시간 겹침 검증 프리셋 (형 확정 B: 경고 후 강행 허용) ──
// ?case=overlap 으로 열면 t1(박코치)의 8/18 11:00 PT(s6)와 겹치는 그룹 회차 1건을 추가한다.
// 겹침 «표시»(선생님·센터 화면 뱃지·배너) 검증용 — 확인 모달은 회차 생성·일정 요청 수락·제안 보내기에서 재현한다.
// ⚠️ LCG 시드 뒤 append 원칙 동일. 기본(파라미터 없음) 시드는 전혀 건드리지 않는다.
(function seedOverlap() {
  if (new URLSearchParams(location.search).get("case") !== "overlap") return;
  const D = window.DB, SNAP = { cancelHours: 24, cancelMode: "conditional" };
  D.slots.push({ id: "s30", classId: "c3", date: "2026-08-18", time: "11:30", status: "scheduled", adhoc: true });
  D.bookings.push(
    { id: "bkD1", slotId: "s30", memberId: "m2", passId: "ps5", status: "booked", policySnap: SNAP },
    { id: "bkD2", slotId: "s30", memberId: "m7", passId: "ps11", status: "booked", policySnap: SNAP },
  );
})();

// ── v2.30 B3: 보고 시점 정책 스냅샷 ──
// 이의 가능 기간·자동확정 시한·노쇼 차감 여부는 «완료 보고 시점»의 정책으로 판정한다(02 P7 명시).
// 시드 보고분은 전부 기본 정책 아래에서 만들어진 것으로 보고 현재 값을 스냅샷한다.
(function seedReportSnaps() {
  const P = window.DB.policy;
  window.DB.reports.forEach((r) => {
    if (!r.policySnap) r.policySnap = { disputeDays: P.disputeDays, autoConfirmHours: P.autoConfirmHours, noshowDeduct: P.noshowDeduct };
  });
})();

// ══ v2.54 계정·소속 구조 (형 지시 08-30) ══
// 니짐내짐 계정 = 휴대폰번호(아이디) + 비밀번호(+카카오 간편로그인). «아무 역할 없는 일반유저»가 기본값이고
// 역할은 전부 «부여»다 — 회원(멤버십 구매/센터 등록), 사장님(플랫폼 부여), 선생님·직원(사장님 부여 + 상호동의).
// 한 계정이 여러 센터에 동시에 회원·선생님·직원·사장님일 수 있다.
//
// 실서비스 ERD (프로토타입 affils가 대응):
//   accounts(id, phone UNIQUE, password_hash, kakao_id NULL, created_at)
//   center_roles(id, account_id→accounts, center_id→centers, role ENUM(member|teacher|staff|owner),
//                subject NULL, status ENUM(invited|active|left|declined|canceled),
//                started_at, ended_at NULL, ended_by ENUM(center|self|platform) NULL,
//                invited_at NULL, source, UNIQUE(account_id, center_id, role, started_at))
// 원칙: 행은 절대 삭제하지 않는다(append-only) — 퇴사·해제는 ended_at/ended_by 기록으로 «종료»만 한다.
// 수업·예약·정산·보고 데이터는 전부 (center_id, account_id)를 참조하므로 소속이 끝나도 각 플레이어
// (회원·선생님·센터) 입장에서 과거 데이터가 유실·단절 없이 조회된다. 재취업 시 새 active 행을 append —
// 같은 계정·같은 센터라도 기간 행이 나뉘어 «언제 어디 소속으로 한 수업인지»가 남는다.
// 프로토타입에선 members 배열이 계정 풀을 겸한다(phone=아이디). teachers는 «프로필»이라 퇴사해도 남는다
// — 활동 중 여부는 언제나 affils에서 파생한다.
(function seedAffiliations() {
  const D = window.DB;
  // 카카오 간편로그인 연동 계정 표시용 (아이디·비번 로그인과 병행)
  const kakaoSet = new Set(["m1", "m3", "m9"]);
  D.members.forEach((m) => { if (kakaoSet.has(m.id)) m.kakao = true; });

  // 센터 디렉터리 — 운영 화면(센터 역할)은 ct1(엔짐 개봉점) 컨텍스트만 구현. 나머지는 선생님 «내 소속 센터» 데모용.
  D.centers = [
    { id: "ct1", name: "엔짐 개봉점", area: "서울 구로구" },
    { id: "ct2", name: "코어핏 강남", area: "서울 강남구" },
    { id: "ct3", name: "리포즈 필라테스 목동", area: "서울 양천구" },
    { id: "ct4", name: "바디텍 신촌", area: "서울 서대문구" },
  ];

  // 스태프 전용 계정 시드 — 사장님·직원·초대 대기·퇴사 이력 데모
  D.members.push(
    { id: "mOwn1", name: "김대현", phone: "010-7000-0011", staff: true },            // ct1 사장님
    { id: "mStf1", name: "윤보라", phone: "010-7000-0012", staff: true, kakao: true }, // ct1 직원
    { id: "mInv1", name: "한도윤", phone: "010-7000-0013", kakao: true },             // ct1이 선생님 초대 중 (아직 일반유저)
    { id: "mPast1", name: "서지안", phone: "010-7000-0014" },                          // ct1 퇴사 선생님 계정
  );
  // 퇴사 선생님 «프로필»은 남는다 — 과거 수업·정산 화면이 이름을 계속 그린다 (활동 여부는 affils가 진실)
  D.teachers.push({ id: "t90", name: "서지안", subject: "필라테스", memberId: "mPast1" });

  D.affils = [];
  const af = (o) => D.affils.push(Object.assign({ id: "af" + (D.affils.length + 1), centerId: "ct1" }, o));
  // ct1 사장님(플랫폼 부여)·직원(사장님 부여)
  af({ memberId: "mOwn1", role: "owner", status: "active", startedAt: "2025-06-01", source: "platform" });
  af({ memberId: "mStf1", role: "staff", status: "active", startedAt: "2026-02-10", source: "invite" });
  // ct1 재직 선생님 전원 — 기존 teachers 시드(t1·t2 + 대규모 32명)를 affils로 편입
  D.teachers.filter((t) => t.id !== "t90").forEach((t, i) => {
    af({ memberId: t.memberId, role: "teacher", subject: t.subject, status: "active",
      startedAt: i === 0 ? "2025-09-01" : i === 1 ? "2025-12-15" : `2026-0${1 + (i % 6)}-0${1 + (i % 9)}`, source: "invite" });
  });
  // ct1 → 한도윤 선생님 초대 (상호동의 대기 — 상대 수락 전엔 소속 아님)
  af({ memberId: "mInv1", role: "teacher", subject: "요가", status: "invited", invitedAt: "2026-08-16", source: "invite" });
  // ct1 퇴사 이력 — 서지안 선생님 (본인 퇴사). 행은 남고 ended로 종료 — 재직 기간·과거 데이터 조회 근거
  af({ memberId: "mPast1", role: "teacher", subject: "필라테스", status: "left",
    startedAt: "2025-11-03", endedAt: "2026-07-15", endedBy: "self", source: "invite" });

  // ── 박코치(t1·계정 m9)의 다센터·다역할 데모 — «한 계정, 여러 센터, 여러 역할» ──
  // ct2: 선생님이면서 동시에 «회원»(멤버십 구매) — 역할 병행
  af({ centerId: "ct2", memberId: "m9", role: "teacher", subject: "PT", status: "active", startedAt: "2026-05-01", source: "invite",
    hist: { lessons: 46, lastAt: "2026-08-15" } });
  af({ centerId: "ct2", memberId: "m9", role: "member", status: "active", startedAt: "2026-05-20", source: "purchase" });
  // ct3: 퇴사한 지난 소속 — 수업 142회 이력은 퇴사 후에도 그대로 조회된다 (실서비스=center_id 스코프 라이브 조회,
  // 프로토타입은 타 센터 DB가 없어 요약 스냅샷으로 대체)
  af({ centerId: "ct3", memberId: "m9", role: "teacher", subject: "PT", status: "left",
    startedAt: "2025-03-02", endedAt: "2026-06-30", endedBy: "self", source: "invite",
    hist: { lessons: 142, lastAt: "2026-06-28" } });
  // ct4: 센터가 보낸 선생님 초대 — 내(선생님)가 수락/거절하는 상호동의 데모
  af({ centerId: "ct4", memberId: "m9", role: "teacher", subject: "PT", status: "invited",
    invitedAt: "2026-08-15", source: "invite" });
})();

// ── v2.55 완성본 QA 시드 (운영자 지시 08-30) — 희귀 케이스 보강 ──
// ① 긴 이름 회원(10자) + 그룹 예약: 이름이 긴 계정에서 참석자 줄·카드가 밀리거나 잘리지 않는지 육안 확인용
// ② m1 만료 임박(오늘 만료) 멤버십: 만료 경계일 표기 + «만료 임박 우선 차감» 기본 선택의 실데이터
// ⚠️ LCG 시드 뒤 append 원칙 동일. ct1 재직/초대/퇴사 계정 수·t1 자동확정 비율·기존 보고·만석 판정은 불변
//    (bkL1은 s2 잔여 3→2로만 줄인다). 잔여=Σ원장 불변식도 유지(구매 행만 추가).
(function seedEdgeCases() {
  const D = window.DB, SNAP = { cancelHours: 24, cancelMode: "conditional" };
  D.members.push({ id: "gmL1", name: "크리스티나박이사벨라", phone: "010-7000-0015" });
  D.passes.push({ id: "psL1", memberId: "gmL1", productId: "pr3", name: "필라테스 그룹 20회", kind: "group",
    total: 20, unitPrice: 30000, purchasePrice: 600000, listPrice: 600000, expiresAt: "2026-11-20", remaining: 17 });
  D.bookings.push({ id: "bkL1", slotId: "s2", memberId: "gmL1", passId: "psL1", status: "booked", policySnap: SNAP });
  // m1 오늘 만료 멤버십 — 만료 경계일. 그룹 예약의 기본 차감 대상이 이 권으로 잡힌다(만료 임박 우선).
  D.passes.push({ id: "ps17", memberId: "m1", productId: "pr3", name: "필라테스 그룹 20회", kind: "group",
    total: 20, unitPrice: 30000, purchasePrice: 600000, listPrice: 600000, expiresAt: "2026-08-17", remaining: 20 });
  D.ledger.push(
    { passId: "psL1", delta: +20, reason: "purchase", detail: "필라테스 그룹 20회 · 600,000원", at: "2026-08-12 10:00" },
    { passId: "psL1", delta: -3, reason: "attend", detail: "8월 수강 3회 (요약)", at: "2026-08-16 11:00" },
    { passId: "ps17", delta: +20, reason: "purchase", detail: "필라테스 그룹 20회 · 600,000원", at: "2026-05-19 10:00" },
  );
})();

// ══ v2.61 다중 센터 소속 (형 확정 2026-09-15 · DECISION §1·2·5) ══
// 센터 축의 진실은 affils 하나뿐이다. 업무 레코드에는 «수업(classes)»에만 centerId를 둔다 —
// 회차·예약은 수업에서 파생한다(booking → slot → class → centerId). 예약 행마다 중복 저장하면 불일치가 생긴다.
// 멤버십(passes)·상품(products)에 centerId를 두는 이유: 형 확정 ①의 «수업의 센터 = 고른 멤버십의 센터»는
// 멤버십이 자기 센터를 알아야만 성립한다. 정산라인 스냅샷(3순위)은 이번 범위가 아니지만 여기서 막지 않는다.
(function seedCenterScope() {
  const D = window.DB, SNAP = { cancelHours: 24, cancelMode: "conditional" };
  // v2.67 QA② C-T3: activeCenterId 는 «세팅은 되는데 아무도 안 읽는» 죽은 필드였다 — ct2 로 바꿔도 화면이
  // 그대로라 이식할 때 그대로 재현될 함정이었다. DB.center 를 이 값에서 파생시켜 «진짜 기준»으로 만든다.
  // ⛔DB.center 를 다시 고정 객체로 되돌리지 마라. 센터 역할 화면 47곳이 전부 DB.center.id 를 본다.
  // ⚠️정책(DB.policy)은 아직 센터별이 아니다 — 운영 센터 1곳 기준이다(§형 판단).
  D.activeCenterId = D.center.id;
  {
    const seedCenter = D.center;
    Object.defineProperty(D, "center", {
      configurable: true,
      get: () => D.centers.find((c) => c.id === D.activeCenterId) || seedCenter,
      set: (v) => { D.activeCenterId = (v && v.id) || D.activeCenterId; },
    });
  }

  // v2.71 [C] 샐리(급여 계산) 연결 상태 — 센터별. 운영 센터(ct1)만 연결돼 있고 다른 센터는 «아직 연결 안 됨»(안내 칸·연결하기 데모).
  D.integrations = { sally: { ct1: { linked: true, account: "ENZ-GB-2026", linkedAt: "2026-06-01" } } };
  D.products.forEach((p) => { if (!p.centerId) p.centerId = "ct1"; });
  D.passes.forEach((p) => { if (!p.centerId) p.centerId = "ct1"; });
  D.classes.forEach((c) => { if (!c.centerId) c.centerId = "ct1"; });

  const af = (o) => D.affils.push(Object.assign({ id: "af" + (D.affils.length + 1), centerId: "ct1" }, o));
  // ct1 «회원» 소속 행 — 지금까지 선생님·직원·사장님 행만 있었다. 회원의 센터 귀속을 affils에서 파생하려면 필수.
  const had = new Set(D.affils.filter((a) => a.role === "member").map((a) => a.centerId + "|" + a.memberId));
  D.members.forEach((m) => {
    if (m.staff || had.has("ct1|" + m.id)) return;
    af({ memberId: m.id, role: "member", status: "active", startedAt: "2026-01-02", source: "purchase" });
  });

  // ── 다중 센터 회원 데모 — 김지은(m1)이 ct1·ct2 두 센터에 동시 등록 (DECISION §2 예시 그대로) ──
  // 박코치(t1·m9)는 ct1·ct2 두 곳 active 선생님이라 두 센터 멤버십을 모두 고를 수 있다.
  D.products.push({ id: "pr2c2", centerId: "ct2", name: "PT 20회", kind: "private", sessions: 20, price: 1800000, validityDays: 120 });
  af({ centerId: "ct2", memberId: "m1", role: "member", status: "active", startedAt: "2026-06-01", source: "purchase" });
  D.passes.push({ id: "psC2a", memberId: "m1", productId: "pr2c2", centerId: "ct2", name: "PT 20회", kind: "private",
    total: 20, unitPrice: 90000, purchasePrice: 1800000, listPrice: 1800000, expiresAt: "2026-12-20", remaining: 20 });
  // 잔여=Σ원장 불변식 유지 — 구매 행만 추가
  D.ledger.push({ passId: "psC2a", delta: +20, reason: "purchase", detail: "PT 20회 · 1,800,000원", at: "2026-06-01 11:00" });

  // ── v2.77 선생님 I7: 박코치(t1)의 코어핏 강남(ct2) 수업 — «여기서 만든 수업도 내 일정에 함께 보여요»가 체험 데이터에서도 보이게.
  // 코드(tSlots·정산)는 원래 센터를 가리지 않았고, ct2 수업 시드가 0건이라 엔짐만 보였다(조사: results/…/REPORT_4of4.md §3).
  // ⛔ pr2c2(김지은 psC2a)에는 연결하지 않는다 — 회원 I9 «아직 예약할 수 없어요» 시연이 그 멤버십이다.
  D.members.push({ id: "m21", name: "정다은", phone: "010-7000-0021" });
  af({ centerId: "ct2", memberId: "m21", role: "member", status: "active", startedAt: "2026-07-01", source: "purchase" });
  D.products.push({ id: "pr2c3", centerId: "ct2", name: "PT 10회", kind: "private", sessions: 10, price: 900000, validityDays: 90 });
  D.passes.push({ id: "psC2b", memberId: "m21", productId: "pr2c3", centerId: "ct2", name: "PT 10회", kind: "private",
    total: 10, unitPrice: 90000, purchasePrice: 900000, listPrice: 900000, expiresAt: "2026-10-01", remaining: 9 });
  D.classes.push({ id: "cC2", title: "PT 1:1 (코어핏)", teacherId: "t1", centerId: "ct2", kind: "private", capacity: 1,
    schedule: "arranged", scheduleLabel: "회원과 일정 맞춤", duration: 50,
    eligibility: "list", eligibleProductIds: ["pr2c3"], memberIds: ["m21"], status: "active" });
  D.slots.push(
    { id: "sC2a", classId: "cC2", date: "2026-08-15", time: "20:00", status: "done", adhoc: true },
    { id: "sC2b", classId: "cC2", date: "2026-08-21", time: "20:00", status: "scheduled", adhoc: true },
    { id: "sC2c", classId: "cC2", date: "2026-08-24", time: "20:00", status: "scheduled", adhoc: true },
  );
  D.bookings.push(
    { id: "bkC2a", slotId: "sC2a", memberId: "m21", usedBy: "m21", passId: "psC2b", status: "confirmed", policySnap: SNAP },
    { id: "bkC2b", slotId: "sC2b", memberId: "m21", usedBy: "m21", passId: "psC2b", status: "booked", policySnap: SNAP },
    { id: "bkC2c", slotId: "sC2c", memberId: "m21", usedBy: "m21", passId: "psC2b", status: "booked", policySnap: SNAP },
  );
  D.reports.push({ id: "rpC2a", slotId: "sC2a", bookingId: "bkC2a", passId: "psC2b", memberId: "m21", member: "정다은",
    status: "confirmed", method: "app", label: "확인 완료", at: "8/15 21:10 확인", deducted: true, lineId: "slC2a" });
  D.slines.push({ id: "slC2a", bookingId: "bkC2a", slotId: "sC2a", lessonDate: "2026-08-15", lessonTime: "20:00", classTitle: "PT 1:1 (코어핏)",
    teacherId: "t1", memberId: "m21", member: "정다은", passId: "psC2b", passName: "PT 10회",
    desc: "8/15 (토) 20:00 PT 1:1 (코어핏)", unitPrice: 90000, listPrice: 900000, listUnitPrice: 90000, method: "app", auto: false, status: "eligible", pushed: false, pushId: null });
  D.ledger.push(
    { passId: "psC2b", delta: +10, reason: "purchase", detail: "PT 10회 · 900,000원", at: "2026-07-01 12:00" },
    { passId: "psC2b", delta: -1, reason: "attend", detail: "8/15 (토) PT 1:1 (코어핏) · 앱 확인", at: "2026-08-15 21:10" },
  );
})();

// ── v2.77 회원 I11: 체험 데이터 맞추기 — 이용 내역(원장)엔 «수강 확인 −1»이 있는데 «지난 예약»엔 그 수업이 없던 문제.
// 코드 경로(수강 확인·노쇼·늦은 취소)는 언제나 예약에서 원장을 쓰므로 실서비스엔 안 생긴다 — 시드 원장만 따로 적혀 있었다.
// 원장 줄마다 같은 멤버십·같은 날 예약이 없으면 지난 회차+예약을 만들어 짝을 맞추고, 원장 줄에 slotId·bookingId 를 단다.
// ⛔ 정산 라인은 만들지 않는다(선생님 정산 합계·기존 시험 값 유지). 반드시 시프트 IIFE «앞»에 둔다(기준일 날짜로 계산).
(function seedLedgerBookings() {
  const D = window.DB, SNAP = { cancelHours: 24, cancelMode: "conditional" };
  const ST = { attend: "confirmed", noshow_forfeit_auto: "noshow_final", noshow_forfeit_reject: "noshow_final", late_cancel_forfeit: "forfeited" };
  const p2 = (n) => String(n).padStart(2, "0");
  let n = 0;
  D.ledger.forEach((l) => {
    if (l.delta >= 0 || !ST[l.reason] || l.slotId) return;
    const ps = D.passes.find((p) => p.id === l.passId);
    if (!ps || ps.memberId !== "m1") return;
    const m = /^(\d{1,2})\/(\d{1,2})/.exec(l.detail || "");
    if (!m) return;
    const y = Number((l.at || "").slice(0, 4)), lm = Number((l.at || "").slice(5, 7));
    const date = `${+m[1] > lm ? y - 1 : y}-${p2(m[1])}-${p2(m[2])}`;
    const same = D.bookings.find((b) => b.passId === ps.id && b.status === ST[l.reason]
      && (D.slots.find((x) => x.id === b.slotId) || {}).date === date);
    if (same) { l.slotId = same.slotId; l.bookingId = same.id; return; }
    const c = ps.kind === "private" ? D.classes.find((x) => x.id === "c2")
      : D.classes.find((x) => x.kind === "group" && x.title && (l.detail || "").includes(x.title)) || D.classes.find((x) => x.id === "c1");
    let s = D.slots.find((x) => x.classId === c.id && x.date === date && x.status !== "canceled");
    if (!s) { s = { id: `sL${++n}`, classId: c.id, date, time: c.kind === "private" ? "11:00" : "10:00", status: "done", adhoc: true, seedFix: true }; D.slots.push(s); }
    const b = { id: `bkL${n}_${D.bookings.length}`, slotId: s.id, memberId: "m1", usedBy: "m1", passId: ps.id, status: ST[l.reason], policySnap: SNAP, seedFix: true };
    if (b.status === "forfeited") b.cancelBy = "member";
    D.bookings.push(b);
    l.slotId = s.id; l.bookingId = b.id;
  });
})();

// ── v2.83 (형 12-20 D안) 1:1 레슨 «담당 선생님» 기록 시드 ──
// 담당은 «회원 × 1:1 레슨 멤버십(kind=private)» 단위. 한 표(assigns)에 지금 담당(to 없음)·지난 담당(to 있음)이 함께 산다.
//   { id, passId, memberId, teacherId, centerId, from, to, endReason, by, byName }
//   endReason: changed(센터가 바꿈) | expired(기간 끝) | exhausted(횟수 다 씀) | refunded | teacher_left — 상태 변화·퇴사는 다음 조각이 이 칸을 쓴다.
// 데모 장면: ① 김지은 «PT 월 8회(구독)» = 담당 없음(배정 중) ② 박서준 PT 20회 = 박코치 → 손도결로 바뀜(잡힌 예약은 박코치 그대로)
//   ③ 담당 없는 멤버십 몇 장 → 센터 할 일 «담당을 정해 주세요» ④ 박코치 «끝난 회원»(기간 끝·담당 바뀜)
(function seedAssigns() {
  const D = window.DB;
  D.assigns = [];
  let n = 0;
  const row = (p, tid, from, extra) => D.assigns.push(Object.assign({ id: "as" + (++n), passId: p.id, memberId: p.memberId, teacherId: tid,
    centerId: p.centerId || "ct1", from, to: null, endReason: null, by: "center", byName: p.centerId === "ct2" ? "코어핏 강남 사장님" : "엔짐 개봉점 사장님" }, extra || {}));
  const ps = (id) => D.passes.find((p) => p.id === id);
  // 담당 시작 = 구매 시각. 구매 기록이 없는 대량 시드는 «만료일 − 상품 유효일수»(오늘보다 늦으면 오늘)로 어림한다.
  const addD = (iso, n) => { const d = new Date(iso + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const buy = (p) => { const l = D.ledger.find((x) => x.passId === p.id && x.reason === "purchase"); if (l) return l.at;
    const pr = D.products.find((x) => x.id === p.productId) || {};
    const d = p.expiresAt && pr.validityDays ? addD(p.expiresAt, -pr.validityDays) : "2026-07-01";
    return `${d < D.TODAY ? d : D.TODAY} 10:00`; };
  const expired = (p) => !!p.expiresAt && p.expiresAt < D.TODAY;
  const endOf = (p) => (expired(p) ? { to: `${p.expiresAt} 23:59`, endReason: "expired" } : p.remaining <= 0 ? { to: `${D.TODAY} 00:00`, endReason: "exhausted" } : {});
  // 손으로 정한 장면
  ["ps1", "ps_sh1", "ps14", "ps6", "ps16", "psC2a", "psC2b"].forEach((id) => { const p = ps(id); if (p) row(p, "t1", buy(p), endOf(p)); });
  // v2.88 장면 ⑥ 여러 센터에서 가르치는 박코치 «끝난 회원» — 코어핏 강남(지금 소속)에서 기간이 끝난 회원, 리포즈 필라테스 목동(지난 소속)에서 맡았던 회원
  const SNAP = { cancelHours: 24, cancelMode: "conditional" };
  D.members.push({ id: "m22", name: "윤하경", phone: "010-7000-0022" });
  D.affils.push({ id: "af" + (D.affils.length + 1), centerId: "ct3", memberId: "m22", role: "member", status: "active", startedAt: "2026-03-02", source: "purchase" });
  D.products.push({ id: "pr3c1", centerId: "ct3", name: "PT 30회", kind: "private", sessions: 30, price: 2400000, validityDays: 180 });
  D.passes.push(
    { id: "psC2c", memberId: "m21", productId: "pr2c3", centerId: "ct2", name: "PT 10회", kind: "private",
      total: 10, unitPrice: 90000, purchasePrice: 900000, listPrice: 900000, expiresAt: "2026-06-30", remaining: 1 },
    { id: "psC3a", memberId: "m22", productId: "pr3c1", centerId: "ct3", name: "PT 30회", kind: "private",
      total: 30, unitPrice: 80000, purchasePrice: 2400000, listPrice: 2400000, expiresAt: "2026-08-29", remaining: 6 });
  D.classes.push({ id: "cC3", title: "PT 1:1 (리포즈)", teacherId: "t1", centerId: "ct3", kind: "private", capacity: 1,
    schedule: "arranged", scheduleLabel: "회원과 일정 맞춤", duration: 50, eligibility: "list", eligibleProductIds: ["pr3c1"], memberIds: ["m22"],
    status: "closed", closedAt: "2026-06-30 18:00", closedReason: "선생님 퇴사" });
  D.slots.push({ id: "sC2z", classId: "cC2", date: "2026-06-26", time: "20:00", status: "done", adhoc: true },
    { id: "sC3z", classId: "cC3", date: "2026-06-27", time: "11:00", status: "done", adhoc: true });
  D.bookings.push({ id: "bkC2z", slotId: "sC2z", memberId: "m21", usedBy: "m21", passId: "psC2c", status: "confirmed", policySnap: SNAP },
    { id: "bkC3z", slotId: "sC3z", memberId: "m22", usedBy: "m22", passId: "psC3a", status: "confirmed", policySnap: SNAP });
  D.ledger.push(
    { passId: "psC2c", delta: +10, reason: "purchase", detail: "PT 10회 · 900,000원", at: "2026-04-01 11:00" },
    { passId: "psC2c", delta: -9, reason: "attend", detail: "4~6월 수강 9회 (요약)", at: "2026-06-26 21:00" },
    { passId: "psC3a", delta: +30, reason: "purchase", detail: "PT 30회 · 2,400,000원", at: "2026-03-02 11:00" },
    { passId: "psC3a", delta: -24, reason: "attend", detail: "3~6월 수강 24회 (요약)", at: "2026-06-27 12:00" });
  row(ps("psC2c"), "t1", "2026-05-01 10:00", { to: "2026-06-30 23:59", endReason: "expired", byName: "코어핏 강남 사장님" });
  row(ps("psC3a"), "t1", "2026-03-02 11:00", { to: "2026-06-30 23:59", endReason: "teacher_left", byName: "리포즈 필라테스 목동 사장님" });
  const p4 = ps("ps4");
  if (p4) { row(p4, "t1", "2026-07-01 10:00", { to: "2026-08-14 18:20", endReason: "changed" }); row(p4, "gt5", "2026-08-14 18:20", { note: "회원이 저녁 시간대 선생님을 원함" }); }
  // 나머지 1:1 멤버십 — 이 센터 재직 PT 선생님에게 나눠 둔다(박코치는 40장 중 1장꼴). 담당 없음 3장을 일부러 남긴다.
  const PT = D.teachers.filter((t) => t.subject === "PT" && t.id !== "t1" && D.affils.some((a) => a.memberId === t.memberId && a.role === "teacher" && a.status === "active" && a.centerId === "ct1"));
  const done = new Set(D.assigns.map((a) => a.passId).concat(["ps_sub1"]));
  let i = 0, left = 0;
  D.passes.filter((p) => p.kind === "private" && !done.has(p.id) && (p.centerId || "ct1") === "ct1").forEach((p) => {
    i++;
    if (left < 3 && i % 97 === 5 && !expired(p) && p.remaining > 0) { left++; return; }
    const tid = i % 40 === 3 ? "t1" : (PT[i % PT.length] || { id: "t1" }).id;
    row(p, tid, buy(p), endOf(p));
  });
  // 장면 ⑤ 담당이 없는 1:1 멤버십으로 들어와 있는 «수업 요청» — 선생님이 «좋아요»를 눌러도 막히고 요청은 대기로 남는다
  //   (D안 전에 들어온 요청·담당이 빠진 뒤 남은 요청과 같은 상태)
  const na = D.passes.find((p) => p.kind === "private" && (p.centerId || "ct1") === "ct1" && !expired(p) && p.remaining > 0
    && p.id !== "ps_sub1" && !D.assigns.some((a) => a.passId === p.id) && !D.passes.some((q) => q !== p && q.memberId === p.memberId && q.kind === "private"));
  const c2 = D.classes.find((c) => c.id === "c2");
  if (na && c2 && c2.eligibility === "list" && !(c2.memberIds || []).includes(na.memberId)) (c2.memberIds = c2.memberIds || []).push(na.memberId);
  if (na) D.negos.push({ id: "ar_na1", initiator: "member", kind: "request", classId: "c2", teacherId: "t1", memberId: na.memberId, passId: na.id,
    date: "2026-08-24", time: "07:00", status: "pending", note: "담당 정해지기 전에 보낸 요청이에요", at: "2026-08-16 22:10" });
})();

// ── v2.50: 기준일 하드코딩 제거 — 로드 시 전체 시드를 «실제 오늘» 기준으로 시프트 ──
// 시드 코드는 기준일(2026-08-17) 그대로 유지(상대 관계·요일 설계 보존), 여기서 한 번에
// (실제 오늘 − 기준일)일만큼 모든 날짜를 이동한다. 반드시 data.js의 «마지막» IIFE여야 한다.
// - ISO 날짜("YYYY-MM-DD"·"YYYY-MM-DD HH:MM")와 표기용 "M/D (요일)" 텍스트 모두 시프트(요일 재계산).
// - recurs.weekdays(getDay 규약)는 delta%7 회전 — 시프트된 회차 날짜와 요일 정합 유지.
(function shiftToRealToday() {
  const D = window.DB, BASE = D.TODAY;
  const p2 = (n) => String(n).padStart(2, "0");
  // v2.67 QA② E-2/E-3: 여기는 «브라우저 로컬 달력일», app.js 의 kstToday() 는 «KST 고정»이라 두 «오늘»이
  // 갈렸다(UTC 15:00 경계·해외 기기). 앱의 «오늘»은 한 곳에서만 정한다 — Asia/Seoul 고정.
  // ⛔`new Date().getFullYear()` 처럼 로컬 달력일로 되돌리지 마라. 짝 = app.js `kstToday()`.
  const real = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
  const utcNoon = (iso) => new Date(iso + "T12:00:00Z");
  const delta = Math.round((utcNoon(real) - utcNoon(BASE)) / 86400000);
  if (!delta) return;
  const ROT = ((delta % 7) + 7) % 7;
  const DOWK = "일월화수목금토";
  const shiftISO = (iso) => {
    const d = utcNoon(iso); d.setUTCDate(d.getUTCDate() + delta);
    return d.toISOString().slice(0, 10);
  };
  const rotD = (ch) => DOWK[(DOWK.indexOf(ch) + ROT) % 7];
  const shiftStr = (s) => {
    let out = s.replace(/\d{4}-\d{2}-\d{2}/g, shiftISO);
    out = out.replace(/\b(\d{1,2})\/(\d{1,2})(\s*\(([월화수목금토일])\))?/g, (m, mo, da, par) => {
      const d = utcNoon(`${BASE.slice(0, 4)}-${p2(+mo)}-${p2(+da)}`);
      if (isNaN(d)) return m;
      d.setUTCDate(d.getUTCDate() + delta);
      const md = `${d.getUTCMonth() + 1}/${d.getUTCDate()}`;
      return par ? `${md} (${DOWK[d.getUTCDay()]})` : md;
    });
    // 표기용 요일 텍스트도 회전 — 회전된 weekdays·시프트된 날짜와 정합 유지
    out = out.replace(/매주 ([월화수목금토일](?:·[월화수목금토일])*)/g, (m, g) =>
      "매주 " + g.split("·").map(rotD).sort((a, b) => DOWK.indexOf(a) - DOWK.indexOf(b)).join("·"));
    out = out.replace(/\(([월화수목금토일]) (\d{1,2}:\d{2})\)/g, (m, w, t) => `(${rotD(w)} ${t})`);
    out = out.replace(/([월화수목금토일])요일/g, (m, w) => `${rotD(w)}요일`);
    return out;
  };
  const walk = (o) => {
    if (Array.isArray(o)) {
      o.forEach((v, i) => {
        if (typeof v === "string") o[i] = shiftStr(v);
        else if (v && typeof v === "object") walk(v);
      });
      return;
    }
    for (const k of Object.keys(o)) {
      const v = o[k];
      if (typeof v === "string") o[k] = shiftStr(v);
      else if (k === "weekdays" && Array.isArray(v)) o[k] = v.map((d) => (d + ROT) % 7).sort((a, b) => a - b);
      else if (v && typeof v === "object") walk(v);
    }
  };
  walk(D);
})();

// ══ v2.97 프로필 사진·선생님 «내 정보» 시연 값 (형 12-22) ══
// 사람과 사진은 이름이 아니라 id 로 잇는다(같은 이름의 회원이 여럿). 표에 없는 사람은 일부러 사진 없음 → 이름 첫 글자.
// 사진은 모두 무료 사진이고 실제 회원·직원이 아니다: photos/PHOTOS.md
// 회원 사진(member.photo)은 실서비스에선 니짐 앱의 기존 프로필 사진 값을 그대로 받는다 — 이 시험판에 고치는 화면 없음.
// 선생님 항목 이름은 관리자 «선생님 정보 입력» 폼과 같다(photo·short_intro·certifications·awards·careers·photos·intro_html·instagram_url·naver_blog_url).
//   이 화면에서 새로 필요한 값 3개: photo_round(동그란 얼굴 사진) · photo_src(맞추기 전 원본) · photo_crop(맞춘 자리, 원본 대비 비율)
(() => {
  const D = window.DB, F = (id) => `photos/face/${id}.jpg`;
  "m1 m2 m3 m4 m5 m6 m7 m21 gm6 gm89 gm228 gm298 gm461 gm467 gm856 gm1057 gm1220 gm1406 gm1647 gm1759 gm1839 gm2308 gm2585 gm2742 gm2939".split(" ")
    .forEach((id) => { const m = D.members.find((x) => x.id === id); if (m) m.photo = F(id); });
  // photo_crop: x·y = 자른 자리의 왼쪽 위(원본 너비·높이 대비), w = 자른 너비(원본 너비 대비)
  const R = { t1: [.175, .0275, .4857], t2: [.1857, .105, .6476], gt3: [.0833, .045, .819], gt4: [.2738, .1575, .5762], gt28: [.1214, .0108, .7571], gt23: [.1202, 0, .7286] };
  Object.keys(R).forEach((id) => { const t = D.teachers.find((x) => x.id === id), [x, y, w] = R[id]; if (!t) return;
    t.profile = { photo: `photos/hero/${id}.jpg`, photo_round: F(id), photo_src: `photos/hero/${id}.jpg`, photo_crop: { big: { x: 0, y: 0, w: 0.9949 }, round: { x, y, w } } }; });
  const t1 = D.teachers.find((x) => x.id === "t1");
  if (t1) Object.assign(t1.profile, {
    short_intro: "처음 시작하는 분을 위한 1:1 PT",
    certifications: "생활스포츠지도사 2급 (보디빌딩)\n퍼스널 트레이닝 자격증",
    awards: [],
    careers: [{ status: "current", title: "엔짐 개봉점 PT 선생님" }, { status: "current", title: "코어핏 강남 PT 선생님" }, { status: "past", title: "리포즈 필라테스 목동 PT 선생님" }],
    photos: [1, 2, 3, 4].map((n) => ({ url: `photos/activity/t1_${n}.jpg`, order: n })),
    intro_html: "<p>운동이 처음이어도 괜찮아요. 자세부터 천천히 맞추고, 매번 몸 상태를 물어본 뒤 그날 운동을 정해요.</p><h4>이런 분께 맞아요</h4><ul><li>운동을 처음 시작하는 분</li><li>앉아 있는 시간이 길어 몸이 뻐근한 분</li><li>혼자 하면 자세가 걱정되는 분</li></ul>",
    instagram_url: "", naver_blog_url: "",
  });
})();
