# MOODZILLA synthetic checkout

This branch is an independent simulator. Never merge its tree over main. No YouPI runtime files are used. No funds, customer data, payment addresses or provider secrets belong here.

## Run
Use Node 24.24.0. Run `npm install --ignore-scripts`, `npm test`, then `npm start`. Local HTTP binds to loopback port 8080. On Render use the assigned PORT. GET /health checks database availability. Check the checkout separately by cancelling, retrying and simulating submission. Verification pending should persist across a browser refresh.

## Staging evidence
Render deployed 240f151 on a free instance with auto-deploy disabled. Six ledger tests passed during build. The additional HTTP integration test passed locally. Browser verification covered cancellation, retry with a fresh reference, submission, pending verification and reload. The test QR only encodes a sandbox identifier and amount. No UPI intent or external payment request is generated.

## Boundaries
Local tests use ephemeral sessions. Hosted staging requires MZ_SANDBOX_DB. Sessions expire after 24 hours and are purged on later creation. Free DB expires after 30 days. No user authentication or administration is provided. The session cookie only isolates demo visitors. The offline HMAC fixture is neither a payment webhook nor proof of settlement. Duplicate ids are rejected, not acknowledged as provider retries. Selected synthetic scenarios can display simulated verification, review, disputes and refunds. They are stored separately from session state. Normal demo orders cannot take this path. The test signer uses a process-local random key and the private fixture payload is generated in the same process. This does not prove any bank payment. Audit coverage is partial. No reconciliation jobs, shipping writes or order confirmation exist. Suspend the service in Render to take the demo offline.

## Before any production work
Use a separate reviewed service and durable database. Require a merchant-approved API, provider-specific raw signature checks, independent server lookup of beneficiary, amount, currency, final credit and merchant order, atomic deduplication, authenticated order ownership, review of ambiguous and late transactions, full audit trails, tested refund handling, recovery drills, dependency review and device testing. Never promote this simulator or map the production domain to it.

## Store integration preview
Open /store for synthetic server-priced order selection. Use localhost port 4173 with the separate storefront QA branch for integration. The order capability is confined to the browser session. No payment or customer data should be used. This version exercises checkout and order status only. The old deployment notes above refer to v1.
