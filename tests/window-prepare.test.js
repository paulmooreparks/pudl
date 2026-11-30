const assert=require('node:assert/strict'),fs=require('node:fs');
const {launch,ROOT,out,settled}=require('./lib');
const {finishRegression}=require('./regression-cleanup');
(async()=>{
 const browser=await launch();let page,primary;const result={checks:[],errors:[]};
 try{
  page=await browser.newPage({viewport:{width:1200,height:800}});
  page.on('pageerror',error=>result.errors.push(String(error)));
  await page.context().tracing.start({screenshots:true,snapshots:true,sources:true});
  await page.goto(ROOT+'/tests/fixtures/window-prepare.html');
  await page.waitForSelector('[data-win="home"]:not([data-win-restoring])');await settled(page);
  await page.locator('#open-alpha').click();await page.waitForSelector('[data-win="alpha"]');await settled(page);
  const direct=await page.evaluate(()=>({insertion:insertions.find(x=>x.key==='alpha'),arrival:arrivals.find(x=>x.key==='alpha')}));
  await page.evaluate(()=>{history.pushState(null,'','?open=beta&top=beta&p.beta=floating:0.1,0.1,0.4,0.5');window.dispatchEvent(new PopStateEvent('popstate'));});
  await page.waitForSelector('[data-win="beta"]:not([data-win-restoring])');await settled(page);
  const restore=await page.evaluate(()=>({insertion:insertions.find(x=>x.key==='beta'),arrival:arrivals.find(x=>x.key==='beta')}));
  Object.assign(result,{direct,restore,fixture:await page.evaluate(()=>({preparations,insertions,arrivals,placements,failures}))});
  for(const [name,ok] of [['direct link prepares before actual insertion',direct.insertion.prepared],['saved-placement restoration prepares before actual insertion',restore.insertion.prepared],['open notification follows prepared content',direct.arrival.prepared&&restore.arrival.prepared]]){
   result.checks.push({name,ok});console.log((ok?'PASS ':'FAIL ')+name);
  }
  assert.ok(result.checks.every(x=>x.ok),'content is prepared at each adoption insertion boundary');
  assert.ok(result.fixture.placements.includes('alpha'),'direct open retains placement notification');
  assert.equal(result.fixture.placements.includes('beta'),false,'saved placement needs no placement notification');
  const check=async(name,run)=>{await run();const evidence=await page.evaluate(()=>window.preparations?{preparations,insertions,arrivals,failures}:null);result.checks.push({name,ok:true,evidence});console.log('PASS '+name);};
  const reset=async(query='')=>{await page.goto(ROOT+'/tests/fixtures/window-prepare.html'+query);await page.waitForFunction(()=>window.pudlWindows&&typeof pudlWindows.open==='function');await settled(page);};
  await check('predeclared object and callback identity survive initialization',async()=>{
   await reset();assert.equal(await page.evaluate(()=>pudlWindows===predeclared&&pudlWindows.prepare===hostPrepare),true);
   assert.deepEqual(await page.evaluate(()=>preparations.map(x=>[x.key,x.reason,x.connected])),[['home','initial',true],['spare','initial',true]]);
  });
  await check('API duplicate opens share one preparation and existing raises do not prepare',async()=>{
   const r=await page.evaluate(async()=>{const a=pudlWindows.open('alpha'),b=pudlWindows.open('alpha');const same=a===b;await a;await pudlWindows.open('alpha');pudlWindows.raise('alpha');return {same,calls:preparations.filter(x=>x.key==='alpha').length};});assert.deepEqual(r,{same:true,calls:1});
  });
  await check('direct beside link prepares before insertion and preserves paired placement',async()=>{
   await reset();await page.evaluate(()=>{const body=document.querySelector('[data-win="home"] .win-body');body.innerHTML='<a id="beside-link" data-win-open="alpha" data-win-beside="right" href="?open=alpha">Beside</a>';pudlWindows.snap('home','maximized');pudlWindows.raise('home');});
   await page.locator('#beside-link').click();await page.waitForSelector('[data-win="alpha"]');await settled(page);
   const r=await page.evaluate(()=>({insertion:insertions.find(x=>x.key==='alpha').prepared,reason:preparations.find(x=>x.key==='alpha').reason,place:pudlWindows.state().place.alpha,opener:pudlWindows.state().place.home,placed:placements.includes('alpha')}));
   assert.equal(r.insertion,true);assert.equal(r.reason,'open');assert.equal(r.placed,false,'explicit beside placement bypasses the fallback placement hook');assert.equal(r.place.mode,'right');assert.equal(r.opener.mode,'left');
  });
  await check('reassignment, removal, numbered template and replacement reason',async()=>{
   const r=await page.evaluate(async()=>{pudlWindows.prepare=c=>{hostPrepare(c);c.window.dataset.reassigned='yes';};await pudlWindows.open('alpha-2');const numbered=preparations.find(x=>x.key==='alpha-2');const a=await pudlWindows.replace('alpha-2','beta');pudlWindows.prepare=null;const b=await pudlWindows.open('alpha-3');return {numbered:numbered.reason,replaced:a.status,reason:preparations.find(x=>x.key==='beta').reason,disabled:b.window.hasAttribute('data-prepared')};});assert.deepEqual(r,{numbered:'open',replaced:'opened',reason:'replace',disabled:false});
  });
  await check('preparation errors preserve replacement content and emit one diagnostic each',async()=>{
   await reset();const r=await page.evaluate(async()=>{
    const old=document.querySelector('[data-win="home"]'),cause=new Error('Invented failure');pudlWindows.prepare=()=>{throw cause;};
    const a=await pudlWindows.replace('home','alpha');const b=await pudlWindows.open('alpha');
    return {statuses:[a.status,b.status],cause:a.error.cause===cause,stage:a.error.stage,old:old===document.querySelector('[data-win="home"]'),events:failures.length,inserted:insertions.some(x=>x.key==='alpha')};
   });assert.deepEqual(r,{statuses:['failed','failed'],cause:true,stage:'prepare',old:true,events:2,inserted:false});
  });
  await check('invalid callback, identity changes, attachment and thenables fail before insertion',async()=>{
   await reset();const r=await page.evaluate(async()=>{
    const behaviors=[42,c=>{c.key='wrong';},c=>{c.window=document.createElement('section');},c=>{c.window.dataset.win='wrong';},c=>{document.body.append(c.window);},()=>Promise.reject(new Error('Rejected preparation')),()=>({then(resolve,reject){reject(new Error('Rejected thenable'));}})];
    const statuses=[];for(const behavior of behaviors){pudlWindows.prepare=behavior;statuses.push((await pudlWindows.open('alpha')).status);}return {statuses,events:failures.length,insertions:insertions.length,visible:!!document.querySelector('[data-win="alpha"]')};
   });assert.deepEqual(r,{statuses:Array(7).fill('failed'),events:7,insertions:0,visible:false});
  });
  await check('failed direct-link preparation does not follow its href and retry works',async()=>{
   await reset();await page.evaluate(()=>{pudlWindows.prepare=()=>{throw new Error('Link failure');};});const url=page.url();await page.locator('#open-alpha').click();await settled(page);assert.equal(page.url(),url);assert.equal(await page.evaluate(()=>failures.length),1);
   await page.evaluate(()=>{pudlWindows.prepare=hostPrepare;});await page.locator('#open-alpha').click();await settled(page);assert.equal(await page.locator('[data-win="alpha"]').getAttribute('data-prepared'),'true');
  });
  await check('failed initial markup is excluded while unrelated initialization succeeds',async()=>{
   await reset('?initial-failure=1');assert.deepEqual(await page.evaluate(()=>({home:pudlWindows.isOpen('home'),spare:pudlWindows.isOpen('spare'),events:failures.length,calls:preparations.filter(x=>x.key==='home').length})),{home:false,spare:true,events:1,calls:1});
  });
  for(const fail of [false,true])await check('missing-element revival '+(fail?'failure cleans up and permits retry':'prepares a new node'),async()=>{
   await reset();await page.evaluate(async fail=>{
    await pudlWindows.open('alpha');window.originalAlpha=document.querySelector('[data-win="alpha"]');
    pudlWindows.prepare=c=>{if(fail&&c.reason==='revive'&&c.key==='alpha')throw new Error('Invented revival failure');hostPrepare(c);};
    let once=false;document.addEventListener('pudl:window-close',e=>{if(!once&&e.detail.key==='home'){once=true;pudlWindows.close('alpha');}});
    pudlWindows.close('home');
   },fail);
   if(fail){await page.waitForFunction(()=>failures.some(x=>x.reason==='revive'));await settled(page);assert.deepEqual(await page.evaluate(()=>({open:pudlWindows.isOpen('alpha'),events:failures.filter(x=>x.reason==='revive').length})),{open:false,events:1});await page.evaluate(async()=>{pudlWindows.prepare=hostPrepare;await pudlWindows.open('alpha');});}
   else await page.waitForFunction(()=>preparations.some(x=>x.key==='alpha'&&x.reason==='revive'));
   await settled(page);assert.equal(await page.evaluate(()=>document.querySelector('[data-win="alpha"]')!==originalAlpha),true);assert.equal(await page.locator('[data-win="alpha"]').getAttribute('data-prepared'),'true');
   const minimize=await page.locator('[data-win="alpha"] [data-win-action="minimize"]').getAttribute('href');assert.ok(new URL(minimize,page.url()).searchParams.get('min').split(',').includes('alpha'),'revival reapplies normal action-link decoration');
  });
  await check('atomic restore failure preserves prior dock geometry, nodes, focus and address fields',async()=>{
   await reset();await page.evaluate(()=>{
    pudlWindows.dock('home','left');
    const body=document.querySelector('[data-win="home"] .win-body');body.innerHTML='<input id="held-focus"><div style="height:2000px">Retained content</div>';body.style.overflow='auto';body.scrollTop=30;document.getElementById('held-focus').focus();
    window.kept=[...document.querySelectorAll('.win')];window.keptBody=body;
    window.closes=[];document.addEventListener('pudl:window-close',e=>closes.push(e.detail.key));
   });await settled(page);
   const snapshot=()=>page.evaluate(()=>({state:pudlWindows.state(),rects:[...document.querySelectorAll('.win')].map(x=>[x.dataset.win,x.getBoundingClientRect().toJSON()]),focus:document.activeElement.id,scroll:keptBody.scrollTop,content:keptBody.innerHTML,markers:[...document.querySelectorAll('.win')].map(x=>x.hasAttribute('data-win-restoring'))}));
   const before=await snapshot();result.atomicBefore=before;
   await page.evaluate(()=>{
    pudlWindows.prepare=c=>{hostPrepare(c);if(c.key==='beta')throw new Error('Atomic beta failure');};
    history.pushState({hostToken:'preserved'},'','?host=%2Fkeep&open=home,spare,alpha,beta&top=alpha&p.alpha=dock-right:0.3#host-fragment');window.atomicHistoryLength=history.length;
    window.dispatchEvent(new PopStateEvent('popstate'));
   });await page.waitForFunction(()=>failures.length===1);await settled(page);
   const after=await snapshot();result.atomicAfter=after;assert.deepEqual(after,before);
   assert.deepEqual(await page.evaluate(()=>({retained:kept.every(x=>x===document.querySelector('[data-win="'+x.dataset.win+'"]')),body:keptBody===document.querySelector('[data-win="home"] .win-body'),insertions:insertions.length,arrivals:arrivals.length,closes:closes.length,host:location.search.includes('host=%2Fkeep'),hash:location.hash,history:history.state.hostToken,length:history.length===atomicHistoryLength,failed:failures[0].address.includes('beta')})),{retained:true,body:true,insertions:0,arrivals:0,closes:0,host:true,hash:'#host-fragment',history:'preserved',length:true,failed:false});
   await page.evaluate(()=>{pudlWindows.prepare=hostPrepare;history.pushState(null,'','?host=%2Fkeep&open=home,spare,alpha,beta&top=alpha&p.alpha=dock-right:0.3');window.dispatchEvent(new PopStateEvent('popstate'));});
   await page.waitForFunction(()=>pudlWindows.isOpen('beta'));await settled(page);assert.equal(await page.locator('[data-win="beta"]').getAttribute('data-prepared'),'true');
  });
  await check('restore notifications see committed state and listener commands persist',async()=>{
   await reset();await page.evaluate(()=>{
    window.listenerState=null;document.addEventListener('pudl:window-open',e=>{if(e.target.dataset.win==='alpha'){listenerState={alpha:pudlWindows.isOpen('alpha'),beta:pudlWindows.isOpen('beta')};pudlWindows.close('beta');}});
    history.pushState(null,'','?open=alpha,beta&top=alpha');window.dispatchEvent(new PopStateEvent('popstate'));
   });await page.waitForFunction(()=>window.listenerState!==null);await settled(page);
   assert.deepEqual(await page.evaluate(()=>({seen:listenerState,beta:pudlWindows.isOpen('beta'),betaArrivals:arrivals.filter(x=>x.key==='beta').length,betaPrepares:preparations.filter(x=>x.key==='beta').length})),{seen:{alpha:true,beta:true},beta:false,betaArrivals:0,betaPrepares:1});
  });
  await check('failed address write is reported once after visual cleanup',async()=>{
   await reset();const before=await page.evaluate(()=>JSON.stringify(pudlWindows.state()));
   await page.evaluate(()=>{pudlWindows.prepare=()=>{throw new Error('Refused restore');};history.pushState({token:7},'','?host=kept&open=alpha&top=alpha');window.originalReplace=history.replaceState;history.replaceState=()=>{throw new DOMException('Invented refusal','SecurityError');};window.dispatchEvent(new PopStateEvent('popstate'));});
   await page.waitForFunction(()=>failures.length===1);await page.evaluate(()=>{history.replaceState=originalReplace;});await settled(page);
   assert.equal(await page.evaluate(()=>JSON.stringify(pudlWindows.state())),before);assert.equal(await page.evaluate(()=>failures[0].addressError),true);assert.equal(await page.evaluate(()=>insertions.length),0);
  });
  await check('real Back and Forward restoration prepares only newly adopted targets',async()=>{
   await reset();await page.evaluate(async()=>{await pudlWindows.open('alpha');history.pushState(null,'','?open=home,spare');window.dispatchEvent(new PopStateEvent('popstate'));});await page.waitForFunction(()=>!pudlWindows.isOpen('alpha'));await page.goBack();await page.waitForSelector('[data-win="alpha"]');await settled(page);
   assert.deepEqual(await page.evaluate(()=>preparations.filter(x=>x.key==='alpha').map(x=>x.reason)),['open','restore']);
   await page.goForward();await page.waitForFunction(()=>!pudlWindows.isOpen('alpha'));await settled(page);
  });
  await check('HTTP fragments prepare before insertion and reload/update remain excluded',async()=>{
   await page.route('**/prepare-http/*.html',route=>{const key=route.request().url().split('/').pop().slice(0,-5);return route.fulfill({contentType:'text/html',body:'<section class="win" data-win="'+key+'"><header class="win-head"><h2 class="win-title">HTTP</h2></header><div class="win-body">HTTP body</div></section>'});});
   await page.route('**/tests/fixtures/window-prepare.html?http=1',async route=>{const response=await route.fetch();await route.fulfill({response,body:(await response.text()).replace('data-win-src="#source-{key}"','data-win-src="/prepare-http/{key}.html"')});});
   await reset('?http=1');const r=await page.evaluate(async()=>{await pudlWindows.open('remote');const count=preparations.length;await pudlWindows.reload('remote');pudlWindows.update('remote','<div class="win-body">Updated</div>');pudlWindows.rekey('remote','renamed');return {prepared:insertions.find(x=>x.key==='remote').prepared,unchanged:preparations.length===count};});assert.deepEqual(r,{prepared:true,unchanged:true});
  });
  await check('ordinary fragment failure retains native link fallback',async()=>{
   await page.route('**/prepare-fallback',route=>route.fulfill({contentType:'text/html',body:'<p id="fallback">Fallback page</p>'}));
   await reset();await page.evaluate(()=>{const a=document.createElement('a');a.id='missing-link';a.href='/prepare-fallback';a.dataset.winOpen='missing';a.textContent='Missing fragment';document.body.append(a);});
   await page.locator('#missing-link').click();await page.waitForURL('**/prepare-fallback');assert.equal(await page.locator('#fallback').textContent(),'Fallback page');
  });
  assert.deepEqual(result.errors,[],'no callback failures leak as page errors');
 }catch(error){primary=error;throw error;}finally{
  await finishRegression(primary,[['report',()=>fs.writeFileSync(out('window-prepare.json'),JSON.stringify({...result,primary:primary&&String(primary.stack)},null,2))],['screenshot',()=>page&&page.screenshot({path:out('window-prepare.png')})],['trace',()=>page&&page.context().tracing.stop({path:out('window-prepare.zip')})],['browser',()=>browser.close()]]);
 }
})().catch(error=>{console.error(error);process.exitCode=1;});
