# TRS real-XMR mainnet escrow service

This service controls REAL MONERO. It is separate from the testnet prototype. The website stores no seed phrase or wallet spend key. The bridge exposes only address allocation, complete deposit snapshots, durable transaction preparation, relay of the same prepared transaction, and transaction status. It has no arbitrary RPC passthrough.

## Required dedicated server

Use a dedicated mainnet server with enough disk, memory, and reliable encrypted backups for a full Monero node and three wallets. Do not reuse the testnet server, testnet wallets, chat server, or a public/remote daemon. The mainnet daemon must run locally: a remote node can hide transactions or lie about confirmations.

1. Install verified official Monero CLI binaries and verify their signatures/hashes.
2. Synchronize `monerod` on MAINNET with RPC bound only to `127.0.0.1:18081`. Do not expose unrestricted daemon RPC.
3. Create THREE NEW mainnet wallets: member deposits, market hold, and escrow hold. Back up each wallet file, restore height, and recovery material offline in separate protected storage. Never paste recovery words or keys into Lovable, the website, chat, screenshots, or logs.
4. Run three separate `monero-wallet-rpc` processes, each with a strong distinct RPC login and its wallet password supplied through a root/service-owner-readable password file:
   - member wallet: `127.0.0.1:18083`, wallet file `member-wallet`, daemon `127.0.0.1:18081`
   - market wallet: `127.0.0.1:18085`, wallet file `market-wallet`, daemon `127.0.0.1:18081`
   - escrow wallet: `127.0.0.1:18087`, wallet file `escrow-wallet`, daemon `127.0.0.1:18081`
   Use `--rpc-bind-ip 127.0.0.1`, `--rpc-login <username>:<password>`, and `--trusted-daemon`. Do not use `--disable-rpc-login` or `--confirm-external-bind`.
5. Create a dedicated unprivileged service account and a `0700` directory for `/var/lib/trs-mainnet-escrow/transfer-journal.sqlite3`. The journal contains prepared transaction material and must be included in encrypted backups. Do not delete it while any order is unsettled.
6. Configure `MONERO_MAINNET_BRIDGE_TOKEN` (at least 32 random characters) and `MONERO_MAINNET_JOURNAL` in a protected environment file. Set `MONERO_MAINNET_MEMBER_RPC_USERNAME` / `_PASSWORD`, `MONERO_MAINNET_MARKET_RPC_USERNAME` / `_PASSWORD`, and `MONERO_MAINNET_ESCROW_RPC_USERNAME` / `_PASSWORD` for the three wallet logins. The bridge also accepts the shared fallback names `MONERO_MAINNET_RPC_USERNAME` and `MONERO_MAINNET_RPC_PASSWORD`, but separate wallet credentials are preferred. Do not put any credential in source or command history.
7. Run exactly ONE `python3 scripts/trs_monero_mainnet_bridge.py` process with automatic restart. It binds only to `127.0.0.1:18084`. Multiple bridge instances are unsupported because transaction construction and input reservation are serialized by this process.
8. Put an HTTPS reverse proxy in front of `127.0.0.1:18084`, for example `escrow.trshub.info`. Limit request bodies to 16 KB and disable request-body and authorization-header logging. Keep ports 18081, 18083, 18084, 18085, and 18087 closed to external traffic; only the HTTPS proxy is public.

Example Caddy block:

```text
escrow.trshub.info {
    request_body {
        max_size 16KB
    }
    reverse_proxy 127.0.0.1:18084
}
```

## Website connection

Store these through Lovable's secure secret controls only after the HTTPS service is working:
- `MONERO_MAINNET_BRIDGE_URL`: the full HTTPS root endpoint ending in `/`.
- `MONERO_MAINNET_BRIDGE_TOKEN`: exactly the same token as the mainnet bridge service.

Until then, the member page says the real wallet is not connected and cannot allocate addresses. Existing testnet secrets and services are independent.

## Required launch checks with disposable small amounts

The owner must perform and record these checks before opening checkout. Use only amounts you can afford to lose during deployment verification.

1. Verify the local daemon reports mainnet, synchronized, and not offline. Stop and refuse launch if a testnet/stagenet wallet or remote daemon is configured.
2. Create addresses for two disposable members. They must differ and remain stable after retries and service restarts.
3. Send a small MAINNET XMR deposit to each. Verify pending, confirming, locked where applicable, then confirmed after ten confirmations and Monero's unlock rules. A repeated check must update, not duplicate, a transaction.
4. Interrupt connectivity after preparation and before relay. Retry the same order: the TXID must remain identical and no second transaction may be constructed.
5. Interrupt connectivity after relay but before the website receives the response. Retry: the bridge must return the original TXID and must not broadcast a replacement.
6. Test buyer checkout, vendor rejection/refund, shipping approval, manual finalization, automatic finalization, both dispute awards, and third-loss moderation. Verify actual amounts and fees at each destination on-chain.
7. Restart each wallet and the bridge during every transfer stage. Recovery must resume the same operation. Restore from encrypted backups in a separate disaster-recovery exercise.
8. Verify vendor payout and buyer refund addresses are mainnet addresses, are snapshotted with the order, and cannot be changed after settlement begins.
9. Verify banned/deleted accounts cannot erase unsettled orders or transfer records. Resolve any payable balance before account cleanup.
10. Reconcile member, market, and escrow wallet balances against all website deposits, order holds, payouts, refunds, and actual network fees. Any discrepancy freezes checkout and settlements for investigation.

## Operating rules

- Keep wallet and journal backups current, encrypted, offline, and access-tested. Losing wallet keys or the transfer journal can make funds unrecoverable or make retry safety impossible.
- Never manually spend from the three service wallets. Manual spends break accounting and input reservation.
- Keep the daemon synchronized and wallet processes monitored. Do not silently switch daemon or wallet files.
- Do not delete or reuse operation IDs. An ambiguous relay is not a failed transfer; retry status and relay the original prepared transaction only.
- The buyer pays every network fee. Checkout collects three per-transfer reserve caps in addition to the order principal. Funding, escrow, refund, and payout fees are deducted from that reserve, never from the vendor's order principal. A vendor payout returns the remaining reserve to the buyer in the same transaction, with its fee subtracted only from the buyer's reserve output.
- The bridge estimates each per-transfer cap from the synchronized daemon using a 64 KiB transaction allowance at four times the current fee estimate. Preparation refuses any actual fee above that cap. Do not lower the cap or manually broadcast a replacement; pause and investigate instead.
- Actual network fees are recorded per operation. The buyer-paid reserve and maximum total debit are displayed before checkout; no marketplace fee is charged until separately chosen by the owner.
- Real checkout and automated deadlines require the deployed mainnet bridge and the managed five-minute `/api/public/jobs/process-mainnet-orders` schedule. Repository tests do not prove the owner's server deployment or broadcast real XMR.
