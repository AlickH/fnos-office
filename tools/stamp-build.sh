#!/bin/bash
# 构建前把 index.html 里的 __BUILD__ 换成时间戳，确保前端脚本升级后不走旧缓存
set -e
F="${1:?index.html 路径}"
TS=$(date +%Y%m%d%H%M%S)
sed -i "s/__BUILD__/${TS}/g" "$F"
echo "stamped: $TS"
