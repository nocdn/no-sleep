import { LaunchProps, LaunchType, LocalStorage, environment, showHUD, updateCommandMetadata } from "@raycast/api";
import { exec, execFile } from "node:child_process";
import { writeFile } from "node:fs/promises";
import { promisify } from "node:util";
import { log, logError, logFilePath } from "./logger";

const execAsync = promisify(exec);
const execFileAsync = promisify(execFile);
const sessionFilePath = "/tmp/no-sleep-session";

function quoteForAppleScript(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

function quoteForShell(value: string): string {
  return `'${value.replace(/'/g, `'"'"'`)}'`;
}

async function getPmsetState(context: string): Promise<{ disabled: boolean; stdout: string; stderr: string }> {
  await log("Running pmset state check", { context, command: "/usr/bin/pmset -g" });
  const { stdout, stderr } = await execAsync("/usr/bin/pmset -g");
  const match = stdout.match(/SleepDisabled\s+(\d)/);
  const disabled = match ? match[1] === "1" : false;
  await log("Completed pmset state check", { context, disabled, matchedValue: match?.[1] ?? null, stdout, stderr });
  return { disabled, stdout, stderr };
}

function formatEndTime(date: Date): string {
  const now = new Date();
  const isSameDay =
    date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth() && date.getDate() === now.getDate();

  const time = date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false });
  if (isSameDay) {
    return time;
  }
  const dateStr = date.toLocaleDateString([], { month: "short", day: "numeric" });
  return `${dateStr}, ${time}`;
}

function formatRemainingTime(endTime: Date): string {
  const remainingMinutes = Math.max(1, Math.ceil((endTime.getTime() - Date.now()) / 60000));
  const hours = Math.floor(remainingMinutes / 60);
  const minutes = remainingMinutes % 60;

  if (hours > 0 && minutes > 0) {
    return `${hours}h ${minutes}m left`;
  }
  if (hours > 0) {
    return `${hours}h left`;
  }
  return `${minutes}m left`;
}

function formatActiveSubtitle(endTime: Date): string {
  return `On, ${formatRemainingTime(endTime)}, until ${formatEndTime(endTime)}`;
}

export default async function Command(props: LaunchProps<{ arguments: Arguments.ToggleNoSleeping }>) {
  await log("No Sleep command started", {
    arguments: props.arguments,
    raycastVersion: environment.raycastVersion,
    extensionName: environment.extensionName,
    supportPath: environment.supportPath,
    assetsPath: environment.assetsPath,
    isDevelopment: environment.isDevelopment,
    nodeVersion: process.version,
    cwd: process.cwd(),
    logFilePath,
  });

  if (environment.launchType === LaunchType.Background) {
    await log("Handling background refresh");
    const { disabled } = await getPmsetState("background-refresh");
    if (!disabled) {
      await log("SleepDisabled is not active during background refresh; clearing stored end time");
      await LocalStorage.removeItem("no-sleep-end-time");
      await updateCommandMetadata({ subtitle: "Disabled" });
      await log("Updated No Sleep subtitle", { subtitle: "Disabled" });
      return;
    }

    const endTimeStr = await LocalStorage.getItem<string>("no-sleep-end-time");
    await log("Read stored no-sleep end time during background refresh", { endTimeStr });
    if (endTimeStr) {
      const endTime = new Date(endTimeStr);
      const now = new Date();
      await log("Parsed stored no-sleep end time", { endTime: endTime.toISOString(), now: now.toISOString() });
      if (endTime <= now) {
        await log("Stored no-sleep end time is expired during background refresh; clearing stored end time");
        await LocalStorage.removeItem("no-sleep-end-time");
        await updateCommandMetadata({ subtitle: "Disabled" });
        await log("Updated No Sleep subtitle", { subtitle: "Disabled", expired: true });
        return;
      }

      const subtitle = formatActiveSubtitle(endTime);
      await updateCommandMetadata({ subtitle });
      await log("Updated No Sleep subtitle", { subtitle, expired: false });
      return;
    }
    await log(
      "SleepDisabled is active but there is no stored end time; using Disabled subtitle to avoid an unsupported On-only state",
    );
    await updateCommandMetadata({ subtitle: "Disabled" });
    await log("Updated No Sleep subtitle", { subtitle: "Disabled" });
    return;
  }

  const { duration, unit } = props.arguments;
  await log("Handling user launch", { duration, unit });

  const num = parseInt(duration, 10);
  if (isNaN(num) || num <= 0) {
    await log("Rejected invalid duration", { duration, parsedDuration: num });
    await showHUD("Duration must be a positive number");
    return;
  }

  let multiplier: number;
  switch (unit) {
    case "seconds":
      multiplier = 1;
      break;
    case "minutes":
      multiplier = 60;
      break;
    case "hours":
      multiplier = 3600;
      break;
    default:
      await log("Rejected invalid duration unit", { unit });
      await showHUD("Invalid unit");
      return;
  }

  const totalSeconds = num * multiplier;
  const endTime = new Date(Date.now() + totalSeconds * 1000);
  const sessionId = String(Date.now());
  await log("Computed no-sleep session", {
    num,
    unit,
    multiplier,
    totalSeconds,
    endTime: endTime.toISOString(),
    sessionId,
  });

  try {
    await writeFile(sessionFilePath, sessionId);
    await log("Wrote session file", { sessionFilePath, sessionId });
  } catch (error) {
    await logError("Failed to write session file", error, { sessionFilePath, sessionId });
  }

  const shellCmd = [
    `LOG_FILE=${quoteForShell(logFilePath)}`,
    `SESSION_FILE=${quoteForShell(sessionFilePath)}`,
    `SESSION_ID=${quoteForShell(sessionId)}`,
    `TOTAL_SECONDS=${totalSeconds}`,
    `printf '%s [admin-shell] starting no-sleep session session=%s totalSeconds=%s user=%s\\n' "$(/bin/date -u '+%Y-%m-%dT%H:%M:%SZ')" "$SESSION_ID" "$TOTAL_SECONDS" "$(/usr/bin/whoami)" >> "$LOG_FILE"`,
    `printf '%s [admin-shell] pmset before enable follows\\n' "$(/bin/date -u '+%Y-%m-%dT%H:%M:%SZ')" >> "$LOG_FILE"`,
    `/usr/bin/pmset -g >> "$LOG_FILE" 2>&1`,
    `/usr/bin/pmset -a disablesleep 1 >> "$LOG_FILE" 2>&1`,
    `PMSET_SET_STATUS=$?`,
    `printf '%s [admin-shell] pmset -a disablesleep 1 exited status=%s\\n' "$(/bin/date -u '+%Y-%m-%dT%H:%M:%SZ')" "$PMSET_SET_STATUS" >> "$LOG_FILE"`,
    `printf '%s [admin-shell] pmset after enable follows\\n' "$(/bin/date -u '+%Y-%m-%dT%H:%M:%SZ')" >> "$LOG_FILE"`,
    `/usr/bin/pmset -g >> "$LOG_FILE" 2>&1`,
    `if [ "$PMSET_SET_STATUS" -ne 0 ]; then exit "$PMSET_SET_STATUS"; fi`,
    `( /bin/sleep "$TOTAL_SECONDS" ; CURRENT_SESSION="$(/bin/cat "$SESSION_FILE" 2>/dev/null)" ; printf '%s [admin-shell] wake timer finished expectedSession=%s currentSession=%s\\n' "$(/bin/date -u '+%Y-%m-%dT%H:%M:%SZ')" "$SESSION_ID" "$CURRENT_SESSION" ; if [ "$CURRENT_SESSION" = "$SESSION_ID" ]; then /usr/bin/pmset -a disablesleep 0 ; PMSET_CLEAR_STATUS=$? ; printf '%s [admin-shell] pmset -a disablesleep 0 exited status=%s\\n' "$(/bin/date -u '+%Y-%m-%dT%H:%M:%SZ')" "$PMSET_CLEAR_STATUS" ; /usr/bin/pmset -g ; exit "$PMSET_CLEAR_STATUS" ; else printf '%s [admin-shell] not clearing disablesleep because session changed\\n' "$(/bin/date -u '+%Y-%m-%dT%H:%M:%SZ')" ; fi ) >> "$LOG_FILE" 2>&1 & TIMER_PID=$!; printf '%s [admin-shell] started root timer pid=%s\\n' "$(/bin/date -u '+%Y-%m-%dT%H:%M:%SZ')" "$TIMER_PID" >> "$LOG_FILE"`,
  ].join(" ; ");
  const prompt = `No Sleep needs administrator access to prevent sleep for ${num} ${unit}.`;
  const script = `do shell script "${quoteForAppleScript(shellCmd)}" with administrator privileges with prompt "${quoteForAppleScript(prompt)}"`;
  await log("Prepared privileged osascript", { prompt, shellCmd, scriptLength: script.length });

  try {
    const { stdout, stderr } = await execFileAsync("/usr/bin/osascript", ["-e", script]);
    await log("Privileged osascript completed", { stdout, stderr });
  } catch (error) {
    await logError("Privileged osascript failed", error, { script });
    await showHUD("No Sleep failed to enable. Check no-sleep.log");
    return;
  }

  await LocalStorage.setItem("no-sleep-end-time", endTime.toISOString());
  await log("Stored no-sleep end time", { endTime: endTime.toISOString() });

  const { disabled } = await getPmsetState("after-privileged-enable").catch(async (error) => {
    await logError("pmset check after privileged enable failed", error);
    return { disabled: false, stdout: "", stderr: "" };
  });

  if (!disabled) {
    await log("No Sleep did not become active after privileged command completed");
    await showHUD("No Sleep did not enable. Check no-sleep.log");
    return;
  }

  const subtitle = formatActiveSubtitle(endTime);
  await updateCommandMetadata({ subtitle });
  await log("Updated No Sleep subtitle after user launch", { subtitle });

  await showHUD(`No sleep until ${formatEndTime(endTime)}`);
  await log("Displayed HUD", { message: `No sleep until ${formatEndTime(endTime)}` });
}
