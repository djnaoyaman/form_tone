"""Compare the complete docs publication tree to exact Pages releases before and after merge."""
import concurrent.futures as cf
import hashlib
import os
from pathlib import Path
import subprocess
import sys
import time
from urllib.parse import quote
from urllib.request import Request,urlopen
import json
from publish_guard import files, norm_config, public_paths

repo=os.environ['GITHUB_REPOSITORY']
name=repo.split('/')[1]
assert repo.startswith('djnaoyaman/')
preflight = sys.argv[1:] == ['--preflight']
assert preflight or not sys.argv[1:], 'unexpected arguments'
event = json.loads(Path(os.environ['GITHUB_EVENT_PATH']).read_text())
head = os.environ['GITHUB_SHA']
assert subprocess.check_output(['git','rev-parse','HEAD'], text=True).strip() == head
if preflight:
    assert os.environ['GITHUB_EVENT_NAME'] == 'pull_request'
    pr = event['pull_request']
    assert pr['base']['ref'] == 'main'
    sha = pr['base']['sha']
    assert subprocess.check_output(['git','rev-parse','HEAD^1'], text=True).strip() == sha
else:
    assert os.environ['GITHUB_EVENT_NAME'] == 'push'
    sha = head
    assert event['after'] == sha
config=Path(__file__).with_name('publication.json')
cfg=json.loads(config.read_text()) if config.exists() else {}
prefix='https://djnaoyaman.github.io/'+(name+'/' if name!='djnaoyaman.github.io' else '')
assert cfg.get('site_url',prefix)==prefix
paths=['index.html','sitemap.xml']
if name=='kikizake-university':
    paths+=['radio/index.html','essays/index.html','essays/e13/index.html','radio/shiwa-kingyo-logo.png','radio/mineralion-logo.png','directory.js','mina.js']
if name=='tetsugaku-collection': paths+=['collection.js','routes.js','prints/gate.webp']
paths+=cfg.get('live_samples',[])
public_root, _ = norm_config(cfg)
assert public_root == 'docs' and not cfg.get('exclude'), 'this full-tree contract requires an unexcluded docs root'

def validate_inventory(tracked):
    # .nojekyll is the deployment marker, not a public content file.
    marker = public_root + '/.nojekyll'
    assert marker in tracked, 'exact static Pages publication requires .nojekyll'
    raw = {p[len(public_root)+1:] for p in tracked if p.startswith(public_root + '/') and p != marker}
    protected = set(public_paths(tracked, public_root, cfg.get('exclude', [])))
    assert raw and raw == protected, 'unclassified public files: ' + repr(sorted(raw - protected))
    assert set(paths) <= protected, 'required live samples absent: ' + repr(sorted(set(paths) - protected))
    return protected

def inventory(ref):
    return validate_inventory(files(ref))

def test_inventory():
    # The full inventory must reject omissions rather than silently reduce coverage.
    synthetic = {public_root + '/' + p: 'blob' for p in paths}
    synthetic[public_root + '/.nojekyll'] = 'blob'
    synthetic[public_root + '/separate-page.html'] = 'blob'
    assert 'separate-page.html' in validate_inventory(synthetic)
    invalid = [
        dict(synthetic, **{public_root + '/unclassified.bin': 'blob'}),
        {p: h for p, h in synthetic.items() if p != public_root + '/index.html'},
        {p: h for p, h in synthetic.items() if p != public_root + '/.nojekyll'},
    ]
    for case in invalid:
        try:
            validate_inventory(case)
        except AssertionError:
            continue
        raise AssertionError('invalid publication inventory was accepted')
    print('Full inventory self-test PASS: additive file, unknown type, missing sample, missing deployment marker', flush=True)

test_inventory()

# Validate the candidate and the exact previous deployed tree separately on PRs.
candidate_paths = inventory(head)
release_paths = inventory(sha)
print(f'Candidate public inventory: {len(candidate_paths)}; release inventory: {len(release_paths)}', flush=True)
paths = sorted(release_paths)
expected = {}
for p in paths:
    assert not p.startswith('/') and '..' not in Path(p).parts
    data = subprocess.check_output(['git', 'show', f'{sha}:{public_root}/{p}'])
    expected[p] = hashlib.sha256(data).digest()
def match(p):
    url=prefix+quote(p.removesuffix('index.html') if Path(p).name=='index.html' else p)
    try:
        with urlopen(Request(url,headers={'Cache-Control':'no-cache','User-Agent':'MINA-publication-check/2'}),timeout=12) as result:
            return result.status==200 and result.url==url and hashlib.sha256(result.read()).digest()==expected[p]
    except (OSError,ValueError) as e:
        print(p,str(e))
        return False

def api(path):
    request=Request('https://api.github.com/repos/'+repo+'/'+path,
                    headers={'Authorization':'Bearer '+os.environ['GH_TOKEN'],
                             'Cache-Control':'no-cache'})
    with urlopen(request,timeout=15) as response:
        return json.load(response)

def confirm_pages(previous=None):
    for attempt in range(24):
        if attempt:
            time.sleep(10)
        if api('branches/main')['commit']['sha']!=sha:
            raise SystemExit('main moved during public verification')
        runs=api('actions/runs?branch=main&event=dynamic&per_page=20')['workflow_runs']
        pages=[r for r in runs if r['path']=='dynamic/pages/pages-build-deployment' and r['head_branch']=='main']
        if not pages or pages[0]['head_sha']!=sha:
            if previous or any(r['head_sha']==sha for r in pages):
                raise SystemExit('Pages release was superseded')
            continue
        run=pages[0]
        if run['status']!='completed':
            if previous:
                raise SystemExit('Pages restarted during public verification')
            continue
        identity=(run['id'],run['run_attempt'])
        if run['conclusion']!='success' or (previous and identity!=previous):
            raise SystemExit('Unsuccessful or changed Pages release '+run['html_url'])
        jobs=api(f"actions/runs/{run['id']}/attempts/{run['run_attempt']}/jobs")['jobs']
        if not any(j['name']=='deploy' and j['conclusion']=='success' and j['head_sha']==sha for j in jobs):
            raise SystemExit('Missing successful Pages deploy job for '+sha)
        print('Pages published',sha,run['html_url'],flush=True)
        return identity
    raise SystemExit('Pages deployment not confirmed for '+sha)

release=confirm_pages()
pending=set(paths)
with cf.ThreadPoolExecutor(max_workers=4) as pool:
    for delay in [0,10,20,30,45,60,75]:
        time.sleep(delay)
        queued=sorted(pending)
        for p,ok in zip(queued,pool.map(match,queued)):
            if ok: pending.remove(p)
        if not pending: break
        print('Waiting for Pages:',sorted(pending),flush=True)
confirm_pages(release)
summary=f"Public files matching {sha[:12]} ({'preflight' if preflight else 'post-push'}): {len(expected)-len(pending)}/{len(expected)}"
print(summary)
with open(os.environ['GITHUB_STEP_SUMMARY'],'a') as f:
    print(summary,file=f)
    for p in sorted(expected):print('-',p,'(pending)' if p in pending else '(verified)',file=f)
if pending: raise SystemExit('Check the Pages deployment and current main before reverting any change.')
