"""Keep each component's exact icon glyphs in a pinned WeChat-only TTF subset."""
import hashlib,json,re,shutil

def stage_icon_font(stage,root):
    package=root/'tools/garden/packaging'
    spec=json.loads((package/'uniicons-mini.json').read_text())
    sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
    for item in spec['fonts']:
        font=package/item['file']
        assert font.stat().st_size==item['bytes']<12000 and sha(font)==item['sha256'],'Invalid reviewed icon font'
        points={int(cp,16) for cp in re.findall(r'\\u([0-9a-fA-F]{4})',(root/item['component']).read_text().split('</script>')[0])}
        assert points==set(item['codePoints']),'Icon map changed: regenerate and verify the exact font subset'
        assert sha(root/'mobile'/item['target'])==spec['originalSha256'],'Original font changed; reverify the full font'
    for item in spec['fonts']:
        shutil.copyfile(package/item['file'],stage/item['target'])
    return {'glyphs':len({cp for item in spec['fonts'] for cp in item['codePoints']}),'fonts':[{'file':item['file'],'glyphs':len(item['codePoints']),'bytes':item['bytes']} for item in spec['fonts']],'fontFormat':'TrueType'}
