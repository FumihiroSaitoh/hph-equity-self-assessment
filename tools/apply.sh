#!/usr/bin/env bash
# 投稿を反映して dataブランチに送り、結果を投稿に書き込む。同時に複数の投稿があっても、取り直して再実行する。
# HPH自己評価ツールの tools/apply.sh と同じ流れ。承認の手順はない（性善説）。
set -euo pipefail
data="$RUNNER_TEMP/data"; result="$RUNNER_TEMP/result.json"
git config user.name "github-actions[bot]"
git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
ok=0
for try in 1 2 3 4 5 6 7 8; do
  git worktree remove --force "$data" 2>/dev/null || true
  found=0; git ls-remote --exit-code --heads origin data >/dev/null || found=$?
  if [ "$found" -eq 0 ]; then
    git fetch -q --depth=1 origin data
    git worktree add -q --detach "$data" FETCH_HEAD
  elif [ "$found" -eq 2 ]; then
    git worktree add -q --detach "$data" HEAD
    git -C "$data" checkout -q --orphan "data-new-$try"
    git -C "$data" rm -rqf .
  else
    echo "dataブランチを確認できません" >&2; exit 1
  fi
  node tools/process.mjs "$GITHUB_EVENT_PATH" "$data" "$result"
  [ "$(jq -r .status "$result")" = ignore ] && exit 0
  node tools/index.mjs "$data"
  if [ -z "$(git -C "$data" status --porcelain)" ]; then ok=1; break; fi
  git -C "$data" add shared summary
  git -C "$data" commit -qm "共有データを更新 (#$ISSUE)"
  if git -C "$data" push -q origin HEAD:refs/heads/data; then ok=1; break; fi
  sleep $((try * 3 + RANDOM % 5))
done
[ "$ok" -eq 1 ] || { gh issue comment "$ISSUE" --body "保存に失敗しました。管理者が、この投稿の処理（Actions）を再実行してください。"; exit 1; }

status=$(jq -r .status "$result")
jq -r .comment "$result" > "$RUNNER_TEMP/comment.md"
gh issue comment "$ISSUE" --body-file "$RUNNER_TEMP/comment.md"
label() { gh label create "$1" --color "$2" --force >/dev/null; gh issue edit "$ISSUE" --add-label "$1"; }
case "$status" in
  done) label 反映済み 0E8A16; gh issue close "$ISSUE" ;;
  partial|error) label 要確認 D93F0B ;;
esac
