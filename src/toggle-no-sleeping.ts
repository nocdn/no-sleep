import { LaunchType, environment, showHUD, updateCommandMetadata } from "@raycast/api";
import { exec } from "node:child_process";
import { promisify } from "node:util";

const execAsync = promisify(exec);

/**
 * Reads the current value of `SleepDisabled` from `pmset`.
 *
 * `SleepDisabled` is the kernel-level flag that controls whether macOS will
 * sleep when the lid is closed. It only appears in `pmset -g` output once it
 * has been explicitly set, so absence of the line means it is `0`.
 */
async function isSleepDisabled(): Promise<boolean> {
  const { stdout } = await execAsync("/usr/bin/pmset -g");
  const match = stdout.match(/SleepDisabled\s+(\d)/);
  return match ? match[1] === "1" : false;
}

/**
 * Toggles the `disablesleep` setting via `pmset`. This is the only reliable
 * way to keep a MacBook awake with the lid closed (works on macOS Tahoe).
 *
 * `pmset` requires root, so we shell out via AppleScript so macOS shows its
 * native authorization prompt instead of failing on a missing password.
 */
async function setSleepDisabled(disabled: boolean): Promise<void> {
  const value = disabled ? 1 : 0;
  const script = `do shell script "/usr/bin/pmset -a disablesleep ${value}" with administrator privileges with prompt "No Sleep needs administrator access to change the lid-close sleep behavior."`;
  await execAsync(`/usr/bin/osascript -e '${script}'`);
}

function subtitleFor(disabled: boolean): string {
  return disabled ? "On" : "Off";
}

export default async function Command() {
  // When the command runs in the background (interval refresh) we only sync
  // the subtitle so it reflects the real state, even if the user changed it
  // outside of Raycast.
  if (environment.launchType === LaunchType.Background) {
    const current = await isSleepDisabled();
    await updateCommandMetadata({ subtitle: subtitleFor(current) });
    return;
  }

  try {
    const current = await isSleepDisabled();
    const next = !current;
    await setSleepDisabled(next);
    await updateCommandMetadata({ subtitle: subtitleFor(next) });
    await showHUD(next ? "Mac will NOT sleep" : "Mac will sleep");
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    // -128 is the AppleScript "user cancelled" code.
    if (/User canceled|-128/.test(message)) {
      await showHUD("Cancelled");
      return;
    }
    await showHUD(`❌ Failed to toggle: ${message.split("\n")[0].slice(0, 120)}`);
  }
}
