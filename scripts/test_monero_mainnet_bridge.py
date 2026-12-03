import importlib.util
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('mainnet_bridge', Path(__file__).with_name('trs_monero_mainnet_bridge.py'))
bridge = importlib.util.module_from_spec(spec)
spec.loader.exec_module(bridge)

USER = '0eef939c-7e3c-5553-8456-a12174bdef38'
OPERATION = '7d567c62-ef91-4a18-a550-3c97cebaea09'
PRIMARY = '4' + 'P' * 94
SUBADDRESS = '8' + 'S' * 94
EXTERNAL = '4' + 'E' * 94
TXID = 'a' * 64


class FakeMonero:
    def __init__(self):
        self.net = 'mainnet'
        self.relay_fails = False
        self.relayed = False
        self.calls = []

    def rpc(self, wallet, method, params=None):
        params = params or {}
        self.calls.append((wallet, method, params))
        if wallet == 'daemon' and method == 'get_info':
            return {
                'nettype': self.net, 'mainnet': self.net == 'mainnet',
                'testnet': self.net == 'testnet', 'stagenet': self.net == 'stagenet',
                'synchronized': True, 'offline': False, 'height': 100, 'top_block_hash': 'tip',
            }
        if method == 'get_height':
            return {'height': 100}
        if method == 'get_address':
            return {'address': PRIMARY, 'addresses': [
                {'address': PRIMARY, 'address_index': 0, 'label': 'Primary'},
                {'address': SUBADDRESS, 'address_index': 1, 'label': 'trs-mainnet:' + USER},
            ]}
        if method == 'validate_address':
            address = params['address']
            return {'valid': address.startswith(('4', '8')) and self.net == 'mainnet', 'nettype': self.net,
                    'subaddress': address.startswith('8')}
        if wallet == 'daemon' and method == 'get_fee_estimate':
            return {'fee': 20000, 'quantization_mask': 10000}
        if method == 'transfer':
            return {'tx_hash_list': [TXID], 'tx_key_list': ['private-tx-key'], 'amount_list': [sum(item['amount'] for item in params['destinations'])],
                    'fee_list': [12345], 'tx_metadata_list': ['relay-metadata']}
        if method == 'relay_tx':
            if self.relay_fails:
                raise ValueError('connection dropped')
            self.relayed = True
            return {}
        if method == 'get_transfer_by_txid':
            if not self.relayed:
                raise ValueError('not found')
            return {'transfer': {'txid': TXID, 'amount': 5000000000000, 'fee': 12345, 'confirmations': 2,
                                 'height': 99, 'timestamp': 1, 'unlock_time': 0, 'type': 'out', 'pending': False, 'failed': False}}
        if method == 'get_transfers':
            return {key: [] for key in ('in', 'pool', 'failed', 'out', 'pending')}
        if method == 'store':
            return {}
        raise AssertionError((wallet, method, params))


class MainnetBridgeTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.env = patch.dict(os.environ, {'MONERO_MAINNET_JOURNAL': str(Path(self.temp.name) / 'journal.sqlite3')}, clear=False)
        self.env.start()
        self.fake = FakeMonero()
        self.rpc = patch.object(bridge, 'rpc', side_effect=self.fake.rpc)
        self.rpc.start()

    def tearDown(self):
        self.rpc.stop()
        self.env.stop()
        self.temp.cleanup()

    def request(self, source='market'):
        return {'operation_id': OPERATION, 'source': source, 'source_user_id': USER,
                'destination': {'kind': 'address', 'address': EXTERNAL}, 'amount_atomic': '5000000000000',
                'subtract_fee_from_output': True, 'max_fee_atomic': '12345'}

    def test_mainnet_is_required_before_address_creation(self):
        self.fake.net = 'testnet'
        with self.assertRaisesRegex(ValueError, 'mainnet'):
            bridge.handle_action({'method': 'ensure_member_address', 'user_id': USER})
        self.assertFalse(any(call[1] == 'create_address' for call in self.fake.calls))

    def test_remote_daemon_and_wallet_rpc_are_refused(self):
        with self.assertRaisesRegex(ValueError, 'loopback'):
            with patch.object(bridge, 'DAEMON_URL', 'http://example.org:18081/json_rpc'):
                bridge.daemon_url()
        with patch.dict(os.environ, {'MONERO_MAINNET_MEMBER_WALLET_URL': 'https://example.org/json_rpc'}):
            with self.assertRaisesRegex(ValueError, 'loopback'):
                bridge.wallet_url('member')

    def test_prepare_does_not_relay_and_never_returns_transaction_secrets(self):
        result = bridge.handle_action({'method': 'prepare_transfer', **self.request()})
        self.assertEqual(result['state'], 'prepared')
        self.assertEqual(result['fee_atomic'], '12345')
        serialized = json.dumps(result)
        self.assertNotIn('private-tx-key', serialized)
        self.assertNotIn('relay-metadata', serialized)
        self.assertFalse(any(call[1] == 'relay_tx' for call in self.fake.calls))

    def test_prepare_retry_returns_same_transaction(self):
        first = bridge.handle_action({'method': 'prepare_transfer', **self.request()})
        second = bridge.handle_action({'method': 'prepare_transfer', **self.request()})
        self.assertEqual(first, second)
        self.assertEqual(len([call for call in self.fake.calls if call[1] == 'transfer']), 1)

    def test_operation_id_cannot_be_reused_for_another_amount(self):
        bridge.handle_action({'method': 'prepare_transfer', **self.request()})
        changed = self.request()
        changed['amount_atomic'] = '5000000000001'
        with self.assertRaisesRegex(ValueError, 'different transfer'):
            bridge.handle_action({'method': 'prepare_transfer', **changed})

    def test_operation_id_cannot_be_reused_for_another_member(self):
        bridge.handle_action({'method': 'prepare_transfer', **self.request(source='member')})
        changed = self.request(source='member')
        changed['source_user_id'] = '0eef939c-7e3c-5553-8456-a12174bdef39'
        with self.assertRaisesRegex(ValueError, 'different transfer'):
            bridge.handle_action({'method': 'prepare_transfer', **changed})

    def test_member_spends_only_from_the_members_own_subaddress(self):
        bridge.handle_action({'method': 'prepare_transfer', **self.request(source='member')})
        transfer = next(call for call in self.fake.calls if call[1] == 'transfer')
        self.assertEqual(transfer[2]['subaddr_indices'], [1])

    def test_relay_is_separate_and_retry_does_not_construct_another_transaction(self):
        bridge.handle_action({'method': 'prepare_transfer', **self.request()})
        self.fake.relay_fails = True
        with self.assertRaisesRegex(ValueError, 'uncertain'):
            bridge.handle_action({'method': 'relay_transfer', 'operation_id': OPERATION})
        self.fake.relay_fails = False
        relayed = bridge.handle_action({'method': 'relay_transfer', 'operation_id': OPERATION})
        self.assertEqual(relayed['state'], 'relayed')
        again = bridge.handle_action({'method': 'relay_transfer', 'operation_id': OPERATION})
        self.assertEqual(again['txid'], TXID)
        self.assertEqual(len([call for call in self.fake.calls if call[1] == 'transfer']), 1)
        self.assertEqual(len([call for call in self.fake.calls if call[1] == 'relay_tx']), 2)

    def test_status_returns_chain_evidence_without_keys(self):
        bridge.handle_action({'method': 'prepare_transfer', **self.request()})
        bridge.handle_action({'method': 'relay_transfer', 'operation_id': OPERATION})
        status = bridge.handle_action({'method': 'transfer_status', 'operation_id': OPERATION})
        self.assertEqual(status['transfer']['confirmations'], 2)
        self.assertNotIn('tx_key', status)
        self.assertNotIn('tx_metadata', status)

    def test_snapshot_has_complete_buckets_and_stable_address(self):
        result = bridge.handle_action({'method': 'member_snapshot', 'user_id': USER})
        self.assertEqual(set(result['transfers']), {'in', 'pool', 'failed', 'out', 'pending'})
        self.assertEqual(result['network'], 'mainnet')
        self.assertEqual(result['chain_height'], 100)

    def test_buyer_fee_reserve_covers_three_transfers(self):
        quote = bridge.handle_action({'method': 'quote_network_fee'})
        self.assertEqual(quote['per_transfer_atomic'], str(20000 * 64 * 4))
        self.assertEqual(quote['order_reserve_atomic'], str(20000 * 64 * 4 * 3))

    def test_payout_fee_is_subtracted_from_buyers_reserve_return(self):
        request = self.request(source='escrow')
        request['reserve_return'] = {'address': SUBADDRESS, 'amount_atomic': '100000'}
        bridge.handle_action({'method': 'prepare_transfer', **request})
        transfer = next(call for call in self.fake.calls if call[1] == 'transfer')
        self.assertEqual(transfer[2]['destinations'], [
            {'amount': 5000000000000, 'address': EXTERNAL},
            {'amount': 100000, 'address': SUBADDRESS},
        ])
        self.assertEqual(transfer[2]['subtract_fee_from_outputs'], [1])

    def test_prepared_fee_above_the_reserve_cap_is_refused(self):
        request = self.request()
        request['max_fee_atomic'] = '12344'
        with self.assertRaisesRegex(ValueError, 'reserve cap'):
            bridge.handle_action({'method': 'prepare_transfer', **request})
        self.assertFalse(self.fake.relayed)

    def test_service_addresses_are_mainnet_wallets(self):
        result = bridge.handle_action({'method': 'service_address', 'wallet': 'market'})
        self.assertEqual(result, {'network': 'mainnet', 'wallet': 'market', 'address': PRIMARY})

    def test_arbitrary_wallet_method_is_refused(self):
        with self.assertRaisesRegex(ValueError, 'Method not allowed'):
            bridge.handle_action({'method': 'query_key', 'key_type': 'spend_key'})


if __name__ == '__main__':
    unittest.main()
