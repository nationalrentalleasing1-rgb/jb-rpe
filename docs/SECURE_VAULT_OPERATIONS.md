# JB RPE Secure Vault Operations

The CEO Secure Vault is integrated into the JB RPE API and dashboard on this branch.

## What it stores

Supported record types are `credential`, `finding`, `evidence`, `assessment`, `rat-analysis`, and `note`. Store only credentials for lab accounts and systems you own or are explicitly authorized to assess. RAT records are for defensive malware-analysis notes, indicators, sandbox telemetry, and reports—not stolen credentials or covert collection.

Every record's content and metadata are encrypted by the application with AES-256-GCM before it is added to the PostgreSQL-backed application snapshot. The list endpoint returns metadata only; content is decrypted only by an explicit reveal request. The dashboard's reveal action is logged. Do not put secrets in titles or tags because those fields are searchable metadata and are not encrypted.

## Required Render environment variables

Set these as private environment variables on the JB RPE service:

- `JB_RPE_VAULT_TOKEN`: a separate, high-entropy bearer token used only for vault access.
- `JB_RPE_VAULT_KEY`: a randomly generated secret of at least 32 bytes used for encryption and audit HMACs.

Generate independent values on a trusted machine, for example:

```bash
openssl rand -hex 32
openssl rand -hex 32
```

Use the first output as `JB_RPE_VAULT_TOKEN` and the second as `JB_RPE_VAULT_KEY`. Do not commit either value, put them in source code, send them in chat, or reuse the admin API token as the vault token. Back up the vault key separately in an approved password manager or secrets manager. If the key is lost, encrypted records cannot be recovered. If the key is rotated, decrypt and re-encrypt existing records using a planned migration; simply replacing the key makes existing records unreadable.

The vault fails closed with HTTP 503 until both variables are configured. The ordinary admin API token does not grant vault access.

## Dashboard

Open the JB RPE dashboard and use the **CEO Secure Vault** panel:

1. Enter the separate vault token and select **Unlock vault**.
2. Choose a record type, title, tags, and content.
3. Select **Encrypt and save**.
4. Search records by title or tag.
5. Select **Reveal** only when you need to view the decrypted content. Every reveal is audited.
6. Select **Export encrypted backup** to download a ciphertext-only backup. Store it separately from the vault key.\n7. Use **Restore backup** only when the vault is empty; restore validates each encrypted record and the audit chain.\n8. Select **Lock vault** when finished.

Titles and tags are not encrypted; never place passwords, API keys, OTP values, session cookies, or other secrets in those fields.

## API

All routes require `Authorization: Bearer <JB_RPE_VAULT_TOKEN>`.

- `POST /api/vault/records` — create an encrypted record. JSON body: `{"type":"credential","title":"QA lab account","tags":["staging"],"content":{"username":"qa-user","password":"..."},"metadata":{}}`.
- `GET /api/vault/records?q=staging` — list searchable metadata only.
- `GET /api/vault/records/:id` — explicitly decrypt and reveal one record; writes an audit event.
- `DELETE /api/vault/records/:id` — delete one record and log the deletion.
- `GET /api/vault/audit` — list recent vault audit entries.
- `GET /api/vault/audit/verify` — verify the keyed HMAC audit chain.\n- `GET /api/vault/backup` — export ciphertext-only records, audit entries, and the rolling audit anchor.\n- `POST /api/vault/restore` — restore a validated backup into an empty vault only; body must include `confirmRestore: true`.

The server limits the in-memory working set to 2,000 vault records and 2,000 audit entries. The audit chain carries a rolling anchor when old entries are trimmed. The integrity check detects modifications to retained entries without the vault key; it is not an external immutable backup and cannot protect against compromise of the application and vault key together.

## Persistence and recovery

Vault records and audit entries are included in the existing PostgreSQL JSONB snapshot. They survive process restarts when PostgreSQL persistence is configured and healthy. The current storage layer is a single-instance, low-volume snapshot design; do not horizontally scale this service until storage is migrated to transactional per-record tables with concurrency-safe updates.

Use the dashboard's ciphertext-only backup export for portable vault backups, or back up the PostgreSQL database; always back up the vault key separately. Test restoration periodically. Database backups without the correct vault key are not sufficient to recover encrypted contents. Use TLS for all remote access. Keep the vault token and key in Render's secret environment configuration, never in browser local storage; the dashboard keeps the vault token in session storage for the current tab only.

## Verification

Run:

```bash
npm test
```

The Secure Vault API tests cover token separation, encryption before persistence, metadata-only listing, explicit reveal, audit entries and HMAC-chain verification, deletion, and invalid input. AES-GCM tamper detection is also covered by the existing CEO Vault crypto unit test.
