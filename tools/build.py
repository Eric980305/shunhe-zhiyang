"""Build client resources without changing any installed app or service."""
from pathlib import Path
import argparse,json,os,subprocess,sys
ROOT=Path(__file__).resolve().parents[1]
p=argparse.ArgumentParser(description=__doc__);p.add_argument('platform',choices=['h5','mp-weixin','app-plus','all']);a=p.parse_args()
for platform in (['h5','mp-weixin','app-plus'] if a.platform=='all' else [a.platform]):
 subprocess.run([sys.executable,str(ROOT/'tools/garden/build-client.py'),platform],cwd=ROOT,check=True,env={**os.environ,'PYTHONDONTWRITEBYTECODE':'1'})

 # Standard uni-app preview location is a zero-copy, ignored alias.
 if platform in ['h5','mp-weixin']:
  release=json.loads((ROOT/'tools/garden/release.json').read_text())
  alias=ROOT/'mobile/unpackage/dist/build'/platform
  alias.parent.mkdir(parents=True,exist_ok=True)
  if not alias.exists():alias.symlink_to(os.path.relpath(ROOT/'.build/mobile'/release['version']/platform,alias.parent),target_is_directory=True)
