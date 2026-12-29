#!/bin/bash
# Every suite, one after another: bash test/all.sh axe.min.js
# Only a part of them, so that several machines share the work: bash test/all.sh axe.min.js 2/4
axe=$(realpath "$1") || exit 1
IFS=/ read -r part parts <<< "${2:-1/1}"
cd "$(dirname "$0")/.." || exit 1
old=src/reference_v1.html
failed=
count=0
run() {
  ((count++ % parts == part - 1)) || return
  echo "=== $*"
  "$@" || failed+=" $2"
}
model() {
  local dump
  dump=$(mktemp)
  node test/dump.js index.html "$dump" && python3 test/check_model.py "$dump"
}
# The longest ones first, so the parts take about the same time
run node test/en.js . "$axe" text
for name in train tools codes; do run node "test/$name.js" index.html "$axe"; done
run node test/memory.js index.html
run node test/en.js . "$axe" switch,layout
for name in exam meas accept signal wiring diag nets proto cmd book dict types live; do run node "test/$name.js" index.html "$axe"; done
for name in home menu pwa; do run node "test/$name.js" . "$axe"; done
run node test/app.js index.html $old "$axe"
run node test/app.js claude/index.html $old "$axe" photo,lazy
run node test/random.js index.html
run node test/ways.js index.html
run node test/update.js .
run node test/regress.js index.html test/model_v1.js
run model
echo "=== ${failed:+failed:}${failed:-all passed}"
[ -z "$failed" ]
