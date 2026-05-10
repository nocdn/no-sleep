import { environment } from "@raycast/api";
import { appendFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { inspect } from "node:util";

export const logFilePath = join(environment.supportPath, "no-sleep.log");

function serialize(value: unknown): string {
  if (value instanceof Error) {
    return inspect({ name: value.name, message: value.message, stack: value.stack }, { depth: null });
  }

  return inspect(value, { depth: null, maxArrayLength: null, breakLength: 160 });
}

export async function log(message: string, details?: unknown): Promise<void> {
  const metadata = [
    new Date().toISOString(),
    `pid=${process.pid}`,
    `command=${environment.commandName}`,
    `launch=${environment.launchType}`,
  ].join(" ");
  const line = `${metadata} ${message}${details === undefined ? "" : ` ${serialize(details)}`}\n`;

  console.log(line.trimEnd());

  try {
    await mkdir(environment.supportPath, { recursive: true });
    await appendFile(logFilePath, line);
  } catch (error) {
    console.error("Failed to write No Sleep log", error);
  }
}

export async function logError(message: string, error: unknown, details?: unknown): Promise<void> {
  await log(message, { error: serialize(error), details });
}
