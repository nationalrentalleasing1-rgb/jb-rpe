#!/usr/bin/env python3
"""JB RPE — scoped external attack-surface recon (authorized targets only).

Performs low-impact DNS, TLS-certificate, and HTTP security-header checks.
No port scanning, exploitation, credential collection, or persistence.
"""
from __future__ import annotations
import argparse, json, socket, ssl, sys, time
from datetime import datetime, timezone
from urllib.parse import urlparse
from urllib.request import Request, urlopen
from urllib.error import URLError, HTTPError

SECURITY_HEADERS = {
    "strict-transport-security": "Enforces HTTPS",
    "content-security-policy": "Restricts browser content sources",
    "x-content-type-options": "Prevents MIME sniffing",
    "x-frame-options": "Reduces clickjacking risk",
    "referrer-policy": "Controls referrer leakage",
    "permissions-policy": "Restricts browser capabilities",
}

def assess(url: str, allowed: set[str], timeout: float) -> dict:
    parsed = urlparse(url if "://" in url else "https://" + url)
    host = (parsed.hostname or "").lower().rstrip(".")
    if not host or host not in allowed:
        raise ValueError(f"Out of scope: {host or url!r}. Add the exact hostname with --allow-host.")
    if parsed.scheme not in ("http", "https"):
        raise ValueError("Only HTTP and HTTPS URLs are supported.")
    result = {"target": url, "host": host, "timestamp": datetime.now(timezone.utc).isoformat(),
              "scope": "authorized exact-host allowlist", "dns": {}, "tls": {}, "http": {}}
    try:
        infos = socket.getaddrinfo(host, None, type=socket.SOCK_STREAM)
        result["dns"]["addresses"] = sorted({i[4][0] for i in infos})
    except socket.gaierror as e:
        result["dns"]["error"] = str(e)
    if parsed.scheme == "https":
        try:
            ctx = ssl.create_default_context()
            with socket.create_connection((host, parsed.port or 443), timeout=timeout) as raw:
                with ctx.wrap_socket(raw, server_hostname=host) as s:
                    cert = s.getpeercert()
                    result["tls"] = {"version": s.version(), "cipher": s.cipher()[0],
                                     "not_after": cert.get("notAfter"),
                                     "subject": cert.get("subject")}
        except (OSError, ssl.SSLError) as e:
            result["tls"]["error"] = str(e)
    try:
        req = Request(url if "://" in url else "https://" + url,
                      headers={"User-Agent": "JB-RPE-Authorized-Audit/1.0"})
        with urlopen(req, timeout=timeout) as response:
            headers = {k.lower(): v for k, v in response.headers.items()}
            result["http"] = {"status": response.status, "final_url": response.url,
                              "security_headers": {
                                  name: {"present": name in headers, "value": headers.get(name),
                                         "purpose": purpose}
                                  for name, purpose in SECURITY_HEADERS.items()},
                              "server_header_present": "server" in headers}
    except HTTPError as e:
        result["http"] = {"status": e.code, "error": "HTTP response returned"}
    except (URLError, OSError, TimeoutError) as e:
        result["http"] = {"error": str(e)}
    return result

def main():
    p = argparse.ArgumentParser(description="JB RPE scoped attack-surface recon")
    p.add_argument("url", help="HTTP(S) URL or hostname")
    p.add_argument("--allow-host", action="append", required=True,
                   help="Exact hostname in written assessment scope; repeat for each host")
    p.add_argument("--timeout", type=float, default=8.0)
    p.add_argument("--json", action="store_true", help="Emit JSON")
    a = p.parse_args()
    if not 1 <= a.timeout <= 20:
        p.error("--timeout must be between 1 and 20 seconds")
    try:
        report = assess(a.url, {h.lower().rstrip(".") for h in a.allow_host}, a.timeout)
    except ValueError as e:
        print(f"BLOCKED: {e}", file=sys.stderr); return 2
    print(json.dumps(report, indent=2) if a.json else render(report))
    return 0

def render(r):
    lines = [f"JB RPE RECON — {r['target']}", f"Scope: {r['scope']}",
             f"DNS: {', '.join(r['dns'].get('addresses', [])) or r['dns'].get('error', 'unavailable')}"]
    if r["tls"]:
        lines.append(f"TLS: {r['tls'].get('version', r['tls'].get('error', 'unavailable'))}")
        if r["tls"].get("not_after"): lines.append(f"Certificate expires: {r['tls']['not_after']}")
    if r["http"]:
        lines.append(f"HTTP status: {r['http'].get('status', r['http'].get('error', 'unavailable'))}")
        for k, v in r["http"].get("security_headers", {}).items():
            lines.append(f"{k}: {'present' if v['present'] else 'MISSING'}")
    return "\n".join(lines)

if __name__ == "__main__":
    raise SystemExit(main())
