import concurrent.futures
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
from urllib.parse import quote

episode, size_arg, output_arg = sys.argv[1:]
size = int(size_arg)
output = Path(output_arg)
name = f'Haibane Renmei - S01E{episode}.mkv'
item = 'haibane-renmei_202606'
archive_path = f'/34/items/{item}/{quote(name)}'
mirrors = (
    f'https://ia601407.us.archive.org{archive_path}',
    f'https://ia801407.us.archive.org{archive_path}',
    f'https://archive.org/download/{item}/{quote(name)}',
)
chunk_size = 24 * 1024 * 1024
ranges = [(index, offset, min(offset + chunk_size, size) - 1)
          for index, offset in enumerate(range(0, size, chunk_size))]
with output.open('wb') as stream, tempfile.TemporaryDirectory() as temporary:
    stream.truncate(size)
    def get_chunk(entry):
        index, start, end = entry
        length = end - start + 1
        path = Path(temporary) / str(index)
        expected = f'bytes {start}-{end}/{size}'
        for retry in range(6):
            url = mirrors[(index + retry) % len(mirrors)]
            response = subprocess.run([
                'curl','-fLsS','--connect-timeout','12','--max-time','105','--max-filesize',str(length),
                '--range',f'{start}-{end}','--dump-header','-','--output',str(path),url,
            ],capture_output=True,text=True)
            served = re.findall(r'^Content-Range:[ \t]*(.+?)\s*$',response.stdout,re.I|re.M)
            if (response.returncode == 0 and served and served[-1] == expected and
                path.exists() and path.stat().st_size == length):
                payload = path.read_bytes()
                written = os.pwrite(stream.fileno(),payload,start)
                if written != len(payload):
                    raise RuntimeError(f'Incomplete disk write at {start}')
                return length
        raise RuntimeError(f'Could not download validated Archive range {start}-{end}')
    total = 0
    with concurrent.futures.ThreadPoolExecutor(max_workers=10) as pool:
        for future in concurrent.futures.as_completed([pool.submit(get_chunk, entry) for entry in ranges]):
            count=future.result()
            if (total + count) // (128 * 1024 * 1024) > total // (128 * 1024 * 1024):
                print(f'Archive bytes verified: {total+count}/{size}',flush=True)
            total += count
    if total!=size:
        raise RuntimeError('Archive byte count mismatch')
