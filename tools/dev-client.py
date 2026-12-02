"""Run a separate local H5 development origin without touching the old app."""
from pathlib import Path
import argparse,os,subprocess
R=Path(__file__).resolve().parents[1]
p=argparse.ArgumentParser(description=__doc__)
p.add_argument('--port',type=int,default=15173);p.add_argument('--api-port',type=int,default=18185);p.add_argument('--video-port',type=int,default=18186)
a=p.parse_args()
compiler=Path(os.environ.get('LEARNING_COMPILER_DIR','/Applications/HBuilderX.app/Contents/HBuilderX/plugins/uniapp-cli-vite'))
node=os.environ.get('LEARNING_NODE',str(compiler.parent/'node/node'))
env={**os.environ,'LEARNING_COMPILER_DIR':str(compiler),'UNI_INPUT_DIR':str(R/'mobile'),'VITE_ROOT_DIR':str(R/'mobile'),'UNI_OUTPUT_DIR':str(R/'.build/dev-h5'),'VITE_WELLNESS_API_BASE':f'http://127.0.0.1:{a.api_port}/api/v1','VITE_WELLNESS_VIDEO_BASE':f'http://127.0.0.1:{a.video_port}'}
raise SystemExit(subprocess.call([node,str(compiler/'node_modules/@dcloudio/vite-plugin-uni/bin/uni.js'),'-p','h5','--host','127.0.0.1','--port',str(a.port),'--config',str(R/'tools/build/client-vite.config.mjs')],cwd=compiler,env=env))
