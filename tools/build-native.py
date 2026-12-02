"""Stage native source and built web resources with external DCloud SDKs."""
from pathlib import Path
import argparse,json,os,shutil,subprocess,sys
ROOT=Path(__file__).resolve().parents[1]
p=argparse.ArgumentParser(description=__doc__);p.add_argument('platform',choices=['android','ios']);p.add_argument('--stage-only',action='store_true');a=p.parse_args()
release=json.loads((ROOT/'tools/garden/release.json').read_text());www=ROOT/'.build/mobile'/release['version']/'www'
if not (www/'manifest.json').is_file():raise SystemExit('Build app-plus resources first: python3 tools/build.py app-plus')
sdk=Path(os.environ.get('DCLOUD_ANDROID_LIBS_DIR' if a.platform=='android' else 'DCLOUD_IOS_SDK_DIR','')).expanduser()
if not sdk.is_dir() or str(sdk)=='.':raise SystemExit('Set the external DCloud SDK directory documented in docs/build.md')
stage=ROOT/'.build/native'/a.platform
if stage.exists():shutil.rmtree(stage)
project=stage if a.platform=='android' else stage/'HBuilder-Hello'
shutil.copytree(ROOT/'mobile/native'/a.platform,project)
if a.platform=='android':
 (project/'app/libs').symlink_to(sdk,target_is_directory=True)
 dest=project/'app/src/main/assets/apps/__UNI__E79D76D/www'
else:
 (stage/'SDK').symlink_to(sdk,target_is_directory=True)
 dest=project/'Pandora/apps/__UNI__E79D76D/www'
shutil.copytree(www,dest,dirs_exist_ok=True)
print('Native project staged:',project)
if not a.stage_only:
 env={**os.environ,'GRADLE_USER_HOME':str(ROOT/'.local/gradle'),'ANDROID_USER_HOME':str(ROOT/'.local/android')}
 if a.platform=='android':subprocess.run(['bash','gradlew',':app:assembleDebug','--console=plain'],cwd=project,env=env,check=True)
 else:raise SystemExit('Open the staged Xcode project after pod install; signing is configured by its developer.')
