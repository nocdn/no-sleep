import { LaunchType, LocalStorage, environment, launchCommand, showToast, Toast } from "@raycast/api";
import { exec } from "node:child_process";
import { unlink } from "node:fs/promises";
import { promisify } from "node:util";
import { log, logError, logFilePath } from "./logger";

const execAsync = promisify(exec);
const sessionFilePath = "/tmp/no-sleep-session";

export default async function Command() {
  await log("Enable Sleeping command started", {
    raycastVersion: environment.raycastVersion,
    extensionName: environment.extensionName,
    supportPath: environment.supportPath,
    isDevelopment: environment.isDevelopment,
    nodeVersion: process.version,
    cwd: process.cwd(),
    logFilePath,
  });

  try {
    const { stdout, stderr } = await execAsync("/usr/bin/pmset -g");
    await log("pmset before enabling sleeping", { stdout, stderr });
  } catch (error) {
    await logError("Failed to read pmset before enabling sleeping", error);
  }

  try {
    await unlink(sessionFilePath);
    await log("Removed session file", { sessionFilePath });
  } catch (error) {
    await logError("Failed to remove session file, continuing", error, { sessionFilePath });
  }

  await LocalStorage.removeItem("no-sleep-end-time");
  await log("Removed no-sleep end time from LocalStorage");

  const script = `do shell script "/usr/bin/pmset -a disablesleep 0" with administrator privileges with prompt "No Sleep needs administrator access to re-enable lid sleeping."`;
  await log("Running privileged osascript to enable sleeping", { script });
  try {
    const { stdout, stderr } = await execAsync(`/usr/bin/osascript -e '${script}'`);
    await log("Completed privileged osascript to enable sleeping", { stdout, stderr });
  } catch (error) {
    await logError("Privileged osascript to enable sleeping failed", error, { script });
    throw error;
  }

  try {
    const { stdout, stderr } = await execAsync("/usr/bin/pmset -g");
    await log("pmset after enabling sleeping", { stdout, stderr });
  } catch (error) {
    await logError("Failed to read pmset after enabling sleeping", error);
  }

  try {
    await launchCommand({ name: "toggle-no-sleeping", type: LaunchType.Background });
    await log("Launched No Sleep background refresh after enabling sleeping");
  } catch (error) {
    await logError("Failed to launch No Sleep background refresh after enabling sleeping", error);
  }

  await showToast({ style: Toast.Style.Success, title: "Mac will sleep" });
  await log("Displayed success toast", { title: "Mac will sleep" });
}
