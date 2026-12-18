importScripts('https://cdn.jsdelivr.net/pyodide/v0.27.7/full/pyodide.js');
const ready=(async()=>{
 const py=await loadPyodide();
 for(const name of ['bike.py','routing.py','app.py','campuses.json','model.json']){
  const response=await fetch('../'+name);
  if(!response.ok)throw Error('파일을 불러오지 못했습니다: '+name);
  py.FS.writeFile(name,await response.text());
 }
 py.runPython('import app, json\nfrom routing import plan');
 return py;
})();
onmessage=async({data})=>{
 try{
  const py=await ready;
  if(data.url.startsWith('/weather/')){
   const key=data.url.split('/')[2];
   py.globals.set('school_key',key);
   const origin=JSON.parse(py.runPython('json.dumps(app.DATA[school_key]["origin"])'));
   const response=await fetch('https://api.open-meteo.com/v1/forecast?latitude='+origin[1].toFixed(3)+'&longitude='+origin[0].toFixed(3)+'&current=temperature_2m,precipitation,wind_speed_10m,wind_direction_10m&wind_speed_unit=ms&timezone=Asia%2FSeoul');
   if(!response.ok)throw Error('날씨를 불러오지 못했습니다');
   const c=(await response.json()).current;
   postMessage({id:data.id,body:JSON.stringify({time:c.time,values:{wind:c.wind_speed_10m,direction:c.wind_direction_10m,temp:c.temperature_2m,rain:c.precipitation}})});
  }else{
   py.globals.set('request_body',data.body||'{}');
   const body=py.runPython(data.url==='/data'
    ? 'json.dumps(dict(defaults=app.DEFAULT, schools={k:{n:x for n,x in s.items() if n not in ("edges","routes","stops")} for k,s in app.DATA.items()}, stats=app.MODEL["stats"]), ensure_ascii=False, allow_nan=False)'
    : 'r=json.loads(request_body)\njson.dumps(plan(app.DATA[r["id"]], r["start"], r["end"], r["params"], r.get("mode","ANN"), r.get("objective","fast")), ensure_ascii=False, allow_nan=False)');
   postMessage({id:data.id,body});
  }
 }catch(e){postMessage({id:data.id,error:String(e)})}
};
