import {spawn} from "node:child_process";
import {mkdtempSync, rmSync} from "node:fs";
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
const base="http://localhost:"+(process.env.ARIA_TEST_PORT || "3005"), domain="buyer.example", text="Company identity needs verification";
function warning(context) {return mode==="legacy" ? text+" "+context : {message:text+" "+context,requested:domain,returned:[{domain:"other.example",name:"Other"}]};}
function score() {return {domain,action:"Watch",action_reason:"Monitor the plant opening.",qualification:{status:"match",reason:"Passed required filters"},company:"Example Buyer",score:85,tier:"A",breakdown:[{criterion:"employees",label:"Company size",max:100,points:85,value:350,reason:"Employee band"}],missing_data:[],match_warning:warning("score")};}
async function event(m){
  if(m.method==="Runtime.exceptionThrown") errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
  if(m.method!=="Fetch.requestPaused") return;
  const {requestId,request}=m.params, url=new URL(request.url);
  if(url.origin!==base || url.pathname.startsWith("/_next/image"))return send("Fetch.failRequest",{requestId,errorReason:"BlockedByClient"});
  if(!url.pathname.startsWith("/api/")) return send("Fetch.continueRequest",{requestId});
  if(url.pathname==="/api/companies/discover")searches++; if(url.pathname==="/api/signals")signals++;
  if(url.pathname==="/api/ask") questions.push(JSON.parse(request.postData).question);
  const data=url.pathname==="/api/icp/profiles" ? {profiles:[{name:"fixture",icp_name:"Fixture",buyer_summary:"Operations teams"}]} :
    url.pathname==="/api/companies/discover" ? {available:true,profile:"fixture",icp_name:"Fixture",results:[{...score(),top_signals:[],why_fits:null,signals_status:"ran",observations:[{signal:"hiring_surge",status:"detected",strength:1,evidence:"Posted a plant operations role.",as_of:"2026-11-01",source_url:"https://buyer.example/job",priority:"Hiring in operations",relevance:"A new operations lead may own the plant rollout."}]}, {...score(),domain:"second.example",company:"Second buyer",top_signals:[],signals_status:"ran",
      observations:[{signal:"news_mentions",status:"detected",evidence:"A second processing site opened.",source_url:"https://second.example/news"}]}],meta:{provider:"clay",counts:{returned_by_provider:3,reviewed:3,research:1,outside:0},search_plan:{provider:"clay",origin:"fallback",reason:"The AI planner timed out."},research:[{domain:"unverified.example",reason:"HQ missing"}]}} :
    url.pathname==="/api/ask"?{answer:"Mock reply",tools_used:[],sources:[]} : url.pathname==="/api/signals" ? {results:[{domain,company:"Example Buyer",signals:[],summary:{total_strength:0,detected_count:0,top_signals:[]},match_warning:warning("signals")}]} : url.pathname==="/api/icp/score" ? {results:[score()],icp_name:"Fixture",icp_profile:"fixture"} : {};
  return send("Fetch.fulfillRequest",{requestId,responseCode:200,responseHeaders:[{name:"Content-Type",value:"application/json"}],body:Buffer.from(JSON.stringify(data)).toString("base64")});
}
chrome.stdio[4].on("data",chunk=>{buffer+=chunk; let pos; while((pos=buffer.indexOf("\0"))>=0){const m=JSON.parse(buffer.slice(0,pos));buffer=buffer.slice(pos+1); if(m.id){const p=calls.get(m.id);calls.delete(m.id);if(m.error)p.reject(Error(m.error.message));else p.resolve(m.result);}else event(m).catch(e=>errors.push(e.message));}});
const timer=setTimeout(()=>{console.error("Browser test timed out");chrome.kill();process.exit(1);},60000);
try{
  const targets=await send("Target.getTargets");const target=targets.targetInfos.find(t=>t.type==="page");
  session=(await send("Target.attachToTarget",{targetId:target.targetId,flatten:true})).sessionId;
  await send("Runtime.enable");await send("Page.enable");await send("Fetch.enable",{patterns:[{urlPattern:"*"}]});
  async function poll(expression){
    for(let i=0;i<100;i++){
      const result=await send("Runtime.evaluate",{expression,returnByValue:true});
      if(result.result.value) return result.result.value;
      await new Promise(r=>setTimeout(r,100));
    }
    throw Error("Missing in browser: "+expression+"; "+errors.join(","));
  }
  await send("Page.navigate",{url:base});
  await poll("!!document.querySelector('button.search-submit:not([disabled])')");
  await send("Runtime.evaluate",{expression:"document.querySelector('button.search-submit').click()"});
  await poll("document.body.innerText.includes('Company size 85/100') && document.body.innerText.includes('Candidate source: clay') && document.body.innerText.includes('Companies needing verification (1)')");
  console.log("PASS shortlist displays actual points, candidate source and verification group");
  await poll("document.body.innerText.includes('A second processing site opened.') && document.body.innerText.includes('2 of 10 requested spots filled') && document.body.innerText.includes('Search using saved filters') && document.body.innerText.includes('The AI planner timed out.')");
  const row = await poll("document.querySelector('a[href*=\"/accounts/buyer.example\"]')?.href");
  await send("Page.navigate",{url:row});
  await poll("document.querySelector('article.briefing')?.textContent.includes('A new operations lead may own the plant rollout.')");
  await poll("document.querySelector('article.briefing')?.textContent.includes('Why it matters')");
  assert.equal(signals,0);
  const back=await poll("document.querySelector('a.brief-back')?.href");
  const evaluate=async expression=>(await send("Runtime.evaluate",{expression,returnByValue:true})).result.value;
  await evaluate("Array.from(document.querySelectorAll('summary')).find(s=>s.innerText.includes('Correct this recommendation')).click()");
  await evaluate(`(() => {const el=document.querySelector('input[maxlength="200"]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,'Confirm the plant owner first');el.dispatchEvent(new Event('input',{bubbles:true}));})()`);
  await poll("Array.from(document.querySelectorAll('button')).find(b=>b.innerText==='Save correction')?.disabled === false");
  await evaluate("Array.from(document.querySelectorAll('button')).find(b=>b.innerText==='Save correction').click()");
  await poll("document.querySelector('header.brief-cover')?.innerText.includes('Confirm the plant owner first')");
  const chat=await poll("document.querySelector('a.brief-ask')?.href.includes('assessment=') && document.querySelector('a.brief-ask').href");
  await send("Page.navigate",{url:chat});
  await poll("document.querySelector('textarea')?.value.length && !document.querySelector('button[type=submit]').disabled");
  await evaluate("document.querySelector('button[type=submit]').click()");
  await poll("document.querySelector('.ask-answer')?.innerText.includes('Mock reply')");
  assert.match(questions.at(-1),/Saved action: Research · Confirm the plant owner first/);
  assert.match(questions.at(-1),/Saved fit score: 85/);
  await send("Page.navigate",{url:back});
  await poll("document.body.innerText.includes('Confirm the plant owner first')");

  await poll("document.body.innerText.includes('A new operations lead may own the plant rollout.')");
  assert.equal(searches,1); assert.deepEqual(errors,[]);
  console.log("PASS opening a result reuses the sourced buying signal and returning restores the shortlist without another search");
}finally{clearTimeout(timer);chrome.kill();chrome.on("exit",()=>{try{rmSync(dir,{recursive:true,force:true,maxRetries:3});}catch{}});}