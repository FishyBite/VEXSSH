"""Windows: python tests/run_rdp_integration.py path/to/vexssh.exe after npm ci."""
import ctypes
from ctypes import wintypes
import json
import os
from pathlib import Path
import socket
import subprocess
import sys
import threading

from run_relay_integration import disposable_workspace, verify_known_folders


def surface_state(app_pid, point):
    """Observe the test window's native RDP child and the WebView's clipping region."""
    user, gdi = ctypes.windll.user32, ctypes.windll.gdi32
    user.SetThreadDpiAwarenessContext(ctypes.c_void_p(-4))
    visit = ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)
    user.FindWindowExW.argtypes = [wintypes.HWND, wintypes.HWND, wintypes.LPCWSTR, wintypes.LPCWSTR]
    user.FindWindowExW.restype = wintypes.HWND
    user.GetWindowRgn.argtypes = [wintypes.HWND, wintypes.HRGN]
    gdi.CreateRectRgn.restype = wintypes.HRGN
    gdi.PtInRegion.argtypes = [wintypes.HRGN, ctypes.c_int, ctypes.c_int]
    gdi.DeleteObject.argtypes = [wintypes.HGDIOBJ]
    state = {}

    @visit
    def inspect(parent, _):
        owner = wintypes.DWORD()
        user.GetWindowThreadProcessId(parent, ctypes.byref(owner))
        if owner.value != app_pid:
            return True
        web = user.FindWindowExW(parent, None, "WRY_WEBVIEW", None)
        if not web:
            return True
        surface = user.FindWindowExW(parent, None, "Static", None)
        state["surface"] = surface
        state["visible"] = bool(surface and user.IsWindowVisible(surface))
        if surface:
            control = user.FindWindowExW(surface, None, "Static", None)
            if control:
                worker = wintypes.DWORD()
                thread = user.GetWindowThreadProcessId(control, ctypes.byref(worker))
                if worker.value != app_pid:
                    state.update(worker=worker.value, workerThread=thread)
        region = gdi.CreateRectRgn(0, 0, 0, 0)
        try:
            state["webCoversPoint"] = user.GetWindowRgn(web, region) == 0 or bool(gdi.PtInRegion(region, *point))
        finally:
            gdi.DeleteObject(region)
        return False

    user.EnumWindows(inspect, 0)
    return state


def suspend_worker(app_pid, expected_pid):
    """Hang the test tab's ActiveX thread to exercise its bounded shutdown."""
    state = surface_state(app_pid, (0, 0))
    assert state.get("worker") == expected_pid and expected_pid != app_pid
    kernel = ctypes.windll.kernel32
    kernel.OpenThread.argtypes = [wintypes.DWORD, wintypes.BOOL, wintypes.DWORD]
    kernel.OpenThread.restype = wintypes.HANDLE
    kernel.GetProcessIdOfThread.argtypes = [wintypes.HANDLE]
    kernel.SuspendThread.argtypes = [wintypes.HANDLE]
    kernel.SuspendThread.restype = wintypes.DWORD
    kernel.CloseHandle.argtypes = [wintypes.HANDLE]
    thread = kernel.OpenThread(0x0802, False, state["workerThread"])  # QUERY_LIMITED_INFORMATION | SUSPEND_RESUME
    assert thread, "The test-owned RDP thread must be accessible"
    try:
        assert kernel.GetProcessIdOfThread(thread) == expected_pid
        assert kernel.SuspendThread(thread) != 0xffffffff
    finally:
        kernel.CloseHandle(thread)


def wait_for_worker_exit(pid):
    kernel = ctypes.windll.kernel32
    kernel.OpenProcess.argtypes = [wintypes.DWORD, wintypes.BOOL, wintypes.DWORD]
    kernel.OpenProcess.restype = wintypes.HANDLE
    kernel.WaitForSingleObject.argtypes = [wintypes.HANDLE, wintypes.DWORD]
    kernel.CloseHandle.argtypes = [wintypes.HANDLE]
    process = kernel.OpenProcess(0x00100000, False, pid)  # SYNCHRONIZE
    if not process:
        assert kernel.GetLastError() == 87, "Unexpected error opening the RDP worker"
        return
    try:
        assert kernel.WaitForSingleObject(process, 8000) == 0, "The RDP worker did not exit"
    finally:
        kernel.CloseHandle(process)


def run(binary):
    with disposable_workspace() as root, socket.socket() as listener:
        profile = root / "profile"
        roaming, local = profile / "AppData/Roaming", profile / "AppData/Local"
        for location in (roaming, local):
            location.mkdir(parents=True)
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            cdp_port = sock.getsockname()[1]
        listener.bind(("127.0.0.1", 0))
        listener.listen(1)
        listener.settimeout(40)
        negotiated, finished = threading.Event(), threading.Event()

        def hold_connection():
            try:
                with listener.accept()[0] as connection:
                    connection.settimeout(5)
                    packet = connection.makefile("rb")
                    with packet:
                        header = packet.read(4)
                        length = int.from_bytes(header[2:], "big")
                        if len(header) == 4 and header[:2] == b"\x03\x00" and length >= 6:
                            body = packet.read(length - 4)
                            if body[1:2] == b"\xe0":
                                negotiated.set()
                        finished.wait(80)
            except OSError:
                pass

        threading.Thread(target=hold_connection, daemon=True).start()
        env = {**os.environ, "USERPROFILE":str(profile), "APPDATA":str(roaming), "LOCALAPPDATA":str(local),
               "WEBVIEW2_USER_DATA_FOLDER":str(root / "webview"),
               "WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS":f"--remote-debugging-address=127.0.0.1 --remote-debugging-port={cdp_port}"}
        env.pop("VEXSSH_TEST_DATA_DIR", None)
        subprocess.run([sys.executable, __file__, "--check-profile", str(profile)], env=env, check=True, timeout=15)
        startup = subprocess.STARTUPINFO()
        startup.dwFlags |= subprocess.STARTF_USESHOWWINDOW
        startup.wShowWindow = subprocess.SW_HIDE
        app = subprocess.Popen([str(binary)], cwd=root, env=env, startupinfo=startup)
        try:
            subprocess.run(["node", str(Path(__file__).with_name("rdp_integration.mjs")), sys.executable,
                            str(app.pid), str(cdp_port), str(listener.getsockname()[1])], check=True, timeout=80)
            assert negotiated.wait(2), "Expected a real RDP X.224 connection request"
        finally:
            finished.set()
            if app.poll() is None:
                app.terminate()
                app.wait(10)


if __name__ == "__main__":
    if sys.argv[1] == "--surface":
        print(json.dumps(surface_state(int(sys.argv[2]), tuple(map(int, sys.argv[3:5])))))
    elif sys.argv[1] == "--suspend-worker":
        suspend_worker(int(sys.argv[2]), int(sys.argv[3]))
    elif sys.argv[1] == "--wait-worker-exit":
        wait_for_worker_exit(int(sys.argv[2]))
    elif sys.argv[1] == "--check-profile":
        verify_known_folders(Path(sys.argv[2]))
    else:
        run(Path(sys.argv[1]).resolve())
