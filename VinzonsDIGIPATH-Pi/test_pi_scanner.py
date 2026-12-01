#!/usr/bin/env python3
"""Unit tests for VinzonsDIGIPATH-Pi modules (runs without Pi GPIO/hardware)."""

from __future__ import annotations

import importlib
import json
import os
import subprocess
import sys
import tempfile
import threading
import time
import types
import unittest
from unittest import mock

PI_DIR = os.path.dirname(os.path.abspath(__file__))
if PI_DIR not in sys.path:
    sys.path.insert(0, PI_DIR)


class _FakePin:
    def __init__(self, state: int = 0):
        self.state = state


class _FakeOutputDevice:
    def __init__(self, bcm: int, *, active_high: bool = True, initial_value: bool = False):
        self.bcm = bcm
        self.active_high = active_high
        self.value = 1 if initial_value else 0
        self.pin = _FakePin(self.value)
        self.history: list[tuple[str, int]] = [("init", self.value)]
        self.closed = False

    def on(self):
        self.value = 1
        self.pin.state = 1
        self.history.append(("on", 1))

    def off(self):
        self.value = 0
        self.pin.state = 0
        self.history.append(("off", 0))

    def close(self):
        self.closed = True
        self.history.append(("close", self.value))


class Tb6600AxisTests(unittest.TestCase):
    def test_ena_starts_disabled_and_stays_disabled_on_close(self):
        fake_gpiozero = types.SimpleNamespace(OutputDevice=_FakeOutputDevice)
        with mock.patch.dict(sys.modules, {"gpiozero": fake_gpiozero}):
            import digipath_tb6600 as tb

            for signal_sink in (False, True):
                axis = tb.Tb6600Axis("lift", 17, 27, 22, signal_sink=signal_sink, ena_active_low=True)
                # Active-low / sink ENA: HIGH (1) = disabled, LOW (0) = enabled.
                self.assertEqual(axis._ena.value, 1, f"sink={signal_sink} should init disabled")
                axis.set_enabled(True)
                self.assertEqual(axis._ena.value, 0)
                ena = axis._ena
                axis.close()
                self.assertTrue(ena.closed)
                # Last write before close must disable (HIGH), never pulse LOW.
                self.assertEqual(ena.history[-2], ("on", 1))
                self.assertEqual(ena.history[-1], ("close", 1))

    def test_invalid_ramp_factor_falls_back_safely(self):
        import digipath_tb6600 as tb

        with mock.patch.dict(os.environ, {"DIGIPATH_MOTOR_RAMP_START_FACTOR": "not-a-float"}):
            axis = tb.Tb6600Axis("lift", 17, 27, 22, simulate=True)
            self.assertEqual(axis._ramp_start_factor, 3.0)


class MechanismTests(unittest.TestCase):
    def _build_sim_mechanism(self, **env_overrides):
        env = {
            "DIGIPATH_MECH_ENABLED": "1",
            "DIGIPATH_MECH_SIMULATE": "1",
            "DIGIPATH_MECH_OPEN_LOOP": "0",
            "DIGIPATH_DOOR_MONITOR": "1",
            "DIGIPATH_DOOR_DEBOUNCE_SECS": "0.02",
            "DIGIPATH_DOOR_RELEASE_SECS": "0.35",
            "DIGIPATH_MOTOR_SETTLE_SECS": "0",
            "DIGIPATH_MOTOR_STEP_DELAY_US": "10",
            "DIGIPATH_SORT_DEPOSIT_SECS": "0",
            "DIGIPATH_SORT_DEPOSIT_STEPS": "5",
            "DIGIPATH_LIFT_TRAVEL_MAX_STEPS": "2000",
        }
        env.update(env_overrides)
        import digipath_mechanism as dm

        with mock.patch.dict(os.environ, env, clear=False):
            return dm, dm.DigipathMechanism()

    def test_door_release_uses_door_release_secs_not_debounce(self):
        dm, mech = self._build_sim_mechanism()
        try:
            mech._halls.simulate_trigger(dm.DOOR, True)
            mech._halls.simulate_trigger(dm.LAYER_2, True)
            mech._reconcile_door_position = lambda _detected: None
            mech.start_door_monitor()

            # Door detects quickly (~0.02s debounce).
            deadline = time.monotonic() + 1.0
            while mech._door_detected is not True and time.monotonic() < deadline:
                time.sleep(0.02)
            self.assertTrue(mech._door_detected)

            # Release door: must NOT flip after 0.12s (< 0.35s door_release_secs).
            mech._halls.simulate_trigger(dm.DOOR, False)
            time.sleep(0.12)
            self.assertTrue(mech._door_detected)

            # Must flip once door_release_secs has elapsed.
            deadline = time.monotonic() + 1.0
            while mech._door_detected is not False and time.monotonic() < deadline:
                time.sleep(0.02)
            self.assertFalse(mech._door_detected)
        finally:
            mech.close()

    def test_move_idle_handles_many_interruptions_without_recursion(self):
        dm, mech = self._build_sim_mechanism()
        try:
            calls = {"n": 0}

            def flaky_move(*_args, **_kwargs):
                calls["n"] += 1
                if calls["n"] < 25:
                    raise dm.LiftInterrupted("door flutter")
                return 10

            mech._move_lift_to_hall = flaky_move
            moved = mech._move_idle(dm.LAYER_2, reason="test", pause_first=False)
            self.assertEqual(calls["n"], 25)
            self.assertEqual(moved, 10)
        finally:
            mech.close()

    def test_close_waits_for_motion_lock_and_joins_door_threads(self):
        dm, mech = self._build_sim_mechanism()
        mech.start_door_monitor()
        mech.close()
        self.assertIsNone(mech._lift)
        self.assertIsNone(mech._sort)
        self.assertIsNone(mech._halls)


class MotorTestCliTests(unittest.TestCase):
    def test_cw_ccw_and_up_down_polarity(self):
        import digipath_motor_test as mt
        from digipath_tb6600 import LiftAxis

        with mock.patch.dict(os.environ, {"DIGIPATH_LIFT_DOWN_DIR_HIGH": "0"}):
            lift = LiftAxis("lift", 17, 27, 22, down_is_dir_high=False, simulate=True)
            self.assertEqual(mt._resolve_move("lift", "cw", 100, lift), (True, 100))
            self.assertEqual(mt._resolve_move("lift", "ccw", 100, lift), (False, 100))
            self.assertEqual(mt._resolve_move("lift", "down", 100, lift), (False, 100))
            self.assertEqual(mt._resolve_move("lift", "up", 100, lift), (True, 100))
            self.assertIn("up", mt._motor_label("lift", "cw", True))
            self.assertIn("down", mt._motor_label("lift", "down", False))


class WifiProvisionTests(unittest.TestCase):
    def test_parse_nmcli_handles_escaped_colons_and_dedupes(self):
        import pi_wifi_provision as wp

        raw = "\n".join([
            r"Office\:Main:42:WPA2",
            r"Office\:Main:88:WPA2",
            "OpenGuest:60:--",
            ":99:WPA2",
        ])
        parsed = wp.parse_nmcli_networks(raw)
        self.assertEqual(len(parsed), 2)
        self.assertEqual(parsed[0], {"ssid": "Office:Main", "signal": 88, "secured": True})
        self.assertEqual(parsed[1], {"ssid": "OpenGuest", "signal": 60, "secured": False})

    def test_html_escapes_device_label_and_avoids_ssid_innerhtml(self):
        import pi_wifi_provision as wp

        with mock.patch.object(wp, "DEVICE_LABEL", '<script>alert("x")</script>'):
            page = wp.html_page().decode("utf-8")
        self.assertNotIn('<script>alert("x")</script>', page)
        self.assertIn("&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;", page)
        self.assertIn("color: var(--text);", page)
        self.assertIn("label.textContent = network.ssid;", page)
        self.assertNotIn("item.innerHTML", page)
        self.assertIn("loadNetworks(false);", page)

    def test_cached_scan_never_stops_hotspot_and_rescan_restores_on_timeout(self):
        import pi_wifi_provision as wp

        with tempfile.NamedTemporaryFile("w", delete=False, encoding="utf-8") as tmp:
            tmp.write("MunicipalWiFi:77:WPA2\n")
            cache_path = tmp.name
        try:
            with mock.patch.object(wp, "SCAN_CACHE_FILE", cache_path), \
                 mock.patch.object(wp, "stop_hotspot") as stop_ap, \
                 mock.patch.object(wp, "start_hotspot") as start_ap:
                nets = wp.scan_wifi_networks(rescan=False)
                self.assertEqual(nets[0]["ssid"], "MunicipalWiFi")
                stop_ap.assert_not_called()
                start_ap.assert_not_called()

                with mock.patch.object(wp, "run_cmd", side_effect=subprocess.TimeoutExpired("nmcli", 25)), \
                     mock.patch.object(wp.time, "sleep"):
                    with self.assertRaises(subprocess.TimeoutExpired):
                        wp.scan_wifi_networks(rescan=True)
                stop_ap.assert_called_once()
                start_ap.assert_called_once()
        finally:
            os.unlink(cache_path)

    def test_connect_preserves_password_spaces_and_defaults_force_hotspot_off(self):
        import pi_wifi_provision as wp

        with mock.patch.dict(os.environ, {}, clear=False):
            os.environ.pop("DIGIPATH_WIFI_FORCE_HOTSPOT", None)
            self.assertFalse(wp.force_hotspot_enabled())

        captured = {}

        def fake_start_async(ssid, password):
            captured["ssid"] = ssid
            captured["password"] = password
            return True

        body = json.dumps({"ssid": " Office ", "password": "  pass with spaces  "}).encode("utf-8")
        handler = wp.ProvisionHandler.__new__(wp.ProvisionHandler)
        handler.path = "/api/connect"
        handler.headers = {"Content-Length": str(len(body))}
        handler.rfile = mock.Mock(read=mock.Mock(return_value=body))
        sent = {}
        handler._send = lambda code, data, ct="application/json": sent.update(code=code, data=json.loads(data))

        with mock.patch.object(wp, "start_connect_wifi_async", side_effect=fake_start_async):
            handler.do_POST()
        self.assertEqual(sent["code"], 200)
        self.assertEqual(captured["ssid"], "Office")
        self.assertEqual(captured["password"], "  pass with spaces  ")


class WsScannerTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        # Provide lightweight stubs only when optional Pi libs (cv2/websocket/requests) aren't installed locally.
        cls._stubs = {}
        try:
            import numpy as np  # noqa: F401
        except ImportError:
            cls._stubs["numpy"] = None
        for mod_name in ("cv2", "websocket", "requests"):
            if mod_name not in sys.modules:
                try:
                    importlib.import_module(mod_name)
                except ImportError:
                    stub = types.ModuleType(mod_name)
                    if mod_name == "cv2":
                        stub.COLOR_BGR2GRAY = 6
                        stub.THRESH_BINARY = 0
                        stub.THRESH_OTSU = 8
                        stub.MORPH_CLOSE = 3
                        stub.MORPH_OPEN = 2
                        stub.cvtColor = lambda img, _code: img[:, :, 0] if img.ndim == 3 else img
                        stub.GaussianBlur = lambda img, _k, _s: img
                        stub.bitwise_or = lambda a, b: a | b

                        def _fill_rect(mask, pts, val):
                            xs = pts[:, 0]
                            ys = pts[:, 1]
                            mask[int(ys.min()) : int(ys.max()) + 1, int(xs.min()) : int(xs.max()) + 1] = val

                        def _otsu_stub(img, _t, maxval, _flags):
                            lo, hi = int(img.min()), int(img.max())
                            if hi - lo < 20:
                                return float(hi), img * 0
                            t = (lo + hi) / 2.0
                            return t, ((img > t).astype(img.dtype) * maxval)

                        stub.fillConvexPoly = _fill_rect
                        stub.threshold = _otsu_stub
                        stub.morphologyEx = lambda img, _op, _k, iterations=1: img
                    cls._stubs[mod_name] = stub

    def _import_scanner(self, extra_env=None):
        env = {
            "DIGIPATH_BACKEND_BASE_URL": "https://api.example.com/api",
            "DIGIPATH_DEVTUNNEL_TOKEN": "abc123",
        }
        if extra_env:
            env.update(extra_env)
        patches = {k: v for k, v in self._stubs.items() if v is not None}
        with mock.patch.dict(os.environ, env, clear=False), mock.patch.dict(sys.modules, patches):
            if "pi_ws_scanner" in sys.modules:
                return importlib.reload(sys.modules["pi_ws_scanner"])
            return importlib.import_module("pi_ws_scanner")

    def test_ws_url_tunnel_headers_and_heartbeat_trim(self):
        if self._stubs.get("numpy") is None and "numpy" not in sys.modules:
            self.skipTest("numpy not installed")
        scanner = self._import_scanner()
        self.assertEqual(scanner.ws_url(), "wss://api.example.com/ws/device")
        self.assertEqual(scanner.DEVICE_HEADERS.get("X-Tunnel-Authorization"), "tunnel abc123")
        self.assertEqual(scanner.CAMERA_LIGHT_PROBE_SECS, 0.0)

        with mock.patch.object(scanner, "local_ip", return_value="192.168.1.50"), \
             mock.patch.object(scanner, "_ensure_camera_hw_info"), \
             mock.patch.object(scanner, "_safe_mechanism_status", return_value={}), \
             mock.patch.object(scanner, "_camera_light_status", return_value={}):
            scanner._camera_hw_info = {"device": "/dev/video0"}
            hb = scanner.device_payload("device_heartbeat")["payload"]
            conn = scanner.device_payload("device_connected")["payload"]
        self.assertIsNone(hb["cameraHw"])
        self.assertIsNone(hb["cameraXu"])
        self.assertEqual(conn["cameraHw"], {"device": "/dev/video0"})

    def test_frame_looks_corrupt_accepts_white_paper_and_rejects_mjpeg_tear(self):
        if self._stubs.get("numpy") is None and "numpy" not in sys.modules:
            self.skipTest("numpy not installed")
        import numpy as np

        scanner = self._import_scanner()
        # Clean white sheet centered on a dark scanner tray (must NOT be flagged corrupt).
        clean = np.full((240, 320, 3), 25, dtype=np.uint8)
        clean[40:200, 60:260] = 235
        self.assertFalse(scanner._frame_looks_corrupt(clean))

        # Genuine truncated MJPEG frame: full-width jump into flat grey band.
        torn = np.random.RandomState(0).randint(0, 60, size=(240, 320, 3), dtype=np.uint8)
        torn[120:, :] = 128
        self.assertTrue(scanner._frame_looks_corrupt(torn))

    def test_ws_send_serializes_concurrent_writers(self):
        if self._stubs.get("numpy") is None and "numpy" not in sys.modules:
            self.skipTest("numpy not installed")
        scanner = self._import_scanner()
        active = {"count": 0, "overlap": False}

        class FakeWs:
            def send(self, _data, **_kw):
                active["count"] += 1
                if active["count"] > 1:
                    active["overlap"] = True
                time.sleep(0.01)
                active["count"] -= 1

        ws = FakeWs()
        threads = [threading.Thread(target=scanner._ws_send, args=(ws, f"m{i}")) for i in range(6)]
        for t in threads:
            t.start()
        for t in threads:
            t.join()
        self.assertFalse(active["overlap"])

    def test_full_color_a4_and_colored_border_auto_crop(self):
        if self._stubs.get("numpy") is None and "numpy" not in sys.modules:
            self.skipTest("numpy not installed")
        import numpy as np

        scanner = self._import_scanner()
        self.assertTrue(scanner.AUTO_CROP_ALLOW_COLOR)

        # 1. Full-color A4 sheet with SAME luminance as grey tray (isoluminant red/blue) must score > 0.
        gray = np.full((240, 320), 120, dtype=np.uint8)
        lab_color = np.zeros((240, 320, 3), dtype=np.uint8)
        lab_color[:, :] = (120, 128, 128)  # neutral grey tray
        lab_color[40:200, 60:260] = (115, 195, 165)  # saturated full-color A4 (even slightly darker!)
        quad = np.array([[60, 40], [260, 40], [260, 200], [60, 200]], dtype=np.float32)
        self.assertGreater(scanner._paper_brightness_score(gray, quad, lab_small=lab_color), 0.0)
        self.assertTrue(scanner._paper_color_ok(lab_color, quad))

        # 2. Empty uniform tray must be rejected (score == 0.0) and region mask stays empty.
        lab_empty = np.full((240, 320, 3), (80, 128, 128), dtype=np.uint8)
        self.assertEqual(scanner._paper_brightness_score(gray, quad, lab_small=lab_empty), 0.0)
        fg_empty = scanner._document_region_mask(lab_empty[:, :, 0], lab_empty)
        self.assertEqual(int(np.count_nonzero(fg_empty)), 0)

        # 3. White A4 with dark colored border: both border AND interior stay in region mask.
        lab_bordered = np.full((240, 320, 3), (45, 128, 128), dtype=np.uint8)  # dark tray
        lab_bordered[30:210, 50:270] = (70, 115, 175)  # colored border (high chroma!)
        lab_bordered[50:190, 70:250] = (230, 128, 128)  # bright white interior
        fg_bordered = scanner._document_region_mask(lab_bordered[:, :, 0], lab_bordered)
        # Colored border pixel (40, 60) and white center (120, 160) must both be foreground; tray (5, 5) background.
        self.assertEqual(int(fg_bordered[5, 5]), 0)
        self.assertEqual(int(fg_bordered[40, 60]), 255)
        self.assertEqual(int(fg_bordered[120, 160]), 255)

        # 4. Outer A4 sheet quad must win over an inner printed-border quad even if inner scores higher.
        outer_quad = np.array([[50, 30], [270, 30], [270, 210], [50, 210]], dtype=np.float32)
        inner_quad = np.array([[70, 50], [250, 50], [250, 190], [70, 190]], dtype=np.float32)
        self.assertTrue(scanner._quad_enclosed_by(inner_quad, outer_quad))
        self.assertFalse(scanner._quad_enclosed_by(outer_quad, inner_quad))
        winner = scanner._pick_outer_document_quad([
            (6.5, 180 * 140, inner_quad),
            (5.8, 220 * 180, outer_quad),
        ])
        self.assertTrue(np.array_equal(winner, outer_quad))

        # 5. Exact scanner-box geometry: light-gray side walls + dark tray gap + white A4 touching y=0.
        lab_box = np.full((180, 320, 3), (55, 128, 128), dtype=np.uint8)  # dark tray gap
        lab_box[:, :16] = (155, 128, 128)     # light-gray left wall
        lab_box[:, 285:305] = (155, 128, 128) # light-gray right wall
        lab_box[:, 305:] = (20, 128, 128)     # black far-right shadow
        lab_box[0:176, 25:270] = (185, 128, 128)  # full-height white A4 touching y=0
        fg_box = scanner._document_region_mask(lab_box[:, :, 0], lab_box)
        self.assertEqual(int(fg_box[90, 20]), 0)    # dark tray gap stays black (separates paper from wall)
        self.assertEqual(int(fg_box[90, 276]), 0)   # dark tray gap on right stays black
        self.assertEqual(int(fg_box[90, 35]), 255)  # left paper edge stays in mask
        self.assertEqual(int(fg_box[90, 260]), 255) # right paper edge stays in mask


if __name__ == "__main__":
    unittest.main()
