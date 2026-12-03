"""TRS testnet-only, deposit-only bridge. Run one instance behind HTTPS.
The wallet service that holds keys must stay on loopback. The network daemon has
no keys: for the testnet prototype the owner may point it at a remote node by
setting MONERO_TESTNET_DAEMON_URL together with MONERO_TESTNET_ALLOW_REMOTE_DAEMON=1,
and that is refused without the opt-in. This bridge never accepts RPC URLs or
arbitrary wallet methods from callers and implements no spend operation.
"""
import hashlib
import hmac
import http.client
import json
import os
import re
import threading
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit, urlunsplit
from urllib.request import Request, build_opener

LOCK = threading.Lock()
WALLET_URL = 'http://127.0.0.1:28083/json_rpc'
DEFAULT_DAEMON_URL = 'http://127.0.0.1:28081/json_rpc'
LOOPBACK_HOSTS = {'localhost', '::1'}
IPV4_LOOPBACK = re.compile(r'127\.\d{1,3}\.\d{1,3}\.\d{1,3}\Z')


def daemon_url():
    raw = (os.environ.get('MONERO_TESTNET_DAEMON_URL', '') or '').strip() or DEFAULT_DAEMON_URL
    if not raw or any(character.isspace() for character in raw):
        raise ValueError('Invalid daemon URL')
    try:
        parsed = urlsplit(raw)
    except ValueError:
        raise ValueError('Invalid daemon URL') from None
    host = (parsed.hostname or '').lower().strip('[]')
    if (parsed.scheme not in ('http', 'https') or not host or parsed.username or parsed.password
            or parsed.query or parsed.fragment or parsed.path not in ('', '/json_rpc')):
        raise ValueError('Invalid daemon URL')
    if not (host in LOOPBACK_HOSTS or IPV4_LOOPBACK.match(host)):
        if os.environ.get('MONERO_TESTNET_ALLOW_REMOTE_DAEMON') != '1':
            raise ValueError('Remote daemon requires explicit owner approval')
    return urlunsplit((parsed.scheme, parsed.netloc, parsed.path or '/json_rpc', '', ''))


def _md5(text):
    return hashlib.md5(text.encode()).hexdigest()


def digest_post(url, body, username, password, timeout=12):
    """POST with HTTP Digest (MD5, qop=auth) on ONE connection.

    monero-wallet-rpc binds each nonce to the TCP connection that received the
    challenge, so urllib's handler (which reconnects) is always rejected.
    """
    parsed = urlsplit(url)
    path = parsed.path or '/'
    headers = {'Content-Type': 'application/json'}
    conn = http.client.HTTPConnection(parsed.hostname, parsed.port or 80, timeout=timeout)
    try:
        conn.request('POST', path, body, headers)
        response = conn.getresponse()
        payload = response.read()
        if response.status != 401:
            if response.status != 200:
                raise ValueError('Wallet RPC failed')
            return payload
        challenge = next((v for k, v in response.getheaders() if k.lower() == 'www-authenticate'
                          and re.search(r'algorithm="?MD5"?\s*(,|$)', v)), None)
        if not challenge:
            raise ValueError('Wallet RPC auth unsupported')
        fields = dict(re.findall(r'(\w+)="?([^",]*)"?', challenge))
        cnonce, nc = os.urandom(8).hex(), '00000001'
        ha1 = _md5(f"{username}:{fields['realm']}:{password}")
        ha2 = _md5(f'POST:{path}')
        digest = _md5(f"{ha1}:{fields['nonce']}:{nc}:{cnonce}:auth:{ha2}")
        headers['Authorization'] = (
            f'Digest username="{username}", realm="{fields["realm"]}", nonce="{fields["nonce"]}", '
            f'uri="{path}", cnonce="{cnonce}", nc={nc}, qop=auth, response="{digest}", algorithm=MD5')
        conn.request('POST', path, body, headers)
        response = conn.getresponse()
        payload = response.read()
        if response.status != 200:
            raise ValueError('Wallet RPC authentication failed')
        return payload
    finally:
        conn.close()


def rpc(method, params=None, daemon=False):
    body = json.dumps({'jsonrpc': '2.0', 'id': 'trs', 'method': method, 'params': params or {}}).encode()
    if daemon:
        req = Request(daemon_url(), body, {'Content-Type': 'application/json'})
        with build_opener().open(req, timeout=12) as response:
            data = json.load(response)
    else:
        data = json.loads(digest_post(WALLET_URL, body, os.environ.get('MONERO_RPC_USERNAME', ''),
                                      os.environ.get('MONERO_RPC_PASSWORD', '')))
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
    daemon_url()
    ThreadingHTTPServer(('127.0.0.1', 28084), Handler).serve_forever()
