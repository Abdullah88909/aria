import {spawn} from "node:child_process";
import {mkdtempSync, rmSync, writeFileSync, readFileSync} from "node:fs";
import {createRequire} from "node:module";
import {tmpdir} from "node:os";
import {join} from "node:path";
import assert from "node:assert/strict";
const dir=mkdtempSync(join(tmpdir(),"aria-test-browser-"));
const chrome=spawn(process.env.CHROME_BIN || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",["--headless","--remote-debugging-pipe","--disable-background-networking","--disable-component-update","--disable-sync","--no-first-run","--disable-extensions","--user-data-dir="+dir,"about:blank"],{stdio:["ignore","ignore","ignore","pipe","pipe"]});
let id=0, buffer="", session, mode;
let searches=0, signals=0; const calls=new Map(), errors=[], questions=[];
function send(method,params={},sessionId=session) {
  return new Promise((resolve,reject)=>{
    const n=++id; calls.set(n,{resolve,reject});
    chrome.stdio[3].write(JSON.stringify({id:n,method,params,sessionId})+"\0");
  });
}
const base="http://localhost:"+(process.env.ARIA_TEST_PORT || "3006"), domain="buyer.example";
let lookupCount=0, draftCount=0, scenario="normal", savedBody, savedProfile;
const contact=(id,name,title="Co-Founder & CEO")=>({id,name,first_name:name.split(" ")[0],title,organization:"Example Buyer",source_url:"https://app.apollo.io/#/people/"+id});
const ana=contact("ana1","Ana Rivera"), sam=contact("sam2","Sam Chen");
// Synthetic HTTP responses mean this test cannot spend credits or send anything.
async function event(m){
  if(m.method==="Runtime.exceptionThrown") errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
  if(m.method!=="Fetch.requestPaused") return;
  const {requestId,request}=m.params, url=new URL(request.url);
  if(url.origin!==base || url.pathname.startsWith("/_next/image"))return send("Fetch.failRequest",{requestId,errorReason:"BlockedByClient"});
  if(!url.pathname.startsWith("/api/")) return send("Fetch.continueRequest",{requestId});
  let data={},status=200;
  if(url.pathname==="/api/icp/score") data={icp_profile:"demo",results:[{domain,company:"Example Buyer",score:85,tier:"A",breakdown:[],missing_data:[]}]};
  if(url.pathname==="/api/signals") data={results:[{domain,signals:[],observations:[]}]};
  if(url.pathname==="/api/crm/status") data={configured:true,connected:true};
  // Profile identity is synthetic and isolated from the user's saved profiles.
  if(url.pathname==="/api/icp/profiles") data={profiles:[{name:"demo",icp_name:"Demo",icp_version:"1"}],max:20};
  if(url.pathname.startsWith("/api/icp/profiles/")) {
    if(request.method==="PUT") {savedProfile=JSON.parse(request.postData).icp; data={saved:true,name:"demo",created:true,icp_version:savedProfile.version};}
    else data={name:"demo",icp:savedProfile ?? {seller_company:"Example Seller"}};
  }
  if(url.pathname==="/api/companies/discover") { searches++; data={available:true,profile:'demo',results:[{domain:'buyer.example',company:'Example Buyer',score:80,tier:'A',action:'Research',action_reason:'SRE hiring has not been verified.',why_fits:'Matches criteria.',breakdown:[],top_signals:[]}],meta:{counts:{reviewed:20}}}; }
  await send("Fetch.fulfillRequest",{requestId,responseCode:status,responseHeaders:[{name:"Content-Type",value:"application/json"}],body:Buffer.from(JSON.stringify(data)).toString("base64")});
}
chrome.stdio[4].on("data",chunk=>{buffer+=chunk; let pos; while((pos=buffer.indexOf("\0"))>=0){const m=JSON.parse(buffer.slice(0,pos));buffer=buffer.slice(pos+1); if(m.id){const p=calls.get(m.id);calls.delete(m.id);if(m.error)p.reject(Error(m.error.message));else p.resolve(m.result);}else event(m).catch(e=>errors.push(e.message));}});
const timer=setTimeout(()=>{console.error("Browser test timed out");chrome.kill();process.exit(1);},120000);
try{
  const targets=await send("Target.getTargets");const target=targets.targetInfos.find(t=>t.type==="page");
  session=(await send("Target.attachToTarget",{targetId:target.targetId,flatten:true})).sessionId;
  await send("Emulation.setDeviceMetricsOverride",{width:1440,height:1000,deviceScaleFactor:1,mobile:false});
  await send("Runtime.enable");await send("Page.enable");await send("Fetch.enable",{patterns:[{urlPattern:"*"}]});
  const evaluate=async expression=>(await send("Runtime.evaluate",{expression,returnByValue:true})).result.value;
  async function poll(expression){
    for(let i=0;i<150;i++){
      const value=await evaluate(expression);if(value) return value;
      await new Promise(r=>setTimeout(r,100));
    }
    throw Error("Missing in browser: "+expression+"; "+errors.join(","));
  }
  async function click(text){await evaluate(`Array.from(document.querySelectorAll('button')).find(b=>b.textContent.trim()===${JSON.stringify(text)})?.click()`);}
  async function choose(id,label){
    await evaluate(`document.getElementById(${JSON.stringify(id)}).click()`);
    await poll(`Array.from(document.querySelectorAll('[role=option]')).some(o=>o.textContent.includes(${JSON.stringify(label)}))`);
    await evaluate(`Array.from(document.querySelectorAll('[role=option]')).find(o=>o.textContent.includes(${JSON.stringify(label)})).click()`);
  }
  async function fill(selector,value){await evaluate(`(()=>{const el=document.querySelector(${JSON.stringify(selector)});Object.getOwnPropertyDescriptor(el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype,'value').set.call(el,${JSON.stringify(value)});el.dispatchEvent(new Event('input',{bubbles:true}));})()`);}
  await send('Page.navigate',{url:base});
  await poll("Array.from(document.querySelectorAll('button')).some(b=>b.textContent.includes('Find matching companies')&&!b.disabled)");
  async function search(){ await evaluate("Array.from(document.querySelectorAll('button')).find(b=>b.textContent.includes('Find matching companies')).click()"); await poll("!!document.querySelector('.result-card') && !Array.from(document.querySelectorAll('button')).some(b=>b.textContent.includes('Finding companies'))"); }
  await search(); assert.equal(searches,1); assert.equal(await evaluate("document.querySelector('.result-reasons').textContent.includes('What needs research') && document.querySelector('.result-reasons').textContent.includes('SRE hiring has not been verified.') && !document.querySelector('.result-reasons').textContent.includes('Why now')"),true);
  await search(); assert.equal(searches,1);
  await poll("document.body.textContent.includes('No new search credits used')");
  savedProfile={seller_company:'Changed seller',criteria:[]};
  await search(); assert.equal(searches,2);
  await evaluate("Array.from(document.querySelectorAll('button')).find(b=>b.textContent.includes('Up to 25')).click()");
  await search(); assert.equal(searches,3);
  await evaluate("localStorage.setItem('aria:search-cache',JSON.stringify(JSON.parse(localStorage.getItem('aria:search-cache')).map(x=>({...x,at:Date.now()-3600001}))))");
  await search(); assert.equal(searches,4);
  await search(); assert.equal(searches,4);
  await click('Check again'); for(let i=0;i<100 && searches<5;i++) await new Promise(r=>setTimeout(r,50)); await poll("!document.body.textContent.includes('No new search credits used') && !!document.querySelector('.result-card')"); assert.equal(searches,5);
  await evaluate("localStorage.removeItem('aria:search-cache'); const originalGet=Storage.prototype.getItem; Storage.prototype.getItem=function(key){if(key==='aria:search-cache')throw Error('Storage disabled');return originalGet.call(this,key)}");
  await search(); assert.equal(searches,6);
  await evaluate("const button=Array.from(document.querySelectorAll('button')).find(b=>b.textContent.includes('Find matching companies'));button.click();button.click()");
  for(let i=0;i<100 && searches<7;i++) await new Promise(r=>setTimeout(r,50));
  await new Promise(r=>setTimeout(r,200)); assert.equal(searches,7);
  assert.equal(await evaluate("getComputedStyle(document.querySelector('.office-skyline')).objectFit"),'contain');
  console.log('PASS same search reused; edited profile, changed limit, expiry and explicit retry miss cache; full skyline uses contain');
} finally {clearTimeout(timer);chrome.kill();setTimeout(()=>rmSync(dir,{recursive:true,force:true}),500);}
