const assert=require('assert/strict'),fs=require('fs');
const {launch,ROOT,out:assetOut,engine,settled}=require('./lib');
const {finishRegression}=require('./regression-cleanup');
async function run(mode){const browser=await launch(mode==='visible-scrollbar'?{ignoreDefaultArgs:['--hide-scrollbars']}:{});let page,primary;const records=[],errors=[];
 const out=name=>assetOut(mode+'-'+name);
 try{
  page=await browser.newPage({viewport:{width:1120,height:650},deviceScaleFactor:1});page.on('pageerror',e=>errors.push(e.message));
  await page.context().tracing.start({screenshots:true,snapshots:true,sources:true});
  await page.goto(ROOT+'/tests/fixtures/dock-tab-folding.html');await page.waitForSelector('[data-dock-key="groups"]');await page.evaluate(()=>document.fonts.ready);
  await page.evaluate(()=>{window.retainedTabs=[...document.querySelectorAll('[data-dock-key]')];});
  const settle=()=>settled(page);
  async function metrics(group){return group.evaluate(g=>{const list=g.querySelector('.win-dock-tablist');return {width:g.getBoundingClientRect().width,client:list.clientWidth,scroll:list.scrollWidth,more:!g.querySelector('.win-dock-more').hidden,tabs:[...list.querySelectorAll('[role=tab]')].map(t=>({key:t.dataset.dockKey,name:t.getAttribute('aria-label'),selected:t.getAttribute('aria-selected')==='true',folded:t.hasAttribute('data-dock-label-folded'),titleVisible:getComputedStyle(t.querySelector('.win-item-title')).display!=='none',tooltip:t.title,count:t.querySelector('.win-item-count').textContent,countVisible:!t.querySelector('.win-item-count').hidden,stateVisible:[...t.querySelectorAll('.win-state')].some(s=>!s.hidden),width:t.getBoundingClientRect().width})),retained:retainedTabs.every(t=>t.isConnected&&document.querySelector('[data-dock-key="'+t.dataset.dockKey+'"]')===t)};});}
  for(const [edge,widths] of [['left',[335,334,260,180,100,500]],['right',[380,379,300,220,100,500]]]){
   const group=page.locator('.win-dock-group[data-dock-edge="'+edge+'"]');
   for(const width of widths){await group.evaluate((g,w)=>{g.style.width=w+'px';},width);await settle();const row=await metrics(group);
    row.geometry=await group.evaluate(g=>{const list=g.querySelector('.win-dock-tablist');const nodes=[g,list,...g.querySelectorAll('[data-dock-entry],[role=tab],.win-item-glyph,.win-item-count,.win-dock-menu,.win-dock-more,.win-dock-toggle')];return {scrollTop:list.scrollTop,scrollLeft:list.scrollLeft,clientHeight:list.clientHeight,scrollHeight:list.scrollHeight,offsetHeight:list.offsetHeight,parts:nodes.map(node=>{const s=getComputedStyle(node);return {class:node.className,key:node.getAttribute('data-dock-key')||node.getAttribute('data-dock-entry'),bounds:node.getBoundingClientRect().toJSON(),display:s.display,overflow:s.overflow,padding:s.padding,alignItems:s.alignItems,verticalAlign:s.verticalAlign,lineHeight:s.lineHeight,boxSizing:s.boxSizing};})};});
    row.geometry.containment=await group.evaluate(g=>{const list=g.querySelector('.win-dock-tablist'),r=list.getBoundingClientRect(),bounds=g.getBoundingClientRect();const clips={list:{top:r.top+list.clientTop,bottom:r.top+list.clientTop+list.clientHeight},group:{top:bounds.top,bottom:bounds.bottom}};return [...g.querySelectorAll('[data-dock-entry],[role=tab],.win-item-glyph,.win-item-count,.win-dock-menu,.win-dock-more,.win-dock-toggle')].filter(n=>n.getClientRects().length&&getComputedStyle(n).visibility==='visible').map(n=>{const box=n.getBoundingClientRect(),scope=n.matches('.win-dock-more,.win-dock-toggle')?'group':'list',clip=clips[scope];return {class:n.className,key:n.getAttribute('data-dock-key')||n.getAttribute('data-dock-entry'),top:box.top,bottom:box.bottom,scope,clip,contained:box.top>=clip.top-1&&box.bottom<=clip.bottom+1};});});
    records.push({edge,width,...row});assert.equal(row.retained,true);
    assert.ok(row.geometry.containment.every(part=>part.contained),mode+' '+edge+' '+width+' vertical containment '+JSON.stringify(row.geometry.containment));
    if(width===500){assert.equal(row.more,false);assert.ok(row.tabs.every(t=>!t.folded&&t.titleVisible));}
    if(width===100){assert.equal(row.more,true);assert.ok(row.tabs.every(t=>t.folded));}
    if(edge==='left'&&width===260||edge==='right'&&width===300){assert.equal(row.more,false);assert.equal(row.tabs.find(t=>t.selected).folded,false);assert.ok(row.tabs.filter(t=>!t.selected).every(t=>t.folded));}
    if(edge==='left'&&width===180||edge==='right'&&width===220){assert.equal(row.more,false);assert.ok(row.tabs.every(t=>t.folded));}
    if(edge==='right')assert.equal(row.tabs.find(t=>t.key==='chats').countVisible,true);
    for(const tab of row.tabs.filter(t=>t.folded)){assert.equal(tab.titleVisible,false);assert.equal(tab.tooltip,tab.name);}
    await group.screenshot({path:out('dock-fold-'+edge+'-'+width+'.png')});
   }
  }
  for(const edge of ['left','right']){
   const group=page.locator('.win-dock-group[data-dock-edge="'+edge+'"]');
   await group.evaluate(g=>g.style.width='500px');await settle();
   const boundary=await group.evaluate(g=>{const list=g.querySelector('.win-dock-tablist');for(let width=500;width>=100;width--){g.style.width=width+'px';if(list.scrollWidth-list.clientWidth===1)return width;}throw new Error('No exact one-pixel boundary');});
   for(const delta of [0,1,2]){
    await group.evaluate(g=>g.style.width='500px');await settle();
    const before=await group.evaluate((g,width)=>{g.style.width=width+'px';const list=g.querySelector('.win-dock-tablist');return {client:list.clientWidth,scroll:list.scrollWidth,full:[...g.querySelectorAll('[role=tab]')].every(t=>!t.hasAttribute('data-dock-label-folded'))};},boundary+1-delta);
    const record={edge,case:'boundary',delta,before};records.push(record);
    assert.equal(before.full,true);assert.equal(before.scroll-before.client,delta,'observable pre-fit overflow');
    await settle();record.after=await metrics(group);
    await group.screenshot({path:out('dock-boundary-'+edge+'-'+delta+'.png')});
    assert.equal(record.after.retained,true);
    assert.equal(record.after.more,false);
    assert.equal(record.after.tabs.some(t=>t.folded),delta>0,'positive overflow must fold labels');
    if(delta>0){assert.equal(record.after.tabs.find(t=>t.selected).folded,false);assert.ok(record.after.tabs.filter(t=>!t.selected).every(t=>t.folded));assert.ok(record.after.scroll<=record.after.client);}
   }
  }
  const left=page.locator('.win-dock-group[data-dock-edge="left"]');await left.evaluate(g=>g.style.width='180px');await settle();await page.locator('[data-dock-key="workspace"]').focus();
  await page.keyboard.press('ArrowRight');assert.equal(await page.locator('[data-dock-key="skills"]').evaluate(t=>t===document.activeElement),true);await page.keyboard.press('Enter');await settle();
  assert.equal(await page.locator('[data-dock-key="skills"]').getAttribute('aria-selected'),'true');
  await page.locator('[data-dock-key="skills"]').focus();assert.equal(await page.locator('[data-dock-key="skills"]').evaluate(t=>t===document.activeElement),true);
  await left.evaluate(g=>g.style.width='500px');await settle();assert.equal(await page.locator('[data-dock-key="skills"]').evaluate(t=>t===document.activeElement),true);
  await page.evaluate(()=>{document.querySelector('[data-win="workspace"]').removeAttribute('data-win-glyph');document.querySelector('[data-win="skills"]').setAttribute('data-win-state','working');});await settle();
  await page.addStyleTag({content:'[data-dock-key="workspace"] .win-item-glyph{display:none}'});
  assert.equal(await page.locator('[data-dock-key="workspace"] .win-item-glyph').isVisible(),false);
  await left.evaluate(g=>g.style.width='180px');await settle();const iconless=await metrics(left);records.push({edge:'left',case:'iconless-and-state',...iconless});assert.equal(iconless.tabs.find(t=>t.key==='workspace').folded,false);assert.equal(iconless.tabs.find(t=>t.key==='skills').stateVisible,true);
  await page.evaluate(()=>document.documentElement.dir='rtl');await page.setViewportSize({width:900,height:650});await settle();await page.screenshot({path:out('dock-fold-rtl.png')});assert.equal((await metrics(left)).retained,true);
  assert.deepEqual(errors,[]);console.log('PASS real resize folding, widening, count/state, iconless names, retained nodes and keyboard focus');
 }catch(error){primary=error;throw error;}finally{
  await finishRegression(primary,[
   ['report',()=>fs.writeFileSync(out('dock-tab-folding-results.json'),JSON.stringify({engine,mode,records,errors,primary:primary?String(primary.stack||primary):null},null,2))],
   ['screenshot',()=>page&&page.screenshot({path:out('dock-fold-final.png')})],
   ['trace',()=>page&&page.context().tracing.stop({path:out('dock-fold-trace.zip')})],
   ['browser',()=>browser.close()]
  ]);
 }
}
(async()=>{for(const mode of engine==='chromium'?['default','visible-scrollbar']:['default'])await run(mode);})().catch(error=>{console.error(error);process.exitCode=1;});
