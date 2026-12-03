# scripts
- Bridge wallet RPC digest auth must stay on one TCP connection (monero-wallet-rpc binds nonces per connection; urllib reconnects and always gets 401).
