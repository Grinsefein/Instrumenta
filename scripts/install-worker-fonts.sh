#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"

FONTS_SRC="${ROOT_DIR}/public/fonts"
FONTCONF_SRC="${ROOT_DIR}/config/fonts/workdesk-fonts.conf"

FONTS_DEST="${XDG_DATA_HOME:-${HOME}/.local/share}/fonts/workdesk"
FONTCONF_DEST_DIR="${XDG_CONFIG_HOME:-${HOME}/.config}/fontconfig/conf.d"
FONTCONF_DEST="${FONTCONF_DEST_DIR}/60-workdesk-fonts.conf"

if [[ ! -d "${FONTS_SRC}" ]]; then
  echo "Font source directory not found: ${FONTS_SRC}" >&2
  exit 1
fi

mkdir -p "${FONTS_DEST}" "${FONTCONF_DEST_DIR}"
cp -f "${FONTS_SRC}"/*.ttf "${FONTS_DEST}/"
cp -f "${FONTCONF_SRC}" "${FONTCONF_DEST}"

if command -v fc-cache >/dev/null 2>&1; then
  fc-cache -f "${FONTS_DEST}"
  echo "Installed Workdesk metric-compatible fonts into ${FONTS_DEST} and refreshed fontconfig cache."
else
  echo "Installed Workdesk fonts into ${FONTS_DEST}. Note: fc-cache not found; run fc-cache -f manually after installing fontconfig." >&2
fi
