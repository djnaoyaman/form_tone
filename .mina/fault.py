"""Exercise the actual generator and prove drift in committed output fails the check."""
import json
from pathlib import Path
from publish_guard import rebuild
cfg=json.loads(Path(__file__).with_name('publication.json').read_text())
cfg['build_commands']=[['python3','-c',"from pathlib import Path; Path('docs/index.html').write_text('lost')"]]
try:rebuild(cfg,'HEAD')
except ValueError as exc:
    assert 'non-reproducible build' in str(exc) and 'index.html' in str(exc)
    print('Rejected injected output loss')
else:raise SystemExit('drift accepted')
