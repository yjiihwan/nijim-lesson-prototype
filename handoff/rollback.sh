#!/bin/sh
# v2.78 달력 ↔ v2.77 되돌리기 (테스트서버 staging 브랜치, 기록을 지우지 않는 방식)
#   sh handoff/rollback.sh to-v277   v2.77-before-calendar 뒤 커밋을 한 커밋으로 되돌림
#   sh handoff/rollback.sh to-v278   방금 되돌림 커밋을 다시 되돌려 v2.78 로
#   PUSH=0 이면 push 안 함(로컬에서만 확인)
set -eu
TAG=v2.77-before-calendar
MSG="rollback: v2.77로 되돌림 (${TAG})"
git fetch -q origin --tags
git checkout -q staging
git pull -q --ff-only origin staging
case "${1:-}" in
  to-v277)
    git revert --no-commit "${TAG}..HEAD"
    git commit -q -m "$MSG"
    ;;
  to-v278)
    RB=$(git log --format=%H --grep="^rollback: v2.77로 되돌림" -n 1)
    [ -n "$RB" ] || { echo "되돌림 커밋이 없어요"; exit 1; }
    git revert --no-edit "$RB"
    ;;
  *) echo "사용법: sh handoff/rollback.sh to-v277 | to-v278"; exit 1 ;;
esac
git --no-pager log --oneline -3
[ "${PUSH:-1}" = 0 ] || git push -q origin staging
echo "끝 — 1~2분 뒤 https://yjiihwan.github.io/nijim-lesson-prototype/ 에 반영"
