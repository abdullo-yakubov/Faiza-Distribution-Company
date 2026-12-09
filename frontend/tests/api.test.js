import test from 'node:test';
import assert from 'node:assert/strict';
import {api,setToken} from '../src/services/api.js';
test('parallel expired requests share one refresh and retry with the new token',async()=>{
 const native=globalThis.fetch;let refreshes=0,expired=0;setToken('expired');
 globalThis.fetch=async(url,options)=>{
  assert.equal(options.credentials,'include');assert.equal(options.headers['X-Faiza-Request'],'1');
  if(url==='/api/auth/refresh'){refreshes++;await new Promise(r=>setTimeout(r,20));return Response.json({accessToken:'fresh',user:{id:'test-user',login:'test',fullName:'Тестовый сотрудник',active:true,mustChangePassword:false,roles:['cashier']}});}
  if(options.headers.Authorization==='Bearer expired'){expired++;return new Response(null,{status:401});}
  assert.equal(options.headers.Authorization,'Bearer fresh');return Response.json({ok:true});
 };
 try{assert.deepEqual(await Promise.all([api('/one'),api('/two')]),[{ok:true},{ok:true}]);assert.equal(expired,2);assert.equal(refreshes,1);}finally{globalThis.fetch=native;setToken(null);}
});
test('server errors preserve details and forbidden requests are never retried',async()=>{
 const native=globalThis.fetch;let calls=0;globalThis.fetch=async()=>{calls++;return Response.json({detail:'Недостаточно прав'},{status:403});};
 try{await assert.rejects(()=>api('/users'),/Недостаточно прав/);assert.equal(calls,1);}finally{globalThis.fetch=native;}
});
// F-009 / D-V11-005: межвкладочная координация обновления сеанса.
const sessionReply=()=>Response.json({accessToken:'fresh',user:{id:'test-user',login:'test',fullName:'Тестовый сотрудник',active:true,mustChangePassword:false,roles:['cashier']}});
function withGlobal(name,value){const saved=Object.getOwnPropertyDescriptor(globalThis,name);Object.defineProperty(globalThis,name,{value,configurable:true,writable:true});return()=>{if(saved)Object.defineProperty(globalThis,name,saved);else delete globalThis[name];};}
function fakeLocks(){let tail=Promise.resolve();const names=[];return{names,request(name,options,task){names.push(name);const run=tail.then(()=>task());tail=run.catch(()=>{});return run;}};}
test('another tab holding the Web Lock finishes its rotation first; this tab never sends a replaced cookie',async()=>{
 const native=globalThis.fetch;const locks=fakeLocks();const restore=withGlobal('navigator',{locks});
 let jar='c1';const sent=[];const revoked=new Set();
 const rotate=()=>{sent.push(jar);if(revoked.has(jar))return new Response(null,{status:401});revoked.add(jar);jar='c'+(Number(jar.slice(1))+1);return sessionReply();};
 setToken('expired');
 globalThis.fetch=async(url,options)=>{
  if(url==='/api/auth/refresh'){await new Promise(r=>setTimeout(r,5));return rotate();}
  return options.headers.Authorization==='Bearer fresh'?Response.json({ok:true}):new Response(null,{status:401});
 };
 try{
  // Вкладка Б уже держит блокировку и ротирует cookie c1 -> c2; запрос этой вкладки ждёт и отправляет c2.
  const otherTab=locks.request('faiza-session-refresh',{mode:'exclusive'},async()=>{await new Promise(r=>setTimeout(r,30));rotate();});
  assert.deepEqual(await api('/one'),{ok:true});await otherTab;
  assert.deepEqual(sent,['c1','c2']);assert.ok(locks.names.every(n=>n==='faiza-session-refresh'));
 }finally{globalThis.fetch=native;restore();setToken(null);}
});
test('a 409 refresh_superseded answer is retried once with the current cookie',async()=>{
 const native=globalThis.fetch;let refreshes=0;setToken('expired');
 globalThis.fetch=async(url,options)=>{
  if(url==='/api/auth/refresh'){refreshes++;return refreshes===1?Response.json({code:'refresh_superseded'},{status:409}):sessionReply();}
  return options.headers.Authorization==='Bearer fresh'?Response.json({ok:true}):new Response(null,{status:401});
 };
 try{assert.deepEqual(await api('/one'),{ok:true});assert.equal(refreshes,2);}finally{globalThis.fetch=native;setToken(null);}
});
test('a second 409 ends the session instead of looping',async()=>{
 const native=globalThis.fetch;let refreshes=0;setToken('expired');
 globalThis.fetch=async url=>{if(url==='/api/auth/refresh'){refreshes++;return Response.json({},{status:409});}return new Response(null,{status:401});};
 try{await assert.rejects(()=>api('/one'),e=>e.status===401);assert.equal(refreshes,2);}finally{globalThis.fetch=native;setToken(null);}
});
test('a late 401 for a token that was already replaced is retried without a second rotation',async()=>{
 const native=globalThis.fetch;let refreshes=0;setToken('expired');
 globalThis.fetch=async(url,options)=>{
  if(url==='/api/auth/refresh'){refreshes++;await new Promise(r=>setTimeout(r,10));return sessionReply();}
  if(options.headers.Authorization==='Bearer expired'){if(url==='/api/slow')await new Promise(r=>setTimeout(r,60));return new Response(null,{status:401});}
  return Response.json({ok:url});
 };
 try{assert.deepEqual(await Promise.all([api('/fast'),api('/slow')]),[{ok:'/api/fast'},{ok:'/api/slow'}]);assert.equal(refreshes,1);}finally{globalThis.fetch=native;setToken(null);}
});
test('without Web Locks the localStorage lock waits for another tab',async()=>{
 const native=globalThis.fetch;const store=new Map([['faiza-session-refresh','other|'+Date.now()]]);
 const restoreNav=withGlobal('navigator',{});const restoreStorage=withGlobal('localStorage',{getItem:k=>store.has(k)?store.get(k):null,setItem:(k,v)=>store.set(k,String(v)),removeItem:k=>store.delete(k)});
 let refreshedAt=0;const released=Date.now()+80;setTimeout(()=>store.delete('faiza-session-refresh'),80);setToken('expired');
 globalThis.fetch=async(url,options)=>{if(url==='/api/auth/refresh'){refreshedAt=Date.now();return sessionReply();}return options.headers.Authorization==='Bearer fresh'?Response.json({ok:true}):new Response(null,{status:401});};
 try{assert.deepEqual(await api('/one'),{ok:true});assert.ok(refreshedAt>=released-5,'refresh waited for the other tab');assert.equal(store.has('faiza-session-refresh'),false,'own lock released');}
 finally{globalThis.fetch=native;restoreNav();restoreStorage();setToken(null);}
});
