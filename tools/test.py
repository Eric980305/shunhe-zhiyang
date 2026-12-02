"""Run the active source/build checks without old repositories or live providers."""
from pathlib import Path
import argparse,os,subprocess,sys
R=Path(__file__).resolve().parents[1]
p=argparse.ArgumentParser(description=__doc__);p.add_argument('scope',choices=['all','mobile','backend','services'],default='all',nargs='?');a=p.parse_args()
env={k:v for k,v in os.environ.items() if k.lower() not in {'http_proxy','https_proxy','all_proxy'}}
env.update(PYTHONDONTWRITEBYTECODE='1',PYTHONPATH=str(R/'backend/src')+os.pathsep+str(R/'packages'),WELLNESS_MP_BUILD_QA='1',NO_PROXY='localhost,127.0.0.1')
if a.scope in ['all','backend']:
 subprocess.run([sys.executable,'-m','pytest','-q','tests','admin-console/tests','-o','cache_dir='+str(R/'.local/pytest-backend')],cwd=R/'backend',env=env,check=True)
if a.scope in ['all','services']:
 subprocess.run([sys.executable,'-m','pytest','-q','tools/garden/tests','services/video-library/test_video_library.py','services/android-updates/test_scan_releases.py','-o','cache_dir='+str(R/'.local/pytest-services')],cwd=R,env=env,check=True)
if a.scope in ['all','mobile']:
 tests=sorted((R/'mobile/tests').glob('*.test.mjs'))+sorted((R/'tools/garden/tests').glob('*.test.mjs'))
 subprocess.run(['node','--test','--test-concurrency=1','--test-timeout=15000',*[str(p) for p in tests]],cwd=R,env=env,check=True)
