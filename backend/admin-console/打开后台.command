#!/bin/zsh
set -eu
admin_directory="$(cd "$(dirname "$0")" && pwd)"
backend_directory="$(cd "$admin_directory/.." && pwd)"
exec "$backend_directory/.venv/bin/python" -B "$admin_directory/manage.py" start
