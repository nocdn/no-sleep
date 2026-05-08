# No Sleep

A one-command Raycast extension to toggle whether your Mac sleeps when the
lid is closed — perfect for letting training runs, builds, or AI agents keep
running while you carry the laptop around.

## How it works

The command flips the kernel-level `SleepDisabled` flag using
`sudo pmset -a disablesleep 0|1`, which is the only reliable way to keep a
MacBook awake with the lid shut on modern macOS (including macOS 26 Tahoe).
Because `pmset` requires root, the command shells out via AppleScript so
macOS shows its standard administrator-password prompt the first time.

The command's subtitle in Raycast's root search reflects the current state:

- **On** — Mac will stay awake when the lid is closed
- **Off** — Mac will sleep when the lid is closed (default)

The subtitle is also refreshed in the background every 5 minutes so it stays
accurate even if you change the setting from the Terminal.

## Caveats

A laptop running with the lid closed has no way to dissipate heat, so don't
put the Mac in a bag while No Sleep is **On**. Toggle it back off (or close
all apps that might keep the CPU busy) before stowing the machine.
