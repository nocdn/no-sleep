import { LaunchProps, LaunchType, LocalStorage, environment, showHUD, updateCommandMetadata } from "@raycast/api";
import { exec, spawn } from "node:child_process";
import { writeFile } from "node:fs/promises";
import { promisify } from "node:util";

const execAsync = promisify(exec);

async function isSleepDisabled(): Promise<boolean> {
  const { stdout } = await execAsync("/usr/bin/pmset -g");
  const match = stdout.match(/SleepDisabled\s+(\d)/);
  return match ? match[1] === "1" : false;
}

function formatEndTime(date: Date): string {
  const now = new Date();
  const isSameDay =
    date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth() && date.getDate() === now.getDate();

  const time = date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  if (isSameDay) {
    return time;
  }
  const dateStr = date.toLocaleDateString([], { month: "short", day: "numeric" });
  return `${dateStr}, ${time}`;
}

export default async function Command(props: LaunchProps<{ arguments: Arguments.ToggleNoSleeping }>) {
  if (environment.launchType === LaunchType.Background) {
    const disabled = await isSleepDisabled();
    if (!disabled) {
      await LocalStorage.removeItem("no-sleep-end-time");
      await updateCommandMetadata({ subtitle: "Off" });
      return;
    }

    const endTimeStr = await LocalStorage.getItem<string>("no-sleep-end-time");
    if (endTimeStr) {
      const endTime = new Date(endTimeStr);
      if (endTime > new Date()) {
        await updateCommandMetadata({ subtitle: `On, until ${formatEndTime(endTime)}` });
        return;
      }
    }
    await updateCommandMetadata({ subtitle: "On" });
    return;
  }

  const { duration, unit } = props.arguments;

  const num = parseInt(duration, 10);
  if (isNaN(num) || num <= 0) {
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
      await showHUD("Invalid unit");
      return;
  }

  const totalSeconds = num * multiplier;
  const endTime = new Date(Date.now() + totalSeconds * 1000);
  const sessionId = String(Date.now());

  await writeFile("/tmp/no-sleep-session", sessionId).catch(() => {});

  const shellCmd = `/usr/bin/pmset -a disablesleep 1 && /bin/sleep ${totalSeconds} && [ "$(cat /tmp/no-sleep-session 2>/dev/null)" = "${sessionId}" ] && /usr/bin/pmset -a disablesleep 0`;
  const script = `do shell script "${shellCmd}" with administrator privileges with prompt "No Sleep needs administrator access to prevent sleep for ${num} ${unit}."`;

  spawn("/usr/bin/osascript", ["-e", script], {
    detached: true,
    stdio: "ignore",
  }).unref();

  await LocalStorage.setItem("no-sleep-end-time", endTime.toISOString());
  await showHUD(`No sleep until ${formatEndTime(endTime)}`);
}
