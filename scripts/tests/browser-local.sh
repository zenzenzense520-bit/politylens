#!/usr/bin/env bash
# 修改：通过已安装的 Playwright 技能检查本地页面，浏览器输出留在日志目录。
set -euo pipefail
cd "$(dirname "$0")/../.."
mkdir -p logs/browser
cd logs/browser
wrapper="${PLAYWRIGHT_CLI_WRAPPER:-$HOME/.codex/skills/playwright/scripts/playwright_cli.sh}"
bash "$wrapper" -s=politycheck "$@" 2>&1 | tee -a ../browser-local.log
