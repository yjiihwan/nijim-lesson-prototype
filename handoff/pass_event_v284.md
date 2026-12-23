# 멤버십 상태 변화 반응 — `passEvent(p, ev)` (v2.84)

> **🔴 제외 (v3.06).** 판매·상품 설정·환불·일시정지 처리는 기존 서비스 것을 쓰고 레슨예약에서는 만들지 않는다. 기존 서비스가 상태를 바꾸면 이벤트를 보낸다. 받을 값: `pass_events_v306.md`. 이벤트 목록은 새 문서가 정본이다(되돌림·결제 정정 추가, 정지 예약은 센터 할 일로).

판매·결제·연장 쪽은 손대지 않았습니다. 그쪽에서 멤버십 상태가 **바뀐 뒤** 이 함수 하나만 부르면 담당·잡힌 예약·화면이 같이 반응합니다.
위치: `app.js` → `function passEvent` (검색어 `[구역 v2.84]`, 코어는 `PASS_EV` 바로 아래).

```js
passEvent(pass, { type: "created" });                 // 새 1:1 멤버십이 생긴 직후(판매·구매·구독 갱신 다음 줄)
passEvent(pass, { type: "extend", to: "2027-02-01" }); // 만료일을 늘린 뒤의 새 만료일
passEvent(pass, { type: "add", n: 5 });               // 횟수 추가
passEvent(pass, { type: "expire" });                  // 만료일이 지남(서버 스위퍼가 날짜 넘어갈 때)
passEvent(pass, { type: "exhaust" });                 // 남은 횟수 0
passEvent(pass, { type: "freeze", to: "2027-01-04" }); passEvent(pass, { type: "unfreeze" });
passEvent(pass, { type: "correct", to: "2026-12-30", cut: 3 }); // 센터 정정(만료일 앞당김·횟수 줄임, 둘 중 하나만 써도 됨)
passEvent(pass, { type: "terminate" });               // 중도 해지(환불·삭제)
```

돌려주는 값: `{ ok, before, after, asg: "kept"|"ended"|"revived"|"inherited"|"none", review, canceled, dropWait }`

| 경우 | 담당 | 잡힌 예약 |
|---|---|---|
| created | 같은 상품(없으면 같은 센터 1:1)의 직전 담당이 재직 중이면 이어받기 + 센터 알림, 아니면 담당 없음(센터 할 일) | — |
| extend / add | 그대로. 만료·소진 뒤 다시 열리면: 직전 담당(기간 끝·횟수 다 씀으로 닫힘)이 재직 중이면 되살림, 퇴사면 담당 없음 + 센터 알림 | 그대로, 범위 안으로 돌아온 «정리 필요» 표시는 풀림 |
| expire / exhaust | «지난 담당»으로 닫음(지우지 않음) | 대기만 빠짐. 수업일 기준 센터에서 만료일 뒤 예약이 있으면 자동 취소 없이 «정리 필요» |
| freeze / unfreeze | 그대로 | 지금 정지 규칙 그대로 |
| correct | 그대로(0이 되면 만료·소진과 같음) | 줄어든 범위 밖 예약 → «정리 필요»(센터 할 일 `#/c/review`), 자동 취소 없음 |
| terminate | 닫음(해지) | 앞으로 잡힌 예약 취소 + 회원·선생님 알림, 횟수 복구 없음 |

- 저절로 만료·소진되는 건 `sweepPassAssign()`이 화면 그릴 때마다 담당을 닫습니다(실서비스 = 서버 스위퍼).
- 선생님 퇴사: `leaveRun(L)`(즉시) / `sweepLeaves(오늘)`(예정일 다음 날 처리). 넘기는 규칙은 기존 `tchChange`·`assignSet`과 같습니다.
- [SERVER] 실서비스에선 멤버십을 바꾸는 트랜잭션 안에서 같은 이벤트를 내고, 서버가 담당 표·예약·알림을 처리합니다.
