import importlib.util
import os
from pathlib import Path
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('bridge', Path(__file__).with_name('trs_monero_testnet_bridge.py'))
bridge = importlib.util.module_from_spec(spec)
spec.loader.exec_module(bridge)
USER = '11111111-1111-4111-8111-111111111111'

class BridgeTests(unittest.TestCase):
    def setUp(self):
        self.addresses = []
        self.created = 0
        self.stored = 0
        self.net = 'testnet'
        self.calls = []

    def rpc(self, method, params=None, daemon=False):
        self.calls.append(method)
        if method == 'get_info': return {'nettype': self.net, 'testnet': self.net == 'testnet', 'synchronized': True, 'height': 101, 'top_block_hash': 'a'}
        if method == 'get_address': return {'address': '9'+'a'*94, 'addresses': self.addresses}
        if method == 'validate_address': return {'valid': True, 'nettype': self.net, 'subaddress': params['address'].startswith('B')}
        if method == 'create_address':
            self.created += 1
            a = {'address': 'B'+'a'*94, 'address_index': self.created, 'label': params['label']}
            self.addresses.append(a)
            return a
        if method == 'store': self.stored += 1; return {}
        if method == 'get_height': return {'height': 101}
        if method == 'get_transfers':
            self.assertEqual(params['subaddr_indices'], [1])
            self.assertFalse(params['out'])
            return {'in': [{'amount': 9007199254740993}]}
        raise AssertionError(method)

    def test_retries_keep_same_subaddress_and_store_before_reply(self):
        with patch.object(bridge, 'rpc', self.rpc):
            first = bridge.handle_action('ensure_deposit_address', USER)
            second = bridge.handle_action('ensure_deposit_address', USER)
        self.assertEqual(first, second)
        self.assertEqual(self.created, 1)
        self.assertEqual(self.stored, 1)

    def test_other_accounts_receive_different_indices(self):
        with patch.object(bridge, 'rpc', self.rpc):
            first = bridge.handle_action('ensure_deposit_address', USER)
            second = bridge.handle_action('ensure_deposit_address', '22222222-2222-4222-8222-222222222222')
        self.assertEqual(first['address_index'], 1)
        self.assertEqual(second['address_index'], 2)

    def test_mainnet_refused_before_address_creation(self):
        self.net = 'mainnet'
        with patch.object(bridge, 'rpc', self.rpc), self.assertRaises(ValueError):
            bridge.handle_action('ensure_deposit_address', USER)
        self.assertEqual(self.created, 0)

    def test_snapshot_preserves_atomic_amounts_and_has_no_spend_methods(self):
        with patch.object(bridge, 'rpc', self.rpc):
            bridge.handle_action('ensure_deposit_address', USER)
            snapshot = bridge.handle_action('deposit_snapshot', USER)
        self.assertEqual(snapshot['transfers']['in'][0]['amount'], 9007199254740993)
        self.assertFalse(set(self.calls) & {'transfer', 'sweep_all', 'relay_tx', 'query_key'})

    def test_transfer_requests_cannot_allocate_or_spend(self):
        with patch.object(bridge, 'rpc', self.rpc), self.assertRaises(ValueError):
            bridge.handle_action('transfer', USER)
        self.assertEqual(self.created, 0)

    def test_default_daemon_is_loopback_and_needs_no_opt_in(self):
        with patch.dict(os.environ, {}, clear=False):
            os.environ.pop('MONERO_TESTNET_DAEMON_URL', None)
            os.environ.pop('MONERO_TESTNET_ALLOW_REMOTE_DAEMON', None)
            self.assertEqual(bridge.daemon_url(), 'http://127.0.0.1:28081/json_rpc')

    def test_remote_daemon_refused_without_owner_approval(self):
        with patch.dict(os.environ, {'MONERO_TESTNET_DAEMON_URL': 'http://testnet.example.org:28081/json_rpc'}, clear=False):
            os.environ.pop('MONERO_TESTNET_ALLOW_REMOTE_DAEMON', None)
            with self.assertRaises(ValueError):
                bridge.daemon_url()

    def test_remote_daemon_allowed_only_with_explicit_opt_in(self):
        with patch.dict(os.environ, {'MONERO_TESTNET_DAEMON_URL': 'http://testnet.example.org:28081/json_rpc', 'MONERO_TESTNET_ALLOW_REMOTE_DAEMON': '1'}):
            self.assertEqual(bridge.daemon_url(), 'http://testnet.example.org:28081/json_rpc')

    def test_key_holding_wallet_service_stays_loopback(self):
        with patch.dict(os.environ, {'MONERO_TESTNET_DAEMON_URL': 'http://testnet.example.org:28081/json_rpc', 'MONERO_TESTNET_ALLOW_REMOTE_DAEMON': '1'}):
            self.assertEqual(bridge.WALLET_URL, 'http://127.0.0.1:28083/json_rpc')

    def test_daemon_url_cannot_carry_credentials_queries_or_other_paths(self):
        for bad in ('http://x@127.0.0.1:28081/json_rpc', 'http://127.0.0.1:28081/json_rpc?evil=1',
                    'http://127.0.0.1:28081/other', 'file:///tmp/x', 'http://127.0.0.1:28081/json_rpc#x',
                    'http://127.0.0.1:28081/json_rpc extra'):
            with patch.dict(os.environ, {'MONERO_TESTNET_DAEMON_URL': bad, 'MONERO_TESTNET_ALLOW_REMOTE_DAEMON': '1'}):
                with self.assertRaises(ValueError, msg=bad):
                    bridge.daemon_url()

if __name__ == '__main__':
    unittest.main()
