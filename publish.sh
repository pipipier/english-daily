#!/usr/bin/env bash
# 生成今天的课程 → 合成音频 → 本地预览 → 确认后提交并推送到 GitHub Pages
#
# 用法：
#   ./publish.sh                          今天的原稿不存在就生成，然后合成、预览、发布
#   ./publish.sh --no-generate            不调用 LLM：今天的原稿必须已存在（例如手动改过）
#   ./publish.sh --level B1 --voice uk    --level/--topic/--model 传给 generate，
#                                         --voice/--speed/--audio-notice 传给 build
#   ./publish.sh --id 2026-12-16-b1       发布 content/<编号>.json（同一天的第二课等，原稿需已存在）
#   ./publish.sh --no-audio               只发布文字课，不合成音频
# 环境变量：PORT（预览端口，默认 8000）
set -euo pipefail
cd "$(dirname "$0")"

TODAY=$(date +%F)
ID=$TODAY
GENERATE=1
GEN_ARGS=()
BUILD_ARGS=()

while [[ $# -gt 0 ]]; do
  case "$1" in
    --no-generate) GENERATE=0; shift ;;
    --id) ID="${2:?--id 需要一个值}"; shift 2 ;;
    --level|--topic|--model) GEN_ARGS+=("$1" "${2:?$1 需要一个值}"); shift 2 ;;
    --voice|--speed) BUILD_ARGS+=("$1" "${2:?$1 需要一个值}"); shift 2 ;;
    --audio-notice|--no-audio-notice|--no-audio) BUILD_ARGS+=("$1"); shift ;;
    -h|--help) sed -n '2,11p' "$0"; exit 0 ;;
    *) echo "未知参数：$1（--help 查看用法）" >&2; exit 2 ;;
  esac
done

# 编号规则与网站一致：日期，可加后缀（如 2026-12-16-b1）
if [[ ! "$ID" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}(-[A-Za-z0-9_-]*[A-Za-z0-9_])?$ ]]; then
  echo "编号格式不对：$ID（应为 YYYY-MM-DD 或 YYYY-MM-DD-后缀）" >&2
  exit 2
fi
CONTENT="content/$ID.json"

if ! git remote get-url origin >/dev/null 2>&1; then
  echo "还没有设置 GitHub 远程仓库：git remote add origin <仓库地址>" >&2
  exit 1
fi

PY=python3
[[ -x .venv/bin/python ]] && PY=.venv/bin/python

if [[ -f "$CONTENT" ]]; then
  echo "==> $CONTENT 已存在，跳过生成"
elif [[ $GENERATE -eq 0 ]]; then
  echo "找不到 $CONTENT（使用了 --no-generate）" >&2
  exit 1
elif [[ ${#ID} -gt 10 ]]; then
  echo "找不到 $CONTENT：pipeline.py generate 只会生成 content/<日期>.json，带后缀的原稿请先手动保存" >&2
  exit 1
else
  echo "==> 生成 $CONTENT"
  # macOS 自带 bash 3.2：空数组要这样展开，否则 set -u 会报错
  "$PY" pipeline.py generate --date "$ID" ${GEN_ARGS[@]+"${GEN_ARGS[@]}"}
fi

echo "==> 生成课程文件"
"$PY" pipeline.py build "$CONTENT" ${BUILD_ARGS[@]+"${BUILD_ARGS[@]}"}

PORT=${PORT:-8000}
URL="http://localhost:$PORT/lesson.html?id=$ID"
"$PY" serve.py "$PORT" >/dev/null 2>&1 &
SERVER=$!
trap 'kill "$SERVER" 2>/dev/null || true; wait "$SERVER" 2>/dev/null || true' EXIT
sleep 1
if ! kill -0 "$SERVER" 2>/dev/null; then
  echo "预览服务器启动失败（端口 $PORT 可能被占用，可用 PORT=8001 ./publish.sh）" >&2
  exit 1
fi
echo "==> 本地预览：$URL"
command -v open >/dev/null && open "$URL" || true

read -r -p "检查无误后按回车发布，输入 n 取消：" ANSWER || ANSWER=""
if [[ "$ANSWER" == "n" || "$ANSWER" == "N" ]]; then
  echo "已取消，没有提交。"
  exit 0
fi
kill "$SERVER" 2>/dev/null || true
wait "$SERVER" 2>/dev/null || true

BRANCH=$(git branch --show-current)
if [[ "$BRANCH" != "main" ]]; then
  echo "注意：当前分支是 $BRANCH，GitHub Pages 只发布 main 分支"
fi

git add output content
if git diff --cached --quiet; then
  echo "==> 没有新变化，不需要提交"
else
  git commit -q -m "lesson $ID"
  echo "==> 已提交 lesson $ID"
fi
git push -q origin HEAD

REMOTE=$(git remote get-url origin)
if [[ "$REMOTE" =~ github\.com[:/]([^/]+)/([^/]+)$ ]]; then
  REPO=${BASH_REMATCH[2]%.git}
  echo "==> 已推送，约 1–2 分钟后生效：https://${BASH_REMATCH[1]}.github.io/$REPO/"
else
  echo "==> 已推送"
fi
