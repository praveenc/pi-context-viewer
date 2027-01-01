// Runs the built adapter over a real session store. Prints only counts, sizes, times and type names.
const R=process.cwd()+'/dist/core/', home=process.argv[2];
const {piAdapter:A}=await import(R+'adapter/pi.js'); const {confinedFs}=await import(R+'store/confined.js');
const M=await import(R+'manifest/index.js'); const F=await import(R+'tail/framer.js'); const {readFileSync}=await import('node:fs');
const man=M.BUILTIN; const store=confinedFs(home+'/sessions'); let t=performance.now(); const L=A.list(store,man); console.log('listed',L.length,'ms',Math.round(performance.now()-t));
t=performance.now(); A.list(store,man); console.log('second list ms',Math.round(performance.now()-t));
const c={}, add=(k,n=1)=>c[k]=(c[k]??0)+n; const times=[], gaps=[], ut={}, mf={}, types={};
for(const e of L){ try{ const buf=readFileSync(e.path); const f=new F.LineFramer(); const lines=f.push(buf); t=performance.now(); const r=A.open(e,man); r.apply(lines); const v=r.view(); times.push(performance.now()-t);
 add('sessions'); add('blocks',v.blocks.length); add('requests',v.usage.length);
 for(const u of v.usage){ const s=Object.values(u.byType).reduce((a,b)=>a+b,0); if(Math.abs(s-u.used)>1) add('BAD sum'); if(u.promptTokens!=null&&Math.abs(u.used-u.promptTokens)>1) add('BAD used!=prompt'); if(u.promptTokens==null) add('no prompt size'); if(u.sizeTokens==null) add('unknown window'); if(u.sizeTokens&&u.used>u.sizeTokens*1.001) add('over window'); for(const k in u.byType) types[k]=(types[k]??0)+1; if(u.promptTokens) gaps.push((u.byType.unattributed??0)/u.promptTokens);}
 for(const b of v.blocks) if(!(b.tokens>=0)) add('BAD tokens');
 for(const[k,n]of Object.entries(v.diagnostics.unknownTypes??{})) ut[k]=(ut[k]??0)+n; for(const[k,n]of Object.entries(v.diagnostics.missingFields??{})) mf[k]=(mf[k]??0)+n;
 for(const k of['malformedLines','missingParents','duplicateIds']) add(k,v.diagnostics[k]??0);
 if(v.cost?.partial) add('partial cost');
 }catch(x){add('THROW '+x.constructor.name+' '+String(x.stack).split('\n')[1]?.match(/[\w-]+\.js:\d+/)?.[0]);}}
const q=(a,p)=>{a.sort((x,y)=>x-y);return a[Math.floor((a.length-1)*p)]?.toFixed(3)};
console.log(c); console.log('ms p50/p95/max',q(times,.5),q(times,.95),q(times,1)); console.log('gap share p10/50/90/max',q(gaps,.1),q(gaps,.5),q(gaps,.9),q(gaps,1)); console.log('unknown types',ut,'missing',mf); console.log(types);
