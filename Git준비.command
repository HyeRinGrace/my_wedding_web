#!/bin/zsh -f
set -eu
cd -- "${0:A:h}"
if [[ -e .git ]]; then
  echo '이미 Git 저장소가 있습니다. 기존 설정을 유지합니다.'
  exit 0
fi
git init -b main
git fetch ./our-vows.bundle refs/heads/main
git reset --mixed FETCH_HEAD
git status --short
echo 'Git 초기화 완료. 비공개 저장소에 연결하세요.'
