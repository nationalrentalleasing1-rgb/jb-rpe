# JB RPE desktop integration

The hosted JB RPE API is deployed at `https://jb-rpe.onrender.com`. Its authenticated API is shared by compatible desktop clients through the local MCP stdio bridge in `mcp-stdio.js`.

## Windows one-command setup

1. Clone this repository and check out branch `rea-ceo-vault`.
2. Install Node.js 20 or newer. Install VS Code with GitHub Copilot and/or OpenCode.
3. Open PowerShell in the repository root and run:

```powershell
Set-ExecutionPolicy -Scope Process Bypass
.\scripts\setup-desktop.ps1
```

The script securely prompts for `JB_RPE_API_TOKEN`, stores it as a Windows user environment variable, writes the GitHub Copilot MCP configuration under `%USERPROFILE%\.copilot\mcp-config.json`, and adds the local bridge to OpenCode globally if its CLI is installed. It does not put the token in Git or the config file. Restart VS Code and OpenCode after setup so they inherit the environment variable.

## Verify

- Copilot Chat / Agent: ask it to call `jb_rpe_status`.
- OpenCode: run `opencode mcp list`, then ask the agent to call `jb_rpe_status`.
- The service health endpoint is `https://jb-rpe.onrender.com/healthz`; admin MCP tools use the API bearer token.

## Other compatible clients

Any client supporting a local MCP stdio server can run `node /absolute/path/to/jb-rpe/mcp-stdio.js` with `JB_RPE_API_TOKEN` and `JB_RPE_URL` in its process environment. Configure the executable and arguments using that client's own MCP settings. Not every AI client supports MCP, and no universal setting can force an unsupported client to connect.

## Exposed tools

- `jb_rpe_status`
- `jb_rpe_list_agents`
- `jb_rpe_list_jobs`
- `jb_rpe_list_events`
- `jb_rpe_queue_diagnostic` — allowlisted, non-destructive diagnostics only.

The bridge does not expose arbitrary shell execution, credential collection, stealth, or covert monitoring. Render Free may sleep while idle; first requests after inactivity can be delayed.
