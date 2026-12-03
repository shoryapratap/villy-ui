$ErrorActionPreference = 'SilentlyContinue'
[Console]::InputEncoding = [System.Text.Encoding]::UTF8
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

Add-Type -AssemblyName System.Runtime.WindowsRuntime
Add-Type -AssemblyName System.Drawing
$null = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType=WindowsRuntime]
$null = [Windows.Storage.Streams.DataReader, Windows.Storage.Streams, ContentType=WindowsRuntime]
$null = [Windows.Devices.Radios.Radio, Windows.Devices.Radios, ContentType=WindowsRuntime]
$null = [Windows.Networking.Connectivity.NetworkInformation, Windows.Networking.Connectivity, ContentType=WindowsRuntime]
$null = [Windows.Networking.NetworkOperators.NetworkOperatorTetheringManager, Windows.Networking.NetworkOperators, ContentType=WindowsRuntime]

Add-Type -TypeDefinition @"
using System;
using System.Text;
using System.Runtime.InteropServices;

[Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioEndpointVolume {
  int RegisterControlChangeNotify(IntPtr pNotify);
  int UnregisterControlChangeNotify(IntPtr pNotify);
  int GetChannelCount(out uint pnChannelCount);
  int SetMasterVolumeLevel(float fLevelDB, ref Guid pguidEventContext);
  int SetMasterVolumeLevelScalar(float fLevel, ref Guid pguidEventContext);
  int GetMasterVolumeLevel(out float pfLevelDB);
  int GetMasterVolumeLevelScalar(out float pfLevel);
  int SetChannelVolumeLevel(uint nChannel, float fLevelDB, ref Guid pguidEventContext);
  int SetChannelVolumeLevelScalar(uint nChannel, float fLevel, ref Guid pguidEventContext);
  int GetChannelVolumeLevel(uint nChannel, out float pfLevelDB);
  int GetChannelVolumeLevelScalar(uint nChannel, out float pfLevel);
  int SetMute([MarshalAs(UnmanagedType.Bool)] bool bMute, ref Guid pguidEventContext);
  int GetMute(out bool pbMute);
}

[Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDevice {
  int Activate(ref Guid iid, uint dwClsCtx, IntPtr pActivationParams, [MarshalAs(UnmanagedType.IUnknown)] out object ppInterface);
}

[Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDeviceEnumerator {
  int EnumAudioEndpoints(int dataFlow, int dwStateMask, out IntPtr ppDevices);
  int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice ppEndpoint);
}

[ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")]
class MMDeviceEnumeratorCom {}

public class LuminaAudio {
  static IAudioEndpointVolume GetEp() {
    var enumerator = (IMMDeviceEnumerator)(new MMDeviceEnumeratorCom());
    IMMDevice dev;
    enumerator.GetDefaultAudioEndpoint(0, 1, out dev);
    Guid iid = typeof(IAudioEndpointVolume).GUID;
    object ep;
    dev.Activate(ref iid, 23, IntPtr.Zero, out ep);
    return (IAudioEndpointVolume)ep;
  }
  public static int GetVolume() {
    float v; GetEp().GetMasterVolumeLevelScalar(out v);
    return (int)Math.Round(v * 100);
  }
  public static bool GetMute() {
    bool m; GetEp().GetMute(out m);
    return m;
  }
  public static void SetVolume(int pct) {
    Guid g = Guid.Empty;
    float v = Math.Max(0f, Math.Min(1f, pct / 100f));
    GetEp().SetMasterVolumeLevelScalar(v, ref g);
  }
  public static void SetMute(bool mute) {
    Guid g = Guid.Empty;
    GetEp().SetMute(mute, ref g);
  }
}

public class LuminaInput {
  [DllImport("user32.dll")] public static extern void keybd_event(byte bVk, byte bScan, int dwFlags, int dwExtraInfo);
  public static void SendExtendedKey(byte vk) {
    keybd_event(vk, 0, 1, 0);
    keybd_event(vk, 0, 3, 0);
  }
  public static void SendKey(byte vk) {
    keybd_event(vk, 0, 0, 0);
    keybd_event(vk, 0, 2, 0);
  }
}

public class LuminaPower {
  [StructLayout(LayoutKind.Sequential)]
  public struct SYSTEM_POWER_STATUS {
    public byte ACLineStatus;
    public byte BatteryFlag;
    public byte BatteryLifePercent;
    public byte SystemStatusFlag;
    public int BatteryLifeTime;
    public int BatteryFullLifeTime;
  }
  [DllImport("kernel32.dll")] public static extern bool GetSystemPowerStatus(out SYSTEM_POWER_STATUS s);
  public static int[] GetStatus() {
    SYSTEM_POWER_STATUS s;
    if (!GetSystemPowerStatus(out s)) return new int[] { 0, 255, 0 };
    return new int[] { (int)s.ACLineStatus, (int)s.BatteryFlag, (int)s.BatteryLifePercent };
  }
}

public class LuminaDdc {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Auto)]
  public struct PHYSICAL_MONITOR {
    public IntPtr hPhysicalMonitor;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)]
    public string szPhysicalMonitorDescription;
  }
  [DllImport("user32.dll")] public static extern IntPtr GetWindow(IntPtr hWnd, uint uCmd);
  [DllImport("user32.dll")] public static extern IntPtr MonitorFromWindow(IntPtr hwnd, uint dwFlags);
  [DllImport("dxva2.dll", SetLastError = true)] public static extern bool GetNumberOfPhysicalMonitorsFromHMONITOR(IntPtr hMonitor, out uint pdwNumberOfPhysicalMonitors);
  [DllImport("dxva2.dll", SetLastError = true)] public static extern bool GetPhysicalMonitorsFromHMONITOR(IntPtr hMonitor, uint dwPhysicalMonitorArraySize, [Out] PHYSICAL_MONITOR[] pPhysicalMonitorArray);
  [DllImport("dxva2.dll", SetLastError = true)] public static extern bool DestroyPhysicalMonitors(uint dwPhysicalMonitorArraySize, PHYSICAL_MONITOR[] pPhysicalMonitorArray);
  [DllImport("dxva2.dll", SetLastError = true)] public static extern bool GetMonitorBrightness(IntPtr hMonitor, out uint pdwMinimumBrightness, out uint pdwCurrentBrightness, out uint pdwMaximumBrightness);
  [DllImport("dxva2.dll", SetLastError = true)] public static extern bool SetMonitorBrightness(IntPtr hMonitor, uint dwNewBrightness);

  public static int GetBrightness() {
    IntPtr hMon = MonitorFromWindow(IntPtr.Zero, 1);
    uint count;
    if (!GetNumberOfPhysicalMonitorsFromHMONITOR(hMon, out count) || count == 0) return -1;
    var arr = new PHYSICAL_MONITOR[count];
    if (!GetPhysicalMonitorsFromHMONITOR(hMon, count, arr)) return -1;
    try {
      uint minB, curB, maxB;
      if (GetMonitorBrightness(arr[0].hPhysicalMonitor, out minB, out curB, out maxB) && maxB > minB) {
        return (int)Math.Round(((double)(curB - minB) / (maxB - minB)) * 100.0);
      }
      return -1;
    } finally {
      DestroyPhysicalMonitors(count, arr);
    }
  }

  public static bool SetBrightness(int pct) {
    IntPtr hMon = MonitorFromWindow(IntPtr.Zero, 1);
    uint count;
    if (!GetNumberOfPhysicalMonitorsFromHMONITOR(hMon, out count) || count == 0) return false;
    var arr = new PHYSICAL_MONITOR[count];
    if (!GetPhysicalMonitorsFromHMONITOR(hMon, count, arr)) return false;
    try {
      uint minB, curB, maxB;
      if (GetMonitorBrightness(arr[0].hPhysicalMonitor, out minB, out curB, out maxB) && maxB > minB) {
        uint target = (uint)Math.Round(minB + ((Math.Max(0, Math.Min(100, pct)) / 100.0) * (maxB - minB)));
        return SetMonitorBrightness(arr[0].hPhysicalMonitor, target);
      }
      return false;
    } finally {
      DestroyPhysicalMonitors(count, arr);
    }
  }
}

public class LuminaFullscreen {
  [StructLayout(LayoutKind.Sequential)]
  public struct RECT { public int Left; public int Top; public int Right; public int Bottom; }

  [StructLayout(LayoutKind.Sequential)]
  public struct MONITORINFO {
    public int cbSize;
    public RECT rcMonitor;
    public RECT rcWork;
    public uint dwFlags;
  }

  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern IntPtr GetAncestor(IntPtr hwnd, uint gaFlags);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);
  [DllImport("user32.dll")] public static extern IntPtr GetWindow(IntPtr hWnd, uint uCmd);
  [DllImport("user32.dll")] public static extern IntPtr MonitorFromWindow(IntPtr hwnd, uint dwFlags);
  [DllImport("user32.dll")] public static extern bool GetMonitorInfo(IntPtr hMonitor, ref MONITORINFO lpmi);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out int lpdwProcessId);
  [DllImport("user32.dll", CharSet = CharSet.Auto)] public static extern int GetClassName(IntPtr hWnd, StringBuilder lpClassName, int nMaxCount);
  [DllImport("user32.dll")] public static extern int GetWindowLong(IntPtr hWnd, int nIndex);
  [DllImport("shell32.dll")] public static extern int SHQueryUserNotificationState(out int pquns);

  static string GetCls(IntPtr hwnd) {
    if (hwnd == IntPtr.Zero) return "";
    var sb = new StringBuilder(128);
    GetClassName(hwnd, sb, sb.Capacity);
    return sb.ToString();
  }

  static bool IsDesktopOrShellClass(string cls) {
    return cls == "Progman" || cls == "WorkerW" || cls == "Shell_TrayWnd" ||
           cls == "Shell_SecondaryTrayWnd" || cls == "SHELLDLL_DefView" || cls == "SysListView32" ||
           cls == "MultitaskingViewFrame" || cls == "TaskSwitcherWnd" ||
           cls == "XamlExplorerHostIslandWindow" || cls == "Windows.UI.Core.CoreWindow" ||
           cls == "ForegroundStaging";
  }

  public static bool IsFullscreen(int ignorePid) {
    try {
      int quns;
      // Only treat D3D exclusive (3) or presentation mode (4) as fullscreen;
      // QUNS_BUSY (2) triggers falsely for desktop live wallpaper engines like Lively.
      if (SHQueryUserNotificationState(out quns) == 0 && (quns == 3 || quns == 4)) {
        return true;
      }
      IntPtr hwnd = GetForegroundWindow();
      if (hwnd == IntPtr.Zero || !IsWindowVisible(hwnd) || IsIconic(hwnd)) return false;

      int pid;
      GetWindowThreadProcessId(hwnd, out pid);
      if (pid == ignorePid) return false;

      if (IsDesktopOrShellClass(GetCls(hwnd))) return false;
      IntPtr root = GetAncestor(hwnd, 2);
      if (root != IntPtr.Zero && IsDesktopOrShellClass(GetCls(root))) return false;
      IntPtr owner = GetAncestor(hwnd, 3);
      if (owner != IntPtr.Zero && IsDesktopOrShellClass(GetCls(owner))) return false;

      try {
        string pname = System.Diagnostics.Process.GetProcessById(pid).ProcessName.ToLowerInvariant();
        if (pname.Contains("lively") || pname.Contains("wallpaper") || pname == "rainmeter" ||
            pname.Contains("sucrose") || pname == "explorer" || pname.Contains("shellexperiencehost") ||
            pname.Contains("startmenuexperiencehost") || pname.Contains("searchhost")) {
          return false;
        }
      } catch {}

      IntPtr hMon = MonitorFromWindow(hwnd, 2);
      if (hMon == IntPtr.Zero) return false;
      MONITORINFO mi = new MONITORINFO();
      mi.cbSize = Marshal.SizeOf(typeof(MONITORINFO));
      if (!GetMonitorInfo(hMon, ref mi)) return false;
      if ((mi.dwFlags & 1) == 0) return false;

      RECT r;
      if (!GetWindowRect(hwnd, out r)) return false;
      RECT m = mi.rcMonitor;
      if ((r.Right - r.Left) < 200 || (r.Bottom - r.Top) < 200) return false;
      int style = GetWindowLong(hwnd, -16);
      bool hasCaption = (style & 0x00C00000) == 0x00C00000;
      // Standard Windows maximized apps (Chrome, Brave, VS Code, Explorer) overhang by -8px with WS_CAPTION
      if (hasCaption && r.Top <= m.Top - 4 && r.Left <= m.Left - 4) return false;
      return r.Left <= m.Left + 1 && r.Top <= m.Top + 1 && r.Right >= m.Right - 1 && r.Bottom >= m.Bottom - 1;
    } catch {
      return false;
    }
  }
}

public class LuminaDesktop {
  public delegate bool EnumWindowsProc(IntPtr hwnd, IntPtr lParam);
  [StructLayout(LayoutKind.Sequential)] public struct POINT { public int X; public int Y; }
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left; public int Top; public int Right; public int Bottom; }
  [StructLayout(LayoutKind.Sequential)]
  public struct MONITORINFO {
    public int cbSize; public RECT rcMonitor; public RECT rcWork; public uint dwFlags;
  }

  [DllImport("user32.dll", CharSet = CharSet.Auto, SetLastError = true)]
  public static extern bool SystemParametersInfoW(int uAction, int uParam, string lpvParam, int fuWinIni);
  [DllImport("user32.dll", CharSet = CharSet.Auto)]
  public static extern IntPtr FindWindow(string cls, string title);
  [DllImport("user32.dll", CharSet = CharSet.Auto)]
  public static extern IntPtr FindWindowEx(IntPtr parent, IntPtr after, string cls, string title);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumWindowsProc cb, IntPtr lParam);
  [DllImport("user32.dll")] public static extern bool EnumChildWindows(IntPtr parent, EnumWindowsProc cb, IntPtr lParam);
  [DllImport("user32.dll")] public static extern IntPtr SendMessageTimeout(IntPtr hWnd, uint Msg, IntPtr wParam, IntPtr lParam, uint flags, uint timeout, out UIntPtr lpdwResult);
  [DllImport("user32.dll")] public static extern IntPtr SetParent(IntPtr hWndChild, IntPtr hWndNewParent);
  [DllImport("user32.dll")] public static extern IntPtr GetParent(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern int GetWindowLong(IntPtr hWnd, int nIndex);
  [DllImport("user32.dll")] public static extern int SetWindowLong(IntPtr hWnd, int nIndex, int dwNewLong);
  [DllImport("user32.dll", EntryPoint = "SetWindowLongPtr")] public static extern IntPtr SetWindowLongPtr64(IntPtr hWnd, int nIndex, IntPtr dwNewLong);
  [DllImport("user32.dll", EntryPoint = "SetWindowLong")] public static extern IntPtr SetWindowLong32(IntPtr hWnd, int nIndex, IntPtr dwNewLong);
  static IntPtr SetWindowLongPtrCompat(IntPtr hWnd, int nIndex, IntPtr val) {
    return IntPtr.Size == 8 ? SetWindowLongPtr64(hWnd, nIndex, val) : SetWindowLong32(hWnd, nIndex, val);
  }
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr hWnd, IntPtr hWndInsertAfter, int X, int Y, int cx, int cy, uint uFlags);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
  [DllImport("user32.dll")] public static extern bool GetClientRect(IntPtr hWnd, out RECT lpRect);
  [DllImport("user32.dll")] public static extern bool ScreenToClient(IntPtr hWnd, ref POINT lpPoint);
  [DllImport("user32.dll")] public static extern IntPtr MonitorFromPoint(POINT pt, uint dwFlags);
  [DllImport("user32.dll")] public static extern bool GetMonitorInfo(IntPtr hMonitor, ref MONITORINFO lpmi);
  [DllImport("user32.dll")] public static extern bool InvalidateRect(IntPtr hWnd, IntPtr lpRect, bool bErase);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out int pid);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll", CharSet = CharSet.Auto)] public static extern int GetClassName(IntPtr hWnd, StringBuilder sb, int max);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);
  [DllImport("user32.dll")] public static extern IntPtr GetWindow(IntPtr hWnd, uint uCmd);
  [DllImport("user32.dll")] public static extern IntPtr MonitorFromWindow(IntPtr hwnd, uint dwFlags);
  [DllImport("dwmapi.dll")] public static extern int DwmGetWindowAttribute(IntPtr hwnd, int dwAttribute, out int pvAttribute, int cbAttribute);

  static void FindWallpaperHost(out IntPtr host, out IntPtr insertAfter) {
    host = IntPtr.Zero;
    insertAfter = IntPtr.Zero;
    IntPtr progman = FindWindow("Progman", null);
    if (progman == IntPtr.Zero) return;

    UIntPtr res;
    SendMessageTimeout(progman, 0x052C, new IntPtr(0x0D), new IntPtr(0x01), 0, 1000, out res);

    IntPtr shellParent = IntPtr.Zero;
    EnumWindows((top, _) => {
      if (FindWindowEx(top, IntPtr.Zero, "SHELLDLL_DefView", null) != IntPtr.Zero) {
        shellParent = top;
        return false;
      }
      return true;
    }, IntPtr.Zero);

    if (shellParent != IntPtr.Zero) {
      IntPtr workerW = FindWindowEx(IntPtr.Zero, shellParent, "WorkerW", null);
      if (workerW != IntPtr.Zero) {
        host = workerW;
        return;
      }
    }

    IntPtr progWorker = FindWindowEx(progman, IntPtr.Zero, "WorkerW", null);
    if (progWorker != IntPtr.Zero) {
      host = progWorker;
      return;
    }

    IntPtr shellDef = FindWindowEx(progman, IntPtr.Zero, "SHELLDLL_DefView", null);
    if (shellDef != IntPtr.Zero) {
      host = progman;
      insertAfter = shellDef;
    }
  }

  public static bool AttachLive(long hwndVal) {
    IntPtr child = new IntPtr(hwndVal);
    if (child == IntPtr.Zero) return false;
    IntPtr host, insertAfter;
    FindWallpaperHost(out host, out insertAfter);
    if (host == IntPtr.Zero) return false;

    int style = GetWindowLong(child, -16);
    style = (style & ~unchecked((int)0x80000000)) | 0x40000000;
    SetWindowLong(child, -16, style);
    int ex = GetWindowLong(child, -20);
    SetWindowLong(child, -20, ex | 0x00000080 | 0x08000000);

    SetParent(child, host);

    int x = 0, y = 0, w = 1920, h = 1080;
    RECT cr;
    if (GetClientRect(host, out cr) && (cr.Right - cr.Left) > 0 && (cr.Bottom - cr.Top) > 0) {
      w = cr.Right - cr.Left;
      h = cr.Bottom - cr.Top;
    }
    POINT origin = new POINT { X = 0, Y = 0 };
    IntPtr mon = MonitorFromPoint(origin, 1);
    MONITORINFO mi = new MONITORINFO();
    mi.cbSize = Marshal.SizeOf(typeof(MONITORINFO));
    if (mon != IntPtr.Zero && GetMonitorInfo(mon, ref mi)) {
      POINT topLeft = new POINT { X = mi.rcMonitor.Left, Y = mi.rcMonitor.Top };
      ScreenToClient(host, ref topLeft);
      x = topLeft.X;
      y = topLeft.Y;
      w = mi.rcMonitor.Right - mi.rcMonitor.Left;
      h = mi.rcMonitor.Bottom - mi.rcMonitor.Top;
    }

    SetWindowPos(child, insertAfter, x - 6, y - 6, w + 16, h + 16, 0x0010 | 0x0040 | 0x0020);
    ShowWindow(child, 4);
    InvalidateRect(child, IntPtr.Zero, true);
    return true;
  }

  public static bool DetachLive(long hwndVal) {
    IntPtr child = new IntPtr(hwndVal);
    if (child != IntPtr.Zero) {
      ShowWindow(child, 0);
      SetParent(child, IntPtr.Zero);
    }
    InvalidateRect(IntPtr.Zero, IntPtr.Zero, true);
    return true;
  }

  public static bool SendToBottom(long hwndVal) {
    IntPtr widget = new IntPtr(hwndVal);
    if (widget == IntPtr.Zero) return false;

    IntPtr progman = FindWindow("Progman", null);
    if (progman == IntPtr.Zero) {
      EnumWindows((top, _) => {
        if (FindWindowEx(top, IntPtr.Zero, "SHELLDLL_DefView", null) != IntPtr.Zero) {
          progman = top;
          return false;
        }
        return true;
      }, IntPtr.Zero);
    }
    if (progman == IntPtr.Zero) return false;

    // Keep widget as a top-level DirectComposition layered window (NO SetParent/WS_CHILD,
    // which causes DWM lens/tearing artifacts over video) and set Progman as its owner (-8).
    SetWindowLongPtrCompat(widget, -8, progman);

    IntPtr immediatePrev = GetWindow(progman, 3); // GW_HWNDPREV
    if (immediatePrev == widget) return true;
    IntPtr prev = immediatePrev;
    while (prev != IntPtr.Zero && (prev == widget || !IsWindowVisible(prev))) {
      prev = GetWindow(prev, 3);
    }
    return SetWindowPos(widget, prev, 0, 0, 0, 0, 0x0001 | 0x0002 | 0x0010);
  }

  public static string GetExternalLiveWallpaper(int selfPid) {
    IntPtr host, insertAfter;
    FindWallpaperHost(out host, out insertAfter);
    if (host == IntPtr.Zero) return "";
    string found = "";
    EnumChildWindows(host, (ch, _) => {
      if (!IsWindowVisible(ch)) return true;
      int pid;
      GetWindowThreadProcessId(ch, out pid);
      if (pid != 0 && pid != selfPid) {
        try {
          string name = System.Diagnostics.Process.GetProcessById(pid).ProcessName;
          if (name != "SHELLDLL_DefView" && name != "explorer") {
            found = name;
            return false;
          }
        } catch {}
      }
      return true;
    }, IntPtr.Zero);
    return found;
  }

  public static bool IsMainDesktopActive(int selfPid, long settingsHwnd) {
    try {
      // Only pause live wallpaper when it is fully covered by a maximized/fullscreen window
      POINT origin = new POINT { X = 0, Y = 0 };
      IntPtr primaryMon = MonitorFromPoint(origin, 1);
      MONITORINFO pmi = new MONITORINFO();
      pmi.cbSize = Marshal.SizeOf(typeof(MONITORINFO));
      if (primaryMon == IntPtr.Zero || !GetMonitorInfo(primaryMon, ref pmi)) return true;

      RECT work = pmi.rcWork;
      long workArea = (long)(work.Right - work.Left) * (long)(work.Bottom - work.Top);
      if (workArea <= 0) {
        work = pmi.rcMonitor;
        workArea = (long)(work.Right - work.Left) * (long)(work.Bottom - work.Top);
      }
      if (workArea <= 0) return true;

      var rects = new System.Collections.Generic.List<RECT>();
      EnumWindows((hwnd, _) => {
        if (!IsWindowVisible(hwnd) || IsIconic(hwnd)) return true;
        int cloaked = 0;
        if (DwmGetWindowAttribute(hwnd, 14, out cloaked, 4) == 0 && cloaked != 0) return true;
        int ex = GetWindowLong(hwnd, -20);
        if ((ex & 0x00000080) != 0) return true; // skip WS_EX_TOOLWINDOW

        int pid;
        GetWindowThreadProcessId(hwnd, out pid);
        bool isSettings = settingsHwnd != 0 && hwnd.ToInt64() == settingsHwnd;
        if (pid == 0 || (pid == selfPid && !isSettings)) return true;

        var sb = new StringBuilder(128);
        GetClassName(hwnd, sb, sb.Capacity);
        string cls = sb.ToString();
        if (cls == "Progman" || cls == "WorkerW" || cls == "Shell_TrayWnd" || cls == "Shell_SecondaryTrayWnd" ||
            cls == "Windows.UI.Core.CoreWindow" || cls == "MultitaskingViewFrame" || cls == "TaskSwitcherWnd" ||
            cls == "XamlExplorerHostIslandWindow" || cls == "ForegroundStaging" || cls == "#32768") {
          return true;
        }

        if (MonitorFromWindow(hwnd, 0) != primaryMon) return true;
        RECT r;
        if (!GetWindowRect(hwnd, out r)) return true;
        if (r.Right <= work.Left || r.Left >= work.Right || r.Bottom <= work.Top || r.Top >= work.Bottom) return true;
        rects.Add(r);
        return true;
      }, IntPtr.Zero);

      if (rects.Count == 0) return true;

      // Sample an 8x8 grid across the work area to measure combined union coverage
      // (catches both single maximized windows and 2+ split-screen windows covering the desktop).
      const int gridN = 8;
      int coveredPts = 0;
      int wSpan = Math.Max(1, (work.Right - work.Left) - 16);
      int hSpan = Math.Max(1, (work.Bottom - work.Top) - 16);
      for (int gx = 0; gx < gridN; gx++) {
        int px = work.Left + 8 + (int)((gx + 0.5) * wSpan / gridN);
        for (int gy = 0; gy < gridN; gy++) {
          int py = work.Top + 8 + (int)((gy + 0.5) * hSpan / gridN);
          for (int k = 0; k < rects.Count; k++) {
            RECT r = rects[k];
            if (px >= r.Left && px <= r.Right && py >= r.Top && py <= r.Bottom) {
              coveredPts++;
              break;
            }
          }
        }
      }

      return coveredPts < 59; // >= 59/64 (~92%) union coverage pauses wallpaper
    } catch {
      return true;
    }
  }
}

public class LuminaTaskbar {
  [DllImport("user32.dll", SetLastError = true)]
  public static extern IntPtr FindWindow(string lpClassName, string lpWindowName);

  [DllImport("user32.dll", SetLastError = true)]
  public static extern IntPtr FindWindowEx(IntPtr hwndParent, IntPtr hwndChildAfter, string lpszClass, string lpszWindow);

  [DllImport("user32.dll")]
  public static extern bool IsWindowVisible(IntPtr hWnd);

  [DllImport("user32.dll")]
  public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);

  [DllImport("user32.dll")]
  public static extern IntPtr GetForegroundWindow();

  [DllImport("user32.dll")]
  public static extern bool IsIconic(IntPtr hWnd);

  [DllImport("user32.dll")]
  public static extern bool SetForegroundWindow(IntPtr hWnd);

  private static void SetHwndVisible(IntPtr hwnd, bool visible) {
    if (hwnd == IntPtr.Zero) return;
    bool cur = IsWindowVisible(hwnd);
    if (cur != visible) {
      ShowWindow(hwnd, visible ? 5 : 0);
    }
  }

  public static bool SetNativeVisible(bool visible) {
    try {
      IntPtr primary = FindWindow("Shell_TrayWnd", null);
      SetHwndVisible(primary, visible);

      IntPtr sec = IntPtr.Zero;
      while ((sec = FindWindowEx(IntPtr.Zero, sec, "Shell_SecondaryTrayWnd", null)) != IntPtr.Zero) {
        SetHwndVisible(sec, visible);
      }
      return primary != IntPtr.Zero;
    } catch {
      return false;
    }
  }

  public static long GetForegroundHwnd() {
    try {
      return GetForegroundWindow().ToInt64();
    } catch {
      return 0;
    }
  }

  public static bool ToggleOrFocusWindow(long hwndVal) {
    try {
      IntPtr h = new IntPtr(hwndVal);
      if (h == IntPtr.Zero) return false;
      if (GetForegroundWindow() == h && !IsIconic(h)) {
        ShowWindow(h, 6); // SW_MINIMIZE
      } else {
        if (IsIconic(h)) ShowWindow(h, 9); // SW_RESTORE
        SetForegroundWindow(h);
      }
      return true;
    } catch {
      return false;
    }
  }

  [DllImport("user32.dll", CharSet = CharSet.Auto)]
  public static extern IntPtr SendMessageTimeout(IntPtr hWnd, uint Msg, IntPtr wParam, IntPtr lParam, uint fuFlags, uint uTimeout, out IntPtr lpdwResult);

  [DllImport("user32.dll", EntryPoint = "GetClassLongPtrW")]
  private static extern IntPtr GetClassLongPtr64(IntPtr hWnd, int nIndex);

  [DllImport("user32.dll", EntryPoint = "GetClassLongW")]
  private static extern IntPtr GetClassLong32(IntPtr hWnd, int nIndex);

  private static IntPtr GetClassLongCompat(IntPtr hWnd, int nIndex) {
    return IntPtr.Size == 8 ? GetClassLongPtr64(hWnd, nIndex) : GetClassLong32(hWnd, nIndex);
  }

  public static string GetWindowIconDataUrl(long hwndVal) {
    try {
      IntPtr hwnd = new IntPtr(hwndVal);
      if (hwnd == IntPtr.Zero) return null;
      IntPtr hIcon = IntPtr.Zero;
      SendMessageTimeout(hwnd, 0x007F, new IntPtr(1), IntPtr.Zero, 2, 80, out hIcon);
      if (hIcon == IntPtr.Zero) SendMessageTimeout(hwnd, 0x007F, IntPtr.Zero, IntPtr.Zero, 2, 80, out hIcon);
      if (hIcon == IntPtr.Zero) SendMessageTimeout(hwnd, 0x007F, new IntPtr(2), IntPtr.Zero, 2, 80, out hIcon);
      if (hIcon == IntPtr.Zero) hIcon = GetClassLongCompat(hwnd, -14);
      if (hIcon == IntPtr.Zero) hIcon = GetClassLongCompat(hwnd, -34);
      if (hIcon == IntPtr.Zero) return null;

      using (var ico = System.Drawing.Icon.FromHandle(hIcon))
      using (var bmp = ico.ToBitmap())
      using (var ms = new System.IO.MemoryStream()) {
        bmp.Save(ms, System.Drawing.Imaging.ImageFormat.Png);
        return "data:image/png;base64," + Convert.ToBase64String(ms.ToArray());
      }
    } catch {
      return null;
    }
  }
}
"@ -ReferencedAssemblies System.Drawing

$script:AsTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
})[0]
$script:AsStreamMethod = [System.IO.WindowsRuntimeStreamExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsStream' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IRandomAccessStream'
} | Select-Object -First 1

function AwaitOp($op, $resType, $timeoutMs = 2500) {
  if ($null -eq $op) { return $null }
  $task = $script:AsTaskGeneric.MakeGenericMethod($resType).Invoke($null, @($op))
  $null = $task.Wait($timeoutMs)
  if ($task.IsCompleted -and -not $task.IsFaulted) { return $task.Result }
  return $null
}

$script:MediaMgr = $null
$script:LastThumbKey = ''
$script:LastThumbB64 = ''
function GetMediaSession() {
  if ($null -eq $script:MediaMgr) {
    $script:MediaMgr = AwaitOp ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]) 2500
  }
  if ($null -eq $script:MediaMgr) { return $null }
  $s = $script:MediaMgr.GetCurrentSession()
  if ($null -eq $s) {
    $all = $script:MediaMgr.GetSessions()
    if ($all -and $all.Count -gt 0) { $s = $all[0] }
  }
  return $s
}

function Handle-GetMedia() {
  $session = GetMediaSession
  if ($null -eq $session) {
    return @{ active = $false; isPlaying = $false; status = 'Closed'; title = ''; artist = ''; albumTitle = ''; thumbnail = '' }
  }
  $pb = $session.GetPlaybackInfo()
  $status = if ($pb) { $pb.PlaybackStatus.ToString() } else { 'Closed' }
  $props = AwaitOp ($session.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties]) 1500
  $title = if ($props) { [string]$props.Title } else { '' }
  $artist = if ($props) { [string]$props.Artist } else { '' }
  $album = if ($props) { [string]$props.AlbumTitle } else { '' }
  $mediaKey = "$title|$artist|$album"
  $thumbB64 = ''
  if ($mediaKey -eq $script:LastThumbKey -and $script:LastThumbB64) {
    $thumbB64 = $script:LastThumbB64
  } else {
    if ($props -and $props.Thumbnail -and $script:AsStreamMethod) {
      $stream = AwaitOp ($props.Thumbnail.OpenReadAsync()) ([Windows.Storage.Streams.IRandomAccessStreamWithContentType]) 1500
      if ($stream) {
        $netStream = $script:AsStreamMethod.Invoke($null, @($stream))
        if ($netStream) {
          $ms = New-Object System.IO.MemoryStream
          $netStream.CopyTo($ms)
          $bytes = $ms.ToArray()
          if ($bytes.Length -gt 0 -and $bytes.Length -lt 2097152) {
            $ct = if ($bytes[0] -eq 0xFF -and $bytes[1] -eq 0xD8) { 'image/jpeg' } else { 'image/png' }
            $thumbB64 = "data:$ct;base64," + [Convert]::ToBase64String($bytes)
          }
          $ms.Dispose()
          $netStream.Dispose()
        }
      }
    }
    $script:LastThumbKey = $mediaKey
    $script:LastThumbB64 = $thumbB64
  }
  return @{
    active = ([bool]($title -or $artist))
    isPlaying = ($status -eq 'Playing')
    status = $status
    title = $title
    artist = $artist
    albumTitle = $album
    thumbnail = $thumbB64
  }
}

function Handle-MediaControl($action) {
  $session = GetMediaSession
  $handled = $false
  if ($session) {
    if ($action -eq 'playpause') { $handled = [bool](AwaitOp ($session.TryTogglePlayPauseAsync()) ([bool]) 1500) }
    elseif ($action -eq 'next') { $handled = [bool](AwaitOp ($session.TrySkipNextAsync()) ([bool]) 1500) }
    elseif ($action -eq 'prev') { $handled = [bool](AwaitOp ($session.TrySkipPreviousAsync()) ([bool]) 1500) }
  }
  if (-not $handled) {
    $vkMap = @{ playpause = 0xB3; next = 0xB0; prev = 0xB1; mute = 0xAD; voldown = 0xAE; volup = 0xAF }
    if ($vkMap.ContainsKey($action)) {
      [LuminaInput]::SendExtendedKey([byte]$vkMap[$action])
      $handled = $true
    }
  }
  return @{ ok = $handled }
}

function Handle-GetSystemControls() {
  $vol = 50; $muted = $false
  try {
    $vol = [LuminaAudio]::GetVolume()
    $muted = [LuminaAudio]::GetMute()
  } catch {}

  $brightAvail = $false; $brightLevel = 100
  try {
    $b = Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightness -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($b) { $brightAvail = $true; $brightLevel = [int]$b.CurrentBrightness }
  } catch {}
  if (-not $brightAvail) {
    try {
      $ddc = [LuminaDdc]::GetBrightness()
      if ($ddc -ge 0) { $brightAvail = $true; $brightLevel = $ddc }
    } catch {}
  }

  $wifiAvail = $false; $wifiEnabled = $false; $wifiName = 'Wi-Fi'
  $btAvail = $false; $btEnabled = $false
  try {
    $radios = AwaitOp ([Windows.Devices.Radios.Radio]::GetRadiosAsync()) ([System.Collections.Generic.IReadOnlyList[Windows.Devices.Radios.Radio]]) 2500
    if ($radios) {
      $wf = $radios | Where-Object { $_.Kind -eq [Windows.Devices.Radios.RadioKind]::WiFi } | Select-Object -First 1
      if ($wf) {
        $wifiAvail = $true
        $wifiName = [string]$wf.Name
        $wifiEnabled = ($wf.State -eq [Windows.Devices.Radios.RadioState]::On)
      }
      $bt = $radios | Where-Object { $_.Kind -eq [Windows.Devices.Radios.RadioKind]::Bluetooth } | Select-Object -First 1
      if ($bt) {
        $btAvail = $true
        $btEnabled = ($bt.State -eq [Windows.Devices.Radios.RadioState]::On)
      }
    }
  } catch {}

  if (-not $wifiAvail) {
    $adapter = Get-NetAdapter -ErrorAction SilentlyContinue | Where-Object { ($_.InterfaceDescription -match 'Wi-Fi|Wireless|WLAN|802\.11' -or $_.Name -match 'Wi-Fi') -and $_.Status -ne 'Not Present' } | Select-Object -First 1
    if ($adapter) {
      $wifiAvail = $true
      $wifiName = [string]$adapter.Name
      $wifiEnabled = ($adapter.Status -eq 'Up' -or $adapter.AdminStatus -eq 'Up')
    }
  }

  $nlRegPath = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\CloudStore\Store\DefaultAccount\Current\default$windows.data.bluelightreduction.bluelightreductionstate\windows.data.bluelightreduction.bluelightreductionstate'
  $nlAvail = $false; $nlEnabled = $false
  try {
    $nlProp = Get-ItemProperty -Path $nlRegPath -Name Data -ErrorAction SilentlyContinue
    if ($nlProp -and $nlProp.Data -and $nlProp.Data.Length -ge 25) {
      $nlAvail = $true
      $nlEnabled = ($nlProp.Data[18] -eq 0x15)
    }
  } catch {}

  $hsAvail = $false; $hsEnabled = $false
  try {
    $prof = [Windows.Networking.Connectivity.NetworkInformation]::GetInternetConnectionProfile()
    if ($prof) {
      $cap = [Windows.Networking.NetworkOperators.NetworkOperatorTetheringManager]::GetTetheringCapabilityFromConnectionProfile($prof)
      if ($cap -eq [Windows.Networking.NetworkOperators.TetheringCapability]::Enabled) {
        $tm = [Windows.Networking.NetworkOperators.NetworkOperatorTetheringManager]::CreateFromConnectionProfile($prof)
        $hsAvail = $true
        $hsEnabled = ($tm.TetheringOperationalState -eq [Windows.Networking.NetworkOperators.TetheringOperationalState]::On)
      }
    }
  } catch {}

  $airAvail = ($wifiAvail -or $btAvail)
  $airEnabled = $false
  try {
    $sr = Get-ItemProperty -Path 'HKLM:\SYSTEM\CurrentControlSet\Control\RadioManagement\SystemRadioState' -ErrorAction SilentlyContinue
    if ($sr -and $null -ne $sr.'(default)') {
      $airEnabled = ([int]$sr.'(default)' -eq 1)
    } elseif ($airAvail) {
      $airEnabled = (-not $wifiEnabled -and -not $btEnabled)
    }
  } catch {}
  if (-not $airEnabled -and $airAvail -and (-not $wifiEnabled) -and (-not $btEnabled)) {
    $airEnabled = $true
  }

  return @{
    wifi = @{ available = $wifiAvail; enabled = $wifiEnabled; name = $wifiName }
    bluetooth = @{ available = $btAvail; enabled = $btEnabled }
    hotspot = @{ available = $hsAvail; enabled = $hsEnabled }
    airplane = @{ available = $airAvail; enabled = $airEnabled }
    nightlight = @{ available = $nlAvail; enabled = $nlEnabled }
    brightness = @{ available = $brightAvail; level = $brightLevel }
    volume = @{ level = $vol; muted = $muted }
  }
}

function Handle-SetHotspot($enabled) {
  $prof = [Windows.Networking.Connectivity.NetworkInformation]::GetInternetConnectionProfile()
  if (-not $prof) { return @{ ok = $false; error = 'No internet connection profile' } }
  $tm = [Windows.Networking.NetworkOperators.NetworkOperatorTetheringManager]::CreateFromConnectionProfile($prof)
  $op = if ($enabled) { $tm.StartTetheringAsync() } else { $tm.StopTetheringAsync() }
  $res = AwaitOp $op ([Windows.Networking.NetworkOperators.NetworkOperatorTetheringOperationResult]) 6000
  if ($res) {
    return @{ ok = ($res.Status -eq [Windows.Networking.NetworkOperators.TetheringOperationStatus]::Success); status = [string]$res.Status }
  }
  return @{ ok = $false; error = 'Tethering operation timed out' }
}

function Handle-SetAirplane($enabled) {
  $targetState = if ($enabled) { [Windows.Devices.Radios.RadioState]::Off } else { [Windows.Devices.Radios.RadioState]::On }
  $radios = AwaitOp ([Windows.Devices.Radios.Radio]::GetRadiosAsync()) ([System.Collections.Generic.IReadOnlyList[Windows.Devices.Radios.Radio]]) 2000
  $anyOk = $false
  if ($radios) {
    foreach ($r in $radios) {
      if ($r.Kind -eq [Windows.Devices.Radios.RadioKind]::WiFi -or $r.Kind -eq [Windows.Devices.Radios.RadioKind]::Bluetooth) {
        if ((-not $enabled) -and $r.Kind -eq [Windows.Devices.Radios.RadioKind]::Bluetooth) { continue }
        $res = AwaitOp ($r.SetStateAsync($targetState)) ([Windows.Devices.Radios.RadioAccessStatus]) 3000
        if ($res -eq [Windows.Devices.Radios.RadioAccessStatus]::Allowed) { $anyOk = $true }
      }
    }
  }
  return @{ ok = $anyOk }
}

function Handle-SetNightLight($enabled) {
  $nlRegPath = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\CloudStore\Store\DefaultAccount\Current\default$windows.data.bluelightreduction.bluelightreductionstate\windows.data.bluelightreduction.bluelightreductionstate'
  $nlProp = Get-ItemProperty -Path $nlRegPath -Name Data -ErrorAction Stop
  $d = [byte[]]$nlProp.Data
  if ($null -eq $d -or $d.Length -lt 25) { return @{ ok = $false; error = 'Night Light state missing' } }

  $isCurrentlyOn = ($d[18] -eq 0x15)
  if ([bool]$enabled -eq $isCurrentlyOn) { return @{ ok = $true } }

  [byte[]]$out = $null
  if ($enabled) {
    $out = New-Object byte[] ($d.Length + 2)
    [Array]::Copy($d, 0, $out, 0, 23)
    $out[23] = 0x10
    $out[24] = 0x00
    [Array]::Copy($d, 23, $out, 25, $d.Length - 23)
    $out[18] = 0x15
  } else {
    $removeCount = if ($d.Length -ge 25 -and $d[23] -eq 0x10 -and $d[24] -eq 0x00) { 2 } else { 0 }
    $out = New-Object byte[] ($d.Length - $removeCount)
    [Array]::Copy($d, 0, $out, 0, 23)
    [Array]::Copy($d, 23 + $removeCount, $out, 23, $d.Length - (23 + $removeCount))
    $out[18] = 0x13
  }
  # Bump CloudStore timestamp byte so shell applies immediately
  $out[10] = [byte](($out[10] + 1) % 256)
  Set-ItemProperty -Path $nlRegPath -Name Data -Value $out -Type Binary
  return @{ ok = $true }
}

function Handle-SetRadio($kindName, $enabled) {
  $state = if ($enabled) { [Windows.Devices.Radios.RadioState]::On } else { [Windows.Devices.Radios.RadioState]::Off }
  $kind = if ($kindName -eq 'wifi') { [Windows.Devices.Radios.RadioKind]::WiFi } else { [Windows.Devices.Radios.RadioKind]::Bluetooth }
  $radios = AwaitOp ([Windows.Devices.Radios.Radio]::GetRadiosAsync()) ([System.Collections.Generic.IReadOnlyList[Windows.Devices.Radios.Radio]]) 2000
  $target = if ($radios) { $radios | Where-Object { $_.Kind -eq $kind } | Select-Object -First 1 } else { $null }
  if ($target) {
    $res = AwaitOp ($target.SetStateAsync($state)) ([Windows.Devices.Radios.RadioAccessStatus]) 3000
    return @{ ok = ($res -eq [Windows.Devices.Radios.RadioAccessStatus]::Allowed); status = [string]$res }
  }
  if ($kindName -eq 'wifi') {
    $adapter = Get-NetAdapter -ErrorAction SilentlyContinue | Where-Object { ($_.InterfaceDescription -match 'Wi-Fi|Wireless|WLAN|802\.11' -or $_.Name -match 'Wi-Fi') -and $_.Status -ne 'Not Present' } | Select-Object -First 1
    if ($adapter) {
      if ($enabled) { Enable-NetAdapter -Name $adapter.Name -Confirm:$false }
      else { Disable-NetAdapter -Name $adapter.Name -Confirm:$false }
      return @{ ok = $true }
    }
  }
  return @{ ok = $false; error = "$kindName radio not found" }
}

function Handle-SetBrightness($level) {
  $pct = [Math]::Max(0, [Math]::Min(100, [int]$level))
  $m = Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightnessMethods -ErrorAction SilentlyContinue | Select-Object -First 1
  if ($m) {
    $null = Invoke-CimMethod -InputObject $m -MethodName WmiSetBrightness -Arguments @{ Timeout = 1; Brightness = $pct }
    return @{ ok = $true; level = $pct }
  }
  if ([LuminaDdc]::SetBrightness($pct)) {
    return @{ ok = $true; level = $pct }
  }
  return @{ ok = $false; error = 'Monitor brightness control unavailable' }
}

Write-Output '{"ready":true}'

while ($true) {
  $line = [Console]::In.ReadLine()
  if ($null -eq $line) { break }
  if ([string]::IsNullOrWhiteSpace($line)) { continue }
  $reqId = ''
  try {
    $req = $line | ConvertFrom-Json
    $reqId = $req.id
    $cmd = $req.cmd
    $data = $null

    if ($cmd -eq 'get_media') { $data = Handle-GetMedia }
    elseif ($cmd -eq 'media_ctrl') { $data = Handle-MediaControl $req.action }
    elseif ($cmd -eq 'get_sys') { $data = Handle-GetSystemControls }
    elseif ($cmd -eq 'set_volume') { [LuminaAudio]::SetVolume([int]$req.level); $data = @{ ok = $true; level = [int]$req.level } }
    elseif ($cmd -eq 'set_mute') { [LuminaAudio]::SetMute([bool]$req.muted); $data = @{ ok = $true; muted = [bool]$req.muted } }
    elseif ($cmd -eq 'set_brightness') { $data = Handle-SetBrightness $req.level }
    elseif ($cmd -eq 'set_wifi') { $data = Handle-SetRadio 'wifi' ([bool]$req.enabled) }
    elseif ($cmd -eq 'set_bt') { $data = Handle-SetRadio 'bluetooth' ([bool]$req.enabled) }
    elseif ($cmd -eq 'set_hotspot') { $data = Handle-SetHotspot ([bool]$req.enabled) }
    elseif ($cmd -eq 'set_airplane') { $data = Handle-SetAirplane ([bool]$req.enabled) }
    elseif ($cmd -eq 'set_nightlight') { $data = Handle-SetNightLight ([bool]$req.enabled) }
    elseif ($cmd -eq 'start_menu') { [LuminaInput]::SendKey(0x5B); $data = @{ ok = $true } }
    elseif ($cmd -eq 'is_fullscreen') {
      $data = @{ fullscreen = [LuminaFullscreen]::IsFullscreen([int]$req.pid) }
    }
    elseif ($cmd -eq 'get_screen_state') {
      $fs = [LuminaFullscreen]::IsFullscreen([int]$req.pid)
      $checkDesk = if ($null -eq $req.checkDesktop) { $true } else { [bool]$req.checkDesktop }
      $desk = if ($fs) { $false } elseif (-not $checkDesk) { $true } else { [LuminaDesktop]::IsMainDesktopActive([int]$req.pid, [int64]$req.settingsHwnd) }
      $data = @{ fullscreen = $fs; desktopActive = $desk }
    }
    elseif ($cmd -eq 'set_wallpaper') {
      $wpPath = [string]$req.path
      $wpStyle = [string]$req.style
      $wpTile = [string]$req.tile
      Set-ItemProperty -Path 'HKCU:\Control Panel\Desktop' -Name WallpaperStyle -Value $wpStyle
      Set-ItemProperty -Path 'HKCU:\Control Panel\Desktop' -Name TileWallpaper -Value $wpTile
      Set-ItemProperty -Path 'HKCU:\Control Panel\Desktop' -Name WallPaper -Value $wpPath
      $ok = [LuminaDesktop]::SystemParametersInfoW(0x0014, 0, $wpPath, 0x03)
      if (-not $ok) { throw 'SystemParametersInfoW failed' }
      $extLive = [LuminaDesktop]::GetExternalLiveWallpaper([int]$req.pid)
      $data = @{ ok = $true; path = $wpPath; externalLiveApp = $extLive }
    }
    elseif ($cmd -eq 'attach_wallpaper') {
      $attached = [LuminaDesktop]::AttachLive([int64]$req.hwnd)
      $data = @{ ok = $attached }
    }
    elseif ($cmd -eq 'detach_wallpaper') {
      $detached = [LuminaDesktop]::DetachLive([int64]$req.hwnd)
      $data = @{ ok = $detached }
    }
    elseif ($cmd -eq 'send_to_bottom') {
      $sent = [LuminaDesktop]::SendToBottom([int64]$req.hwnd)
      $data = @{ ok = $sent }
    }
    elseif ($cmd -eq 'set_native_taskbar_visible') {
      $ok = [LuminaTaskbar]::SetNativeVisible([bool]$req.visible)
      $data = @{ ok = $ok }
    }
    elseif ($cmd -eq 'get_running_windows') {
      if (-not $script:WindowIconCache) { $script:WindowIconCache = @{} }
      $exPid = [int]$req.pid
      $fg = [LuminaTaskbar]::GetForegroundHwnd()
      $list = @(Get-Process | Where-Object {
        $_.MainWindowHandle -ne 0 -and
        -not [string]::IsNullOrWhiteSpace($_.MainWindowTitle) -and
        $_.Id -ne $exPid -and
        $_.ProcessName -notin @('TextInputHost','ApplicationFrameHost','SystemSettings','ShellExperienceHost','SearchHost')
      } | Select-Object -First 14 | ForEach-Object {
        $pPath = $null
        try { $pPath = $_.MainModule.FileName } catch {}
        $hwndVal = $_.MainWindowHandle.ToInt64()
        $cacheKey = if ($pPath) { $pPath } else { $_.ProcessName + ':' + $hwndVal }
        if (-not $script:WindowIconCache.ContainsKey($cacheKey)) {
          $iconUrl = [LuminaTaskbar]::GetWindowIconDataUrl($hwndVal)
          if ($script:WindowIconCache.Count -gt 64) { $script:WindowIconCache.Clear() }
          $script:WindowIconCache[$cacheKey] = $iconUrl
        }
        @{
          pid = $_.Id
          hwnd = $hwndVal
          name = $_.ProcessName
          title = $_.MainWindowTitle
          exePath = $pPath
          iconDataUrl = $script:WindowIconCache[$cacheKey]
          active = ($hwndVal -eq $fg)
        }
      })
      $data = @{ windows = $list }
    }
    elseif ($cmd -eq 'resolve_app_paths') {
      $resolved = @{}
      foreach ($item in @($req.apps)) {
        $id = [string]$item.id
        $targets = @([string]$item.target, [string]$item.fallback) | Where-Object { -not [string]::IsNullOrWhiteSpace($_) }
        $found = $null
        foreach ($t in $targets) {
          if ($t -eq 'ms-settings:') {
            $png = Get-ChildItem "$env:SystemRoot\ImmersiveControlPanel\images" -Filter "*targetsize-48*.png" -ErrorAction SilentlyContinue | Select-Object -First 1
            if ($png) { $found = $png.FullName; break }
            $sysSet = "$env:SystemRoot\ImmersiveControlPanel\SystemSettings.exe"
            if (Test-Path $sysSet) { $found = $sysSet; break }
          }
          if ($t -eq 'wt.exe') {
            $wtPkg = (Get-AppxPackage Microsoft.WindowsTerminal -ErrorAction SilentlyContinue | Select-Object -First 1).InstallLocation
            if ($wtPkg) {
              $wtPng = Get-ChildItem (Join-Path $wtPkg "Images") -Filter "*targetsize-48*.png" -ErrorAction SilentlyContinue | Select-Object -First 1
              if ($wtPng) { $found = $wtPng.FullName; break }
              $wtExe = Join-Path $wtPkg "WindowsTerminal.exe"
              if (Test-Path $wtExe) { $found = $wtExe; break }
            }
          }
          if (Test-Path $t) { $found = $t; break }
          $cmdInfo = Get-Command $t -ErrorAction SilentlyContinue | Select-Object -First 1
          if ($cmdInfo -and $cmdInfo.Source -and (Test-Path $cmdInfo.Source)) {
            $found = $cmdInfo.Source
            break
          }
          $regPath = "HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\$t"
          $regVal = (Get-ItemProperty -Path $regPath -ErrorAction SilentlyContinue).'(default)'
          if ($regVal -and (Test-Path $regVal)) { $found = $regVal; break }
        }
        if ($found) { $resolved[$id] = $found }
      }
      $data = @{ paths = $resolved }
    }
    elseif ($cmd -eq 'get_windows_pinned_apps') {
      $pinnedDir = Join-Path $env:APPDATA 'Microsoft\Internet Explorer\Quick Launch\User Pinned\TaskBar'
      $apps = @()
      if (Test-Path $pinnedDir) {
        $shell = New-Object -ComObject WScript.Shell
        $links = Get-ChildItem $pinnedDir -Filter '*.lnk' -ErrorAction SilentlyContinue
        foreach ($lnk in $links) {
          try {
            $sc = $shell.CreateShortcut($lnk.FullName)
            $tPath = [string]$sc.TargetPath
            $iconLoc = ([string]$sc.IconLocation).Split(',')[0].Trim()
            $exeForIcon = if ($iconLoc -and (Test-Path $iconLoc)) { $iconLoc } elseif ($tPath -and (Test-Path $tPath)) { $tPath } else { "$env:SystemRoot\explorer.exe" }
            $apps += @{
              id = $lnk.BaseName.ToLower().Replace(' ', '-')
              name = $lnk.BaseName
              target = if ($tPath) { $tPath } else { $lnk.FullName }
              lnkPath = $lnk.FullName
              iconPath = $exeForIcon
            }
          } catch {}
        }
      }
      $data = @{ apps = $apps }
    }
    elseif ($cmd -eq 'focus_window') {
      $ok = [LuminaTaskbar]::ToggleOrFocusWindow([int64]$req.hwnd)
      $data = @{ ok = $ok }
    }
    elseif ($cmd -eq 'get_startup_tray_apps') {
      $runningSet = @{}
      Get-Process -ErrorAction SilentlyContinue | ForEach-Object { $runningSet[$_.ProcessName.ToLower()] = $true }
      $seen = @{}
      $items = @()
      $addCandidate = {
        param([string]$dispName, [string]$exePath)
        if (-not $exePath -or -not (Test-Path $exePath)) { return }
        if ($exePath -match 'Update\.exe|BraveUpdate|GoogleUpdate|EdgeUpdate') { return }
        $procName = [System.IO.Path]::GetFileNameWithoutExtension($exePath).ToLower()
        if ($seen.ContainsKey($procName)) { return }
        $seen[$procName] = $true
        $isRunning = $runningSet.ContainsKey($procName)
        $script:tmpTrayItems += @{
          name = $dispName
          procName = $procName
          exePath = $exePath
          running = $isRunning
        }
      }
      $script:tmpTrayItems = @()
      $regPaths = @(
        'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run',
        'HKLM:\Software\Microsoft\Windows\CurrentVersion\Run'
      )
      foreach ($rp in $regPaths) {
        $props = (Get-ItemProperty -Path $rp -ErrorAction SilentlyContinue).PSObject.Properties | Where-Object { $_.Name -notmatch '^PS' }
        foreach ($p in $props) {
          $raw = [string]$p.Value
          $exe = $null
          if ($raw -match '^"([^"]+\.exe)"') { $exe = $Matches[1] }
          elseif ($raw -match '^([^\s]+\.exe)') { $exe = $Matches[1] }
          & $addCandidate ([string]$p.Name) $exe
        }
      }
      $startupDirs = @(
        [Environment]::GetFolderPath('Startup'),
        [Environment]::GetFolderPath('CommonStartup')
      ) | Where-Object { $_ -and (Test-Path $_) }
      if ($startupDirs.Count -gt 0) {
        $sh = New-Object -ComObject WScript.Shell
        foreach ($sd in $startupDirs) {
          foreach ($lnk in (Get-ChildItem $sd -Filter '*.lnk' -ErrorAction SilentlyContinue)) {
            try {
              $sc = $sh.CreateShortcut($lnk.FullName)
              & $addCandidate $lnk.BaseName ([string]$sc.TargetPath)
            } catch {}
          }
        }
      }
      $runningItems = @($script:tmpTrayItems | Where-Object { $_.running })
      $final = if ($runningItems.Count -gt 0) { $runningItems } else { $script:tmpTrayItems }
      $data = @{ apps = @($final | Select-Object -First 8) }
    }
    elseif ($cmd -eq 'get_power') {
      $p = [LuminaPower]::GetStatus()
      $ac = ($p[0] -eq 1)
      $flag = $p[1]
      $pct = $p[2]
      $hasBat = (($flag -band 128) -eq 0) -and ($pct -le 100)
      $charging = $ac -or (($flag -band 8) -ne 0)
      $data = @{ hasBattery = $hasBat; percent = if ($hasBat) { $pct } else { $null }; charging = $charging; acOnline = $ac }
    }
    elseif ($cmd -eq 'get_vitals_extra') {
      $gpu = $null
      try {
        $engines = Get-CimInstance -ClassName Win32_PerfFormattedData_GPUPerformanceCounters_GPUEngine -Filter "Name LIKE '%engtype_3D%'" -ErrorAction SilentlyContinue
        if ($engines) {
          $sum = ($engines | Measure-Object -Property UtilizationPercentage -Sum).Sum
          $gpu = [Math]::Min(100, [Math]::Max(0, [Math]::Round($sum)))
        }
      } catch {}

      $temp = $null
      try {
        $tz2 = Get-CimInstance -ClassName Win32_PerfFormattedData_Counters_ThermalZoneInformation -ErrorAction SilentlyContinue | Select-Object -First 1
        if ($tz2 -and $tz2.Temperature) {
          $c2 = if ($tz2.Temperature -gt 200) { [Math]::Round($tz2.Temperature - 273.15) } else { [Math]::Round($tz2.Temperature) }
          if ($c2 -gt 0 -and $c2 -lt 130) { $temp = $c2 }
        }
      } catch {}
      if ($null -eq $temp) {
        try {
          $tz = Get-CimInstance -Namespace root/wmi -ClassName MSAcpi_ThermalZoneTemperature -ErrorAction SilentlyContinue | Select-Object -First 1
          if ($tz -and $tz.CurrentTemperature) {
            $c = [Math]::Round(($tz.CurrentTemperature - 2732) / 10)
            if ($c -gt 0 -and $c -lt 130) { $temp = $c }
          }
        } catch {}
      }
      $rx = $null; $tx = $null
      try {
        $stats = Get-NetAdapterStatistics -ErrorAction SilentlyContinue
        if ($stats) {
          $rx = [int64](($stats | Measure-Object -Property ReceivedBytes -Sum).Sum)
          $tx = [int64](($stats | Measure-Object -Property SentBytes -Sum).Sum)
        }
      } catch {}
      $data = @{ gpuPercent = $gpu; tempCelsius = $temp; netRxBytes = $rx; netTxBytes = $tx }
    }
    else {
      throw "Unknown cmd: $cmd"
    }

    $resp = @{ id = $reqId; ok = $true; data = $data } | ConvertTo-Json -Compress -Depth 6
    [Console]::Out.WriteLine($resp)
  } catch {
    $errResp = @{ id = $reqId; ok = $false; error = $_.Exception.Message } | ConvertTo-Json -Compress
    [Console]::Out.WriteLine($errResp)
  }
}
