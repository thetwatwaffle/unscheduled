"""TRS owner-operated MAINNET escrow bridge with durable two-phase transfers.

Run exactly one bridge beside three monero-wallet-rpc processes (member, market,
escrow) and a synchronized LOCAL mainnet daemon. Wallet RPC and this bridge stay
on loopback; only the HTTPS reverse proxy is public. No wallet keys, seed words,
or transaction keys are returned to the website. Real funds move only when an
authenticated server function calls the narrow actions below.
"""
import hashlib
import hmac
import http.client
import json
import os
import re
import sqlite3
import threading
import uuid
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit, urlunsplit
from urllib.request import Request, build_opener

LOCK = threading.Lock()
DAEMON_URL = 'http://127.0.0.1:18081/json_rpc'
WALLET_URLS = {
    'member': 'http://127.0.0.1:18083/json_rpc',
    'market': 'http://127.0.0.1:18085/json_rpc',
    'escrow': 'http://127.0.0.1:18087/json_rpc',
}
LOOPBACK_HOSTS = {'localhost', '::1'}
IPV4_LOOPBACK = re.compile(r'127\.\d{1,3}\.\d{1,3}\.\d{1,3}\Z')
TXID = re.compile(r'[0-9a-f]{64}\Z')
ATOMIC = re.compile(r'[0-9]{1,30}\Z')
METHODS = {'ensure_member_address', 'member_snapshot', 'service_address', 'quote_network_fee', 'prepare_transfer', 'relay_transfer', 'transfer_status'}
ORDER_TRANSFER_COUNT = 3
FEE_ESTIMATE_BYTES = 65536
FEE_ESTIMATE_MULTIPLIER = 4


def _loopback_url(raw, default_path='/json_rpc'):
    raw = (raw or '').strip()
    if not raw or any(character.isspace() for character in raw):
        raise ValueError('Invalid loopback URL')
    try:
        parsed = urlsplit(raw)
    except ValueError:
        raise ValueError('Invalid loopback URL') from None
    host = (parsed.hostname or '').lower().strip('[]')
    if (parsed.scheme != 'http' or not (host in LOOPBACK_HOSTS or IPV4_LOOPBACK.match(host))
            or parsed.username or parsed.password or parsed.query or parsed.fragment
            or parsed.path not in ('', default_path)):
        raise ValueError('Mainnet wallet and daemon RPC must use local HTTP loopback')
    return urlunsplit((parsed.scheme, parsed.netloc, parsed.path or default_path, '', ''))


def daemon_url():
    return _loopback_url(DAEMON_URL)


def wallet_url(wallet):
    if wallet not in WALLET_URLS:
        raise ValueError('Unknown wallet')
    configured = os.environ.get('MONERO_MAINNET_' + wallet.upper() + '_WALLET_URL', WALLET_URLS[wallet])
    return _loopback_url(configured)


def _md5(text):
    return hashlib.md5(text.encode()).hexdigest()


def digest_post(url, body, username, password, timeout=20):
    """POST with HTTP Digest on ONE connection (Monero binds nonces to it)."""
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


def rpc(wallet, method, params=None):
    body = json.dumps({'jsonrpc': '2.0', 'id': 'trs-mainnet', 'method': method, 'params': params or {}}).encode()
    if wallet == 'daemon':
        with build_opener().open(Request(daemon_url(), body, {'Content-Type': 'application/json'}), timeout=20) as response:
            data = json.load(response)
    else:
        username = os.environ.get('MONERO_MAINNET_' + wallet.upper() + '_RPC_USERNAME', os.environ.get('MONERO_MAINNET_RPC_USERNAME', ''))
        password = os.environ.get('MONERO_MAINNET_' + wallet.upper() + '_RPC_PASSWORD', os.environ.get('MONERO_MAINNET_RPC_PASSWORD', ''))
        data = json.loads(digest_post(wallet_url(wallet), body, username, password))
    if 'error' in data or not isinstance(data.get('result'), dict):
        raise ValueError('Monero RPC failed')
    return data['result']


def daemon_identity():
    info = rpc('daemon', 'get_info')
    if (info.get('nettype') != 'mainnet' or info.get('mainnet') is not True
            or info.get('testnet') is not False or info.get('stagenet') is not False):
        raise ValueError('Only a synchronized mainnet daemon is allowed')
    if info.get('synchronized') is not True or info.get('offline') is True:
        raise ValueError('Mainnet daemon is not synchronized')
    if type(info.get('height')) is not int or info['height'] < 1:
        raise ValueError('Invalid mainnet height')
    return info


def sync_wallet(wallet):
    info = daemon_identity()
    height = rpc(wallet, 'get_height').get('height')
    if type(height) is not int or height < info['height']:
        raise ValueError('Wallet is not synchronized')
    addresses = rpc(wallet, 'get_address', {'account_index': 0})
    primary = addresses.get('address')
    valid = rpc(wallet, 'validate_address', {'address': primary, 'any_net_type': False, 'allow_openalias': False})
    if (valid.get('valid') is not True or valid.get('nettype') != 'mainnet'
            or valid.get('subaddress') is not False):
        raise ValueError('Wallet is not mainnet')
    return info, addresses, primary


def _user_id(value):
    return str(uuid.UUID(value))


def _atomic(value):
    value = str(value)
    if not ATOMIC.fullmatch(value) or int(value) <= 0:
        raise ValueError('A positive atomic XMR amount is required')
    return value


def service_address(wallet):
    if wallet not in ('market', 'escrow'):
        raise ValueError('Invalid service wallet')
    _, _, primary = sync_wallet(wallet)
    return {'network': 'mainnet', 'wallet': wallet, 'address': primary}


def quote_network_fee():
    daemon_identity()
    estimate = rpc('daemon', 'get_fee_estimate')
    fee_per_kib = estimate.get('fee')
    if type(fee_per_kib) is not int or fee_per_kib <= 0:
        raise ValueError('Invalid daemon fee estimate')
    # Conservative reserve for one transfer; the prepared transaction is rejected above this cap.
    per_transfer = (fee_per_kib * FEE_ESTIMATE_BYTES * FEE_ESTIMATE_MULTIPLIER + 1023) // 1024
    return {
        'network': 'mainnet',
        'per_transfer_atomic': str(per_transfer),
        'order_reserve_atomic': str(per_transfer * ORDER_TRANSFER_COUNT),
        'transfer_count': ORDER_TRANSFER_COUNT,
    }


def member_address(user_id, create=False):
    user_id = _user_id(user_id)
    _, addresses, primary = sync_wallet('member')
    label = 'trs-mainnet:' + user_id
    matches = [item for item in addresses.get('addresses', []) if item.get('label') == label]
    if len(matches) > 1:
        raise ValueError('Duplicate member address allocation')
    if not matches:
        if not create:
            raise ValueError('Member has no mainnet address')
        created = rpc('member', 'create_address', {'account_index': 0, 'label': label})
        index, address = created.get('address_index'), created.get('address')
        rpc('member', 'store')
    else:
        index, address = matches[0].get('address_index'), matches[0].get('address')
    if type(index) is not int or index <= 0:
        raise ValueError('Dedicated member subaddress required')
    valid = rpc('member', 'validate_address', {'address': address, 'any_net_type': False, 'allow_openalias': False})
    if (valid.get('valid') is not True or valid.get('nettype') != 'mainnet'
            or valid.get('subaddress') is not True):
        raise ValueError('Invalid mainnet member subaddress')
    return {'network': 'mainnet', 'wallet_address': primary, 'address': address, 'address_index': index}


def _journal():
    path = os.environ.get('MONERO_MAINNET_JOURNAL', '/var/lib/trs-mainnet-escrow/transfer-journal.sqlite3')
    connection = sqlite3.connect(path, timeout=30)
    connection.execute('PRAGMA journal_mode=WAL')
    connection.execute('PRAGMA synchronous=FULL')
    connection.execute('''CREATE TABLE IF NOT EXISTS transfers (
        operation_id TEXT PRIMARY KEY,
        request_hash TEXT NOT NULL,
        source TEXT NOT NULL,
        destination TEXT NOT NULL,
        amount_atomic TEXT NOT NULL,
        state TEXT NOT NULL CHECK (state IN ('preparing','prepared','relayed')),
        txid TEXT,
        fee_atomic TEXT,
        tx_metadata TEXT,
        tx_key TEXT,
        created_at TEXT NOT NULL,
        relayed_at TEXT,
        subtract_fee INTEGER NOT NULL CHECK (subtract_fee IN (0,1)),
        max_fee_atomic TEXT,
        reserve_address TEXT,
        reserve_amount_atomic TEXT
    )''')
    columns = {row[1] for row in connection.execute('PRAGMA table_info(transfers)')}
    for name in ('max_fee_atomic', 'reserve_address', 'reserve_amount_atomic'):
        if name not in columns:
            connection.execute('ALTER TABLE transfers ADD COLUMN ' + name + ' TEXT')
    return connection


def _request_hash(source, source_user, destination, amount, subtract_fee, max_fee, reserve_return):
    canonical = json.dumps({'source': source, 'source_user_id': source_user, 'destination': destination, 'amount_atomic': amount, 'subtract_fee_from_output': subtract_fee, 'max_fee_atomic': max_fee, 'reserve_return': reserve_return}, sort_keys=True, separators=(',', ':'))
    return hashlib.sha256(canonical.encode()).hexdigest()


def _public_transfer(row):
    return {
        'network': 'mainnet', 'operation_id': row[0], 'source': row[2],
        'destination': json.loads(row[3]), 'amount_atomic': row[4], 'state': row[5],
        'txid': row[6], 'fee_atomic': row[7], 'subtract_fee_from_output': bool(row[12]),
        'max_fee_atomic': row[13], 'reserve_return': ({'address': row[14], 'amount_atomic': row[15]} if row[14] and row[15] else None),
    }


def _destination(value):
    if not isinstance(value, dict) or value.get('kind') not in ('member', 'address'):
        raise ValueError('Invalid transfer destination')
    if value['kind'] == 'member':
        return {'kind': 'member', 'user_id': _user_id(value.get('user_id'))}
    address = str(value.get('address', '')).strip()
    if len(address) < 90 or len(address) > 200 or any(c.isspace() for c in address):
        raise ValueError('Invalid mainnet destination address')
    valid = rpc('member', 'validate_address', {'address': address, 'any_net_type': False, 'allow_openalias': False})
    if valid.get('valid') is not True or valid.get('nettype') != 'mainnet':
        raise ValueError('Destination is not a mainnet address')
    return {'kind': 'address', 'address': address}


def prepare_transfer(data):
    operation_id = str(uuid.UUID(data.get('operation_id')))
    source = data.get('source')
    if source not in WALLET_URLS:
        raise ValueError('Invalid transfer source')
    destination = _destination(data.get('destination'))
    amount = _atomic(data.get('amount_atomic'))
    subtract_fee = data.get('subtract_fee_from_output')
    if type(subtract_fee) is not bool:
        raise ValueError('Fee deduction choice is required')
    max_fee = _atomic(data.get('max_fee_atomic'))
    reserve_return = data.get('reserve_return')
    if reserve_return is not None:
        if source != 'escrow' or not isinstance(reserve_return, dict):
            raise ValueError('Invalid reserve return')
        reserve_return = {
            'address': _destination({'kind': 'address', 'address': reserve_return.get('address')})['address'],
            'amount_atomic': _atomic(reserve_return.get('amount_atomic')),
        }
    source_user = _user_id(data.get('source_user_id')) if source == 'member' else None
    request_hash = _request_hash(source, source_user, destination, amount, subtract_fee, max_fee, reserve_return)
    connection = _journal()
    try:
        existing = connection.execute('SELECT * FROM transfers WHERE operation_id=?', (operation_id,)).fetchone()
        if existing:
            if existing[1] != request_hash:
                raise ValueError('Operation ID was already used for a different transfer')
            if existing[5] in ('prepared', 'relayed'):
                return _public_transfer(existing)
            # A crash during do_not_relay construction cannot have broadcast funds.
            connection.execute('DELETE FROM transfers WHERE operation_id=? AND state=\'preparing\'', (operation_id,))
        destination_record = dict(destination)
        if destination['kind'] == 'member':
            destination_record['address'] = member_address(destination['user_id'], create=True)['address']
        else:
            sync_wallet('member')
        now = datetime.now(timezone.utc).isoformat()
        connection.execute('INSERT INTO transfers(operation_id,request_hash,source,destination,amount_atomic,state,created_at,subtract_fee,max_fee_atomic,reserve_address,reserve_amount_atomic) VALUES(?,?,?,?,?,\'preparing\',?,?,?,?,?)',
                           (operation_id, request_hash, source, json.dumps(destination_record, sort_keys=True), amount, now, int(subtract_fee), max_fee, reserve_return['address'] if reserve_return else None, reserve_return['amount_atomic'] if reserve_return else None))
        connection.commit()
        sync_wallet(source)
        destinations = [{'amount': int(amount), 'address': destination_record['address']}]
        if reserve_return:
            destinations.append({'amount': int(reserve_return['amount_atomic']), 'address': reserve_return['address']})
        params = {
            'destinations': destinations,
            'account_index': 0, 'do_not_relay': True, 'get_tx_key': True,
            'get_tx_hex': False, 'get_tx_metadata': True,
            'subtract_fee_from_outputs': ([1 if reserve_return else 0] if subtract_fee else []),
        }
        if source == 'member':
            params['subaddr_indices'] = [member_address(source_user)['address_index']]
        prepared = rpc(source, 'transfer', params)
        txids = prepared.get('tx_hash_list')
        keys = prepared.get('tx_key_list')
        amounts = prepared.get('amount_list')
        fees = prepared.get('fee_list')
        metadata = prepared.get('tx_metadata_list')
        if not all(isinstance(items, list) and len(items) == 1 for items in (txids, keys, amounts, fees, metadata)):
            raise ValueError('Unexpected transfer construction response')
        total_amount = int(amount) + (int(reserve_return['amount_atomic']) if reserve_return else 0)
        if not TXID.fullmatch(txids[0]) or int(amounts[0]) != total_amount or int(fees[0]) <= 0 or not metadata[0]:
            raise ValueError('Invalid transfer construction')
        if int(fees[0]) > int(max_fee):
            raise ValueError('Prepared network fee exceeds this order reserve cap')
        connection.execute('UPDATE transfers SET state=\'prepared\',txid=?,fee_atomic=?,tx_metadata=?,tx_key=? WHERE operation_id=? AND state=\'preparing\'',
                           (txids[0], str(fees[0]), metadata[0], keys[0], operation_id))
        connection.commit()
        rpc(source, 'store')
        row = connection.execute('SELECT * FROM transfers WHERE operation_id=?', (operation_id,)).fetchone()
        return _public_transfer(row)
    finally:
        connection.close()


def _transfer_by_txid(source, txid):
    try:
        result = rpc(source, 'get_transfer_by_txid', {'txid': txid})
        transfer = result.get('transfer')
        return transfer if isinstance(transfer, dict) else None
    except ValueError:
        return None


def relay_transfer(data):
    operation_id = str(uuid.UUID(data.get('operation_id')))
    connection = _journal()
    try:
        row = connection.execute('SELECT * FROM transfers WHERE operation_id=?', (operation_id,)).fetchone()
        if not row or row[5] not in ('prepared', 'relayed'):
            raise ValueError('Transfer is not ready to relay')
        if row[5] == 'relayed':
            return _public_transfer(row)
        source, txid, metadata = row[2], row[6], row[8]
        sync_wallet(source)
        existing = _transfer_by_txid(source, txid)
        if not existing:
            try:
                rpc(source, 'relay_tx', {'hex': metadata})
            except ValueError:
                # Never construct another transaction. Retrying uses this exact metadata.
                existing = _transfer_by_txid(source, txid)
                if not existing:
                    raise ValueError('Relay outcome is uncertain; retry the same operation') from None
        connection.execute('UPDATE transfers SET state=\'relayed\',relayed_at=? WHERE operation_id=? AND state=\'prepared\'',
                           (datetime.now(timezone.utc).isoformat(), operation_id))
        connection.commit()
        rpc(source, 'store')
        row = connection.execute('SELECT * FROM transfers WHERE operation_id=?', (operation_id,)).fetchone()
        return _public_transfer(row)
    finally:
        connection.close()


def transfer_status(data):
    operation_id = str(uuid.UUID(data.get('operation_id')))
    connection = _journal()
    try:
        row = connection.execute('SELECT * FROM transfers WHERE operation_id=?', (operation_id,)).fetchone()
        if not row:
            raise ValueError('Unknown transfer operation')
        result = _public_transfer(row)
        if row[5] == 'relayed':
            transfer = _transfer_by_txid(row[2], row[6])
            if not transfer:
                raise ValueError('Relayed transaction is unavailable; retry status')
            result['transfer'] = {key: transfer.get(key) for key in (
                'txid', 'amount', 'fee', 'confirmations', 'height', 'timestamp', 'unlock_time', 'type', 'pending', 'failed'
            )}
            info = daemon_identity()
            unlock_time = transfer.get('unlock_time', 0)
            if type(unlock_time) is not int:
                raise ValueError('Invalid transfer unlock time')
            locked = unlock_time > int(datetime.now(timezone.utc).timestamp()) if unlock_time >= 500000000 else unlock_time > info['height'] - 1
            result['transfer']['chain_height'] = info['height']
            result['transfer']['unlocked'] = not locked
        return result
    finally:
        connection.close()


def member_snapshot(user_id):
    account = member_address(user_id)
    before = daemon_identity()
    wallet_height = rpc('member', 'get_height')['height']
    transfers = rpc('member', 'get_transfers', {
        'in': True, 'pool': True, 'failed': True, 'out': True, 'pending': True,
        'account_index': 0, 'subaddr_indices': [account['address_index']],
    })
    after = daemon_identity()
    if after['height'] != before['height'] or after.get('top_block_hash') != before.get('top_block_hash'):
        raise ValueError('Chain changed during snapshot')
    buckets = ('in', 'pool', 'failed', 'out', 'pending')
    if any(key in transfers and not isinstance(transfers[key], list) for key in buckets):
        raise ValueError('Invalid transfer snapshot')
    return {
        'network': 'mainnet', 'wallet_address': account['wallet_address'],
        'chain_height': before['height'], 'wallet_height': wallet_height,
        'transfers': {key: transfers.get(key, []) for key in buckets},
    }


def handle_action(data):
    if not isinstance(data, dict) or data.get('method') not in METHODS:
        raise ValueError('Method not allowed')
    method = data['method']
    if method == 'ensure_member_address':
        return member_address(_user_id(data.get('user_id')), create=True)
    if method == 'member_snapshot':
        return member_snapshot(_user_id(data.get('user_id')))
    if method == 'service_address':
        return service_address(data.get('wallet'))
    if method == 'quote_network_fee':
        return quote_network_fee()
    if method == 'prepare_transfer':
        return prepare_transfer(data)
    if method == 'relay_transfer':
        return relay_transfer(data)
    return transfer_status(data)


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass  # Never log credentials, addresses, transaction details or request bodies.

    def respond(self, status, data):
        body = json.dumps(data).encode()
        self.send_response(status)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        token = os.environ.get('MONERO_MAINNET_BRIDGE_TOKEN', '')
        supplied = self.headers.get('Authorization', '')
        if len(token) < 32 or not hmac.compare_digest(supplied.encode(), ('Bearer ' + token).encode()):
            self.respond(401, {'error': 'Unauthorized'})
            return
        try:
            size = int(self.headers.get('Content-Length', '0'))
            if self.path != '/' or size < 1 or size > 16384:
                raise ValueError('Invalid request')
            data = json.loads(self.rfile.read(size))
            with LOCK:
                result = handle_action(data)
        except Exception:
            self.respond(503, {'error': 'Mainnet escrow service unavailable'})
            return
        self.respond(200, result)


if __name__ == '__main__':
    if len(os.environ.get('MONERO_MAINNET_BRIDGE_TOKEN', '')) < 32:
        raise SystemExit('Configure a mainnet bridge token of at least 32 characters.')
    daemon_url()
    for name in WALLET_URLS:
        wallet_url(name)
    journal = _journal()
    journal.close()
    ThreadingHTTPServer(('127.0.0.1', 18084), Handler).serve_forever()
