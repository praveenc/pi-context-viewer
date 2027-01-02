# pi-context-viewer

pcv is a local, read-only web app for the pi coding agent. It shows what fills the context window of a session, request by request, and what each part costs.

## Start

You need Node 22.22.2 or later in the 22 line, 24.15 or later in the 24 line, or Node 26 or later.

```sh
git clone https://github.com/praveenc/pi-context-viewer.git
cd pi-context-viewer
npm ci                          # install the build tools
npm run build                   # build the server and the page into dist/
node dist/cli/pcv.js --open     # start pcv and open the browser
```

The app opens on http://127.0.0.1:4681.

| Option | Meaning |
|---|---|
| `--port <n>` | Another port |
| `--pi-home <folder>` | Another pi folder. The default is `~/.pi/agent` |
| `--session <id>` | Start with this session |
| `--open` | Open the browser |

## Report

`pcv report` prints the findings of a session as JSON and exits. An agent can read them to review a run.

```sh
node dist/cli/pcv.js report "$PI_SESSION_ID" --json      # one session
node dist/cli/pcv.js report --since 7d --json            # the sessions of the last 7 days
```

It lists the wasted requests, the failed calls with their cause, the largest blocks and the files that were read more than once. The report masks secrets as the page does, and holds no block content. `--top <n>` sets the length of each list.

The package is also a pi package with one skill. Install it with `pi install <this folder>`, then type `/skill:pcv-self-review` in a session. The skill reads the report of that session and proposes changes to AGENTS.md or to skills. It changes no file itself.

## Numbers

- A number with "~" is an estimate. A number without it comes from the session file, or from exact arithmetic on it.
- pi does not record all that it sends. The page shows the difference as "Not explained by the session file".
- A cost is that of the session file. It is not a bill.

## Privacy

- pcv reads only the `.jsonl` files in the sessions folder of pi. It writes nothing there and sends nothing to the network.
- The server listens on `127.0.0.1` only. To see it from another machine, use an SSH port forward.
- The page masks secrets that it recognizes until you reveal them. It can miss some, so take care when you share a screenshot.

## More

- [Changelog](CHANGELOG.md)
- [How blocks, tokens and costs are worked out](docs/ledger-contract.md)
- [Third-party code](THIRD_PARTY.md)

MIT License.
