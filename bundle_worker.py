#!/usr/bin/env python3
from pathlib import Path
import base64,json
r=Path(__file__).parent
source=(r/'worker_core.js').read_text().replace('__WASM_DATA__',base64.b64encode((r/'assets/kestrel.wasm').read_bytes()).decode('ascii'))
(r/'assets/worker_bundle.js').write_text('/* Generated standalone offline worker bundle, no external network requests. */\nconst KESTREL_WORKER_SOURCE = '+json.dumps(source,separators=(',',':'))+';\n')
print('Worker bundle bytes:',(r/'assets/worker_bundle.js').stat().st_size)
