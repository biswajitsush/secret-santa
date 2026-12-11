#!/bin/bash
cd "$(dirname "$0")"
command -v node >/dev/null || { echo "Please install Node.js from https://nodejs.org first."; read; exit 1; }
( sleep 1; open http://localhost:3000 ) &
node server.js
