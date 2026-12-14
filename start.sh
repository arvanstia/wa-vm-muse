#!/usr/bin/env bash
# Hidupkan layanan WA VM di latar. Aman dijalankan ulang: bila sudah jalan, tidak dobel.
cd "$(dirname "$0")"
mkdir -p log
if [ -f wa.pid ] && kill -0 "$(cat wa.pid)" 2>/dev/null; then
  echo "WA VM sudah berjalan (PID $(cat wa.pid)). Status: cat status.json"
  exit 0
fi
nohup node wa.js >> log/layanan.log 2>&1 &
echo $! > wa.pid
echo "WA VM dimulai (PID $!). Log: log/layanan.log · Status: status.json"
echo "Berhenti: kill \$(cat wa.pid)"
