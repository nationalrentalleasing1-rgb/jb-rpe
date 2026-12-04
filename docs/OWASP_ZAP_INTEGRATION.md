# OWASP ZAP finding submission

JB RPE includes `tools/zap_submit.js`, an adapter for OWASP ZAP JSON reports. It does not launch a scan itself. Run ZAP only against assets you own or have written authorization to assess.

## 1. Generate a passive baseline report

The ZAP Baseline scan spiders the target and waits for passive rules; it does not perform active attacks. Example using the official stable container:

```powershell
docker run --rm -v "${PWD}:/zap/wrk/:rw" ghcr.io/zaproxy/zaproxy:stable zap-baseline.py -t https://staging.example.test -J zap-report.json
```

Replace the example hostname with an authorized staging host. Keep the generated report in the current working directory. The baseline scan is intentionally safer for shared environments; it is not a substitute for an active scan or manual validation.

## 2. Configure the enrolled endpoint credentials locally

Use the endpoint's existing device identity. The agent token is stored locally in `~/.jb-rpe/agent.json` (or the directory configured by `JB_RPE_AGENT_HOME`). Do not paste it into chat, source control, or a shared report.

PowerShell example:

```powershell
$env:JB_RPE_URL = "https://jb-rpe.onrender.com"
$env:JB_RPE_AGENT_ID = "<your-enrolled-agent-id>"
$env:JB_RPE_AGENT_TOKEN = "<your-device-token>"
$env:JB_RPE_ALLOWED_ASSETS = "staging.example.test"
```

The allowlist is mandatory and exact-host only. Do not use wildcards. The adapter rejects report sites that are not in this allowlist.

## 3. Preview, then submit

From the repository root:

```powershell
node .\tools\zap_submit.js .\zap-report.json --dry-run
node .\tools\zap_submit.js .\zap-report.json
```

The adapter submits only High- or Medium-confidence alerts from the allowlisted report hosts. It skips lower-confidence alerts and out-of-scope hosts. Query strings and fragments are removed from evidence URLs to avoid forwarding tokens or session data. The endpoint performs a second pass of common secret redaction, encrypts accepted findings in the CEO Vault, and writes the HMAC audit event.

## Important interpretation limits

- This adapter imports scanner output; it does not itself scan the target.
- ZAP Baseline is passive. A scanner alert is recorded as an authorized-scanner finding, but it can still be a false positive and should be reviewed before remediation.
- Use ZAP Full Scan or other active checks only on a dedicated staging/lab target with explicit written authorization; active scans send attack traffic and may alter application state.
- The finding endpoint validates the supplied evidence structure; it does not independently reproduce the issue.
- Keep the ZAP JSON report and any sensitive evidence in access-controlled storage. Never include credentials, cookies, authorization headers, or raw query strings in reports.
