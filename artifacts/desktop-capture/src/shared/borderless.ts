/**
 * Turning the game's window into a borderless one, from outside the game.
 *
 * ── Why this exists ──
 *
 * Nothing can be drawn over a game that holds the display exclusively. That is
 * not a limitation of this app: in exclusive fullscreen the game owns the
 * swapchain and the window manager is bypassed, so an always-on-top window has
 * nobody left to put it on top. The overlay, every toast, and the panel all
 * depend on the window manager still being in charge.
 *
 * PES 2021 offers only *Fullscreen* and *Window*. There is no borderless
 * option to pick, so leaving fullscreen leaves a window with a title bar
 * sitting in the middle of the screen.
 *
 * But "borderless fullscreen" is not a mode a game has to provide. It is just
 * an ordinary window with its frame styles removed, sized to the monitor. The
 * window belongs to the game, and the game need not know or agree: window
 * styles are the window manager's business, and any process may change them.
 * That is exactly what the well-known borderless-window utilities do.
 *
 * So the game is put in *Window* mode — which keeps the window manager in
 * charge, so the overlay works — and then its frame is taken off and it is
 * stretched to the monitor, which makes it look like fullscreen.
 *
 * ── Why PowerShell ──
 *
 * This needs `SetWindowLong` and `SetWindowPos`, which are Win32 calls with no
 * Electron equivalent — Electron only governs its own windows. The
 * alternatives were a native addon (a compiled binary to rebuild for every
 * Electron version, on a machine that has no compiler) or PowerShell, which
 * every Windows install already has and which can declare the two calls
 * inline. The second costs a second of startup once and nothing to maintain.
 *
 * ── Why the title is not in the script ──
 *
 * The window title comes from the list of open windows, which means it comes
 * from whatever else is running on the machine — including a browser, whose
 * title is set by whatever page is open. Pasted into a script, a crafted title
 * would be code. So the script is a constant and the title arrives in an
 * environment variable, where no quoting exists to get wrong.
 */

/** The variable the script reads the wanted title from. Never interpolated. */
export const WINDOW_TITLE_ENV = "FCHUB_WINDOW_TITLE";

/**
 * Every line of output is prefixed, so the one line that is an answer can be
 * picked out of anything else the shell decided to print.
 */
const MARKER = "FCHUB:";

export type BorderlessFailure =
  /** No window was chosen in the settings, so there is nothing to act on. */
  | "no-window"
  /** Nothing open right now matches the chosen title — the game may be closed. */
  | "not-found"
  /** Not Windows. Only ever hit in development. */
  | "not-windows"
  /** The shell ran and its answer could not be read, or it refused. */
  | "failed";

export type BorderlessResult =
  | { ok: true; width: number; height: number; title: string }
  | { ok: false; reason: BorderlessFailure; detail?: string };

/**
 * Strips the frame from the chosen window and sizes it to its monitor.
 *
 * `GetWindowLongW`/`SetWindowLongW` rather than the `...Ptr` variants: those do
 * not exist on 32-bit Windows, and the pointer-sized form is only needed for
 * the pointer-sized indices. A window's style has always been 32 bits.
 *
 * The window keeps its place in the z-order (`SWP_NOZORDER`) instead of being
 * raised to the top. A game pinned above everything would sit over this app's
 * own overlay, which is the thing all of this exists to make visible.
 */
export const BORDERLESS_SCRIPT = String.raw`
$ErrorActionPreference = 'Stop'
$want = [Environment]::GetEnvironmentVariable('${WINDOW_TITLE_ENV}')
if ([string]::IsNullOrWhiteSpace($want)) { Write-Output '${MARKER}no-window'; exit 0 }

try {
  Add-Type -TypeDefinition @'
using System;
using System.Text;
using System.Runtime.InteropServices;

[StructLayout(LayoutKind.Sequential)]
public struct FcHubRect { public int Left, Top, Right, Bottom; }

[StructLayout(LayoutKind.Sequential)]
public struct FcHubMonitorInfo {
  public int Size;
  public FcHubRect Monitor;
  public FcHubRect Work;
  public uint Flags;
}

public class FcHubWindow {
  public delegate bool EnumProc(IntPtr hWnd, IntPtr lParam);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr p);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)]
  public static extern int GetWindowTextW(IntPtr h, StringBuilder buf, int max);
  [DllImport("user32.dll")] public static extern int GetWindowLongW(IntPtr h, int index);
  [DllImport("user32.dll")] public static extern int SetWindowLongW(IntPtr h, int index, int value);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(
    IntPtr h, IntPtr after, int x, int y, int cx, int cy, uint flags);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int cmd);
  [DllImport("user32.dll")] public static extern IntPtr MonitorFromWindow(IntPtr h, uint flags);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)]
  public static extern bool GetMonitorInfoW(IntPtr mon, ref FcHubMonitorInfo info);

  public static System.Collections.Generic.List<IntPtr> Visible() {
    var found = new System.Collections.Generic.List<IntPtr>();
    EnumWindows((h, p) => { if (IsWindowVisible(h)) found.Add(h); return true; }, IntPtr.Zero);
    return found;
  }

  public static string TitleOf(IntPtr h) {
    var buf = new StringBuilder(512);
    int n = GetWindowTextW(h, buf, buf.Capacity);
    return n > 0 ? buf.ToString() : "";
  }
}
'@
} catch {
  Write-Output ('${MARKER}failed powershell:' + $_.Exception.Message)
  exit 0
}

# Exact title first, then a window whose title merely contains the stored one:
# a patch appends its version, so the stored title is often a prefix.
$target = [IntPtr]::Zero
$found = ''
foreach ($h in [FcHubWindow]::Visible()) {
  $t = [FcHubWindow]::TitleOf($h)
  if ($t -eq $want) { $target = $h; $found = $t; break }
}
if ($target -eq [IntPtr]::Zero) {
  foreach ($h in [FcHubWindow]::Visible()) {
    $t = [FcHubWindow]::TitleOf($h)
    if ($t -and $t.ToLower().Contains($want.ToLower())) { $target = $h; $found = $t; break }
  }
}
if ($target -eq [IntPtr]::Zero) { Write-Output '${MARKER}not-found'; exit 0 }

try {
  # Restored first: a minimised window reports its restored size but cannot be
  # positioned, so the frame would come off a window nobody can see.
  [void][FcHubWindow]::ShowWindow($target, 9)

  $GWL_STYLE = -16; $GWL_EXSTYLE = -20
  # WS_CAPTION | WS_THICKFRAME | WS_MINIMIZEBOX | WS_MAXIMIZEBOX | WS_SYSMENU
  $FRAME = 0x00CF0000
  # WS_EX_DLGMODALFRAME | WS_EX_WINDOWEDGE | WS_EX_CLIENTEDGE | WS_EX_STATICEDGE
  $EDGES = 0x00020301

  $style = [FcHubWindow]::GetWindowLongW($target, $GWL_STYLE)
  $ex    = [FcHubWindow]::GetWindowLongW($target, $GWL_EXSTYLE)
  [void][FcHubWindow]::SetWindowLongW($target, $GWL_STYLE, ($style -band (-bnot $FRAME)))
  [void][FcHubWindow]::SetWindowLongW($target, $GWL_EXSTYLE, ($ex -band (-bnot $EDGES)))

  $info = New-Object FcHubMonitorInfo
  $info.Size = [Runtime.InteropServices.Marshal]::SizeOf([FcHubMonitorInfo])
  # MONITOR_DEFAULTTONEAREST: the monitor the game is actually on, not the
  # primary one, so a second screen does not send the game to the first.
  $mon = [FcHubWindow]::MonitorFromWindow($target, 2)
  # An if/else rather than an early exit: 'exit' inside a try is flow control
  # the engine handles, not an error, and relying on that in a script no test
  # here can run is a bet with nothing to gain.
  if (-not [FcHubWindow]::GetMonitorInfoW($mon, [ref]$info)) {
    Write-Output '${MARKER}failed monitor'
  } else {
    $left = $info.Monitor.Left
    $top  = $info.Monitor.Top
    # Not $w/$h: $h is the loop's window handle just above, and a height that
    # silently holds a handle is the kind of thing that reads as correct.
    $fullW = $info.Monitor.Right - $info.Monitor.Left
    $fullH = $info.Monitor.Bottom - $info.Monitor.Top
    # SWP_NOZORDER | SWP_NOACTIVATE | SWP_FRAMECHANGED — the last is what makes
    # the style change take effect; without it the frame stays drawn.
    [void][FcHubWindow]::SetWindowPos($target, [IntPtr]::Zero, $left, $top, $fullW, $fullH, 0x0034)

    # The answer is one line, so a title holding a line break would split it
    # and the part after would read as junk output.
    $clean = ($found -replace '[\r\n\t]', ' ')
    Write-Output ('${MARKER}ok ' + $fullW + 'x' + $fullH + ' ' + $clean)
  }
} catch {
  Write-Output ('${MARKER}failed ' + $_.Exception.Message)
}
exit 0
`;

/**
 * Reads the one line that is an answer out of whatever the shell printed.
 *
 * Anything without a marker line is a failure rather than a success: a shell
 * that printed nothing recognisable did not do the work, and reporting
 * "done" there would leave the user looking for an overlay that still cannot
 * appear.
 */
export function parseBorderlessResult(stdout: string): BorderlessResult {
  const line = stdout
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find((l) => l.startsWith(MARKER));

  if (!line) return { ok: false, reason: "failed", detail: firstWords(stdout) };

  const body = line.slice(MARKER.length).trim();

  if (body === "no-window") return { ok: false, reason: "no-window" };
  if (body === "not-found") return { ok: false, reason: "not-found" };

  if (body.startsWith("ok")) {
    const m = /^ok\s+(\d+)x(\d+)(?:\s+(.*))?$/.exec(body);
    if (!m) return { ok: false, reason: "failed", detail: body };
    return {
      ok: true,
      width: Number(m[1]),
      height: Number(m[2]),
      title: (m[3] ?? "").trim(),
    };
  }

  if (body.startsWith("failed")) {
    const detail = body.slice("failed".length).trim();
    return { ok: false, reason: "failed", detail: detail || undefined };
  }

  return { ok: false, reason: "failed", detail: body };
}

/** Enough of an unexpected output to be recognisable in a log, and no more. */
function firstWords(text: string): string | undefined {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return undefined;
  return clean.length > 160 ? `${clean.slice(0, 160)}…` : clean;
}
