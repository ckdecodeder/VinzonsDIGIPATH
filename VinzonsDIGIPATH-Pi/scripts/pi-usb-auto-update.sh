#!/usr/bin/env bash
# Auto-copy VinzonsDIGIPATH-Pi from a plugged-in USB drive to Desktop, then eject.
# Triggered by udev when a USB storage partition is inserted (see pi-install-usb-hook.sh).

set -eu

MARKER_NEW="pi_ws_scanner.py"
MARKER_OLD="pi_scanner_bridge.py"
LOG="/var/log/digipath-usb-update.log"
LOCK="/run/digipath-usb-update.lock"
RUN_USER="${SUDO_USER:-${DIGIPATH_USER:-digipathberry}}"
USER_HOME="$(getent passwd "$RUN_USER" | cut -d: -f6)"
if [[ -z "$USER_HOME" ]]; then
  USER_HOME="/home/$RUN_USER"
fi
DEST="${USER_HOME}/Desktop/VinzonsDIGIPATH-Pi"

log() {
  echo "$(date -Iseconds) $*" | tee -a "$LOG"
}

stop_existing_scanner() {
  log "Stopping existing scanner before replacing Desktop package..."

  if systemctl list-unit-files digipath-ws-scanner.service >/dev/null 2>&1; then
    systemctl stop digipath-ws-scanner.service >>"$LOG" 2>&1 || true
  fi
  if systemctl list-unit-files digipath-scanner.service >/dev/null 2>&1; then
    systemctl stop digipath-scanner.service >>"$LOG" 2>&1 || true
  fi

  pkill -TERM -f "pi_ws_scanner.py" 2>/dev/null || true
  pkill -TERM -f "pi_scanner_bridge.py" 2>/dev/null || true
  for _ in 1 2 3 4 5; do
    pgrep -af "pi_ws_scanner.py|pi_scanner_bridge.py" >/dev/null 2>&1 || return 0
    sleep 1
  done
  pkill -KILL -f "pi_ws_scanner.py" 2>/dev/null || true
  pkill -KILL -f "pi_scanner_bridge.py" 2>/dev/null || true
}

exec 9>"$LOCK"
if ! flock -n 9; then
  exit 0
fi
trap 'rm -f "$LOCK"' EXIT

log "USB insert detected — waiting for mount..."

resolve_usb_mount() {
  local src="$1"
  local mount_point=""

  mount_point="$(findmnt -n -o TARGET --target "$src" 2>/dev/null || true)"
  if [[ -n "$mount_point" ]]; then
    echo "$mount_point"
    return 0
  fi

  local dir="$src"
  while [[ "$dir" != "/" ]]; do
    if findmnt -n "$dir" &>/dev/null; then
      echo "$dir"
      return 0
    fi
    dir="$(dirname "$dir")"
  done

  return 1
}

eject_usb_source() {
  local src="$1"
  local mount_point=""
  local part_dev=""
  local disk_dev=""
  local attempt=""

  mount_point="$(resolve_usb_mount "$src" || true)"
  if [[ -z "$mount_point" ]]; then
    log "Could not resolve USB mount point — skip eject."
    return 1
  fi

  part_dev="$(findmnt -n -o SOURCE --target "$mount_point" 2>/dev/null || true)"
  log "Ejecting USB at $mount_point (${part_dev:-unknown device})..."

  sync
  sleep 1

  for attempt in 1 2 3; do
    if command -v udisksctl >/dev/null 2>&1 && [[ -n "$part_dev" ]]; then
      if udisksctl unmount -b "$part_dev" >>"$LOG" 2>&1; then
        log "udisksctl unmount OK (attempt $attempt)"
        break
      fi
    fi

    if findmnt -n "$mount_point" &>/dev/null; then
      fuser -km "$mount_point" >>"$LOG" 2>&1 || true
      sleep 1
      if umount "$mount_point" >>"$LOG" 2>&1; then
        log "umount OK (attempt $attempt)"
        break
      fi
      umount -l "$mount_point" >>"$LOG" 2>&1 || true
      sleep 1
    else
      break
    fi
  done

  if findmnt -n "$mount_point" &>/dev/null; then
    log "WARN: Failed to unmount $mount_point — USB will stay plugged in."
    return 1
  fi
  log "Unmounted $mount_point"

  if [[ -n "$part_dev" ]]; then
    disk_dev="$(lsblk -n -o PKNAME "$part_dev" 2>/dev/null | head -1 || true)"
    if [[ -n "$disk_dev" && "$disk_dev" != "$part_dev" ]]; then
      disk_dev="/dev/$disk_dev"
    else
      disk_dev="$part_dev"
    fi
  fi

  sync
  sleep 1

  if [[ -n "$disk_dev" ]] && command -v udisksctl >/dev/null 2>&1; then
    if udisksctl power-off -b "$disk_dev" >>"$LOG" 2>&1; then
      log "USB powered off — safe to remove."
      return 0
    fi
  fi

  if [[ -n "$disk_dev" ]] && command -v eject >/dev/null 2>&1; then
    if eject "$disk_dev" >>"$LOG" 2>&1; then
      log "USB ejected — safe to remove."
      return 0
    fi
  fi

  log "USB unmounted — safe to remove."
  return 0
}

find_usb_package() {
  local paths=(
    /media/*/*
    /media/*
    /run/media/*/*
    /run/media/*
  )

  for path in "${paths[@]}"; do
    [[ -e "$path" ]] || continue
    if [[ -f "$path/$MARKER_NEW" || -f "$path/$MARKER_OLD" ]]; then
      echo "$path"
      return 0
    fi
    if [[ -f "$path/VinzonsDIGIPATH-Pi/$MARKER_NEW" || -f "$path/VinzonsDIGIPATH-Pi/$MARKER_OLD" ]]; then
      echo "$path/VinzonsDIGIPATH-Pi"
      return 0
    fi
  done

  while IFS= read -r mount_root; do
    [[ -d "$mount_root" ]] || continue
    for entry in "$mount_root"/*; do
      [[ -e "$entry" ]] || continue
      if [[ -f "$entry/$MARKER_NEW" || -f "$entry/$MARKER_OLD" ]]; then
        echo "$entry"
        return 0
      fi
      if [[ -f "$entry/VinzonsDIGIPATH-Pi/$MARKER_NEW" || -f "$entry/VinzonsDIGIPATH-Pi/$MARKER_OLD" ]]; then
        echo "$entry/VinzonsDIGIPATH-Pi"
        return 0
      fi
    done
  done < <(find /media /run/media -mindepth 1 -maxdepth 2 -type d 2>/dev/null | sort -u)

  return 1
}

find_usb_package_with_retry() {
  local attempt found=""
  for attempt in 1 2 3 4 5 6 7 8 9 10; do
    found="$(find_usb_package || true)"
    if [[ -n "$found" ]]; then
      echo "$found"
      return 0
    fi
    sleep 2
  done
  return 1
}

SRC="$(find_usb_package_with_retry || true)"
if [[ -z "$SRC" ]]; then
  log "No VinzonsDIGIPATH-Pi package found on USB."
  exit 0
fi

USB_MOUNT="$(resolve_usb_mount "$SRC" || true)"

log "Found USB package: $SRC"
if [[ -n "$USB_MOUNT" ]]; then
  log "USB mount point: $USB_MOUNT"
fi
log "Copying to $DEST (overwrite)..."
log "Run user: $RUN_USER | Home: $USER_HOME"

stop_existing_scanner
mkdir -p "$(dirname "$DEST")"
STAGING="${DEST}.staging"
BACKUP="${DEST}.prev"
rm -rf "$STAGING" "$BACKUP"

if command -v rsync >/dev/null 2>&1; then
  rsync -a --delete --exclude='.venv' --exclude='__pycache__' --info=stats1 "$SRC"/ "$STAGING"/ >>"$LOG" 2>&1
else
  cp -a "$SRC" "$STAGING"
  rm -rf "$STAGING/.venv" "$STAGING/__pycache__"
fi

# Preserve the Pi's working .env (API keys, backend URL, motor tuning) unless the Pi has none yet.
if [[ -f "$DEST/.env" ]]; then
  cp -a "$DEST/.env" "$STAGING/.env"
  log "Preserved existing Desktop .env."
fi

if [[ ! -d "$STAGING" ]] || [[ ! -f "$STAGING/$MARKER_NEW" && ! -f "$STAGING/$MARKER_OLD" ]]; then
  log "ERROR: Staging copy incomplete — keeping existing $DEST untouched."
  rm -rf "$STAGING"
  exit 1
fi

# Normalize CRLF and script permissions in staging without executing untrusted USB scripts as root.
while IFS= read -r -d '' file; do
  sed -i 's/\r$//' "$file" 2>/dev/null || true
  [[ "$file" == *.sh ]] && chmod +x "$file" 2>/dev/null || true
done < <(find "$STAGING" \( -name '*.sh' -o -name '.env' -o -name 'pi_ws_scanner.env' -o -name 'pi_ws_scanner.env.example' \) -print0 2>/dev/null)

# Keep existing Pi .venv when available so offline updates do not need pip/apt.
if [[ -d "$DEST/.venv" ]]; then
  mv "$DEST/.venv" "$STAGING/.venv"
fi

if [[ -d "$DEST" ]]; then
  mv "$DEST" "$BACKUP"
fi
mv "$STAGING" "$DEST"
rm -rf "$BACKUP"
chown -R "$RUN_USER:$RUN_USER" "$DEST" 2>/dev/null || true

sync
sleep 1

log "USB copy complete (atomic swap done)."

# Restart using only the already-installed root helper (never execute scripts straight from USB as root).
if command -v digipath-ws-restart >/dev/null 2>&1; then
  log "Restarting scanner from Desktop via installed digipath-ws-restart..."
  DIGIPATH_USER="$RUN_USER" DIGIPATH_WS_DIR="$DEST" \
    digipath-ws-restart >>"$LOG" 2>&1 || true
  sleep 2
elif systemctl list-unit-files digipath-ws-scanner.service >/dev/null 2>&1; then
  systemctl restart digipath-ws-scanner.service >>"$LOG" 2>&1 || true
  sleep 2
else
  log "WARN: No installed restart helper or systemd unit — start scanner manually from Desktop."
fi

if [[ -n "$USB_MOUNT" ]]; then
  eject_usb_source "$USB_MOUNT" || eject_usb_source "$SRC" || true
else
  eject_usb_source "$SRC" || true
fi

if command -v digipath-usb-ensure-scanner >/dev/null 2>&1; then
  sleep 2
  DIGIPATH_USER="$RUN_USER" DIGIPATH_WS_DIR="$DEST" \
    digipath-usb-ensure-scanner >>"$LOG" 2>&1 || true
fi
