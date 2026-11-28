#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Windows 双独立热键全局监听脚本（WH_KEYBOARD_LL + WH_MOUSE_LL）
- 单独轻按并松开左/右 Alt（期间未按其他键或鼠标） -> TRIGGER:Alt（日常对话模式）
- 单独轻按并松开右 Ctrl（期间未按其他键或鼠标，且按住 < 0.8s） -> TRIGGER:RightCtrl（AI Coding 提示词模式）
- 完美屏蔽 Ctrl+C/V/S/A/Z、Ctrl+点击/滚轮缩放、Alt+Tab/F4 等全部组合操作
- Alt 单独松开时自动注入无害掩码键(0xE8)防止 Windows 激活顶部菜单栏抢焦点
- 父进程退出导致 stdin 关闭时自动退出并卸载全部钩子
"""

import ctypes
import ctypes.wintypes as wintypes
import sys
import threading
import time

user32 = ctypes.windll.user32
kernel32 = ctypes.windll.kernel32

WH_KEYBOARD_LL = 13
WH_MOUSE_LL = 14

WM_KEYDOWN = 0x0100
WM_KEYUP = 0x0101
WM_SYSKEYDOWN = 0x0104
WM_SYSKEYUP = 0x0105
WM_QUIT = 0x0012

WM_LBUTTONDOWN = 0x0201
WM_RBUTTONDOWN = 0x0204
WM_MBUTTONDOWN = 0x0207
WM_MOUSEWHEEL = 0x020A
WM_MOUSEHWHEEL = 0x020E

VK_RCONTROL = 0xA3
VK_LMENU = 0xA4
VK_RMENU = 0xA5
VK_MENU_MASK = 0xE8  # Unassigned VK code used to suppress menu bar focus
KEYEVENTF_KEYUP = 0x0002
LLKHF_INJECTED = 0x00000010
LLMHF_INJECTED = 0x00000001

CTRL_MAX_TAP_SECONDS = 0.8


class KBDLLHOOKSTRUCT(ctypes.Structure):
    _fields_ = [
        ("vkCode", wintypes.DWORD),
        ("scanCode", wintypes.DWORD),
        ("flags", wintypes.DWORD),
        ("time", wintypes.DWORD),
        ("dwExtraInfo", ctypes.c_size_t),
    ]


class POINT(ctypes.Structure):
    _fields_ = [("x", wintypes.LONG), ("y", wintypes.LONG)]


class MSLLHOOKSTRUCT(ctypes.Structure):
    _fields_ = [
        ("pt", POINT),
        ("mouseData", wintypes.DWORD),
        ("flags", wintypes.DWORD),
        ("time", wintypes.DWORD),
        ("dwExtraInfo", ctypes.c_size_t),
    ]


HOOKPROC = ctypes.WINFUNCTYPE(
    ctypes.c_ssize_t, ctypes.c_int, wintypes.WPARAM, wintypes.LPARAM
)

user32.SetWindowsHookExW.restype = wintypes.HHOOK
user32.SetWindowsHookExW.argtypes = [
    ctypes.c_int,
    HOOKPROC,
    wintypes.HINSTANCE,
    wintypes.DWORD,
]
user32.CallNextHookEx.restype = ctypes.c_ssize_t
user32.CallNextHookEx.argtypes = [
    wintypes.HHOOK,
    ctypes.c_int,
    wintypes.WPARAM,
    wintypes.LPARAM,
]
user32.UnhookWindowsHookEx.restype = wintypes.BOOL
user32.UnhookWindowsHookEx.argtypes = [wintypes.HHOOK]
user32.GetMessageW.restype = wintypes.BOOL
user32.GetMessageW.argtypes = [
    ctypes.POINTER(wintypes.MSG),
    wintypes.HWND,
    wintypes.UINT,
    wintypes.UINT,
]
user32.PostThreadMessageW.restype = wintypes.BOOL
user32.PostThreadMessageW.argtypes = [
    wintypes.DWORD,
    wintypes.UINT,
    wintypes.WPARAM,
    wintypes.LPARAM,
]
user32.keybd_event.argtypes = [
    wintypes.BYTE,
    wintypes.BYTE,
    wintypes.DWORD,
    ctypes.c_size_t,
]
kernel32.GetCurrentThreadId.restype = wintypes.DWORD


def main():
    alt_down = False
    alt_other = False

    lctrl_down = False
    lctrl_other = False
    lctrl_down_ts = 0.0

    kb_hook_id = None
    mouse_hook_id = None

    def low_level_keyboard_proc(nCode, wParam, lParam):
        nonlocal alt_down, alt_other, lctrl_down, lctrl_other, lctrl_down_ts
        if nCode >= 0:
            kb = ctypes.cast(lParam, ctypes.POINTER(KBDLLHOOKSTRUCT)).contents
            if not (kb.flags & LLKHF_INJECTED):
                vk = kb.vkCode
                if vk in (VK_LMENU, VK_RMENU):
                    if wParam in (WM_KEYDOWN, WM_SYSKEYDOWN):
                        if lctrl_down:
                            lctrl_other = True
                        if not alt_down:
                            alt_down = True
                            alt_other = lctrl_down
                    elif wParam in (WM_KEYUP, WM_SYSKEYUP):
                        if alt_down:
                            was_pure_alt = not alt_other
                            alt_down = False
                            alt_other = False
                            if was_pure_alt:
                                user32.keybd_event(VK_MENU_MASK, 0, 0, 0)
                                user32.keybd_event(VK_MENU_MASK, 0, KEYEVENTF_KEYUP, 0)
                                sys.stdout.write("TRIGGER:Alt\n")
                                sys.stdout.flush()
                elif vk == VK_RCONTROL:
                    if wParam in (WM_KEYDOWN, WM_SYSKEYDOWN):
                        if alt_down:
                            alt_other = True
                        if not lctrl_down:
                            lctrl_down = True
                            lctrl_other = alt_down
                            lctrl_down_ts = time.monotonic()
                    elif wParam in (WM_KEYUP, WM_SYSKEYUP):
                        if lctrl_down:
                            elapsed = time.monotonic() - lctrl_down_ts
                            was_pure_lctrl = (not lctrl_other) and (elapsed < CTRL_MAX_TAP_SECONDS)
                            lctrl_down = False
                            lctrl_other = False
                            if was_pure_lctrl:
                                sys.stdout.write("TRIGGER:RightCtrl\n")
                                sys.stdout.flush()
                else:
                    if wParam in (WM_KEYDOWN, WM_SYSKEYDOWN):
                        if alt_down:
                            alt_other = True
                        if lctrl_down:
                            lctrl_other = True

        return user32.CallNextHookEx(kb_hook_id, nCode, wParam, lParam)

    def low_level_mouse_proc(nCode, wParam, lParam):
        nonlocal alt_other, lctrl_other
        if nCode >= 0 and wParam in (
            WM_LBUTTONDOWN,
            WM_RBUTTONDOWN,
            WM_MBUTTONDOWN,
            WM_MOUSEWHEEL,
            WM_MOUSEHWHEEL,
        ):
            ms = ctypes.cast(lParam, ctypes.POINTER(MSLLHOOKSTRUCT)).contents
            if not (ms.flags & LLMHF_INJECTED):
                if alt_down:
                    alt_other = True
                if lctrl_down:
                    lctrl_other = True
        return user32.CallNextHookEx(mouse_hook_id, nCode, wParam, lParam)

    kb_proc = HOOKPROC(low_level_keyboard_proc)
    mouse_proc = HOOKPROC(low_level_mouse_proc)

    kb_hook_id = user32.SetWindowsHookExW(WH_KEYBOARD_LL, kb_proc, None, 0)
    if not kb_hook_id:
        sys.stderr.write("Failed to install WH_KEYBOARD_LL hook\n")
        sys.stderr.flush()
        sys.exit(1)

    mouse_hook_id = user32.SetWindowsHookExW(WH_MOUSE_LL, mouse_proc, None, 0)

    main_thread_id = kernel32.GetCurrentThreadId()

    def watch_stdin():
        try:
            sys.stdin.read()
        except Exception:
            pass
        user32.PostThreadMessageW(main_thread_id, WM_QUIT, 0, 0)

    threading.Thread(target=watch_stdin, daemon=True).start()

    sys.stdout.write("READY\n")
    sys.stdout.flush()

    msg = wintypes.MSG()
    try:
        while user32.GetMessageW(ctypes.byref(msg), None, 0, 0) > 0:
            user32.TranslateMessage(ctypes.byref(msg))
            user32.DispatchMessageW(ctypes.byref(msg))
    finally:
        if mouse_hook_id:
            user32.UnhookWindowsHookEx(mouse_hook_id)
        if kb_hook_id:
            user32.UnhookWindowsHookEx(kb_hook_id)


if __name__ == "__main__":
    main()
