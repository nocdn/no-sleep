import { LaunchType, LocalStorage, environment, launchCommand, showToast, Toast } from "@raycast/api";
import { exec } from "node:child_process";
import { unlink } from "node:fs/promises";
import { promisify } from "node:util";
import { log, logError, logFilePath } from "./logger";

const execAsync = promisify(exec);
const sessionFilePath = "/tmp/no-sleep-session";

export default async function Command() {
  await log("Reset No Sleep State command started", {
    raycastVersion: environment.raycastVersion,
    extensionName: environment.extensionName,
    supportPath: environment.supportPath,
    isDevelopment: environment.isDevelopment,
    nodeVersion: process.version,
    cwd: process.cwd(),
    logFilePath,
  });

  try {
    await unlink(sessionFilePath);
    await log("Removed session file", { sessionFilePath });
  } catch (error) {
    await logError("Failed to remove session file, continuing", error, { sessionFilePath });
  }

  await LocalStorage.removeItem("no-sleep-end-time");
  await log("Removed no-sleep end time from LocalStorage");

  const script = `do shell script "/usr/bin/pmset -a disablesleep 0" with administrator privileges with prompt "No Sleep needs administrator access to reset no-sleep state."`;
  await log("Running privileged osascript to reset no-sleep state", { script });
  try {
    const { stdout, stderr } = await execAsync(`/usr/bin/osascript -e '${script}'`);
    await log("Completed privileged osascript to reset no-sleep state", { stdout, stderr });
  } catch (error) {
    await logError("Privileged osascript to reset no-sleep state failed", error, { script });
    throw error;
  }

  try {
    const { stdout, stderr } = await execAsync("/usr/bin/pmset -g");
    await log("pmset after resetting no-sleep state", { stdout, stderr });
  } catch (error) {
    await logError("Failed to read pmset after resetting no-sleep state", error);
  }

  try {
    await launchCommand({ name: "toggle-no-sleeping", type: LaunchType.Background });
    await log("Launched No Sleep background refresh after resetting no-sleep state");
  } catch (error) {
    await logError("Failed to launch No Sleep background refresh after resetting no-sleep state", error);
  }

  await showToast({ style: Toast.Style.Success, title: "No Sleep state reset" });
  await log("Displayed success toast", { title: "No Sleep state reset" });
}
