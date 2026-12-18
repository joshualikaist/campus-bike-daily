// GitHub Pages has no Python server. Run the same calculations in a worker.
if (location.hostname.endsWith('github.io')) {
 const nativeFetch=window.fetch.bind(window), worker=new Worker('web/pages-worker.js');
 const pending=new Map();let next=0;
 worker.onmessage=({data})=>{
  const job=pending.get(data.id);if(!job)return;
  pending.delete(data.id);
  data.error?job.reject(new Error(data.error)):job.resolve(new Response(data.body,{status:data.status||200,headers:{'Content-Type':'application/json'}}));
 };
 worker.onerror=e=>{for(const job of pending.values())job.reject(new Error(e.message));pending.clear()};
 window.fetch=(url,options={})=>{
  if(typeof url!=='string'||!['/data','/compare'].includes(url)&&!url.startsWith('/weather/'))return nativeFetch(url,options);
  return new Promise((resolve,reject)=>{const id=++next;pending.set(id,{resolve,reject});worker.postMessage({id,url,body:options.body})});
 };
}
