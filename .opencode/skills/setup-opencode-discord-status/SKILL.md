---
name: Set up opencode-discord-status
description: Use when installing, configuring, or troubleshooting opencode-discord-status (Discord Rich Presence for OpenCode), including running it only while OpenCode is open.
---

# Set up opencode-discord-status

Show OpenCode sessions on Discord: project, model, tokens, and cost. It reads
OpenCode's local SQLite database. The installable plugin package includes the
autostart supervisor, a Settings page, and downloads the pinned daemon binary
once when missing (SHA-256 verified). The daemon makes no network connections.

## Before you start

- OpenCode V2 and the Discord desktop app on the same machine, signed in.
- No Discord Application ID is needed: the binary ships with a shared one.
  `--client-id` only changes the application name Discord shows.
- Go 1.26+ only if building from source (not needed for the plugin install).

## Install as an OpenCode plugin

From OpenPlugins Marketplace, install `openplugins-io/opencode-marketplace`,
open **Settings → Marketplace**, choose **Discord Presence**, and click
**Install**. Or install the single package directly:

```sh
opencode plugin add github:openplugins-io/opencode-discord-status
```

Approve OpenCode's plugin trust prompt. The package includes the daemon
autostart supervisor and the **Settings → Discord Presence** page; when the
daemon binary is missing, plugin setup downloads the pinned release binary for
the current platform and verifies its SHA-256 checksum. No Go build or manual
`plugins` entries are needed.

## Build and run

Use these steps when developing from a local clone.

1. Clone and build:

   ```sh
   git clone https://github.com/openplugins-io/opencode-discord-status.git
   cd opencode-discord-status
   go build -trimpath -o bin/opencode-discord-status .
   ```

2. Run it on the machine with Discord:

   ```sh
   ./bin/opencode-discord-status
   ```

3. Verify:

   ```sh
   ./bin/opencode-discord-status -once
   ./bin/opencode-discord-status --doctor
   ```

   `-once` prints the card without Discord. `--doctor` sets a test card for
   eight seconds.

4. In Discord, enable **User Settings → Activity Privacy → Display current
   activity as a status message**.

## Run only while OpenCode is open

Add the `autostart` plugin to `plugins`:

```jsonc
{
  "package": "/absolute/path/to/opencode-discord-status/autostart",
  "options": {}
}
```

It starts `bin/opencode-discord-status --exit-when-closed` when OpenCode starts,
kills it on exit, and restarts it if it crashes. No launchd job is used. The
app's `opencode-cli serve --service` child is ignored because it can outlive the
app; on macOS, quit with ⌘Q (closing the window is not quitting).

## Optional settings page

The settings page is included in the plugin package above. For local development
from a clone, the GUI plugin adds **Settings → Discord Presence** to OpenCode
Desktop 2.6+; add the absolute `gui` directory to `plugins`, next to
`autostart`:

```jsonc
{
  "plugins": [
    { "package": "/absolute/path/to/opencode-discord-status/autostart", "options": {} },
    "/absolute/path/to/opencode-discord-status/gui"
  ]
}
```

It controls enable/disable, start-with-OpenCode, project, model, tokens, cost,
elapsed time, and private mode. Settings and status live under the platform
config directory (`opencode-discord-status/config.json` and `status.json`);
changes apply on the daemon's next poll. Turning autostart off stops the
supervised daemon; turning it on starts it immediately.

## What it reads

`~/.local/share/opencode/opencode.db`:

- `session_v2` supplies directory, model, agent, cost, and tokens.
- The newest assistant `session_message` supplies `time.completed` and `finish`.
- Missing `completed`/`finish`, or `finish: "tool-calls"`, means busy.
- Any other `finish` means idle.
- A busy session beats an idle one; the current session is kept unless another
  is clearly newer (10 seconds).

The schema is internal. If a major OpenCode upgrade changes it, update
`opencode.go`.

## Common mistakes

| Mistake | Fix |
| --- | --- |
| Running the binary somewhere without Discord | Run it on the machine with the Discord desktop app. |
| Expecting it to keep running after OpenCode closes | The `autostart` plugin kills it on exit; no launchd job is needed. |
| Using a launchd job at all | Use the `autostart` plugin; it starts and stops with OpenCode. |
| Database path differs | Pass `--db /path/to/opencode.db`. |
| Card is set but invisible | Enable **Display current activity as a status message**. |
| Card stays after quitting on macOS | Closing the window is not quitting; use ⌘Q. The background service is ignored. |

## Verify the result

- `-once` prints a project and a state line.
- `--doctor` shows a test card for eight seconds.
- `--debug` logs each published card; the Discord connection is logged always.
- If nothing appears, check Discord Activity Privacy first.
