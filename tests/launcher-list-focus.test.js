const assert=require('assert/strict'),fs=require('fs');
const {launch,ROOT,out,engine}=require('./lib');
const {finishRegression}=require('./regression-cleanup');
(async()=>{
 const browser=await launch();let page,primary;
 const checks=[],failures=[];
 try{
  page=await browser.newPage({viewport:{width:1000,height:850}});
  await page.context().tracing.start({screenshots:true,snapshots:true,sources:true});
  await page.goto(ROOT+'/tests/fixtures/launcher-list-focus.html');await page.waitForFunction(()=>fixtureReady);
  const query=page.locator('#catalog-a [data-start-query]');
  async function check(name,run){try{await run();checks.push({name,ok:true});console.log('PASS '+name);}catch(error){failures.push({name,error:String(error.stack||error)});console.error('FAIL '+name,error.message);}}
  async function open(settings){await page.evaluate(settings=>pudlLauncher.open(document.getElementById('catalog-a'),settings),settings);}
  async function close(){await page.evaluate(()=>pudlLauncher.close(document.getElementById('catalog-a')));}
  const focused=()=>page.evaluate(()=>document.activeElement.id);
  await check('default opening focuses the first enabled visible application',async()=>{await open();assert.equal(await focused(),'editor-a');});
  await check('typing from browse action enters the preserved query exactly once',async()=>{
   await close();await page.evaluate(()=>pudlStart.setState(document.getElementById('catalog-a'),{query:'Ed',category:'tools'}));await open({focus:'browse'});
   await page.locator('#editor-a').focus();await page.keyboard.type('i');assert.equal(await query.inputValue(),'Edi');assert.equal(await query.evaluate(n=>n===document.activeElement),true);assert.equal(await page.evaluate(()=>pudlStart.state(document.getElementById('catalog-a')).category),'');assert.equal(await page.evaluate(()=>activations),0);
  });
  if(failures.length)throw Error('Baseline-required focus/typing failures: '+failures.length);
  await check('mouse and keyboard opening enter the application list',async()=>{
   await close();await page.evaluate(()=>pudlStart.setState(document.getElementById('catalog-a'),{query:'',category:''}));await page.locator('#open-a').click();await page.waitForFunction(()=>document.activeElement.id==='editor-a');
   await close();await page.locator('#open-a').focus();await page.keyboard.press('Enter');await page.waitForFunction(()=>document.activeElement.id==='editor-a');
  });
  await check('native editing, modifiers and explicit search',async()=>{
   await query.press('ControlOrMeta+A');await query.press('Backspace');await page.keyboard.type('Notes');assert.equal(await query.inputValue(),'Notes');await close();await open({focus:'search'});assert.equal(await query.evaluate(n=>n===document.activeElement),true);assert.equal(await query.inputValue(),'Notes');
   await page.evaluate(()=>pudlStart.setState(document.getElementById('catalog-a'),{query:'',category:''}));await open();await page.keyboard.press('Shift+E');assert.equal(await query.inputValue(),'E');
   await page.evaluate(()=>pudlStart.setState(document.getElementById('catalog-a'),{query:'',category:''}));await page.locator('#editor-a').focus();
   await page.evaluate(()=>{const action=document.getElementById('editor-a');for(const event of [new KeyboardEvent('keydown',{key:'x',ctrlKey:true,bubbles:true}),new KeyboardEvent('keydown',{key:'x',altKey:true,bubbles:true}),new KeyboardEvent('keydown',{key:'Dead',bubbles:true}),new KeyboardEvent('keydown',{key:'x',isComposing:true,bubbles:true})])action.dispatchEvent(event);});assert.equal(await query.inputValue(),'');
  });
  await check('AltGraph leaves query, action focus and default handling unchanged',async()=>{
   await page.locator('#editor-a').focus();
   const result=await page.evaluate(()=>{const action=document.getElementById('editor-a'),event=new KeyboardEvent('keydown',{key:'x',modifierAltGraph:true,bubbles:true,cancelable:true});const dispatched=action.dispatchEvent(event);return {altGraph:event.getModifierState('AltGraph'),dispatched,prevented:event.defaultPrevented,focus:document.activeElement.id};});
   assert.deepEqual(result,{altGraph:true,dispatched:true,prevented:false,focus:'editor-a'});assert.equal(await query.inputValue(),'');
  });
  await check('inherited disabling skips actions and preserves the first legend exception',async()=>{
   const result=await page.evaluate(()=>{const root=document.createElement('section');root.className='start-menu';root.dataset.start='';root.innerHTML='<input data-start-query><ul data-start-items><li data-start-item><fieldset disabled><button id="inherited-disabled">Blocked</button></fieldset></li><li data-start-item><button id="next-enabled">Next</button></li></ul><nav data-start-categories><a data-start-category-key="" href="#all">All</a></nav>';document.getElementById('catalog-a').append(root);if(!pudlStart.enhance(root))throw Error('Inherited-disabled catalog did not enhance');pudlStart.focus(root,'browse');const next=document.activeElement.id;const fieldset=root.querySelector('fieldset');fieldset.insertAdjacentHTML('afterbegin','<legend><button id="legend-enabled">Legend</button></legend>');pudlStart.refresh(root);pudlStart.focus(root,'browse');const legend=document.activeElement.id;pudlStart.destroy(root);root.remove();return {next,legend};});
   assert.deepEqual(result,{next:'next-enabled',legend:'legend-enabled'});await page.locator('#editor-a').focus();
  });
  await check('Space and Enter retain native action behavior',async()=>{
   await page.locator('#editor-a').focus();assert.equal(await focused(),'editor-a');await page.keyboard.press('Space');assert.equal(await page.evaluate(()=>activations),1);
   await page.waitForFunction(()=>!pudlLauncher.state(document.getElementById('catalog-a')).visible);assert.equal(await focused(),'open-a');
   await open();await page.locator('#editor-a').focus();assert.equal(await focused(),'editor-a');await page.keyboard.press('Enter');assert.equal(await page.evaluate(()=>activations),2);
   await page.waitForFunction(()=>!pudlLauncher.state(document.getElementById('catalog-a')).visible);assert.equal(await focused(),'open-a');
   await open();await page.locator('#files-a').focus();assert.equal(await focused(),'files-a');await page.keyboard.press('Space');assert.equal(await query.inputValue(),'');
  });
  await check('query remains reachable by ordinary Tab navigation',async()=>{await page.locator('#editor-a').focus();for(let n=0;n<12&&!await query.evaluate(el=>el===document.activeElement);n++)await page.keyboard.press('Shift+Tab');assert.equal(await query.evaluate(el=>el===document.activeElement),true);});
  await check('explicit no-focus preserves outside focus on repeated opens',async()=>{await page.locator('#outside').focus();await open({focus:false});assert.equal(await focused(),'outside');await open({focus:false});assert.equal(await focused(),'outside');});
  await check('empty fallback has its actual accessible name',async()=>{await page.evaluate(()=>pudlStart.setState(document.getElementById('catalog-a'),{query:'no-match',category:''}));await open({focus:'browse'});assert.equal(await focused(),'catalog-a');assert.equal(await page.getByRole('dialog',{name:'Applications A',exact:true}).count(),1);await page.keyboard.type('x');assert.equal(await query.inputValue(),'no-matchx');});
  await check('unnamed and named empty catalogs restore owned attributes and reenhance',async()=>{
   await page.evaluate(()=>{window.emptyCatalog=(id,label)=>{const root=document.createElement('section');root.className='menu-panel start-menu';root.dataset.start='';root.id=id;root.setAttribute('role','region');if(label!==undefined)root.setAttribute('aria-label',label);root.innerHTML='<input data-start-query aria-label="Filter"><ul data-start-items></ul><nav data-start-categories><a data-start-category-key="" href="#all">All</a></nav>';document.body.append(root);pudlStart.enhance(root);pudlStart.focus(root,'browse');return root;};emptyCatalog('unnamed');});
   assert.equal(await focused(),'unnamed');assert.equal(await page.getByRole('region',{name:'Applications',exact:true}).count(),1);
   assert.deepEqual(await page.evaluate(()=>{const r=document.getElementById('unnamed');pudlStart.destroy(r);const removed=[r.hasAttribute('aria-label'),r.hasAttribute('tabindex')];pudlStart.enhance(r);pudlStart.focus(r,'browse');const once=r.getAttribute('aria-label');r.setAttribute('aria-label','Host replacement');r.setAttribute('tabindex','0');pudlStart.destroy(r);return {removed,once,label:r.getAttribute('aria-label'),tabindex:r.getAttribute('tabindex')};}),{removed:[false,false],once:'Applications',label:'Host replacement',tabindex:'0'});
   assert.deepEqual(await page.evaluate(()=>{const r=emptyCatalog('named','Empty tools');pudlStart.destroy(r);const e=emptyCatalog('empty-label','');pudlStart.destroy(e);const l=emptyCatalog('labelled','Authored');pudlStart.destroy(l);l.removeAttribute('aria-label');l.setAttribute('aria-labelledby','open-a');pudlStart.enhance(l);pudlStart.focus(l,'browse');return {named:r.getAttribute('aria-label'),empty:e.getAttribute('aria-label'),references:l.getAttribute('aria-labelledby'),label:l.getAttribute('aria-label')};}),{named:'Empty tools',empty:'',references:'open-a',label:null});
   assert.equal(await page.getByRole('region',{name:'Applications',exact:true}).count(),1);
  });
  await check('close returns focus to invoker',async()=>{await close();assert.equal(await focused(),'open-a');});
  await check('independent catalogs and editable descendants keep their own queries',async()=>{
   await page.evaluate(()=>{const root=emptyCatalog('independent','Other applications');root.querySelector('[data-start-items]').innerHTML='<li data-start-item><button id="other-action">Other</button><input id="other-editable" aria-label="Other editor"></li>';pudlStart.refresh(root);pudlStart.focus(root,'browse');});
   const preserved=await query.inputValue();await page.keyboard.type('O');assert.equal(await page.locator('#independent [data-start-query]').inputValue(),'O');assert.equal(await query.inputValue(),preserved);
   await page.locator('#other-editable').focus();await page.keyboard.type('native');assert.equal(await page.locator('#other-editable').inputValue(),'native');assert.equal(await page.locator('#independent [data-start-query]').inputValue(),'O');
   await page.evaluate(()=>{const root=document.getElementById('independent');pudlStart.destroy(root);pudlStart.enhance(root);pudlStart.setState(root,{query:''});pudlStart.focus(root,'browse');});await page.keyboard.type('O');assert.equal(await page.locator('#independent [data-start-query]').inputValue(),'O');
  });
  await page.screenshot({path:out('launcher-list-focus.png')});
  if(failures.length)throw Error('Launcher list focus failures: '+failures.length);
 }catch(error){primary=error;throw error;}finally{
  await finishRegression(primary,[
   ['report',()=>fs.writeFileSync(out('launcher-list-focus-results.json'),JSON.stringify({engine,checks,failures,primary:primary?String(primary.stack||primary):null,nativeIMEProof:false},null,2))],
   ['screenshot',()=>page&&page.screenshot({path:out('launcher-list-focus-final.png')})],
   ['trace',()=>page&&page.context().tracing.stop({path:out('launcher-list-focus-trace.zip')})],
   ['browser',()=>browser.close()]
  ]);
 }
})().catch(error=>{console.error(error);process.exitCode=1;});
