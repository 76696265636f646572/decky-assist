#!/usr/bin/env bash
#
# add-steamos-grub.sh
#
# Adds / maintains a custom GRUB menu entry for SteamOS.
#
# This script is the single source of truth for its entry. It owns the
# region between the BEGIN/END markers in /etc/grub.d/40_custom and
# rewrites it on every run, so:
#   * the entry is never duplicated, and
#   * any manual edit inside the managed region is reverted on next run.
#
# To discourage edits outside this script, the file is locked with the
# immutable attribute (chattr +i) after writing. The script clears it
# before writing and re-applies it afterwards.
#
# NOTE: immutability is a guardrail, not a security boundary. Any root
# user can run `chattr -i /etc/grub.d/40_custom` and edit the file. There
# is no Linux mechanism to restrict a file to "this script only".
#
# SteamOS (A/B internal install) boots through Valve's chainloader,
# steamcl.efi, on the EFI System Partition (label "esp"). steamcl.efi
# picks the A/B slot, so one entry is enough.
#
# Usage:
#   sudo ./add-steamos-grub.sh            # add/refresh entry, then re-lock
#   sudo ./add-steamos-grub.sh --unlock   # just clear immutability and exit
#
# The entry is pinned to the ESP's filesystem UUID by default (stable and
# unambiguous). The UUID is auto-resolved from the ESP label; override with:
#   sudo ESP_UUID=4815-B8C3 ./add-steamos-grub.sh    # use this UUID directly
#   sudo ESP_PART=/dev/nvme0n1p1 ./add-steamos-grub.sh  # UUID of this device
#   sudo ESP_LABEL=esp ./add-steamos-grub.sh         # UUID of partition w/ label

set -euo pipefail

CUSTOM_FILE="/etc/grub.d/40_custom"

# --- managed-region markers (the script owns everything between these) -----
BEGIN_MARKER="### BEGIN decky-ai-assist: SteamOS (managed - do not edit) ###"
END_MARKER="### END decky-ai-assist: SteamOS ###"
# Legacy single-line marker from earlier script versions (still cleaned up).
OLD_MARKER="### decky-ai-assist: SteamOS ###"

# Where steamcl.efi lives on the ESP.
STEAMCL_PATH="${STEAMCL_PATH:-/EFI/steamos/steamcl.efi}"

# --- helpers ---------------------------------------------------------------
die() { echo "error: $*" >&2; exit 1; }

require_root() {
    [[ "${EUID}" -eq 0 ]] || die "must be run as root (try: sudo $0)"
}

# Clear/set the immutable flag, tolerating filesystems that don't support it.
unlock_file() {
    [[ -f "${CUSTOM_FILE}" ]] || return 0
    if lsattr "${CUSTOM_FILE}" 2>/dev/null | awk '{print $1}' | grep -q i; then
        chattr -i "${CUSTOM_FILE}" 2>/dev/null \
            || echo "warning: could not clear immutable flag (continuing)"
    fi
}

lock_file() {
    chattr +i "${CUSTOM_FILE}" 2>/dev/null \
        && echo "locked: ${CUSTOM_FILE} is now immutable (chattr -i to unlock)" \
        || echo "warning: could not set immutable flag (filesystem may not support it)"
}

# Emit the GRUB "search" line for the ESP. UUID is preferred (stable and
# unambiguous); the resolution order is:
#   1. ESP_UUID, if given
#   2. UUID of ESP_PART, if given
#   3. UUID of the partition with label ESP_LABEL (default: esp)
#   4. fall back to a label search only if no UUID can be resolved
search_line() {
    local part="$1" label="$2" uuid="${ESP_UUID:-}"

    if [[ -z "${uuid}" && -n "${part}" ]]; then
        uuid="$(blkid -s UUID -o value "${part}" 2>/dev/null || true)"
        [[ -n "${uuid}" ]] || die "could not read UUID of ${part}"
    fi
    if [[ -z "${uuid}" && -n "${label}" ]]; then
        uuid="$(blkid -L "${label}" 2>/dev/null | xargs -r blkid -s UUID -o value 2>/dev/null || true)"
    fi

    if [[ -n "${uuid}" ]]; then
        echo "    search --no-floppy --fs-uuid --set=root ${uuid}"
    else
        die "could not resolve a UUID for the ESP (label '${label:-?}' not found). Set ESP_UUID=... or ESP_PART=/dev/..."
    fi
}

# grub-mkconfig sources EVERY executable file in /etc/grub.d, regardless of
# name. A leftover executable backup (40_custom.bak, *.orig, *~, ...) is
# therefore silently turned into live config and produces duplicate entries.
# Strip the executable bit from such files so GRUB ignores them.
neutralize_backups() {
    local f
    shopt -s nullglob
    for f in /etc/grub.d/*.bak /etc/grub.d/*.orig /etc/grub.d/*.save \
             /etc/grub.d/*~ /etc/grub.d/*.dpkg-* /etc/grub.d/*.ucf-*; do
        if [[ -f "${f}" && -x "${f}" ]]; then
            chattr -i "${f}" 2>/dev/null || true
            chmod -x "${f}"
            echo "neutralized executable backup: ${f} (GRUB will no longer source it)"
        fi
    done
    shopt -u nullglob
}

# Replace the managed region with fresh content (idempotent, no duplicates).
# Also strips legacy duplicates: the old single-line marker, the old managed
# region, AND any other `menuentry "SteamOS"` block however it got there.
# All other content in the file is preserved.
write_managed_block() {
    local body="$1"
    local tmp
    tmp="$(mktemp)"

    if [[ -f "${CUSTOM_FILE}" ]]; then
        awk -v B="${BEGIN_MARKER}" -v E="${END_MARKER}" -v O="${OLD_MARKER}" '
            # Drop our own markers; the BEGIN..END region is skipped wholesale.
            $0 == B { inregion=1; pend=""; next }
            $0 == E { inregion=0; pend=""; next }
            $0 == O { pend=""; next }
            inregion == 1 { next }

            # Inside a SteamOS menuentry: skip until braces balance.
            inblock == 1 {
                o=$0; closes=gsub(/}/,"",o)
                c=$0; opens=gsub(/{/,"",c)
                depth += opens - closes
                if (depth <= 0) inblock=0
                next
            }

            # Start of any `menuentry "SteamOS"` block -> drop it (and the
            # comment line buffered just before it, if any).
            /^[[:space:]]*menuentry[[:space:]]+"SteamOS"/ {
                pend=""
                o=$0; closes=gsub(/}/,"",o)
                c=$0; opens=gsub(/{/,"",c)
                depth = opens - closes
                if (depth > 0) inblock=1
                next
            }

            # Buffer a lone comment so it can be dropped if it introduces a
            # SteamOS block; keep the shebang (line 1) untouched.
            /^[[:space:]]*#/ && NR > 1 {
                if (pend != "") print pend
                pend=$0
                next
            }

            { if (pend != "") { print pend; pend="" } print }
            END { if (pend != "") print pend }
        ' "${CUSTOM_FILE}" > "${tmp}"
    else
        printf '#!/bin/sh\nexec tail -n +3 $0\n# Entries below are added verbatim to grub.cfg\n' > "${tmp}"
    fi

    # Append the single fresh managed region.
    {
        printf '\n%s\n' "${BEGIN_MARKER}"
        printf '%s\n'   "${body}"
        printf '%s\n'   "${END_MARKER}"
    } >> "${tmp}"

    cat "${tmp}" > "${CUSTOM_FILE}"
    rm -f "${tmp}"
    chmod +x "${CUSTOM_FILE}"
}

# --- main ------------------------------------------------------------------
require_root

# --unlock: clear the lock so the file can be edited/removed, then stop.
if [[ "${1:-}" == "--unlock" ]]; then
    unlock_file
    echo "unlocked: ${CUSTOM_FILE} (re-run without --unlock to refresh and re-lock)"
    exit 0
fi

command -v grub-mkconfig >/dev/null 2>&1 || command -v update-grub >/dev/null 2>&1 \
    || die "neither grub-mkconfig nor update-grub found"

ESP_PART="${ESP_PART:-}"
ESP_LABEL="${ESP_LABEL:-esp}"
STEAMOS_SEARCH="$(search_line "${ESP_PART}" "${ESP_LABEL}")"
ESP_UUID_RESOLVED="${STEAMOS_SEARCH##* }"

read -r -d '' STEAMOS_BODY <<EOF || true
menuentry "SteamOS" {
    insmod part_gpt
    insmod fat
    insmod chain
${STEAMOS_SEARCH}
    chainloader ${STEAMCL_PATH}
}
EOF

echo "SteamOS: chainloading ${STEAMCL_PATH} on ESP (fs-uuid ${ESP_UUID_RESOLVED})"

unlock_file
neutralize_backups
write_managed_block "${STEAMOS_BODY}"

echo "regenerating GRUB config..."
if command -v update-grub >/dev/null 2>&1; then
    update-grub
else
    grub-mkconfig -o /boot/grub/grub.cfg
fi

lock_file
echo "done."
