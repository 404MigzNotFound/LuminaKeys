"""Pack the pinned, MIT-licensed CREPE tiny network for on-device inference."""
import bz2
import hashlib
import io
import os
import time
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.request import urlopen

import h5py

url = 'https://raw.githubusercontent.com/marl/crepe/models/model-tiny.h5.bz2'
digest = '9c1d76d405674d2327f5636347d07f551dfd11c6acc0475b7fd85082cdab0add'
local = os.environ.get('CREPE_ARCHIVE')
if local:
    archive = Path(local).read_bytes()
else:
    # Parallel hosted runners can hit the origin's connection limit.
    # Retry transient network failures only. Never retry a bad checksum.
    for attempt in range(4):
        try:
            with urlopen(url, timeout=90) as response:
                archive = response.read()
            break
        except (URLError, TimeoutError) as error:
            if isinstance(error, HTTPError) and error.code not in (408, 429, 500, 502, 503, 504):
                raise
            if attempt == 3:
                raise
            time.sleep(2 ** (attempt + 1))
if hashlib.sha256(archive).hexdigest() != digest:
    raise ValueError('Unexpected CREPE model revision')

packed = bytearray()
with h5py.File(io.BytesIO(bz2.decompress(archive)), 'r') as model:
    def append(group, *names):
        tensors = next(iter(model[group].values()))
        for name in names:
            packed.extend(tensors[name + ':0'][...].astype('<f4').tobytes())

    for i in range(1, 7):
        append(f'conv{i}', 'kernel', 'bias')
        append(f'conv{i}-BN', 'moving_mean', 'moving_variance', 'beta', 'gamma')
    append('classifier', 'kernel', 'bias')

Path('public/voice-tiny.bin').write_bytes(packed)
