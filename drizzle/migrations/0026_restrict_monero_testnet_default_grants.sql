REVOKE ALL ON public.monero_testnet_accounts, public.monero_testnet_deposits, public.monero_testnet_request_limits FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.monero_testnet_accounts, public.monero_testnet_deposits TO authenticated;
GRANT ALL ON public.monero_testnet_accounts, public.monero_testnet_deposits, public.monero_testnet_request_limits TO service_role;