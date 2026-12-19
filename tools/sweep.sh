#!/usr/bin/env bash
# 取りこぼした投稿を拾い直す（毎日の処理で使う）。
# 開いたままでラベルのない、10分以上前の保存の投稿を、投稿されたときと同じ手順（apply.sh）で処理する。
set -euo pipefail
cutoff=$(date -u -d '10 minutes ago' +%Y-%m-%dT%H:%M:%SZ)
nums=$(gh api "repos/$GITHUB_REPOSITORY/issues?state=open&per_page=100" \
  --jq ".[] | select(.pull_request == null) | select((.labels | length) == 0) | select(.created_at < \"$cutoff\") | select(.body != null and (.body | contains(\"HPH-EQ-SHARE-1:\"))) | .number")
for n in $nums; do
  ev="$RUNNER_TEMP/event-$n.json"
  gh api "repos/$GITHUB_REPOSITORY/issues/$n" --jq '{action:"opened",issue:.}' > "$ev"
  echo "投稿 #$n を処理します"
  GITHUB_EVENT_PATH="$ev" ISSUE="$n" bash tools/apply.sh || echo "投稿 #$n は処理できませんでした"
done
