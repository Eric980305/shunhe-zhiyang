"""Start only this checkout's backend and isolated data directory."""
from pathlib import Path
import argparse,os,subprocess,sys
ROOT=Path(__file__).resolve().parents[1]
p=argparse.ArgumentParser(description=__doc__);p.add_argument('--port',type=int,default=18185);a=p.parse_args()
env=os.environ.copy();env['PYTHONPATH']=os.pathsep.join([str(ROOT/'backend/src'),str(ROOT/'packages'),env.get('PYTHONPATH','')]);env.setdefault('WELLNESS_DATA_ROOT',str(ROOT/'var/backend'));env['PYTHONDONTWRITEBYTECODE']='1'
raise SystemExit(subprocess.call([sys.executable,'-m','uvicorn','wellness_backend.main:app','--host','127.0.0.1','--port',str(a.port)],cwd=ROOT/'backend',env=env))
