# JB RPE OTP Lab

The OTP Lab is a synthetic-only local test harness. It does not connect to carrier networks, read SMS from a handset, intercept third-party messages, or send messages to real phone numbers.

## API

All /api/otp-lab/* routes require the admin bearer token and configured JB_RPE_VAULT_KEY. The lab fails closed without the vault key so encrypted inbox messages remain decryptable after restarts and admin-token rotation. As with the CEO Vault, losing or rotating the key without a migration makes existing encrypted messages unrecoverable.

- POST /api/otp-lab/sessions with {"label":"owned-app-staging","ttlSeconds":120,"maxAttempts":5} creates a six-digit synthetic OTP and a simulated inbox message.
- GET /api/otp-lab/sessions lists session metadata only.
- GET /api/otp-lab/sessions/:id/inbox explicitly reveals the synthetic test message and code.
- POST /api/otp-lab/sessions/:id/verify with {"code":"123456"} tests expiry, one-time use, and bounded attempts.
- GET /api/otp-lab/audit/verify verifies the HMAC audit chain.

Codes are never returned by session creation or session listing. The simulated inbox envelope is AES-256-GCM encrypted before PostgreSQL snapshot persistence. Only the explicit inbox-reveal endpoint returns a code. The audit records message reveal, invalid attempts, expiry, lockout, success, and session creation.

## Telegram

Configure these Render environment variables:

- JB_RPE_VAULT_KEY — required stable encryption key, shared with the CEO Vault.
- JB_RPE_TELEGRAM_BOT_TOKEN — BotFather token; keep private.
- JB_RPE_TELEGRAM_CHAT_ID — one numeric, authorized operator chat ID.
- JB_RPE_TELEGRAM_WEBHOOK_SECRET — a long random secret used to authenticate Telegram webhook requests.

Set the Telegram webhook URL to https://YOUR-HOST/api/telegram/webhook and configure Telegram's secret_token to the same value as JB_RPE_TELEGRAM_WEBHOOK_SECRET. The webhook accepts commands only from the configured chat ID:

- /otp new <lab-label>
- /otp inbox <session-id>
- /otp verify <session-id> <six-digit-code>
- /otp status

The Telegram integration is disabled until all three settings are present. Webhook updates are deduplicated by Telegram update ID, and send failures return an error so Telegram can retry without creating duplicate lab sessions. Never put the bot token or webhook secret in source control or chat. Telegram is an operator interface; it does not make the synthetic test code a real SMS.

## Scope and next integration

This release exercises the OTP lifecycle against a local simulated gateway. A live SMS provider adapter is intentionally not enabled here. A later provider integration must use the provider's documented test/sandbox mode and only destinations the account owner has explicitly verified. It must report provider-accepted, delivered, and application-verified as separate states. No carrier interception or third-party message collection is supported.

## Security notes

- Use labels such as staging-sim rather than entering a phone number: this build does not send real SMS.
- Session lifetime is 30–600 seconds; attempt limit is 1–5.
- A label is limited to five sessions per ten minutes.
- A verified code cannot be reused.
- The HMAC audit chain is integrity evidence, not a substitute for immutable external log retention.
- The OTP lab state is included in the existing PostgreSQL JSONB snapshot. Keep the deployment single-instance, consistent with the existing vault storage design.