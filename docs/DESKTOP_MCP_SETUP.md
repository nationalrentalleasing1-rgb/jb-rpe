# JB RPE MCP desktop integration

JB RPE is live at https://jb-rpe.onrender.com. This repository includes a local MCP stdio bridge so compatible desktop agents can call the same hosted backend. Each desktop client must be configured separately; this does not install or authenticate itself on the user's PC.

## Requirements
- Node.js 20+
- This repository cloned locally
- JB_RPE_API_TOKEN stored as an environment variable on that PC (never commit it)

## GitHub Copilot in VS Code
Open the folder containing this repository. Create or edit the Copilot user MCP file at `~/.copilot/mcp-config.json` (Windows: `%USERPROFILE%\.copilot\mcp-config.json`). Use:

```json
{
  "mcpServers": {
    "jbRpe": {
      "type": "stdio",
      "command": "node",
      "args": ["C:/PATH/TO/jb-rpe/mcp-stdio.js"],
      "env": {
        "JB_RPE_URL": "https://jb-rpe.onrender.com",
        "JB_RPE_API_TOKEN": "${JB_RPE_API_TOKEN}"
      },
      "tools": ["*"]
    }
  }
}
```

Set the environment variable `JB_RPE_API_TOKEN` in the OS environment before launching VS Code. Replace the example path with the actual path. In VS Code, run Chat: Open Customizations → MCP Servers and verify the server; then ask Copilot to call `jb_rpe_status`.

## OpenCode
Run from a terminal after setting `JB_RPE_API_TOKEN` in the OS environment:

```sh
opencode mcp add jb-rpe --global -- node /absolute/path/to/jb-rpe/mcp-stdio.js
```

If your OpenCode version requires manual configuration, add a local server under `mcp.servers`:

```json
{
  "mcp": {
    "servers": {
      "jbRpe": {
        "type": "local",
        "command": ["node", "/absolute/path/to/jb-rpe/mcp-stdio.js"],
        "environment": {
          "JB_RPE_URL": "https://jb-rpe.onrender.com",
          "JB_RPE_API_TOKEN": "{env:JB_RPE_API_TOKEN}"
        }
      }
    }
  }
}
```

## Tools exposed
- `jb_rpe_status`
- `jb_rpe_list_agents`
- `jb_rpe_list_jobs`
- `jb_rpe_list_events`
- `jb_rpe_queue_diagnostic` (allowlisted, non-destructive diagnostics only)

The bridge does not expose arbitrary shell execution, credential collection, stealth, or covert monitoring. Keep the admin token in the PC's private environment. Render Free may sleep when idle, so first calls can be delayed.
