# Integrating Microsoft Outlook (Microsoft 365) email with RequestHub

**Audience:** your Microsoft 365 / Entra ID administrator (Parts 1–2) and the developer who
enables the integration in RequestHub (Parts 3–5).

**Result:** emails sent to your real support address (e.g. `support@yourcompany.com`) become
RequestHub tickets, replies become comments, and RequestHub's notifications are sent *from* that
address and land in users' Outlook inboxes.

> **Status:** RequestHub currently reads mail from Mailhog (local test inbox) and sends through
> plain SMTP. Neither can connect to Exchange Online, which no longer accepts username/password
> sign-in for mail. Part 3 describes the Microsoft Graph adapter that must be added — the
> application already isolates email behind two interfaces, so this is a contained change.

---

## How it works

```text
 Outlook user ──► support@yourcompany.com (shared mailbox, Exchange Online)
                          │  ▲
       Microsoft Graph    │  │  Microsoft Graph
   (read new mail, move   │  │  (send notifications
    to "Processed")       ▼  │   from the support address)
                  ┌───────────────────┐
                  │    RequestHub     │  checks the mailbox every 30 s
                  │  email intake job │  → ticket or comment (existing logic)
                  └───────────────────┘
```

RequestHub signs in to Microsoft as an **application** (not as a person) using an Entra ID app
registration, and is allowed to access **only the support mailbox**.

### Why Microsoft Graph

| Option | Verdict |
|---|---|
| **Microsoft Graph API, app-only (OAuth 2.0 client credentials)** | **Recommended.** Microsoft's supported path; works from a local machine (polling); access can be limited to one mailbox; no extra protocols to enable. |
| IMAP + SMTP with OAuth 2.0 (XOAUTH2) | Possible (see Appendix A) but requires enabling SMTP AUTH on the mailbox and broader mailbox permissions; Microsoft steers new integrations to Graph. |
| IMAP/SMTP with username and password | **Not possible.** Basic authentication is retired in Exchange Online. |

---

## Part 1 — Create the support mailbox (Microsoft 365 admin)

1. Microsoft 365 admin center → **Teams & groups → Shared mailboxes → Add a shared mailbox**.
2. Name: `RequestHub Support`, email: `support@yourcompany.com`.
3. Optionally give your support staff **Read and manage** access so they can see it in Outlook.

Shared mailboxes don't need a licence (under 50 GB) and nobody signs in to them directly.

---

## Part 2 — Register RequestHub in Entra ID and scope it to the mailbox

### 2.1 App registration

1. Entra admin center → **Applications → App registrations → New registration**.
   - Name: `RequestHub`
   - Supported account types: **Accounts in this organizational directory only**
   - Redirect URI: none
2. From the **Overview** page, note:
   - **Application (client) ID**
   - **Directory (tenant) ID**
3. **Certificates & secrets** — choose one:
   - **Certificate (recommended):** upload the public key (`.cer`/`.pem`); keep the private key on
     the RequestHub server.
   - **Client secret:** create one, note its **value** immediately, and its **expiry date** (set a
     calendar reminder to rotate it).
4. Note the **Object ID** of the app's **Enterprise application** (service principal):
   Entra admin center → **Enterprise applications** → `RequestHub` → *Object ID*.
   (This is different from the app registration's object ID.)

### 2.2 Grant mail permissions *only* for the support mailbox

> ⚠️ **Do not add `Mail.ReadWrite` / `Mail.Send` under *API permissions* and grant admin consent
> in Entra.** Permissions consented in Entra apply to **every mailbox in the organisation**, and
> Exchange cannot narrow them afterwards. Grant them through Exchange **RBAC for Applications**
> instead, which is scoped to the support mailbox. If they were already consented in Entra,
> remove them (API permissions → … → *Revoke admin consent* and remove the permission).

Run in **Exchange Online PowerShell** (`Connect-ExchangeOnline` as an Exchange administrator):

```powershell
$AppId    = "<application (client) id>"
$ObjectId = "<enterprise application object id>"
$Mailbox  = "support@yourcompany.com"

# 1. Register the app's service principal in Exchange Online
New-ServicePrincipal -AppId $AppId -ObjectId $ObjectId -DisplayName "RequestHub"

# 2. A scope that contains only the support mailbox
New-ManagementScope -Name "RequestHub-SupportMailbox" `
  -RecipientRestrictionFilter "PrimarySmtpAddress -eq '$Mailbox'"

# 3. Read/move/mark messages, and send mail — only within that scope
New-ManagementRoleAssignment -App $AppId -Role "Application Mail.ReadWrite" `
  -CustomResourceScope "RequestHub-SupportMailbox"
New-ManagementRoleAssignment -App $AppId -Role "Application Mail.Send" `
  -CustomResourceScope "RequestHub-SupportMailbox"
```

### 2.3 Verify the restriction

Changes can take 30 minutes to a couple of hours to propagate.

```powershell
# Should list both roles with InScope = True
Test-ServicePrincipalAuthorization -Identity $AppId -Resource $Mailbox

# Should show InScope = False for anyone else
Test-ServicePrincipalAuthorization -Identity $AppId -Resource "someone.else@yourcompany.com"
```

### 2.4 Hand over to the RequestHub operator (securely)

| Value | Example |
|---|---|
| Tenant ID | `11111111-2222-3333-4444-555555555555` |
| Client ID | `66666666-7777-8888-9999-000000000000` |
| Certificate private key **or** client secret | (send via a password manager / vault, never email) |
| Support mailbox | `support@yourcompany.com` |
| Secret/certificate expiry date | `2027-12-01` |

---

## Part 3 — Application changes (developer)

### 3.1 Configuration (`.env`)

```dotenv
# Inbound: read the support mailbox through Microsoft Graph
INBOUND_SOURCE=graph
# Outbound: send notifications through Microsoft Graph
MAIL_PROVIDER=graph

MS_TENANT_ID=11111111-2222-3333-4444-555555555555
MS_CLIENT_ID=66666666-7777-8888-9999-000000000000
# Use ONE of the following
MS_CLIENT_CERT_PATH=/run/secrets/requesthub-graph.pem
# MS_CLIENT_SECRET=...

SUPPORT_MAILBOX=support@yourcompany.com
SUPPORT_ADDRESS=support@yourcompany.com
MAIL_FROM=RequestHub Support <support@yourcompany.com>
GRAPH_PROCESSED_FOLDER=RequestHub Processed

# Links in emails must be reachable by recipients (not localhost)
APP_BASE_URL=https://requesthub.yourcompany.com
```

`INBOUND_SOURCE=mailhog` and `MAIL_PROVIDER=smtp` remain the defaults for local development and
automated tests, so nothing changes for developers who don't have a tenant.

### 3.2 Components to add

| File | Responsibility |
|---|---|
| `backend/src/email/graph/graph-client.ts` | Obtains app-only tokens with `@azure/identity` (`ClientCertificateCredential` or `ClientSecretCredential`, scope `https://graph.microsoft.com/.default`), caches them, and wraps `fetch` with retry on `429`/`503` honouring `Retry-After`. |
| `backend/src/email/inbound/graph.source.ts` | Implements the existing `InboundMailSource` interface (see below). |
| `backend/src/email/outbound/graph-mail.transport.ts` | Sends mail through Graph; selected by `MailerService` when `MAIL_PROVIDER=graph`. |
| `backend/src/email/email-intake.module.ts` | Add a `graph` case to the `InboundMailSource` factory. |
| `backend/src/common/config/env.schema.ts` | Validate the new variables (fail fast if `graph` is selected without credentials). |
| `backend/test/integration/email-graph.int-spec.ts` | Tests against a mocked Graph API — no tenant needed in CI. |

**Inbound (`GraphMailSource`)** — everything after fetching is the existing, tested intake logic:

| Step | Graph call |
|---|---|
| Find new mail | `GET /users/{mailbox}/mailFolders/inbox/messages?$filter=isRead eq false&$select=id,receivedDateTime&$top=50` (sort by `receivedDateTime` in code) |
| Download the full message | `GET /users/{mailbox}/messages/{id}/$value` → raw MIME, passed unchanged to `IntakeProcessor` (parsing, attachments, threading, de-duplication, unknown-sender reply) |
| Acknowledge | `POST /users/{mailbox}/messages/{id}/move` to the `GRAPH_PROCESSED_FOLDER` folder (created once with `POST /users/{mailbox}/mailFolders`) |

If processing fails or times out, the message is **not** moved, so the next poll retries it
(the same behaviour as today). Duplicates are still recorded once thanks to the Message-ID check.

**Outbound (`GraphMailTransport`)** — `POST /users/{mailbox}/sendMail` with the message in
**MIME format** (base64-encoded, `Content-Type: text/plain`). Sending MIME keeps RequestHub's
`In-Reply-To`/`References` headers; the ticket reference in the subject (`[SR-000123]`) remains
the primary way replies are matched, so threading works even if Exchange assigns its own
Message-ID. Sent notifications appear in the mailbox's *Sent Items*, which gives support staff an
audit trail in Outlook too.

**Why polling, not webhooks:** Graph can push "new mail" notifications, but only to a public HTTPS
endpoint and with subscriptions that must be renewed every few days. Polling every 30 seconds
works on a local network, meets the 2-minute intake target, and is far below Graph's limits
(about 10,000 requests per 10 minutes per mailbox).

### 3.3 Behaviour that does not change

- Requesters must be registered in RequestHub with the **same address** they send from;
  unknown senders get the "please register" reply and no ticket is created.
- Auto-replies, mailing-list mail and messages from the support address itself are ignored
  (mail-loop protection).
- Every processed message appears in **Administration → Email Log**.
- Users' notification preferences and the essential/optional rules are unchanged.

---

## Part 4 — Test and go live

### 4.1 Test in a non-production setting first
Use a test tenant, or a separate test shared mailbox (e.g. `requesthub-test@yourcompany.com`)
with its own management scope.

### 4.2 End-to-end checklist

| # | Check | Expected |
|---|---|---|
| 1 | Start RequestHub with the Graph settings | Backend logs show no configuration errors; `GET /api/v1/health/ready` → `ok` |
| 2 | From a registered user's Outlook, email the support address | Ticket appears within ~1 minute; email moves to *RequestHub Processed* |
| 3 | Check that user's Outlook inbox | "We received your request [SR-…]" from `support@yourcompany.com` |
| 4 | Reply to that email | Reply added as a comment on the same ticket (no new ticket) |
| 5 | Email from an address not registered in RequestHub | No ticket; sender receives the "please register" email |
| 6 | Email with an attachment (e.g. a screenshot) | Attachment visible on the ticket |
| 7 | Out-of-office auto-reply to the support address | Ignored (Email Log shows *Rejected – auto-generated*) |
| 8 | Click a link in a notification email from another computer | Opens RequestHub (proves `APP_BASE_URL` is correct) |
| 9 | Administration → Email Log | Every test message listed with its outcome |

### 4.3 Go-live

1. Point `SUPPORT_MAILBOX` / `SUPPORT_ADDRESS` / `MAIL_FROM` at the production mailbox.
2. Serve RequestHub over HTTPS (`COOKIE_SECURE=true`) — see [DEPLOYMENT.md](../DEPLOYMENT.md).
3. Announce the support address and ask users to register with their work email.
4. Calendar reminder for secret/certificate renewal (if it expires, intake and notifications stop).

---

## Part 5 — Operations and troubleshooting

| Symptom | Likely cause / fix |
|---|---|
| `AADSTS7000215` / `AADSTS700027` in logs | Wrong or expired client secret / certificate — create a new one and update `.env`. |
| `AADSTS700016` | Wrong `MS_CLIENT_ID` or `MS_TENANT_ID`. |
| `403 ErrorAccessDenied` from Graph | RBAC roles not assigned or not yet propagated (wait up to 2 h); re-run `Test-ServicePrincipalAuthorization`. |
| `404 ErrorInvalidUser` / `MailboxNotEnabledForRESTAPI` | Mailbox address wrong, or the mailbox is on-premises (Graph needs Exchange Online). |
| `429 Too Many Requests` | Temporary throttling — the client waits for `Retry-After` and retries automatically. |
| Emails arrive but no ticket | Check Email Log: sender not registered, auto-reply, or attachment rejected. |
| Users don't receive notifications | Check *Sent Items* of the support mailbox; check the user's Junk folder; confirm `MAIL_FROM` is the support mailbox. |
| Replies create new tickets | The user removed the `[SR-…]` reference from the subject *and* their client dropped `In-Reply-To`; ask them to reply rather than write a new email. |

**Security notes**
- The app can access only the support mailbox (Part 2.2) — verify after any permission change.
- Prefer a certificate over a client secret; store either in a secret store (e.g. Azure Key Vault)
  when deployed, never in source control.
- Monitor the Entra app's sign-in logs (Enterprise applications → RequestHub → Sign-in logs).
- Rotating the secret/certificate: add the new one in Entra, update RequestHub, restart, then
  delete the old one.

---

## Appendix A — Alternative: IMAP and SMTP with OAuth 2.0

Only if Graph is not an option. RequestHub already has an `ImapSource` adapter (`imapflow`) and
sends with Nodemailer, both of which support OAuth access tokens, but this route needs more
access than Graph:

1. App registration as in 2.1; in **API permissions** add *Office 365 Exchange Online* →
   application permissions **IMAP.AccessAsApp** and **SMTP.SendAsApp**, and grant admin consent.
2. Exchange Online PowerShell:
   ```powershell
   New-ServicePrincipal -AppId $AppId -ObjectId $ObjectId
   Add-MailboxPermission -Identity $Mailbox -User $ObjectId -AccessRights FullAccess
   Add-RecipientPermission -Identity $Mailbox -Trustee $ObjectId -AccessRights SendAs
   Set-CASMailbox -Identity $Mailbox -SmtpClientAuthenticationDisabled $false
   ```
3. Tokens use scope `https://outlook.office365.com/.default`; IMAP host `outlook.office365.com:993`,
   SMTP host `smtp.office365.com:587` (STARTTLS), XOAUTH2 with the mailbox address as user.
4. Code changes: pass `accessToken` to `ImapFlow` and use Nodemailer's `auth: { type: 'OAuth2' }`
   with a token provider.

---

## Summary of effort

| Who | Task | Time |
|---|---|---|
| Microsoft 365 admin | Parts 1–2 (mailbox, app registration, scoped permissions) | ~1 hour + propagation |
| Developer | Part 3 (Graph client, inbound adapter, outbound transport, config, tests) | ~1 day |
| Admin + developer | Part 4 testing and go-live | ~half a day |
