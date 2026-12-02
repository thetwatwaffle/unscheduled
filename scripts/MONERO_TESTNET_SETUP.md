# TRS Monero testnet deposit prototype

This is deposit/confirmation tracking only, not a funded order escrow or production custody system. No transfers, refunds, vendor payouts, countdown releases, or dispute decisions are implemented. Nothing uses mainnet. Existing marketplace prices and carts are unchanged.

## Required owner-operated services

Use a dedicated server or VM; do not install this on the chat server without reviewing its resources and backups. The website cannot run Monero daemons itself. There is no outside escrow/payment business.

1. Install verified official Monero CLI binaries from getmonero.org; verify their published hashes/signatures.
2. Run `monerod --testnet --rpc-bind-ip 127.0.0.1 --rpc-bind-port 28081`. Use a dedicated synced testnet chain. Do not expose unrestricted daemon RPC publicly. On a small server that cannot finish syncing, use "Skipping the chain download on a small server" below instead.
3. Create a NEW testnet wallet with `monero-wallet-cli --testnet`. Prefer a view-only copy for the tracking service. Back up the wallet file, labels, restore height, and recovery material offline. Never use an existing real-money wallet or put seeds/spending keys in the website's secrets.
4. Run `monero-wallet-rpc --testnet --wallet-file /secure/path/to/testnet-wallet --rpc-bind-ip 127.0.0.1 --rpc-bind-port 28083 --rpc-login <username>:<password> --daemon-address 127.0.0.1:28081 --trusted-daemon`. Supply wallet passwords securely using Monero's password-file option; restrict files to the service owner. Keep wallet RPC reachable only locally. Do not use `--disable-rpc-login` or `--confirm-external-bind`.
5. Configure server environment variables `MONERO_RPC_USERNAME`, `MONERO_RPC_PASSWORD`, and `MONERO_TESTNET_BRIDGE_TOKEN` in a root/service-owner-readable environment file, not in source. Generate the shared token through Lovable's secure secret form when connecting; copy the same value into this server's environment file. Minimum 32 characters.
6. Run exactly ONE copy of `python3 scripts/trs_monero_testnet_bridge.py` as a dedicated unprivileged service with automatic restart. It binds only to `127.0.0.1:28084`. Multiple bridge instances are not supported: wallet allocation depends on a process-wide lock and durable labels.
7. Put an HTTPS reverse proxy in front of that loopback bridge. A suggested NEW hostname is `escrow-testnet.trshub.info` (not configured automatically). With Caddy:

```text
escrow-testnet.trshub.info {
    request_body {
        max_size 2KB
    }
    reverse_proxy 127.0.0.1:28084
}
```

Keep bridge and wallet ports closed to external traffic; only the HTTPS proxy is public. Avoid request-body/header logs. Restrict service filesystem access and keep backups encrypted.

## Verified CLI package (v0.18.5.4, checked 2026-12-02)

Official download (x86_64 Linux):

```text
https://downloads.getmonero.org/cli/monero-linux-x64-v0.18.5.4.tar.bz2
```

Published checksum (from getmonero.org/downloads/hashes.txt, confirmed against the downloaded file):

```text
ba2928962c101b609434bf8c1b43ad59ebe96c5525977284ca599d8bf0f02d10  monero-linux-x64-v0.18.5.4.tar.bz2
```

Check it after downloading:

```text
echo "ba2928962c101b609434bf8c1b43ad59ebe96c5525977284ca599d8bf0f02d10  monero-linux-x64-v0.18.5.4.tar.bz2" | sha256sum -c
```

The archive extracts to `monero-x86_64-linux-gnu-v0.18.5.4/` and contains `monerod`, `monero-wallet-cli`, and `monero-wallet-rpc`, all reporting `Monero 'Fluorine Fermi' (v0.18.5.4-release)`. On an ARM (aarch64) server use that package instead and its matching published hash; do not run the x86_64 build there.

## Website connection

Once HTTPS works, use the secure secret form to store:
- `MONERO_TESTNET_BRIDGE_URL`: full HTTPS root endpoint ending in `/`.
- `MONERO_TESTNET_BRIDGE_TOKEN`: the same shared token as the bridge server.

Until these are configured, members see "Wallet not connected" and cannot create addresses. No synthetic addresses or fake deposits are displayed.

## Verification before use

- Sign in as two disposable members. Open Account → Testnet escrow. Create an address for each, and retry: addresses must differ between accounts and stay the same on retries.
- Send only valueless TESTNET XMR from a separately controlled testnet wallet. Check confirmations after mining/refreshing. The target is ten confirmations; additional unlock conditions remain visible as locked. Confirmed does not mean spendable through this prototype.
- Check again: the same transaction must update, not duplicate. A missing transaction becomes orphaned after a complete synced snapshot. Network failures preserve prior records. The UI only summarizes the latest 100 deposits; it is not an authoritative wallet balance.
- Verify another member cannot read these records and an inactive/muted session cannot use the deposit service.
- Test a mainnet or stagenet configuration: it must refuse to allocate or track deposits.

Checks are manual using "Check confirmations"; the page refreshes saved records every 30 seconds. No permanent background job or recurring server expense is introduced by this prototype.

## Low-memory servers (about 1 GB RAM)

The testnet chain needs several GB of free disk, so confirm capacity with `df -h /` before starting. A 1 GB server without swap will not finish syncing reliably: add swap first, then run the daemon with memory-conserving settings.

Add a 2 GB swap file (Ubuntu, one time):

```text
sudo fallocate -l 2G /swapfile
sudo chmod 600 /swapfile
sudo mkswap /swapfile
sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
```

Confirm it is active with `free -h` (the Swap row should show about 2 GB).

Start the daemon with smaller sync batches, an async database sync mode, no UPnP attempts, and a low log level:

```text
monerod --testnet \
  --rpc-bind-ip 127.0.0.1 --rpc-bind-port 28081 \
  --block-sync-size 10 \
  --db-sync-mode safe:async \
  --no-igd \
  --limit-rate 1000 \
  --log-level 0
```

Keep the wallet service stopped until the daemon has finished synchronizing, then start `monero-wallet-rpc` as described above. Watch `free -h` and `df -h /` during the first sync. If the daemon is killed (out of memory), it can be restarted and will resume from its saved chain; do not delete the data directory.

## Skipping the chain download on a small server

If syncing your own copy of the testnet chain is too slow, point the wallet service at a public testnet node that already has the whole chain. The key-holding wallet service still runs on loopback; only the network daemon (which never sees keys) becomes remote.

First confirm a node answers and is synchronized:

```text
curl -s -m 8 -X POST http://<node>:28081/json_rpc -H 'Content-Type: application/json' \
  -d '{"jsonrpc":"2.0","id":"1","method":"get_info","params":{}}'
```

Require a height near the tip and `"synchronized": true`. Then create the testnet wallet with a recent restore height so scanning is quick, and start the wallet service against that node without `--trusted-daemon`:

```text
monero-wallet-rpc --testnet --wallet-file /secure/path/to/testnet-wallet \
  --rpc-bind-ip 127.0.0.1 --rpc-bind-port 28083 \
  --rpc-login <username>:<password> \
  --daemon-address <node>:28081 \
  --restore-height <recent height>
```

Tell the bridge which node to check, and say out loud that a remote node is allowed:

```text
MONERO_TESTNET_DAEMON_URL=http://<node>:28081/json_rpc
MONERO_TESTNET_ALLOW_REMOTE_DAEMON=1
```

Without `MONERO_TESTNET_ALLOW_REMOTE_DAEMON=1` the bridge refuses any non-loopback daemon. Your own daemon can be stopped to free memory while testing, and restarted later to resume from its saved chain.

Trade-off to accept: a public node can lie about confirmations or hide a transaction. That is acceptable for valueless testnet testing, and never acceptable for real funds.

## Limits

Live testnet confirmation testing requires the owner's running wallet. This implementation has no order allocation or accounting ledger and must never be treated as production escrow. Wallet replacement is refused for existing allocations. Back up labels and address indices; a restored wallet without them needs deliberate recovery before reconnecting. Outgoing/spent outputs are outside this deposit-only prototype; do not spend from this dedicated wallet while interpreting its receipt history.
