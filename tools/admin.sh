#!/usr/bin/env bash
# 事務局の操作の投稿を反映する。投稿者が admin-config.json の admins にいないときは何もしない。
set -euo pipefail
author=$(jq -r '.issue.user.login' "$GITHUB_EVENT_PATH")
if ! jq -e --arg a "$author" '.admins | map(ascii_downcase) | index($a | ascii_downcase)' tools/admin-config.json >/dev/null; then
  echo "管理者ではない投稿者のため、反映しません（$author）"; exit 0
fi
git config user.name "github-actions[bot]"
git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
data="$RUNNER_TEMP/data"; result="$RUNNER_TEMP/admin.json"
ok=0
for try in 1 2 3 4 5 6; do
  git fetch -q origin main && git reset -q --hard origin/main
  git worktree remove --force "$data" 2>/dev/null || true
  if git ls-remote --exit-code --heads origin data >/dev/null; then
    git fetch -q --depth=1 origin data; git worktree add -q --detach "$data" FETCH_HEAD
  else
    git worktree add -q --detach "$data" HEAD; git -C "$data" checkout -q --orphan "data-new-$try"; git -C "$data" rm -rqf .
  fi
  node tools/admin.mjs "$GITHUB_EVENT_PATH" "$PWD" "$data" "$result"
  status=$(jq -r .status "$result"); target=$(jq -r .target "$result")
  [ "$status" = ignore ] && exit 0
  if [ "$status" != done ]; then ok=1; break; fi
  if [ "$target" = main ]; then
    git add members.json
    git diff --cached --quiet && { ok=1; break; }
    git commit -qm "名簿を更新 (#$ISSUE)"
    git push -q origin HEAD:refs/heads/main && { ok=1; break; }
  else
    node tools/index.mjs "$data"; node tools/excel.mjs "$data"
    [ -z "$(git -C "$data" status --porcelain)" ] && { ok=1; break; }
    git -C "$data" add shared summary
    git -C "$data" commit -qm "事務局の操作 (#$ISSUE)"
    git -C "$data" push -q origin HEAD:refs/heads/data && { ok=1; break; }
  fi
  sleep $((try * 3))
done
[ "$ok" -eq 1 ] || { gh issue comment "$ISSUE" --body "反映に失敗しました。Actions の記録を確かめてください。"; exit 1; }
jq -r .comment "$result" > "$RUNNER_TEMP/c.md"
gh issue comment "$ISSUE" --body-file "$RUNNER_TEMP/c.md"
if [ "$status" = done ]; then gh label create 反映済み --color 0E8A16 --force >/dev/null; gh issue edit "$ISSUE" --add-label 反映済み; gh issue close "$ISSUE"
else gh label create 要確認 --color D93F0B --force >/dev/null; gh issue edit "$ISSUE" --add-label 要確認; fi
