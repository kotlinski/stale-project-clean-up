# stale-project-clean-up
Clean up node_modules folder for old projects. 

`clean-node-modules.js` scans your dev folder for projects that contain a
`node_modules` folder and removes `node_modules` from every project that has
not been used recently. Recently used projects are left untouched, so you
don't have to reinstall dependencies for what you are working on.

A project counts as *recently used* if any file or folder in it (ignoring
`node_modules` and `.git`) was modified within the last `--days` days.
Nested `node_modules` folders (e.g. in monorepo workspaces) are kept or
removed together with their top-level project. Symlinks are never followed.

Requires Node.js 18 or newer, no dependencies.

## Usage

```sh
node clean-node-modules.js [--dir <path>] [--days <n>] [--dry-run]
```

| Option         | Default | Description                                           |
| -------------- | ------- | ----------------------------------------------------- |
| `--dir <path>` | `~/dev` | Folder containing your projects                       |
| `--days <n>`   | `30`    | Keep `node_modules` for projects used within `n` days |
| `--dry-run`    |         | Only print what would be removed                      |

Try it with `--dry-run` first:

```sh
node clean-node-modules.js --dir ~/dev --days 30 --dry-run
```

## Run on start up or shut down

Replace `/path/to/stale-project-clean-up` with where you cloned this
repository, and use the full path to `node` (`which node` / `where node`)
since start up jobs don't load your shell profile (e.g. nvm).

### Linux (systemd)

Create `~/.config/systemd/user/clean-node-modules.service`:

```ini
[Unit]
Description=Remove node_modules from stale projects

[Service]
Type=oneshot
# Run on start up (login):
ExecStart=/usr/bin/node /path/to/stale-project-clean-up/clean-node-modules.js --dir %h/dev --days 30
# Or run on shut down (logout) instead: replace ExecStart above with
# ExecStart=/bin/true
# RemainAfterExit=yes
# ExecStop=/usr/bin/node /path/to/stale-project-clean-up/clean-node-modules.js --dir %h/dev --days 30

[Install]
WantedBy=default.target
```

Enable it with `systemctl --user daemon-reload && systemctl --user enable clean-node-modules.service`.
Logs are available with `journalctl --user -u clean-node-modules`.

Alternatively, with cron (`crontab -e`) run it on every boot:

```
@reboot /usr/bin/node /path/to/stale-project-clean-up/clean-node-modules.js --dir $HOME/dev --days 30
```

### macOS (launchd)

Create `~/Library/LaunchAgents/com.stale-project-clean-up.plist` (runs at login):

```xml
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>com.stale-project-clean-up</string>
  <key>ProgramArguments</key>
  <array>
    <string>/usr/local/bin/node</string>
    <string>/path/to/stale-project-clean-up/clean-node-modules.js</string>
    <string>--dir</string>
    <string>/Users/YOUR_USER/dev</string>
  </array>
  <key>RunAtLoad</key>
  <true/>
  <key>StandardOutPath</key>
  <string>/tmp/clean-node-modules.log</string>
  <key>StandardErrorPath</key>
  <string>/tmp/clean-node-modules.log</string>
</dict>
</plist>
```

Load it with `launchctl load ~/Library/LaunchAgents/com.stale-project-clean-up.plist`.

### Windows (Task Scheduler)

Run on log on:

```bat
schtasks /Create /TN "Clean node_modules" /SC ONLOGON /TR "\"C:\Program Files\nodejs\node.exe\" \"C:\path\to\stale-project-clean-up\clean-node-modules.js\" --dir \"%USERPROFILE%\dev\""
```

To run on shut down instead, add the same command as a *Shutdown* script in
`gpedit.msc` → *Computer Configuration* → *Windows Settings* → *Scripts (Startup/Shutdown)*.

> Running on start up is recommended: shut down jobs may be killed by the OS
> if deleting large `node_modules` folders takes too long.

## Development

```sh
npm test
```
