#!/bin/sh
# 把 dist/ 發布到 gh-pages 分支
set -e
npm run build
touch dist/.nojekyll
export GIT_INDEX_FILE="$(git rev-parse --absolute-git-dir)/pages-index"
rm -f "$GIT_INDEX_FILE"
git --work-tree=dist add -A -f .
tree=$(git write-tree)
rm -f "$GIT_INDEX_FILE"
commit=$(git commit-tree "$tree" -m "Deploy $(git rev-parse --short HEAD)")
git push -f origin "$commit:refs/heads/gh-pages"
