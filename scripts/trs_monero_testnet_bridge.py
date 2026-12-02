"""TRS testnet-only, deposit-only bridge. Run one instance behind HTTPS.
Wallet and daemon RPC must stay on loopback; this bridge never accepts RPC URLs
or arbitrary wallet methods from callers and implements no spend operation.
"""
import hmac
import json
import os
import threading
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.request import Request, build_opener, HTTPDigestAuthHandler, HTTPPasswordMgrWithDefaultRealm

LOCK = threading.Lock()


def rpc(method, params=None, daemon=False):
    url = 'http://127.0.0.1:28081/json_rpc' if daemon else 'http://127.0.0.1:28083/json_rpc'
    manager = HTTPPasswordMgrWithDefaultRealm()
    if not daemon:
        manager.add_password(None, url, os.environ.get('MONERO_RPC_USERNAME', ''), os.environ.get('MONERO_RPC_PASSWORD', ''))
    opener = build_opener(HTTPDigestAuthHandler(manager))
    req = Request(url, json.dumps({'jsonrpc': '2.0', 'id': 'trs', 'method': method, 'params': params or {}}).encode(), {'Content-Type': 'application/json'})
    with opener.open(req, timeout=12) as response:
        data = json.load(response)
    if 'error' in data or not isinstance(data.get('result'), dict):
        raise ValueError('Wallet RPC failed')
    return data['result']


def wallet_identity():
    info = rpc('get_info', daemon=True)
    if info.get('nettype') != 'testnet' or info.get('testnet') is not True or info.get('mainnet') is True or info.get('stagenet') is True:
        raise ValueError('Only testnet is allowed')
    if info.get('synchronized') is not True or info.get('offline') is True:
        raise ValueError('Daemon is not synchronized')
    addresses = rpc('get_address', {'account_index': 0})
    primary = addresses.get('address')
    valid = rpc('validate_address', {'address': primary, 'any_net_type': False, 'allow_openalias': False})
    if valid.get('valid') is not True or valid.get('nettype') != 'testnet' or valid.get('subaddress') is not False:
        raise ValueError('Wallet is not testnet')
    return info, addresses, primary


def handle_action(method, user_id):
    # One bridge instance serializes allocations so retries find the same durable label.
    with LOCK:
        info, addresses, primary = wallet_identity()
        label = 'trs-testnet:' + str(uuid.UUID(user_id))
        matches = [a for a in addresses.get('addresses', []) if a.get('label') == label]
        if len(matches) > 1:
            raise ValueError('Duplicate wallet allocation')
        if not matches:
            if method != 'ensure_deposit_address':
                raise ValueError('No address allocated')
            created = rpc('create_address', {'account_index': 0, 'label': label})
            index, address = created['address_index'], created['address']
            # Persist BEFORE responding so a timeout/restart does not allocate another address.
            rpc('store')
        else:
            index, address = matches[0]['address_index'], matches[0]['address']
        if type(index) is not int or index <= 0:
            raise ValueError('Dedicated address required')
        valid = rpc('validate_address', {'address': address, 'any_net_type': False, 'allow_openalias': False})
        if valid.get('valid') is not True or valid.get('nettype') != 'testnet' or valid.get('subaddress') is not True:
            raise ValueError('Invalid testnet subaddress')
        if method == 'ensure_deposit_address':
            return {'network': 'testnet', 'wallet_address': primary, 'address': address, 'address_index': index}
        if method != 'deposit_snapshot':
            raise ValueError('Method not allowed')
        wallet_height = rpc('get_height')['height']
        if wallet_height < info['height']:
            raise ValueError('Wallet is not synchronized')
        transfers = rpc('get_transfers', {'in': True, 'pool': True, 'failed': True, 'out': False, 'pending': False, 'account_index': 0, 'subaddr_indices': [index]})
        # Confirm daemon did not advance/reorg during the snapshot. The next check can retry.
        after = rpc('get_info', daemon=True)
        if after.get('nettype') != 'testnet' or after.get('testnet') is not True or after.get('synchronized') is not True or after['height'] != info['height'] or after.get('top_block_hash') != info.get('top_block_hash'):
            raise ValueError('Chain changed during check')
        return {'network': 'testnet', 'wallet_address': primary, 'chain_height': info['height'], 'wallet_height': wallet_height, 'transfers': {k: transfers.get(k, []) for k in ('in', 'pool', 'failed')}}


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass  # Never log credentials, addresses, transaction details, or request bodies.

    def respond(self, status, data):
        body = json.dumps(data).encode()
        self.send_response(status)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        token = os.environ.get('MONERO_TESTNET_BRIDGE_TOKEN', '')
        supplied = self.headers.get('Authorization', '')
        if len(token) < 32 or not hmac.compare_digest(supplied.encode(), ('Bearer ' + token).encode()):
            self.respond(401, {'error': 'Unauthorized'})
            return
        try:
            size = int(self.headers.get('Content-Length', '0'))
            if self.path != '/' or size < 1 or size > 2048:
                raise ValueError('Invalid request')
            data = json.loads(self.rfile.read(size))
            if set(data) != {'method', 'user_id'} or data['method'] not in ('ensure_deposit_address', 'deposit_snapshot'):
                raise ValueError('Method not allowed')
            user_id = str(uuid.UUID(data['user_id']))
            result = handle_action(data['method'], user_id)
        except Exception:
            self.respond(503, {'error': 'Testnet deposit service unavailable'})
            return
        self.respond(200, result)


if __name__ == '__main__':
    if len(os.environ.get('MONERO_TESTNET_BRIDGE_TOKEN', '')) < 32:
        raise SystemExit('Configure a bridge token of at least 32 characters before starting.')
    ThreadingHTTPServer(('127.0.0.1', 28084), Handler).serve_forever()
