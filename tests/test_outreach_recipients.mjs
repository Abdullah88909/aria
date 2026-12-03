import {spawn} from "node:child_process";
import {mkdtempSync, rmSync, writeFileSync, readFileSync} from "node:fs";
import {createRequire} from "node:module";
import {tmpdir} from "node:os";
import {join} from "node:path";
import assert from "node:assert/strict";
// Exercise the real formatter, including model-generated signature placeholders.
const requireWeb=createRequire(new URL('../aria-web/package.json',import.meta.url));
const ts=requireWeb('typescript'), formatting={exports:{}};
new Function('exports',ts.transpileModule(readFileSync(new URL('../aria-web/lib/recipient.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText)(formatting.exports);
for(const ending of ['{{sender_name}}','Best,\n{{sender_name}}','Best regards,\nOld Sender','']) {
  assert.equal(formatting.exports.formatOutreachDraft('Hi {{first_name}},\n\nCould we talk?\n\n'+ending,'Head of Sales','Example Seller',null),'Dear Head of Sales,\n\nCould we talk?\n\nBest regards,\nExample Seller');
}
console.log('PASS role greeting and signature formatting for placeholder and existing signatures');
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
  if(url.pathname==="/api/icp/profiles") data={profiles:[],max:20};
  if(url.pathname.startsWith("/api/icp/profiles/")) {
    if(request.method==="PUT") {savedProfile=JSON.parse(request.postData).icp; data={saved:true,name:"demo",created:true,icp_version:savedProfile.version};}
    else data={name:"demo",icp:savedProfile ?? {seller_company:"Example Seller"}};
  }
  if(url.pathname==="/api/outreach/contacts") {
    lookupCount++;
    const role=JSON.parse(request.postData).persona;
    if(scenario==="failure") {status=503; data={error:"CONTACTS_UNAVAILABLE",message:"Apollo is unavailable. Retry contact lookup."};}
    else if(role==="Head of Marketing") data={status:"no_confirmed_matches",contacts:[],has_more:false};
    else if(role==="Head of Operations") {await new Promise(r=>setTimeout(r,1200)); data={status:"found",contacts:[contact("old","Old Person",role)],has_more:false};}
    else data={status:"found",contacts:role==="Founder / CEO"?[ana,sam]:[contact("lee","Lee Nguyen",role)],has_more:false};
  }
  if(url.pathname==="/api/outreach/draft") {
    draftCount++;
    if(scenario==="slowdraft") await new Promise(r=>setTimeout(r,1500));
    data={ok:true,domain,company:"Example Buyer",draft:{subject:"A helpful note",body:draftCount===2 ? "Hello there, We help your team research accounts. Worth a brief conversation?" : "Hi {{first_name}},\n\nWe help your team research accounts. Worth a brief conversation?"},guardrail:{attempts:1,checks:{},errors:[]},citations:[],evidence:[],roles_to_target:[],sent:false};
  }
  if(url.pathname==="/api/crm/sync") {savedBody=JSON.parse(request.postData).outreach.body; data={account:{action:"update",rating:"Warm",url:"https://example.com/account"},task:{url:null}};}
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
  await send("Page.navigate",{url:base+"/accounts/"+domain+"?profile=demo"});
  await poll("!!document.querySelector('#buyer-role')");
  await evaluate("document.querySelector('#buyer-role').closest('details').open=true");
  await fill("#seller","We help sales teams research their target accounts and prepare relevant outreach.");
  await choose("buyer-role","Founder / CEO");
  await poll("!!document.querySelector('#recipient-person')");
  assert.equal(await evaluate("Array.from(document.querySelectorAll('button')).find(b=>b.textContent.trim()==='Draft email').disabled"),true);
  assert.equal(await evaluate("document.querySelectorAll('select').length"),0);
  await choose("recipient-person","Sam Chen");
  // Save the selected-recipient layout for a visual check.
  await evaluate("document.querySelector('#buyer-role').scrollIntoView({block:'center'})");
  await new Promise(r=>setTimeout(r,700));
  writeFileSync("/tmp/aria-recipient-picker.png",Buffer.from((await send("Page.captureScreenshot",{format:"png"})).data,"base64"));
  await click("Draft email");
  await poll("document.querySelector('#body')?.value.startsWith('Hi Sam,')");
  assert.equal(await evaluate("document.querySelector('.mail-sheet').textContent.includes('Sam Chen · Co-Founder & CEO')"),true);
  assert.equal(await evaluate("document.querySelector('#body').value.includes('{{first_name}}')"),false);
  console.log("PASS multiple matches require a choice; chosen name appears in recipient and greeting");
  await click("Draft settings");
  await choose("recipient-person","Ana Rivera");
  assert.equal(await evaluate("!!document.querySelector('.mail-sheet')"),false);
  await click("Draft email");
  await poll("document.querySelector('#body')?.value.startsWith('Hi Ana,')");
  await click("Save draft to Salesforce");
  await poll("document.body.innerText.includes('Logged to Salesforce')");
  assert.match(savedBody,/^Hi Ana,/);
  assert.match(savedBody,/We help your team research accounts/); // Inline greetings must not swallow the email content.
  console.log("PASS changing recipient clears prior draft; Salesforce save uses personalized text");
  await click("Draft settings");
  await choose("buyer-role","Head of Marketing");
  await poll("document.body.innerText.includes('No matching person found')");
  assert.equal(await evaluate("!!document.querySelector('.mail-sheet')"),false);
  await choose("buyer-role","Head of Operations");
  await poll("document.body.innerText.includes('Finding people in this role')");
  await choose("buyer-role","Head of Engineering");
  await poll("document.body.innerText.includes('Lee Nguyen')");
  await new Promise(r=>setTimeout(r,1500));
  assert.equal(await evaluate("document.body.innerText.includes('Old Person')"),false);
  assert.equal(await evaluate("Array.from(document.querySelectorAll('button')).find(b=>b.textContent.trim()==='Draft email').disabled"),false);
  console.log("PASS empty results and late role responses cannot select the wrong person; single match auto-selects");
  scenario="failure";
  await choose("buyer-role","VP of Sales");
  await poll("document.body.innerText.includes('Contact lookup is unavailable')");
  scenario="normal";
  await click("Retry contact lookup");
  await poll("document.body.innerText.includes('Lee Nguyen')");
  const count=lookupCount;
  await choose("buyer-role","Founder / CEO");
  await poll("!!document.querySelector('#recipient-person')");
  assert.equal(lookupCount,count);
  assert.equal(await evaluate("Array.from(document.querySelectorAll('button')).find(b=>b.textContent.trim()==='Draft email').disabled"),true);
  assert.deepEqual(errors,[]); assert.equal(draftCount,2);
  console.log("PASS provider failure supports retry; revisited role uses cached results and requires a fresh choice");
  // Selecting the same role must not erase cached results without starting another lookup.
  await choose("buyer-role","Founder / CEO");
  await poll("!!document.querySelector('#recipient-person')");
  assert.equal(lookupCount,count);
  await choose("recipient-person","Ana Rivera");
  scenario="slowdraft";
  await click("Draft email");
  await poll("document.body.innerText.includes('Preparing your email draft')");
  await evaluate("localStorage.setItem('aria:sample','1');window.dispatchEvent(new Event('aria-sample-change'))");
  await poll("!!document.querySelector('#buyer-role')");
  await new Promise(r=>setTimeout(r,1800));
  assert.equal(await evaluate("!!document.querySelector('.mail-sheet')"),false);
  assert.equal(await evaluate("document.querySelector('#buyer-role').textContent.includes('Choose a role')"),true);
  console.log("PASS mode changes invalidate both recipient and in-flight draft");
  // Failed lookup reuses the draft flow with an honest role greeting and the saved signature.
  scenario="failure";
  await choose("buyer-role","VP of Sales");
  await poll("document.body.innerText.includes('Contact lookup is unavailable')");
  assert.equal(await evaluate("!!document.querySelector('#manual-recipient')"),false);
  const beforeFallback=lookupCount;
  await click("Draft email");
  await poll("document.querySelector('#body')?.value.startsWith('Dear VP of Sales,')");
  assert.equal(await evaluate("document.querySelector('#body').value.endsWith('Best regards,\\nExample Seller')"),true);
  assert.equal(lookupCount,beforeFallback);
  await click("Draft settings");
  await fill("#draft-company","New Seller");
  assert.equal(await evaluate("!!document.querySelector('.mail-sheet')"),false);
  await click("Draft email");
  await poll("document.querySelector('#body')?.value.endsWith('Best regards,\\nNew Seller')");
  await click("Save draft to Salesforce");
  await poll("document.body.innerText.includes('Logged to Salesforce')");
  assert.match(savedBody,/^Dear VP of Sales,/);
  assert.match(savedBody,/New Seller$/);
  await click("Draft settings");
  await click("Retry contact lookup");
  await poll("document.body.innerText.includes('Contact lookup is unavailable')");
  assert.equal(await evaluate("!!document.querySelector('.mail-sheet')"),false);
  console.log("PASS outage drafts by role without more lookups; company edits and retry reset drafts; CRM uses displayed signature");
  scenario="normal";
  await choose("buyer-role","Head of Marketing");
  await poll("document.body.innerText.includes('No matching person found')");
  await click("Draft email");
  await poll("document.querySelector('#body')?.value.startsWith('Dear Head of Marketing,')");
  console.log("PASS empty matches also draft for the role");
  // Setup requires sender identity and stores it with the profile, including template-based setup.
  await send("Page.navigate",{url:base+"/setup?template=1"});
  await poll("!!document.querySelector('#seller-company') && !!document.querySelector('#pid')");
  await fill('textarea[aria-label="Describe your business"]',"We sell software to growing US businesses with outbound sales teams.");
  assert.equal(await evaluate("Array.from(document.querySelectorAll('button')).find(b=>b.textContent.trim()==='Draft customer profile').disabled"),true);
  assert.equal(await evaluate("Array.from(document.querySelectorAll('button')).find(b=>b.textContent.trim()==='Save profile').disabled"),true);
  await fill("#seller-company","  Profile Sender  ");
  await fill("#pid","demo");
  assert.equal(await evaluate("Array.from(document.querySelectorAll('button')).find(b=>b.textContent.trim()==='Draft customer profile').disabled"),false);
  await click("Save profile");
  await poll("document.body.innerText.includes('Saved as')");
  assert.equal(savedProfile.seller_company,"Profile Sender");
  await send("Page.navigate",{url:base+"/setup?review=demo"});
  await poll("document.querySelector('#seller-company')?.value==='Profile Sender'");
  await send("Page.navigate",{url:base+"/accounts/"+domain+"?profile=demo"});
  await poll("document.querySelector('#draft-company')?.value==='Profile Sender'");
  await evaluate("document.querySelector('#buyer-role').closest('details').open=true");
  await choose("buyer-role","Head of Marketing");
  await poll("document.body.innerText.includes('No matching person found')");
  await click("Draft email");
  await poll("document.querySelector('#body')?.value.endsWith('Best regards,\\nProfile Sender')");
  assert.deepEqual(errors,[]);
  console.log("PASS required company survives profile save/reload and supplies the outreach signature");
}finally{clearTimeout(timer);chrome.kill();chrome.on("exit",()=>{try{rmSync(dir,{recursive:true,force:true,maxRetries:3});}catch{}});}
