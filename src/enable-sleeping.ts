import { LocalStorage, showToast, Toast, updateCommandMetadata } from "@raycast/api";
import { exec } from "node:child_process";
import { unlink } from "node:fs/promises";
import { promisify } from "node:util";

const execAsync = promisify(exec);

export default async function Command() {
  await unlink("/tmp/no-sleep-session").catch(() => {});
  await LocalStorage.removeItem("no-sleep-end-time");

  const script = `do shell script "/usr/bin/pmset -a disablesleep 0" with administrator privileges with prompt "No Sleep needs administrator access to re-enable lid sleeping."`;
  await execAsync(`/usr/bin/osascript -e '${script}'`);

  await updateCommandMetadata({ subtitle: "Off" }, { commandName: "toggle-no-sleeping" });

  await showToast({ style: Toast.Style.Success, title: "Mac will sleep" });
}
