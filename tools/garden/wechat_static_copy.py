"""Store Chinese identity text once; preserve the exact exported dictionary."""
import json

def stage_chinese_copy(stage,root):
    name='pages/herb-garden/editions/zh-CN.js'
    source=(root/'mobile'/name).read_text()
    assert source.startswith('export default '),'Unrecognized reviewed dictionary'
    values=json.loads(source[len('export default '):].strip().rstrip(';'))
    assert all(key==value and key!='__proto__' for key,value in values.items()),'Chinese dictionary is no longer an identity mapping'
    keys=json.dumps(list(values),ensure_ascii=False,separators=(',',':')).replace('\u2028','\\u2028').replace('\u2029','\\u2029')
    result='const copy={};'+keys+'.forEach(function(key){copy[key]=key});export default copy;\n'
    (stage/name).write_text(result)
    return {'entries':len(values),'originalBytes':len(source.encode()),'stagedBytes':len(result.encode()),'valuesChanged':False}
