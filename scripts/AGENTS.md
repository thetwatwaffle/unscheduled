# scripts
- Bridge wallet RPC digest auth must stay on one TCP connection (monero-wallet-rpc binds nonces per connection; urllib reconnects and always gets 401).
- Keep testnet and mainnet Monero separate. Mainnet escrow requires a dedicated owner-operated server, synchronized local daemon, loopback wallet RPC, durable two-phase transfer intents, exact atomic accounting, and no exposed keys. Reject incomplete snapshots, wrong wallets, duplicate operations, unconfirmed funds, and ambiguous relay outcomes; never credit twice or blindly rebroadcast. Remote daemons are testnet-only.
