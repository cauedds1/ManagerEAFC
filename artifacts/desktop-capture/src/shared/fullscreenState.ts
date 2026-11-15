/**
 * Asking Windows whether a game holds the screen exclusively.
 *
 * ── Why this exists ──
 *
 * The program cannot tell, by itself, why an overlay is not showing. "Is the
 * window visible?" answers yes whether the game is covering it or not. The
 * operating system knows something more:
 * `SHQueryUserNotificationState` is what Windows itself uses to decide whether
 * to show a notification, and it distinguishes a Direct3D exclusive-fullscreen
 * application from every other kind.
 *
 * It is used to WRITE DOWN what Windows says, not to decide anything. A
 * conclusion drawn from it was tried and thrown away: on the machine this was
 * written for, the overlay was photographed working over a game the user calls
 * fullscreen, so "exclusive fullscreen means no overlay" is not something this
 * program may assume. The number goes in the log, where it can be compared
 * against what the user actually sees.
 *
 * ── Why PowerShell ──
 *
 * It is a shell32 call with no Electron equivalent, and a native addon would be
 * a compiled binary on a machine with no compiler. The same reasoning, and the
 * same mechanism, as removing a window's border.
 */

/** The marker every line of an answer carries, so it can be picked out of noise. */
const MARKER = "FCHUB:";

export const FULLSCREEN_SCRIPT = String.raw`
$ErrorActionPreference = 'Stop'
try {
  Add-Type -TypeDefinition @'
using System.Runtime.InteropServices;
public class FcHubShell {
  [DllImport("shell32.dll")]
  public static extern int SHQueryUserNotificationState(out int state);
}
'@
  $s = 0
  $hr = [FcHubShell]::SHQueryUserNotificationState([ref]$s)
  if ($hr -ne 0) { Write-Output ('${MARKER}failed hresult ' + $hr) } else { Write-Output ('${MARKER}state ' + $s) }
} catch {
  Write-Output ('${MARKER}failed ' + $_.Exception.Message)
}
exit 0
`;

/**
 * What the number means.
 *
 * Windows' QUERY_USER_NOTIFICATION_STATE:
 *   1 not present   2 busy (a fullscreen window)   3 running D3D fullscreen
 *   4 presentation  5 accepts notifications        6 quiet time   7 app
 *
 * Only 3 is an exclusive-fullscreen game. 2 is any fullscreen window —
 * including a borderless one, where the overlay works — so it must NOT be
 * reported as a problem.
 */
export type ScreenMode =
  /** A Direct3D exclusive-fullscreen game: nothing can be drawn over it. */
  | "exclusive"
  /** A fullscreen window, borderless or not. The overlay should work. */
  | "fullscreen"
  /** Ordinary desktop use, or a windowed game. */
  | "windowed"
  | "unknown";

export interface FullscreenReading {
  mode: ScreenMode;
  /** The raw number, kept for the log: a user's report needs it verbatim. */
  state: number | null;
}

export function interpretState(state: number): ScreenMode {
  if (state === 3) return "exclusive";
  if (state === 2 || state === 4) return "fullscreen";
  if (state >= 1 && state <= 7) return "windowed";
  return "unknown";
}

/**
 * Reads the answer out of whatever the shell printed.
 *
 * No marker line is `unknown`, never a guess in either direction: telling the
 * user their game is in exclusive fullscreen when it is not would send them
 * to change a setting that is fine.
 */
export function parseFullscreen(stdout: string): FullscreenReading {
  const line = stdout.split(/\r?\n/).map((l) => l.trim()).find((l) => l.startsWith(MARKER));
  if (!line) return { mode: "unknown", state: null };
  const m = /^FCHUB:state\s+(-?\d+)$/.exec(line);
  if (!m) return { mode: "unknown", state: null };
  const state = Number(m[1]);
  return { mode: interpretState(state), state };
}
