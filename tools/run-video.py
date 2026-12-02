"""Run this checkout's video service; no launchd registration or volume changes."""
from pathlib import Path
import argparse,os,subprocess,sys
ROOT=Path(__file__).resolve().parents[1]
p=argparse.ArgumentParser(description=__doc__);p.add_argument('--port',type=int,default=18186);p.add_argument('--root',type=Path,required=True);p.add_argument('--playback-cache',type=Path,required=True);a=p.parse_args()
args=[sys.executable,str(ROOT/'services/video-library/video_library.py'),'serve','--host','127.0.0.1','--port',str(a.port),'--root',str(a.root),'--playback-cache',str(a.playback_cache),'--cache',str(ROOT/'var/cache/video-library'),'--catalog',str(ROOT/'var/cache/video-library/catalog.json'),'--web-root',str(ROOT/'.build/mobile/3.0.45/h5'),'--prepare-media','off']
raise SystemExit(subprocess.call(args,cwd=ROOT,env={**os.environ,'PYTHONDONTWRITEBYTECODE':'1'}))
