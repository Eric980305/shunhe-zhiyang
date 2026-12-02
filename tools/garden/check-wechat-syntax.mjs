// Parse the complete exported program with the preview-compatible grammar.
import {createRequire} from 'node:module'
import {readdirSync,readFileSync,statSync,writeFileSync} from 'node:fs'
import {resolve,join,relative} from 'node:path'
import {pathToFileURL} from 'node:url'
const require=createRequire(resolve(process.env.LEARNING_COMPILER_DIR || '/Applications/HBuilderX.app/Contents/HBuilderX/plugins/uniapp-cli-vite','package.json'))
const {parse}=require('acorn')
const {transformSync}=require('esbuild')

export function checkWechatSyntax(directory){
 const failures=[];let files=0
 function visit(folder){
  for(const name of readdirSync(folder)){
   const file=join(folder,name)
   if(statSync(file).isDirectory())visit(file)
   else if(name.endsWith('.js')){
    files++
    try{parse(readFileSync(file,'utf8'),{ecmaVersion:2018,sourceType:'script'})}
    catch(error){failures.push({file:relative(directory,file),line:error.loc?.line,column:error.loc?.column,message:error.message})}
   }
  }
 }
 visit(directory)
 if(!files)throw Error('Missing compiled WeChat JavaScript')
 return {passed:failures.length===0,ecmaVersion:2018,files,failures}
}

export function lowerWechatSyntax(directory){
 const before=checkWechatSyntax(directory),changes=[]
 // Convert only incompatible final chunks. Validate every replacement before
 // writing any file; valid chunks stay byte-identical. This runs after all
 // compiler/minifier plugins, so later compression cannot restore ?? syntax.
 for(const failure of before.failures){
  const file=join(directory,failure.file),source=readFileSync(file,'utf8')
  const {code}=transformSync(source,{target:'es2018',charset:'utf8',minifyWhitespace:true,minifySyntax:true,minifyIdentifiers:false,legalComments:'inline'})
  parse(code,{ecmaVersion:2018,sourceType:'script'})
  changes.push({file:failure.file,beforeBytes:Buffer.byteLength(source),afterBytes:Buffer.byteLength(code),code})
 }
 for(const item of changes)writeFileSync(join(directory,item.file),item.code)
 return {target:'es2018',convertedFiles:changes.length,changes:changes.map(({code,...item})=>item)}
}

if(process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 const directory=resolve(process.argv.slice(2).find(arg=>!arg.startsWith('--')))
 const lowering=process.argv.includes('--lower')?lowerWechatSyntax(directory):undefined
 const result={...checkWechatSyntax(directory),lowering};console.log(JSON.stringify(result,null,2))
 if(!result.passed)process.exitCode=1
}
