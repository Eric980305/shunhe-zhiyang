// Optional rendered regression: all API and external requests use synthetic fixtures.
// Serve a production Web build locally; this test never submits to the real backend.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const root = process.env.WELLNESS_QA_OUTPUT || require('node:path').join(require('node:os').tmpdir(), 'wellness-controls-browser');
const base = new URL(process.env.WELLNESS_WEB_QA_URL || 'http://127.0.0.1:4181/');
const chat='11111111-1111-4111-8111-111111111111', source='22222222-2222-4222-8222-222222222222', turn='33333333-3333-4333-8333-333333333333';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
test('Consultation controls work with synthetic HTTP fixtures on three viewport sizes', {skip:process.env.WELLNESS_CONTROLS_BROWSER_QA !== '1',timeout:120000}, async t=>{
 assert.ok(['localhost','127.0.0.1','[::1]'].includes(base.hostname), 'Serve a local production Web build for this test');
 fs.mkdirSync(root,{recursive:true});
 const {chromium}=require(process.env.PLAYWRIGHT_MODULE || 'playwright');
 const browser=await chromium.launch({channel:'chrome',headless:true}); t.after(()=>browser.close()); const reports=[];
 for(const cfg of [{name:'mobile-zh',width:390,height:844,locale:'zh-CN',mobile:true},{name:'small-zh',width:320,height:667,locale:'zh-CN',mobile:true},{name:'desktop-en',width:1280,height:900,locale:'en-US',mobile:false}]){
  const en=cfg.locale==='en-US'; const context=await browser.newContext({viewport:{width:cfg.width,height:cfg.height},locale:cfg.locale,isMobile:cfg.mobile,hasTouch:cfg.mobile}); const page=await context.newPage(); const errors=[]; const sent=[]; let cancelled=0, removed=0, activeTurn=turn, accepted=0, statusReads=0, rejectNext=false, finishNext=false;
  let holdCompletionRead=false, waitingForCompletion, releaseCompletion;
  const completionRead=new Promise(resolve=>{waitingForCompletion=resolve});
  const completionReady=new Promise(resolve=>{releaseCompletion=resolve});
  await context.grantPermissions(['clipboard-read','clipboard-write'],{origin:base.origin});
  const openActions=async bubble=>{
   await page.getByText(en?'Copied':'已复制',{exact:true}).waitFor({state:'hidden'});
   await page.getByText(en?'Copy':'复制',{exact:true}).waitFor({state:'hidden'});
   await bubble.scrollIntoViewIfNeeded();
   if(cfg.mobile){const box=await bubble.boundingBox(),frame=await page.locator('.conversation').boundingBox(),cdp=await context.newCDPSession(page);await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:box.x+25,y:Math.max(box.y,frame.y)+25}]});await sleep(650);await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});}
   else await bubble.click({button:'right'});
  };
  const user={id:'fixture-owner',username:'fixture',nickname:'清风小鹿',saveConsultations:true,hasAvatar:false};
  let state={id:chat,title:en?'Everyday wellness':'日常养生',updatedAt:Date.now(),settings:{expertId:'integrative'},pending:null,messages:[{id:source+'-user',role:'user',content:en?'How can I eat in moderation?':'饮食有节，具体在三餐中怎么做？'},{id:source+'-assistant',role:'assistant',content:(en?'Eat regular meals.\n\n1. Breakfast: start gently.\n2. Lunch: adjust portions to your activity.\n3. Dinner: keep it comfortable.\n\n':'“饮食有节”不是吃得越少越好，而是三餐规律。\n\n1. 早餐：温和启动。\n2. 午餐：作为三餐主体。\n3. 晚餐：比午餐清简。\n\n').repeat(25),sources:[],processing:{evidenceStatus:'retrieved'}}]};
  const originalQuestion=state.messages[0].content; const originalAnswer=state.messages[1].content;
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',message=>{
   const expectedRejection=message.text().includes('422')&&message.location().url.includes('/api/v1/chat/tasks');
   if(message.type()==='error'&&!expectedRejection)errors.push(message.text());
  });
  await page.route('**/*',async route=>{
   const url=new URL(route.request().url()); if(url.origin===base.origin && !url.pathname.includes('/api/v1/')) return route.continue();
   if(!url.pathname.includes('/api/v1/'))return route.fulfill({status:204,body:''});
   const method=route.request().method(),path=url.pathname.split('/api/v1')[1]; let response={},status=200;
   if(method==='OPTIONS')return route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'*'}});
   if(path==='/auth/me')response={user};
   else if(path==='/auth/health-memory')response={healthMemory:{notes:'',revision:0,updatedAt:null},profileUpdate:null};
   else if(path.startsWith('/bootstrap'))response={};
   else if(path==='/conversations'&&method==='GET')response={conversations:state.messages.length?[{id:chat,title:state.title,expertId:'integrative',updatedAt:Date.now()}]:[],nextOffset:null};
   else if(path===`/conversations/${chat}`&&method==='GET'){
    statusReads++;
    if(holdCompletionRead&&state.pending&&url.searchParams.get('waitMs')==='10000'){
     waitingForCompletion();await completionReady;
    }
    response={conversation:structuredClone(state)};
   }
   else if(path==='/chat/tasks'&&method==='POST'){
    const body=route.request().postDataJSON();sent.push(body);
    if(rejectNext){rejectNext=false;return route.fulfill({status:422,headers:{'access-control-allow-origin':'*'},contentType:'application/json',body:JSON.stringify({detail:[{type:'extra_forbidden',loc:['body','turnId']}]})});}
    activeTurn=body.turnId||turn;
    state.messages.push({id:activeTurn+'-user',role:'user',content:body.question,...(body.quotedMessageId?{quote:{id:source+'-assistant',role:'assistant',content:originalAnswer.slice(0,2000)}}:{})});
    state.pending={stage:finishNext?'queued':'answer',turnId:activeTurn,startedAt:Date.now(),queuePosition:finishNext?2:0,pollAfterMs:1000,safetyNotice:null};
    await sleep(3500); accepted++; status=202; response={state:'running',conversationId:chat,turnId:activeTurn,safetyNotice:null};
   }else if(path===`/conversations/${chat}/turns/${activeTurn}/cancel`){
    cancelled++;state.pending=null;state.messages=state.messages.filter(m=>m.id!==activeTurn+'-assistant');state.messages.find(m=>m.id===activeTurn+'-user').stopped=true;response={conversation:state};
   }else if(path===`/conversations/${chat}/messages/${source}-user`&&method==='DELETE'){
    removed++;state.messages=state.messages.filter(m=>m.id!==source+'-user');response={conversation:state};
   }else {status=404;response={detail:'Unexpected fixture request: '+path};}
   return route.fulfill({status,headers:{'access-control-allow-origin':'*'},contentType:'application/json',body:JSON.stringify(response)});
  });
  await page.goto(base.href); await page.waitForSelector('uni-textarea');
  await page.evaluate(({chat,locale})=>{const put=(key,value)=>localStorage.setItem(key,JSON.stringify({type:'string',data:value}));put('wellness_session','synthetic-browser-session');put('qihe_zhiyang_locale',locale);put('wellness_active_fixture-owner_integrative',chat);}, {chat,locale:cfg.locale});
  await page.reload(); await page.waitForTimeout(300);
  if(!await page.locator(`[id="message-${source}-assistant"] .message-bubble`).isVisible().catch(()=>false)){
   await page.screenshot({path:`${root}/${cfg.name}-failed.png`});throw new Error('Fixture conversation was not restored');
  }
  const bubble=page.locator(`[id="message-${source}-assistant"] .message-bubble`); await openActions(bubble);
  await page.getByText(en?'Copy':'复制',{exact:true}).waitFor();
  const menu=(await page.locator('uni-actionsheet').innerText()).split('\n').map(text=>text.trim()).filter(Boolean);
  assert.deepEqual(menu.slice(0,3),en?['Quote','Copy','Delete']:['引用','复制','删除']);
  await page.screenshot({path:`${root}/${cfg.name}-copy-menu.png`,fullPage:true});
  await page.getByText(en?'Copy':'复制',{exact:true}).click();
  await page.getByText(en?'Copied':'已复制',{exact:true}).waitFor();
  assert.ok(await page.evaluate(async expected=>(await navigator.clipboard.readText())===expected,originalAnswer),'Copy must preserve the complete multiline answer');
  assert.equal(sent.length,0);assert.equal(removed,0);
  await openActions(bubble);
  await page.getByText(en?'Quote':'引用',{exact:true}).click();
  await page.locator('.composer-quote').waitFor();
  await page.getByText(en?'Quote':'引用',{exact:true}).waitFor({state:'hidden'});
  assert.match(await page.locator('.composer-quote').innerText(),en?/Expert answer/:/引用专家回答/);
  const preview=await page.locator('.composer-quote .quote-excerpt').innerText(),quoteBox=await page.locator('.composer-quote').boundingBox();
  assert.ok(Array.from(preview).length<=33);assert.doesNotMatch(preview,/\n/);assert.match(preview,/…$/);assert.ok(quoteBox.height<=60,'A long quote must not cover the conversation');
  await page.screenshot({path:`${root}/${cfg.name}-quote.png`,fullPage:true});
  const q=en?'Explain the quoted advice.':'解释一下引用的建议';
  await page.locator('textarea').fill(q); await page.getByText(en?'Send':'发送',{exact:true}).click();
  await page.getByRole('button',{name:en?'Stop answer':'停止回答',exact:true}).waitFor();
  await page.locator('.progress-title').filter({hasText:en?/^Expert AI is thinking and analyzing\.\.\. \d+s$/:/^行业专家AI正在思考分析中\.\.\. \d+s$/}).waitFor();
  await page.locator('.progress-hint').filter({hasText:en?/expert needs time.*about 30 seconds/:/专家思考、分析和整理.*30秒左右/}).waitFor();
  await page.locator('.message-row-user').getByText(q,{exact:true}).waitFor();await page.waitForFunction(question=>{const frame=document.querySelector('.conversation').getBoundingClientRect(),row=[...document.querySelectorAll('.message-row-user')].find(element=>element.textContent.includes(question)),typing=document.querySelector('.typing-bubble');return row&&typing&&[row,typing].every(element=>{const box=element.getBoundingClientRect();return box.top>=frame.top-1&&box.bottom<=frame.bottom+1;});},q,{timeout:1500});assert.equal(accepted,0);await page.waitForFunction(()=>document.querySelector('textarea').value==='',null,{timeout:800});
  const readsBeforeTimer=statusReads;
  await page.waitForFunction(()=>/\b[1-9]\d*s$/.test(document.querySelector('.progress-title')?.textContent||''),null,{timeout:2500});
  assert.equal(accepted,0,'Seconds must advance before HTTP acceptance');assert.equal(statusReads,readsBeforeTimer,'The local clock must not add status requests');
  await page.screenshot({path:`${root}/${cfg.name}-thinking.png`,fullPage:true});
  await page.getByRole('button',{name:en?'Stop answer':'停止回答',exact:true}).click();
  await page.getByText(en?'Answer stopped':'已停止回答',{exact:true}).waitFor();
  assert.equal(cancelled,1);assert.equal(sent.length,1);assert.equal(sent[0].question,q);assert.equal(sent[0].quotedMessageId,source+'-assistant');
  await page.reload();await page.getByText(en?'Answer stopped':'已停止回答',{exact:true}).waitFor();
  const userBubble=page.locator('.message-bubble').filter({hasText:originalQuestion}); await openActions(userBubble);
  await page.getByText(en?'Copy':'复制',{exact:true}).click();await page.getByText(en?'Copied':'已复制',{exact:true}).waitFor();
  assert.ok(await page.evaluate(async expected=>(await navigator.clipboard.readText())===expected,originalQuestion),'Copy must preserve the user question');
  await openActions(userBubble);
  await page.getByText(en?'Delete':'删除',{exact:true}).click();
  await page.locator('uni-modal').getByText(en?'Delete':'删除',{exact:true}).click();
  await page.waitForTimeout(150); assert.equal(removed,1);assert.equal(await page.getByText(originalQuestion,{exact:true}).count(),0);
  await page.reload();await page.locator(`[id="message-${source}-assistant"] .message-bubble`).waitFor();assert.equal(await page.getByText(originalQuestion,{exact:true}).count(),0);
  const retryQuestion=en?'How can I follow this advice?':'这段建议具体怎么执行？';rejectNext=true;finishNext=true;
  await page.locator('textarea').fill(retryQuestion);await page.getByText(en?'Send':'发送',{exact:true}).click();
  await page.getByText(en?'The question was not submitted. Please try again later.':'问题未提交，请稍后重试。',{exact:true}).waitFor();
  assert.equal(await page.locator('textarea').inputValue(),retryQuestion);assert.equal(sent.length,2);assert.ok(await page.getByText(en?'Send':'发送',{exact:true}).isEnabled());
  await page.getByText(en?'Send':'发送',{exact:true}).click();
  await page.locator('.progress-title').filter({hasText:en?/^Expert AI is thinking and analyzing\.\.\. \d+s$/:/^行业专家AI正在思考分析中\.\.\. \d+s$/}).waitFor();
  assert.equal(await page.locator('.message-row-user').getByText(retryQuestion,{exact:true}).count(),1);
  await page.waitForFunction(question=>{const frame=document.querySelector('.conversation').getBoundingClientRect(),row=[...document.querySelectorAll('.message-row-user')].find(element=>element.textContent.includes(question));if(!row)return false;const box=row.getBoundingClientRect();return box.top>=frame.top-1&&box.bottom<=frame.bottom+1;},retryQuestion,{timeout:1500});
  await page.locator('.typing-bubble').filter({hasText:en?'Queued · Position 2':'排队中 · 第 2 位'}).waitFor();
  await page.locator('.progress-hint').filter({hasText:en?/Your question is queued/:/问题已进入队列/}).waitFor();
  await page.screenshot({path:`${root}/${cfg.name}-queued.png`,fullPage:true});
  state.pending={...state.pending,stage:'answer',startedAt:Date.now()-61000};
  await page.locator('.progress-hint').filter({hasText:en?/longer than usual.*resubmit/:/等待较久.*请勿重复提交/}).waitFor();
  await page.getByRole('button',{name:en?'Stop answer':'停止回答',exact:true}).waitFor();
  await page.screenshot({path:`${root}/${cfg.name}-long-wait.png`,fullPage:true});
  holdCompletionRead=true;
  await Promise.race([completionRead,sleep(2500).then(()=>{throw new Error('Accepted turn did not request bounded completion waiting')})]);
  const readsBeforeCompletion=statusReads,completedAt=Date.now();
  const answer=en?'Synthetic answer: keep meals regular.':'合成测试回答：三餐规律。';state.pending=null;state.messages.push({id:activeTurn+'-assistant',role:'assistant',content:answer,sources:[],processing:{evidenceStatus:'retrieved'}});
  releaseCompletion();
  await page.getByText(answer,{exact:true}).waitFor();assert.equal(sent.length,3);assert.equal(await page.locator('.message-row-user').getByText(retryQuestion,{exact:true}).count(),1);
  const completionDisplayMs=Date.now()-completedAt;assert.ok(completionDisplayMs<900,'A completed answer must not wait for the next one-second poll');assert.equal(statusReads,readsBeforeCompletion);
  await page.reload();await page.getByText(answer,{exact:true}).waitFor();assert.equal(sent.length,3);
  const overflow=await page.evaluate(()=>({page:document.documentElement.scrollWidth>innerWidth,buttons:[...document.querySelectorAll('.composer-row uni-button')].map(e=>{const b=e.getBoundingClientRect();return {x:b.x,y:b.y,width:b.width,height:b.height,right:b.right,bottom:b.bottom}})}));
  assert.equal(overflow.page,false);for(const b of overflow.buttons){assert.ok(b.right<=cfg.width+1&&b.bottom<=cfg.height+1&&b.width>=44&&b.height>=44);}
  assert.deepEqual(errors,[]);await page.screenshot({path:`${root}/${cfg.name}-deleted.png`,fullPage:true});
  for(const [index,expert] of [[1,'healing'],[2,'frontier']]){
   await page.locator('.expert-picker-toggle').click();await page.locator('.expert-option').nth(index).click();
   await page.locator('.expert-training-notice').filter({hasText:en?/has not been trained yet/:/本专家大模型还未训练/}).waitFor();
   await page.reload();await page.locator('.expert-training-notice').waitFor();
   const banner=await page.locator('.expert-training-notice').boundingBox();assert.ok(banner.x>=0&&banner.x+banner.width<=cfg.width+1);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
   await page.screenshot({path:`${root}/${cfg.name}-${expert}-untrained.png`,fullPage:true});
  }
  await page.locator('.expert-picker-toggle').click();await page.locator('.expert-option').nth(0).click();
  await page.locator('.expert-training-notice').waitFor({state:'hidden'});await page.getByText(answer,{exact:true}).waitFor();
  assert.equal(sent.length,3);assert.deepEqual(errors,[]);
  reports.push({scenario:cfg.name,menuOrder:menu.slice(0,3),completeAnswerCopied:true,userQuestionCopied:true,stop:true,quote:true,quoteHeight:quoteBox.height,previewCharacters:Array.from(preview).length,questionBeforeAcceptance:true,secondsTickBeforeAcceptance:true,timerAddsStatusRequests:false,waitingExplanation:true,longWaitExplanation:true,untrainedExperts:['healing','frontier'],trainingNoticeSurvivesReload:true,rejectionRetry:true,queuedCompletion:true,completionWaitMs:10000,completionDisplayMs,completionNeedsAnotherPoll:false,deletePersists:true,overflow,errors});await context.close();
 }
 fs.writeFileSync(`${root}/browser-report.json`,JSON.stringify(reports,null,2));await browser.close();console.log(JSON.stringify(reports,null,2));
});
