# JB RPE desktop connector bootstrap for Windows PowerShell 5.1+
# Run from the cloned repository: powershell -ExecutionPolicy Bypass -File .\scripts\setup-desktop.ps1
$ErrorActionPreference = "Stop"
$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$bridge = Join-Path $repoRoot "mcp-stdio.js"
if (-not (Test-Path $bridge)) { throw "mcp-stdio.js not found. Run this script from the cloned JB RPE repository." }

$node = Get-Command node -ErrorAction SilentlyContinue
if (-not $node) { throw "Node.js 20+ is required. Install the current Node.js LTS, then rerun this script." }
$nodeVersion = (& node -p "process.versions.node").Trim()
if ([version]$nodeVersion -lt [version]"20.0") { throw "Node.js 20+ required; found $nodeVersion." }

Write-Host "Enter your JB_RPE_API_TOKEN. It will be stored in your Windows user environment, not in this repository."
$secure = Read-Host "JB_RPE_API_TOKEN" -AsSecureString
$ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
try { $token = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr) }
finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr) }
if ([string]::IsNullOrWhiteSpace($token)) { throw "Token is required; no configuration was changed." }

[Environment]::SetEnvironmentVariable("JB_RPE_API_TOKEN", $token, "User")
$env:JB_RPE_API_TOKEN = $token
$env:JB_RPE_URL = "https://jb-rpe.onrender.com"

# GitHub Copilot CLI MCP configuration is also consumed by Copilot's VS Code harness.
$copilotDir = Join-Path $HOME ".copilot"
New-Item -ItemType Directory -Force -Path $copilotDir | Out-Null
$copilotConfig = Join-Path $copilotDir "mcp-config.json"
$copilot = @{
  mcpServers = @{
    jbRpe = @{
      type = "stdio"
      command = "node"
      args = @($bridge)
      tools = @("*")
    }
  }
}
$copilot | ConvertTo-Json -Depth 10 | Set-Content -Encoding UTF8 $copilotConfig

# OpenCode global MCP configuration, added through its supported CLI.
$opencode = Get-Command opencode -ErrorAction SilentlyContinue
if ($opencode) {
  & opencode mcp add jb-rpe --global -- node $bridge
  if ($LASTEXITCODE -ne 0) { Write-Warning "OpenCode command failed; Copilot was configured. See docs/DESKTOP_MCP_SETUP.md for manual OpenCode setup." }
} else {
  Write-Warning "OpenCode CLI not found; Copilot was configured. Install OpenCode and rerun this script to add it."
}

Write-Host ""
Write-Host "JB RPE desktop connector configuration written."
Write-Host "Copilot config: $copilotConfig"
Write-Host "Restart VS Code and OpenCode so they inherit JB_RPE_API_TOKEN."
Write-Host "Verify in Copilot by calling jb_rpe_status; in OpenCode run: opencode mcp list"
Write-Host "The API token was not written into the repository."
