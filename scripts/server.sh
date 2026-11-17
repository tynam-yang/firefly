#!/usr/bin/env bash
# Firefly 后台启动脚本（关闭终端后服务继续运行）
# 用法：
#   ./scripts/server.sh start [dev|prod] [http|https|alt]   默认 prod https
#   ./scripts/server.sh restart [dev|prod] [http|https|alt] 默认 prod https
#   ./scripts/server.sh stop
#   ./scripts/server.sh status
#
# 快捷示例：
#   ./scripts/server.sh start              # HTTPS 生产 80+443 (需 sudo)
#   ./scripts/server.sh start prod alt     # HTTPS 生产 3000+3443 免 sudo
#   ./scripts/server.sh start dev alt      # HTTPS 开发 3000+3443 免 sudo
#   ./scripts/server.sh start dev http     # HTTP 开发 3000
#   sudo ./scripts/server.sh start         # 正式 HTTPS 80+443
#
# 关闭本脚本所在终端不会影响服务（nohup + disown 已脱离 shell job table）

set -euo pipefail
cd "$(dirname "$0")/.."
APP_DIR="$(pwd)"

# PID 文件放在项目根目录，避免 npm run build 清空 .next 后无法停止服务
PID_FILE=".server.pid"
LOG_FILE=".next/server.log"
mkdir -p .next

# ---------- 颜色 ----------
RED='\033[0;31m'; GREEN='\033[0;32m'; YELLOW='\033[1;33m'; NC='\033[0m'

# ---------- 参数解析 ----------
ACTION="${1:-start}"        # start | restart | stop | status
case "$ACTION" in
  start|restart|stop|status) shift ;;
  *) ACTION="start" ;;
esac

# ---------- 进程工具 ----------
get_pid()  { [ -f "$PID_FILE" ] && cat "$PID_FILE" 2>/dev/null || true; }

# PID 文件丢失时（如重新 build 清空过 .next），按进程工作目录兜底查找本项目服务
find_pids_by_cwd() {
  local pid cwd
  while IFS= read -r pid; do
    [ -n "$pid" ] || continue
    cwd=$(lsof -a -p "$pid" -d cwd -Fn 2>/dev/null | sed -n 's/^n//p')
    [ "$cwd" = "$APP_DIR" ] && echo "$pid"
  done < <(ps -eo pid=,args= 2>/dev/null | grep -E 'node .*(server\.js|next)' | grep -v grep | awk '{print $1}')
}

get_pids() {
  local pids=""
  local p; p=$(get_pid)
  if [ -n "$p" ] && kill -0 "$p" 2>/dev/null; then pids="$p"; fi
  pids="$pids $(find_pids_by_cwd | tr '\n' ' ')"
  echo $pids | tr ' ' '\n' | sed '/^$/d' | sort -u | tr '\n' ' '
}

is_alive() { [ -n "$(get_pids)" ]; }

# 停止：先礼貌 TERM，后强制 KILL，处理整个进程组
do_kill() {
  local p="$1"
  # TERM 主进程及它的子进程（进程组）
  kill -- -"$p" 2>/dev/null || kill "$p" 2>/dev/null || true
  for _ in $(seq 1 30); do kill -0 "$p" 2>/dev/null || break; sleep 0.5; done
  kill -9 -- -"$p" 2>/dev/null || kill -9 "$p" 2>/dev/null || true
}

# ---------- stop / status ----------
do_stop() {
  local pids; pids=$(get_pids)
  if [ -z "$pids" ]; then
    echo -e "${YELLOW}● 没有运行中的服务${NC}"
    rm -f "$PID_FILE"
    return 0
  fi
  for p in $pids; do
    echo -n "正在停止 PID=$p ... "
    do_kill "$p"
    echo -e "${GREEN}已停止${NC}"
  done
  rm -f "$PID_FILE"
}

do_status() {
  local pids; pids=$(get_pids)
  if [ -n "$pids" ]; then
    for p in $pids; do
      echo -e "${GREEN}● 运行中${NC} PID=$p"
      ps -o pid,ppid,pgid,command -p "$p" 2>/dev/null | sed '1s/^/  /;2s/^/  /'
    done
    echo "  日志: tail -f $LOG_FILE"
    echo "  停止: $0 stop"
  else
    echo -e "${RED}✗ 未运行${NC}"
    [ -f "$PID_FILE" ] && echo "  (残留 PID 文件，上次异常退出)"
  fi
}

# ---------- start ----------
do_start() {
  local MODE="${1:-prod}"     # dev | prod
  local PROTO="${2:-https}"   # http | https | alt
  local PORT HTTPS_PORT ENVS EXE
  mkdir -p .next

  # 同步数据库结构并生成 Prisma Client：拉取新代码后直接 start / restart 即可
  echo -e "${YELLOW}● 同步数据库结构 ...${NC}"
  npx prisma db push --skip-generate
  npx prisma generate

  # 端口 + 命令构造
  if [ "$MODE" = "dev" ]; then
    if   [ "$PROTO" = "http" ]; then
      PORT=3000; HTTPS_PORT=""; ENVS=""; EXE="npx next dev -H 0.0.0.0 -p $PORT"
    elif [ "$PROTO" = "alt" ]; then
      PORT=3000; HTTPS_PORT=3443; ENVS="NODE_ENV=development PORT=$PORT HTTPS_PORT=$HTTPS_PORT"; EXE="node server.js"
    else
      PORT=80;  HTTPS_PORT=443;   ENVS="NODE_ENV=development PORT=$PORT HTTPS_PORT=$HTTPS_PORT"; EXE="node server.js"
    fi
  else
    if   [ "$PROTO" = "http" ]; then
      PORT=80;  HTTPS_PORT="";   ENVS=""; EXE="npx next start -H 0.0.0.0 -p $PORT"
    elif [ "$PROTO" = "alt" ]; then
      PORT=3000; HTTPS_PORT=3443; ENVS="NODE_ENV=production PORT=$PORT HTTPS_PORT=$HTTPS_PORT"; EXE="node server.js"
    else
      PORT=80;  HTTPS_PORT=443;  ENVS="NODE_ENV=production PORT=$PORT HTTPS_PORT=$HTTPS_PORT"; EXE="node server.js"
    fi
  fi

  # 特权端口检查
  if { [ "$PROTO" = "https" ] || [ "$PROTO" = "http" ]; } && \
     { [ "$PORT" -lt 1024 ] || { [ -n "$HTTPS_PORT" ] && [ "$HTTPS_PORT" -lt 1024 ]; }; }; then
    if [ "$(id -u)" -ne 0 ]; then
      echo -e "${YELLOW}⚠  端口 $PORT / ${HTTPS_PORT} 需要 root 权限${NC}"
      echo -e "   请改用: ${GREEN}sudo $0 start $MODE $PROTO${NC}"
      echo -e "   或免 sudo 测试: ${GREEN}$0 start $MODE alt${NC}"
      exit 1
    fi
  fi

  # 生产模式每次启动前构建，确保 git pull 后的新代码生效
  if [ "$MODE" = "prod" ]; then
    echo -e "${YELLOW}● 构建生产版本 ...${NC}"
    npm run build
  fi

  # 停掉残留
  if is_alive; then
    echo -e "${YELLOW}⚠  已有服务在运行 (PID=$(get_pid))，先停掉${NC}"
    do_stop
  fi
  rm -f "$PID_FILE"

  echo -e "${GREEN}▶ 启动 $MODE $PROTO 模式 ...${NC}"
  echo "  环境: $ENVS"
  echo "  命令: $EXE"
  echo "  日志: $LOG_FILE"

  # ===== 核心守护：nohup 忽略 SIGHUP + & 后台 + disown 脱离 shell job table =====
  # 关闭当前终端/脚本不会影响进程
  nohup env $ENVS $EXE </dev/null >> "$LOG_FILE" 2>&1 &
  local pid=$!
  disown "$pid"
  echo "$pid" > "$PID_FILE"

  # 等待就绪
  echo -n "  等待就绪"
  for _ in $(seq 1 60); do
    sleep 0.5
    if curl -s -o /dev/null --max-time 2 "http://127.0.0.1:${PORT}" 2>/dev/null \
       || ( [ -n "$HTTPS_PORT" ] && curl -sk -o /dev/null --max-time 2 "https://127.0.0.1:${HTTPS_PORT}" 2>/dev/null ); then
      break
    fi
    echo -n "."
  done
  echo

  if is_alive; then
    echo -e "${GREEN}● 启动成功 PID=$pid${NC}"
    echo -e "   HTTP:  ${YELLOW}http://localhost:${PORT}${NC}"
    [ -n "$HTTPS_PORT" ] && echo -e "   HTTPS: ${YELLOW}https://localhost:${HTTPS_PORT}${NC}"
    echo -e "   ${GREEN}关闭本终端不会停止服务${NC}"
  else
    echo -e "${RED}✗ 启动失败，查看日志: $LOG_FILE${NC}"
    tail -20 "$LOG_FILE"
    rm -f "$PID_FILE"
    exit 1
  fi
}

# ---------- 入口 ----------
case "$ACTION" in
  start)  do_start "${1:-prod}" "${2:-https}" ;;
  # 重启：先停掉旧进程，再按同样参数启动（do_start 内部也会清理残留）
  restart)
    do_stop
    do_start "${1:-prod}" "${2:-https}"
    ;;
  stop)   do_stop   ;;
  status) do_status ;;
  *) echo "未知操作: $ACTION"; exit 1 ;;
esac
