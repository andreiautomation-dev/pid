#!/bin/bash
# Every suite, one after another: bash test/all.sh axe.min.js
axe=$(realpath "$1") || exit 1
cd "$(dirname "$0")/.." || exit 1
old=src/reference_v1.html
failed=
run() {
  echo "=== $*"
  "$@" || failed+=" $2"
}
for name in accept signal types wiring tools proto codes nets dict cmd book diag train exam live; do run node "test/$name.js" index.html "$axe"; done
for name in home menu pwa en; do run node "test/$name.js" . "$axe"; done
run node test/app.js index.html $old "$axe"
run node test/app.js claude/index.html $old "$axe" photo,lazy
run node test/regress.js index.html test/model_v1.js
dump=$(mktemp)
run node test/dump.js index.html "$dump"
run python3 test/check_model.py "$dump"
echo "=== ${failed:+failed:}${failed:-all passed}"
[ -z "$failed" ]
