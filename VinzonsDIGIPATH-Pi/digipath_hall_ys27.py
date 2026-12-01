"""
YS-27 Hall sensor modules on Raspberry Pi GPIO.

Physical placement (Vinzons — Hall #3 scanner/capture-height REMOVED):
  hall 1 = door            GPIO 5  (detected → lift to layer 2, released → layer 1)
  hall 2 = main / layer 1  GPIO 6
  hall 4 = layer 2         GPIO 19
  hall 5 = layer 3         GPIO 12
  (hall 3 / CAPTURE unused — capture height uses motor step counts)

Logical IDs used by mechanism (LAYER_1 shares hall 2 with MAIN):
  DOOR=1 MAIN=2 CAPTURE=3(disabled) LAYER_1=4 LAYER_2=5 LAYER_3=6
"""

from __future__ import annotations

import os
import time
from dataclasses import dataclass
from typing import Callable


def _env_int(name: str, default: int) -> int:
    try:
        return int(os.environ.get(name, str(default)))
    except (TypeError, ValueError):
        return default


def _env_bool(name: str, default: str = "1") -> bool:
    return os.environ.get(name, default).strip().lower() in ("1", "true", "yes", "on")


DOOR = 1
MAIN = 2
CAPTURE = 3
LAYER_1 = 4
LAYER_2 = 5
LAYER_3 = 6

# Backward-compatible alias
PREVIEW = CAPTURE

LAYER_TO_SENSOR = {
    1: LAYER_1,
    2: LAYER_2,
    3: LAYER_3,
}

SENSOR_LABELS = {
    DOOR: "hall1-door",
    MAIN: "hall2-main-layer1",
    CAPTURE: "hall3-scanner",
    LAYER_1: "hall2-layer1",
    LAYER_2: "hall4-layer2",
    LAYER_3: "hall5-layer3",
}

# Physical hall number printed in logs (1–5)
PHYSICAL_HALL_NO = {
    DOOR: 1,
    MAIN: 2,
    CAPTURE: 3,
    LAYER_1: 2,
    LAYER_2: 4,
    LAYER_3: 5,
}

# Vertical lift axis: smaller = higher (toward main), larger = lower (toward layer 3).
# Door is a trigger only — not on this axis.
LIFT_AXIS_RANK = {
    MAIN: 0,
    LAYER_1: 0,
    # CAPTURE/hall3 removed — ranks: main/L1 top, then layer2, layer3 bottom
    LAYER_2: 1,
    LAYER_3: 2,
}


def layer_has_hall(pin_map: dict[int, int], layer: int) -> bool:
    sensor = LAYER_TO_SENSOR.get(layer)
    if not sensor:
        return False
    return int(pin_map.get(sensor, 0) or 0) > 0


@dataclass(frozen=True)
class HallReading:
    sensor_id: int
    triggered: bool


class HallSensorBank:
    """YS-27 digital outputs — LOW = magnet detected (active-low, pull-up)."""

    def __init__(self, pin_map: dict[int, int], *, active_low: bool = True, simulate: bool = False):
        self.pin_map = {int(k): int(v) for k, v in pin_map.items()}
        self.active_low = active_low
        self.simulate = simulate
        self._inputs_by_bcm: dict[int, object] = {}
        self._sim_state: dict[int, bool] = {sid: False for sid in self.pin_map}
        self._filter_samples = max(1, _env_int("DIGIPATH_HALL_FILTER_SAMPLES", 5))
        # Allow two missed samples so weak or brief sensor triggers register more easily.
        self._filter_required = max(1, min(self._filter_samples, _env_int(
            "DIGIPATH_HALL_FILTER_REQUIRED", self._filter_samples - 2
        )))
        self._filter_spacing_secs = max(0, _env_int("DIGIPATH_HALL_FILTER_SPACING_US", 250)) / 1_000_000.0

        if simulate:
            return

        from gpiozero import DigitalInputDevice

        for sensor_id, bcm in self.pin_map.items():
            if bcm <= 0:
                continue
            if bcm in self._inputs_by_bcm:
                continue
            self._inputs_by_bcm[bcm] = DigitalInputDevice(
                bcm,
                pull_up=True,
                bounce_time=0.02,
            )

    def close(self):
        for dev in self._inputs_by_bcm.values():
            try:
                dev.close()
            except Exception:
                pass
        self._inputs_by_bcm.clear()

    def simulate_trigger(self, sensor_id: int, triggered: bool = True):
        if sensor_id not in self.pin_map:
            return
        bcm = self.pin_map[sensor_id]
        if bcm <= 0:
            return
        self._sim_state[sensor_id] = triggered
        for sid, pin in self.pin_map.items():
            if pin == bcm:
                self._sim_state[sid] = triggered

    def is_triggered(self, sensor_id: int, *, filtered: bool = True) -> bool:
        if sensor_id not in self.pin_map:
            return False
        bcm = int(self.pin_map[sensor_id])
        if bcm <= 0:
            return False
        if self.simulate:
            return bool(self._sim_state.get(sensor_id, False))
        dev = self._inputs_by_bcm.get(bcm)
        if not dev:
            return False
        if not self._raw_triggered(dev):
            return False
        if not filtered:
            return True
        # Touching the module/wires couples noise onto the weak internal pull-up and
        # briefly pulls the pin low; a real magnet holds it steady across all samples.
        hits = 1
        for _ in range(self._filter_samples - 1):
            time.sleep(self._filter_spacing_secs)
            if self._raw_triggered(dev):
                hits += 1
        return hits >= self._filter_required

    def _raw_triggered(self, dev) -> bool:
        # pull_up=True makes gpiozero report is_active when the pin is LOW, so derive the
        # physical level first — otherwise active-low gets inverted twice.
        pin_high = not bool(dev.is_active)
        return (not pin_high) if self.active_low else pin_high

    def read_all(self) -> dict[int, bool]:
        return {sid: self.is_triggered(sid) for sid in sorted(self.pin_map)}

    def read_all_labeled(self) -> dict[str, bool]:
        seen_bcms: set[int] = set()
        labeled: dict[str, bool] = {}
        for sid in sorted(self.pin_map):
            bcm = int(self.pin_map[sid])
            if bcm <= 0:
                labeled[SENSOR_LABELS.get(sid, f"s{sid}")] = False
                continue
            if bcm in seen_bcms:
                continue
            seen_bcms.add(bcm)
            labeled[SENSOR_LABELS.get(sid, f"s{sid}")] = self.is_triggered(sid)
        return labeled

    def wait_for(
        self,
        sensor_id: int,
        *,
        timeout_secs: float = 30.0,
        poll_secs: float = 0.004,
        stop_event=None,
    ) -> bool:
        deadline = time.monotonic() + max(0.1, timeout_secs)
        while time.monotonic() < deadline:
            if stop_event is not None and stop_event.is_set():
                return False
            if self.is_triggered(sensor_id):
                return True
            time.sleep(poll_secs)
        return False

    def step_until(
        self,
        motor_step: Callable[[int], int],
        *,
        stop_sensor: int,
        max_steps: int,
        chunk_steps: int = 8,
        on_sensor: Callable[[HallReading], None] | None = None,
        stop_event=None,
        abort_sensors: set[int] | None = None,
    ) -> tuple[bool, int, set[int]]:
        """
        Pulse motor in chunks; call on_sensor when any hall fires.
        Stops when stop_sensor triggers, max_steps is reached, or an abort sensor
        (a hall past the target in the direction of travel) newly triggers.
        Returns (stopped_at_target, steps_moved, passed_sensors).
        """
        moved = 0
        passed: set[int] = set()
        # A sensor already active at the start is where we are, not an overshoot.
        abort = {sid for sid in (abort_sensors or set()) if not self.is_triggered(sid)}
        while moved < max_steps:
            if stop_event is not None and stop_event.is_set():
                break
            chunk = min(chunk_steps, max_steps - moved)
            stepped = motor_step(chunk)
            moved += stepped
            if stepped <= 0:
                break

            hit_abort = False
            for sid in sorted(self.pin_map):
                # Only sensors that stop/reverse the lift pay for the noise filter;
                # the rest are just logged and must not stall the step train.
                decisive = sid == stop_sensor or sid in abort
                if not self.is_triggered(sid, filtered=decisive):
                    continue
                if sid not in passed:
                    passed.add(sid)
                if on_sensor:
                    on_sensor(HallReading(sensor_id=sid, triggered=True))
                if sid == stop_sensor:
                    return True, moved, passed
                if sid in abort:
                    hit_abort = True
            if hit_abort:
                break
        return False, moved, passed


def build_default_bank(simulate: bool = False) -> HallSensorBank:
    main_bcm = _env_int("DIGIPATH_HALL_MAIN_BCM", 6)
    layer1_bcm = _env_int("DIGIPATH_HALL_LAYER1_BCM", main_bcm)

    # Hall #3 (CAPTURE / scanner height) default OFF — use open-loop step capture height.
    pin_map = {
        DOOR: _env_int("DIGIPATH_HALL_DOOR_BCM", 5),
        MAIN: main_bcm,
        CAPTURE: _env_int("DIGIPATH_HALL_CAPTURE_BCM", 0),
        LAYER_1: layer1_bcm,
        LAYER_2: _env_int("DIGIPATH_HALL_LAYER2_BCM", 19),
        LAYER_3: _env_int("DIGIPATH_HALL_LAYER3_BCM", 12),
    }
    pin_map = {sid: bcm for sid, bcm in pin_map.items() if int(bcm or 0) > 0}
    active_low = _env_bool("DIGIPATH_HALL_ACTIVE_LOW", "1")
    bank = HallSensorBank(pin_map, active_low=active_low, simulate=simulate)
    print(f"[Hall] map (sensor id -> BCM): {pin_map}")
    return bank
