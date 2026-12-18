const $=id=>document.getElementById(id), T=THREE, box=$('scene')
const renderer=new T.WebGLRenderer({antialias:true})
renderer.setPixelRatio(Math.min(devicePixelRatio,2))
box.append(renderer.domElement)
const scene=new T.Scene(), camera=new T.PerspectiveCamera(39,1,1,15000)
scene.background=new T.Color(0xdbeae9)
const skyLight=new T.HemisphereLight(0xffffff,0x9cafa7,1.9)
scene.add(skyLight)
const sun=new T.DirectionalLight(0xfff8e5,2)
sun.position.set(-600,950,400);scene.add(sun,sun.target)
let map=new T.Group(), marker, school, route, result, mode='ANN', scale=1, zoom=1,
 yaw=-.54, tilt=.275, center, radius, playing=false, time=0, schools, defaults
const current=()=>result.modes[mode]
function height(x,y){
 const a=school.grid,n=(a.length-1)/2,u=clamp(x/20+n,0,2*n-.00001),v=clamp(y/20+n,0,2*n-.00001),i=Math.floor(u),j=Math.floor(v)
 const lerp=(p,q,t)=>p+(q-p)*t
 return lerp(lerp(a[j][i],a[j][i+1],u-i),lerp(a[j+1][i],a[j+1][i+1],u-i),v-j)
}
const world=([x,y,z=height(x,y)],lift=0)=>new T.Vector3(x,z*scale+lift,-y)
function mesh(g,c,lit=false){
 const obj=new T.Mesh(g,lit?new T.MeshStandardMaterial({color:c,side:T.DoubleSide}):new T.MeshBasicMaterial({color:c}))
 map.add(obj);return obj
}
// Miniature bicycle with articulated legs. Local +X points forward.
let follow=true, cycle, wheels, legs, heading
const V=(...v)=>new T.Vector3(...v)
function rod(obj,a,b){
 const dir=b.clone().sub(a)
 obj.position.copy(a).lerp(b,.5)
 obj.scale.y=dir.length()
 obj.quaternion.setFromUnitVectors(V(0,1,0),dir.normalize())
 return obj
}
function makeCycle(){
 cycle=new T.Group(); map.add(cycle)
 const dark=0x132d37, gold=0xffb417, mint=0x00be93
 function part(g,color,parent=cycle){
  const o=new T.Mesh(g,new T.MeshStandardMaterial({color}))
  parent.add(o);return o
 }
 function bar(a,b,r,c,parent){
  return rod(part(new T.CylinderGeometry(r,r,1,9),c,parent),V(...a),V(...b))
 }
 function ball(p,r,c){
  const m=part(new T.SphereGeometry(r,16,12),c);m.position.set(...p);return m
 }
 wheels=[-.44,.64].map(x=>{
  const w=new T.Group();cycle.add(w);w.position.set(x,.345,0)
  part(new T.TorusGeometry(.319,.026,9,32),dark,w)
  part(new T.TorusGeometry(.286,.009,6,32),0xffffff,w)
  for(let i=0;i<6;i++)bar([0,0,0],[.29*Math.cos(i*Math.PI/3),.29*Math.sin(i*Math.PI/3),0],.005,dark,w)
  return w
 })
 const seat=[-.2,.98,0], bb=[0,.28,0],head=[.45,.86,0]
 const rear=[-.44,.345,0]
 for(const [a,b] of [[rear,bb],[rear,seat],[seat,head],[seat,bb],[bb,head],[head,[.64,.345,0]]])bar(a,b,.029,mint)
 bar([.08,.39,0],[.33,.71,0],.062,dark)
 bar([.39,1,0],head,.027,dark)
 bar([.39,1,-.26],[.39,1,.26],.022,dark)
 bar([-.31,.98,0],[-.09,.98,0],.037,dark)
 const lamp=part(new T.BoxGeometry(.045,.044,.095),0xea283d)
 lamp.position.set(-.304,.934,0);cycle.userData.lamp=lamp
 bar([.39,1,0],[.485,1,0],.04,dark)
 for(const z of [-.045,.045]){
  bar([-.44,.313,z],[0,.205,z],.006,dark)
  bar([-.44,.377,z],[0,.355,z],.006,dark)
 }
 const frameParts=cycle.children.length
 const hip=[-.2,1.035,0], shoulder=[.12,1.46,0]
 bar(hip,shoulder,.14,gold)
 ball(shoulder,.142,gold).scale.set(.83,.79,1.13)
 for(const side of [-1,1]){
  bar([-.17,1.25,.119*side],[.08,1.543,.115*side],.019,dark)
  ball([.39,1,side*.21],.05,dark)
  ball([.22,1.2,side*.21],.053,gold)
 }
 ball([.27,1.654,0],.069,dark).scale.set(.91,.58,1.58)
 ball([-.19,1.05,0],.139,dark).scale.y=.67
 bar([.08,1.41,0],[.16,1.6,0],.064,0xe0a075)
 const bag=ball([-.125,1.3,0],.16,0x264450)
 bag.scale.set(.6,1.24,.82);bag.rotation.z=-.62
 bar([-.244,1.278,-.09],[-.244,1.278,.09],.014,0xD6FACB)
 ball([.18,1.64,0],.118,0xe0a075)
 ball([.17,1.705,0],.145,dark).scale.y=.72
 ball([.17,1.72,0],.148,gold).scale.set(1.02,.62,.23)
 legs=[-1,1].map(s=>{
  const elbow=[.22,1.2,s*.21]
  bar([.12,1.46,s*.11],elbow,.055,gold)
  bar(elbow,[.39,1,s*.21],.037,0xe0a075)
  return [bar(hip,bb,.072,dark),bar(bb,seat,.046,0x244c68),bar(bb,head,.018,dark),part(new T.BoxGeometry(.23,.075,.09),0xf1f3dc)]
 })
 const person=new T.Group()
 person.add(...cycle.children.slice(frameParts))
 cycle.add(person);cycle.userData.person=person
 const walker=new T.Group()
 walker.position.z=.51
 cycle.add(walker);cycle.userData.walker=walker
 bar([-.11,.9,0],[-.07,1.43,0],.145,gold,walker)
 walker.add(ball([-.06,1.63,0],.116,0xe0a075),ball([-.06,1.692,0],.133,dark))
 bar([-.07,1.43,-.12],[.39,1,-.25],.047,gold,walker)
 bar([-.07,1.43,.12],[-.12,.94,.21],.046,gold,walker)
 for(let i=0;i<2;i++)bar([0,1,0],[0,0,0],.073,dark,walker)
 cycle.traverse(o=>{if(o.isMesh)o.castShadow=true});cycle.visible=follow
}
function ride(dist,phase,walking,speed,braking){
 cycle.userData.lamp.material.emissive.set(braking?0xff1200:0x61121a)
 cycle.userData.person.visible=!walking
 const walker=cycle.userData.walker
 walker.visible=walking
 if(walking){
  const phaseWalk=dist*4.6
  walker.children.slice(-2).forEach((leg,i)=>{
   const side=i?1:-1
   rod(leg,V(-.11,.91,side*.095),V(-.11+side*.31*Math.sin(phaseWalk),.07+.11*Math.max(0,side*Math.cos(phaseWalk)),side*.095))
  })
 }
 const forward=track.tangent(dist,.88)
 heading=track.tangent(dist+.8,4.6)
 const before=track.tangent(dist-1.5),after=track.tangent(dist+1.5)
 const curvature=Math.atan2(before.x*after.z-before.z*after.x,before.x*after.x+before.z*after.z)/3
 const bank=walking?0:clamp(Math.atan(speed*speed*curvature/9.81),-.42,.42)
 cycle.position.copy(track.at(dist)).add(V(0,.018,0))
 cycle.rotation.order='YZX'
 cycle.rotation.y=Math.atan2(-forward.z,forward.x)
 cycle.rotation.z=Math.asin(forward.y)
 cycle.rotation.x=bank
 wheels[1].rotation.order='YXZ'
 wheels[1].rotation.y=-clamp(Math.atan(1.08*curvature),-.43,.43)
 for(const wheel of wheels)wheel.rotation.z=-dist/.345
 legs.forEach(([thigh,shin,crank,shoe],i)=>{
  const angle=i*Math.PI-phase, z=i===0?-.11:.11
  const ankle=V(.17*Math.cos(angle),.28+.17*Math.sin(angle),z),hip=V(-.2,1.035,z)
  shoe.position.copy(ankle);shoe.position.x-=.03
  const mid=ankle.clone().lerp(hip,.5)
  const bend=Math.sqrt(Math.max(0,.49**2-hip.distanceToSquared(ankle)/4))
  const knee=mid.add(V(hip.y-ankle.y,ankle.x-hip.x,0).normalize().multiplyScalar(bend))
  rod(thigh,hip,knee);rod(shin,knee,ankle);rod(crank,V(0,.28,z),ankle)
 })
}
let campusWide=false
function overviewBounds(){
 const pts=campusWide?school.boundary:route.points
 const bounds=new T.Box3().setFromPoints(pts.map(p=>world(p)))
 center=bounds.getCenter(V())
 radius=Math.max(190,bounds.getSize(V()).length()*(campusWide?.57:.64))
 $('campus').textContent=campusWide?'경로 확대':'캠퍼스 전체'
 $('campus').hidden=follow
}
$('campus').onclick=()=>{
 campusWide=!campusWide
 overviewBounds()
 resetView()
}
$('follow').onclick=()=>{
 campusWide=false
 follow=!follow;zoom=1;yaw=follow?-.54:.26;tilt=follow?.275:.88
 $('follow').textContent=follow?'전체 경로':'자전거 추적'
 if(follow){$('rate').value='1';scale=1;$('scale').textContent='고도 ×1'}
 rebuild()
}
function draw(){
 if(!center||!box.clientWidth)return
 const w=box.clientWidth,h=box.clientHeight
 if(camera.aspect!==w/h||renderer.domElement.clientWidth!==w){
  renderer.setSize(w,h);camera.aspect=w/h;camera.updateProjectionMatrix()
 }
 const dist=radius*zoom*3.4/Math.min(1.22,camera.aspect)
 camera.position.set(Math.sin(yaw)*Math.cos(tilt),Math.sin(tilt),Math.cos(yaw)*Math.cos(tilt))
 camera.position.multiplyScalar(dist).add(center)
 camera.lookAt(center)
 if(follow&&cycle&&heading){
  const target=cycle.position.clone().add(V(0,1,0))
  const angle=Math.atan2(-heading.x,-heading.z)+yaw
  camera.position.set(Math.sin(angle)*Math.cos(tilt),Math.sin(tilt),Math.cos(angle)*Math.cos(tilt))
  camera.position.multiplyScalar(6*Math.max(.67,zoom)/Math.min(camera.aspect,1)).add(target)
  camera.lookAt(target.addScaledVector(heading,1.05))
 }
 lightFrame()
 if(filming()&&heading)renderFilm()
 else renderer.render(scene,camera)
 if(!follow&&route){
  for(const [id,i,name] of [['originLabel',0,'출발'],['finishLabel',-1,'도착']]){
   const el=$(id),v=world(route.points.at(i),12).project(camera)
   el.style.left=((v.x+1)*w/2)+'px';el.style.top=((1-v.y)*h/2)+'px'
   el.textContent=name
  }
 }
}
function rebuild(){
 scene.remove(map);map.traverse(o=>{o.geometry?.dispose();o.material?.map?.dispose();o.material?.dispose();if(o.isInstancedMesh)o.dispose()})
 map=new T.Group();scene.add(map)
 const span=(school.grid.length-1)*20,n=span/terrainStep
 const g=new T.PlaneGeometry(span,span,n,n)
 overviewBounds()
 const positions=g.attributes.position
 for(let i=0;i<positions.count;i++)positions.setZ(i,height(positions.getX(i),positions.getY(i))*scale)
 g.rotateX(-Math.PI/2);g.computeVertexNormals()
 const ground=new T.Mesh(g)
 ground.receiveShadow=true;map.add(ground);map.userData.ground=ground
 track=buildTrack()
 makeCycle()
 dressScene()
 if(!follow)map.add(new T.Line(new T.BufferGeometry().setFromPoints(school.boundary.map(p=>world(p,2))),new T.LineBasicMaterial({color:0x48796a})))
 const pts=route.points.map(p=>world(p,follow?1.15:5)),width=follow?.06:radius*.008
 if(!follow)mesh(new T.SphereGeometry(width*2.3),0x062e73).position.copy(pts[0])
 if(!follow)mesh(new T.OctahedronGeometry(width*3.3),0x07294f).position.copy(pts.at(-1))
 marker=mesh(new T.SphereGeometry(width*2.1),0xfaff44)
 setupFilm();marker.visible=!follow
 marker.add(new T.Mesh(new T.RingGeometry(width*2.6,width*3.6,32),new T.MeshBasicMaterial({color:0x12342e,side:2})))
 update()
}
let drag
renderer.domElement.onpointerdown=e=>{drag=[e.clientX,e.clientY];e.target.setPointerCapture(e.pointerId)}
renderer.domElement.onpointermove=e=>{
 if(!drag)return
 yaw-=(e.clientX-drag[0])*.008
 tilt=Math.max(.18,Math.min(1.54,tilt+(e.clientY-drag[1])*.006))
 drag=[e.clientX,e.clientY];draw()
}
renderer.domElement.onlostpointercapture=()=>drag=null
box.addEventListener('wheel',e=>{e.preventDefault();zoom=Math.min(3,Math.max(.25,zoom*Math.exp(e.deltaY*.001)));draw()},{passive:false})
function resetView(){yaw=follow?-.54:campusWide?0:.26;tilt=follow?.275:campusWide?1.43:.88;zoom=1;draw()}
$('home').onclick=resetView
$('scale').onclick=()=>{scale=scale===1?3:1;$('scale').textContent='고도 ×'+scale;rebuild()}
new ResizeObserver(draw).observe(box)
const fmt=t=>Math.floor(Math.round(t)/60)+':'+String(Math.round(t)%60).padStart(2,'0')
const cards=items=>items.map(([label,val])=>'<div>'+label+'<b>'+val+'</b></div>').join('')
function motorPlot(){
 const cap=result.environment.torque,power=result.environment.motor
 const pts=Array.from({length:251},(_,rpm)=>{
  const torque=Math.min(cap*clamp((250-rpm)/90,0,1),power*30/Math.PI/Math.max(.001,rpm))
  return (50+rpm*2.48)+','+(148-torque*118/cap)
 }).join(' ')
 const grid=[0,50,100,150,200,250].map(n=>'<path stroke="#dce4df" d="M'+(50+n*2.48)+' 30v118"/><text x="'+(50+n*2.48)+'" y="167" text-anchor="middle">'+n+'</text>').join('')
 $('torquePlot').innerHTML='<g font-size="12" fill="#406858">'+grid+'<text x="13" y="15">Nm</text><text x="13" y="35">'+cap+'</text><text x="19" y="151">0</text><text x="686" y="167">rpm</text><path d="M50 30V148H670" fill="none" stroke="#568b77"/><polyline points="'+pts+'" stroke="#077458" stroke-width="3" fill="none"/><circle id="operatingPoint" r="5" fill="#ef6a27"/></g>'
}
function update(){
 const m=current(), rows=m.rows
 let j=rows.findIndex(r=>r.t>time)
 if(j<0)j=rows.length
 const r=rows[j-1], dt=time-r.t
 const velocity=Math.max(0,r.speed/3.6+r.accel*dt)
 const d=r.d+.5*(r.speed/3.6+velocity)*dt
 const braking=r.brake>1
 const pos=track.at(d),p=[pos.x,-pos.z,(pos.y-(follow?0:5))/scale]
 marker.position.copy(pos).add(V(0,3,0));marker.lookAt(camera.position)
 $('originLabel').hidden=follow;$('finishLabel').hidden=follow
 const walking=r.walking
 if(filming())filmDisplay(d,velocity,r,braking)
 if(follow)ride(d,r.phase+(d-r.d)*r.radPerMetre,walking,velocity,braking)
 $('hud').innerHTML=(walking?'<strong>하차 · 도보 이동</strong>':route.kinds[r.i]==='experiment'?'<strong>가상 개방 구간</strong>':'')+(braking?'<strong>제동 중</strong>':r.bend_limit<Math.min(env.max_kmh,env.slick?10.8:roadWet?14.4:25)-.2&&!walking?'<strong>감속 구간</strong>':'')+'<b>'+(velocity*3.6).toFixed(1)+' km/h</b>경사 '+r.grade.toFixed(1)+'% · '+(r.wind>=0?'맞바람 ':'뒷바람 ')+Math.abs(r.wind).toFixed(1)+' m/s<br>페달 '+Math.round(r.human)+' W · 모터 '+Math.round(r.motor)+' W<br>'+r.gear+' · '+Math.round(velocity*r.radPerMetre*30/Math.PI)+' rpm<br>잔량 '+(r.wh-(time-r.t)*r.motor/2880).toFixed(2)+' Wh'
 $('operatingPoint').setAttribute('cx',50+r.wheel_rpm*2.48)
 $('operatingPoint').setAttribute('cy',148-r.torque*118/env.torque)
 $('torqueInfo').textContent='초록선은 설계 상한 · 주황점은 현재 구간 평균 '+r.wheel_rpm.toFixed(1)+' rpm, '+r.torque.toFixed(1)+' Nm · 제동 손실 합계 '+m.brake_kj.toFixed(1)+' kJ'
 $('telemetry').innerHTML='<span>가속도 <i>'+r.accel.toFixed(2)+' m/s²</i></span><span>바퀴 토크 <i>'+r.torque.toFixed(1)+' Nm</i></span><span>페달 여력 <i>'+Math.round(time>=m.time?m.final_reserve:r.reserve)+'%</i></span><span>주행 평균 <i>'+m.riding_avg.toFixed(1)+' km/h</i></span><span>전체 평균 <i>'+m.avg.toFixed(1)+' km/h</i></span>'
 $('seek').value=time/m.time*10000;$('clock').value=fmt(time)+' / '+fmt(m.time)
 $('cursor').setAttribute('transform','translate('+(54+745*d/m.distance)+' 0)')
 $('geo').textContent=(school.origin[1]+p[1]/110970).toFixed(5)+'° N  ·  '+(school.origin[0]+p[0]/school.mx).toFixed(5)+'° E　|　건물 중심에서 도로까지 직선거리 '+route.offset.join(' / ')+' m 제외'
 draw()
}
function profile(){
 const m=current(),zs=route.points.map(p=>p[2]),lo=Math.min(...zs),hi=Math.max(...zs)
 const y=z=>65-50*(z-lo)/Math.max(.01,hi-lo)
 const xs=m.rows.filter(r=>r.f===0).map(r=>54+745*r.d/m.distance).concat(799)
 const path=zs.map((z,i)=>xs[i]+','+y(z)).join(' ')
 $('profile').innerHTML='<polygon fill="#d5efe2" points="54,70 '+path+' 799,70"/><polyline points="'+path+'" fill="none" stroke="#08775a" stroke-width="2"/><g font-size="12" fill="#42665b"><text x="0" y="20">'+hi.toFixed(1)+'m</text><text x="0" y="69">'+lo.toFixed(1)+'m</text></g><path id="cursor" stroke="#ed681b" stroke-width="3" d="M0 6V74"/>'
}

function sketch(){
 const f=result.fit,s=f.seat,h=f.hand,q=f.shoulder,bb=[0,0],rear=[-430,55],front=[660,55],ped=[0,-f.crank]
 const circle=(p,r,c,w)=>'<circle cx="'+p[0]+'" cy="'+p[1]+'" r="'+r+'" stroke="'+c+'" stroke-width="'+w+'" fill="none"/>'
 const line=(ps,c,w)=>'<polyline fill="none" stroke="'+c+'" stroke-width="'+w+'" points="'+ps.join(' ')+'"/>'
 const ink='#234948',green='#0e9873',orange='#ef843d'
 let svg=''
 for(const wheel of [rear,front]){
  for(let i=0;i<12;i++)svg+=line([wheel,[wheel[0]+328*Math.cos(i*Math.PI/6),55+328*Math.sin(i*Math.PI/6)]],'#c5d8ce',4)
  svg+=circle(wheel,335,ink,29)+circle(wheel,302,green,7)
 }
 const head=[430,430],seatTube=s.map(v=>v*.65)
 svg+=line([bb,s],ink,24)+line([rear,bb,head,seatTube,rear],green,35)+line([bb,seatTube],green,40)
 svg+=line([[95,115],[304,320]],ink,84)+line([front,head,[425,h[1]-75],h],ink,28)
 svg+=line([[s[0]-105,s[1]],[s[0]+85,s[1]]],ink,44)+circle(bb,87,ink,16)+line([bb,ped],ink,20)+line([[-50,ped[1]],[60,ped[1]]],ink,20)
 const dx=h[0]-q[0],dy=h[1]-q[1],elbow=[q[0]+dx/2+dy*.181,q[1]+dy/2-dx*.181]
 const leg=Number($('inseam').value)*11.5, ankle=[-80,ped[1]+70]
 const length=Math.hypot(ankle[0]-s[0],ankle[1]-s[1])
 const bend=Math.sqrt(Math.max(0,leg**2-length**2))/2/length
 const knee=[(s[0]+ankle[0])/2+(s[1]-ankle[1])*bend,(s[1]+ankle[1])/2+(ankle[0]-s[0])*bend]
 svg+=line([s,knee,ankle,[35,ped[1]+16]],orange,39)+circle(knee,24,ink,8)
 svg+=line([s,q,elbow,h],orange,38)+circle([q[0]+45,q[1]+110],75,orange,32)
 svg+=line([s,bb],'#9adefa',9)+circle(s,22,ink,9)+circle(h,23,green,10)
 $('sketch').setAttribute('viewBox','-850 '+(-q[1]-240)+' '+Math.max(1950,h[0]+970)+' '+(q[1]+600))
 $('sketch').innerHTML='<g transform="scale(1 -1)" stroke-linecap="round" stroke-linejoin="round">'+svg+'</g>'
 $('fit').innerHTML=cards([['안장 높이',Math.round(f.height)+' mm'],['안장 → 그립 수평',Math.round(f.span)+' mm'],['그립 높이차',Math.round(f.rise)+' mm'],['크랭크 후보',f.crank+' mm']])
}
const modes={ANN:'자동 · ANN',OFF:'보조 없음',ALL:'전 구간',HILL:'언덕 전용'}
function pause(){playing=false;$('play').textContent='▶ 재생'}
let objective='fast', referenceKey=''
const labels={fast:'시간 우선',short:'최단거리',ride:'하차 없이',trial:'가상 실험 · 언덕 개방'}
function compareNaver(){
 const d=Number($('refD').value),t=Number($('refT').value)
 const signed=n=>(n>0?'+':'')+Math.round(n)
 const diff=[]
 if(d>0)diff.push(signed(current().distance-d)+' m')
 if(t>0)diff.push(signed(current().time-60*t)+'초')
 $('diff').textContent=diff.length?'시뮬레이션 − 네이버  '+diff.join(' / '):''
}
$('naver').oninput=compareNaver
function reference(){
 const [lon,lat]=school.origin
 const coord=([x,y])=>[(lat+y/110970).toFixed(6),(lon+x/school.mx).toFixed(6)]
 const [slat,slng]=coord(route.points[0]),[dlat,dlng]=coord(route.points.at(-1))
 const key=[slat,slng,dlat,dlng].join()
 if(key!==referenceKey){
  referenceKey=key;$('refD').value='';$('refT').value=''
  const url='nmap://route/bicycle?slat='+slat+'&slng='+slng+'&sname='+encodeURIComponent(route.a)+'&dlat='+dlat+'&dlng='+dlng+'&dname='+encodeURIComponent(route.b)+'&appname='+encodeURIComponent(location.origin)
  $('navlink').href=url
  $('coords').textContent='출발 '+slat+', '+slng+' · 도착 '+dlat+', '+dlng
  const qr=qrcode(0,'M');qr.addData(url);qr.make()
  $('qr').innerHTML=qr.createSvgTag({scalable:true})
 }
 compareNaver()
}
function routeCards(){
 const c=result.choices
 objective=result.chosen
 $('choices').innerHTML=['fast','short','ride','trial'].filter(k=>c[k]).map(k=>{
  const v=c[k]
  return '<button data-key="'+k+'" class="'+(k===objective?'on':'')+'">'+labels[k]+'<span>'+Math.round(v.distance)+' m · '+fmt(v.time)+' · 하차 '+Math.round(v.walk)+' m</span></button>'
 }).join('')
 const delta=Math.round(c.short.time-c.fast.time)
 const info=delta>0?'시간 우선은 최단거리보다 '+Math.round(c.fast.distance-c.short.distance)+' m 더 이동하고 '+delta+'초 절약합니다.':'최단거리와 시간 우선의 예상 시간이 같습니다.'
 $('why').textContent=objective==='trial'?'실험 전용 · 자전거 통행 금지로 등록된 대학로291번라길 일부를 가상 개방했습니다. 실제 이동 안내로 사용하지 마세요.':info+' 도보 상한은 4 km/h입니다.'
 if(!c.ride)$('why').textContent+=' 현재 조건에서 하차 없는 대안을 찾지 못했습니다.'
 reference()
}
$('choices').onclick=e=>{
 const key=e.target.closest('button')?.dataset.key
 if(key){objective=key;calculate()}
}
function show(){
 routeCards()
 pause();time=0;$('nextBend').textContent='다음 코너'
 const m=current(),all=result.modes
 let phase=0
 m.rows.forEach((row,i)=>{
  row.radPerMetre=row.rpm*Math.PI/30/((row.speed+row.end_speed)/7.2)
  row.phase=phase;phase+=((m.rows[i+1]?.t??m.time)-row.t)*row.rpm*Math.PI/30})
 $('title').textContent=route.a+' → '+route.b
 $('tag').textContent=school.name+'　/　'+modes[mode]
 const peak=Math.max(...m.rows.map(r=>Math.abs(r.grade)))
 $('warning').textContent='최대 절대 경사 추정 '+peak.toFixed(1)+'%'+(peak>12?' · 급경사 검토 필요. 30 m 표면 고도에 건물·수목이 포함될 수 있습니다.':'')+(m.rows.some(r=>r.rpm>0&&r.rpm<40&&Math.abs(r.accel)<.1)?' · 40 rpm 미만 구간은 실제 주행이 어려울 수 있습니다.':'')
 if(m.forced_walk>.01)$('warning').textContent+=' · 구동력 부족으로 추가 하차 '+m.forced_walk.toFixed(1)+' m'
 $('metrics').innerHTML=cards([['도로 거리',Math.round(m.distance)+' m'],['누적 상승','+'+m.ascent.toFixed(1)+' m'],['예상 시간',fmt(m.time)],['배터리 소모',m.energy.toFixed(2)+' Wh']])
 $('comparison').innerHTML=Object.keys(modes).map(k=>{
  const v=all[k]
  return '<button data-mode="'+k+'" class="'+(k===mode?'on':'')+'">'+modes[k]+'<b>'+fmt(v.time)+' · '+v.energy.toFixed(2)+' Wh</b>페달 일량 '+v.work.toFixed(1)+' kJ</button>'
 }).join('')
 $('summary').textContent='ANN 자동 보조는 전 구간 보조 대비 '+(all.ANN.time-all.ALL.time).toFixed(1)+'초 차이 · 배터리 '+(all.ALL.energy-all.ANN.energy).toFixed(2)+' Wh 절약'
 const [base,upgrade]=result.presets
 $('presets').innerHTML=result.presets.map(v=>'<button data-motor="'+v.watts+'" class="'+(result.environment.motor===v.watts&&result.environment.max_kmh===v.kmh?'on':'')+'">'+v.watts+' W · 상한 '+v.kmh+' km/h<b>'+fmt(v.time)+' · '+v.energy.toFixed(2)+' Wh</b>평균 '+v.avg.toFixed(1)+' · 최고 '+v.peak.toFixed(1)+' km/h</button>').join('')
 const delta=upgrade.time-base.time, energy=upgrade.energy-base.energy
 $('tradeoff').textContent='250 W 설정의 차이　'+(delta>0?'+':'')+delta.toFixed(1)+'초 · '+(energy>0?'+':'')+energy.toFixed(2)+' Wh　|　선택한 길과 보조 방식을 고정한 비교입니다. 설정을 누르면 경로를 다시 탐색합니다.'
 sketch();profile();motorPlot();rebuild()
}
$('presets').onclick=e=>{
 const w=e.target.closest('button')?.dataset.motor
 if(!w)return
 $('motor').value=w;$('max_kmh').value=w==='150'?18:25;calculate()
}
$('comparison').onclick=e=>{const v=e.target.closest('button')?.dataset.mode;if(v){mode=v;calculate()}}
$('tabs').onclick=e=>{
 if(e.target.tagName!=='BUTTON')return
 const design=e.target===$('tabs').lastElementChild
 for(const b of $('tabs').children)b.classList.toggle('on',b===e.target)
 $('design').hidden=!design;$('terrain').hidden=design
 if(design)pause();else draw()
}
let serial=0, weatherID=0, conditions={}
const presets={slick:{temp:9,wind:5,direction:315,rain:6,slick:1},clear:{temp:20,wind:0,direction:0,rain:0},rain:{temp:14,wind:3,direction:0,rain:1},wind:{temp:10,wind:7,direction:270,rain:0}}
async function loadWeather(){
 const ticket=++weatherID
 const option=$('weather').value
 let label='시나리오'
 conditions=presets[option]
 if(option==='live'){
  pause();++serial
  $('conditions').textContent='날씨 조회 중…'
  try{
   const resp=await fetch('/weather/'+$('school').value)
   if(!resp.ok)throw Error()
   const w=await resp.json()
   if(ticket!==weatherID)return
   label=w.time.replace('T',' ')+' KST';conditions=w.values
  }catch{
   if(ticket!==weatherID)return
   $('weather').value='clear';conditions=presets.clear;label='조회 실패 · 맑음 적용'
  }
 }
 const c=conditions
 $('conditions').textContent=label+' · '+c.temp+'°C · '+c.wind+' m/s ('+c.direction+'°) · '+(c.rain?'강수':'건조')
 calculate()
}
async function calculate(){
 if(!conditions)return
 pause()
 const id=++serial,params={...conditions}
 for(const k of Object.keys(fields)){
  if((k==='torso'||k==='arm')&&!$(k).value)continue
  if(!$(k).value){$('error').textContent=fields[k]+' 값을 입력하세요';return}
  params[k]=Number($(k).value)
 }
 const req={params,mode,objective,id:$('school').value,start:$('start').value,end:$('end').value}
 try{
  const response=await fetch('/compare',{method:'POST',body:JSON.stringify(req)})
  const data=await response.json()
  if(id!==serial)return
  if(data.error!==undefined){$('error').textContent='입력 범위를 확인하세요 · '+(fields[data.error]||data.error)+' (이전 계산 유지)';return}
  $('error').textContent=''
  result=data;result.environment={...params};school=schools[req.id];route=data.route;show()
 }catch(e){console.error(e);$('error').textContent='계산 실패 · 서버와 입력을 확인하세요'}
}
function destinations(){
 const prev=$('end').value
 const options=schools[$('school').value].places.filter(n=>n!==$('start').value)
 $('end').replaceChildren(...options.map(n=>new Option(n,n)))
 if(options.includes(prev))$('end').value=prev
}
function selectSchool(){
 objective='fast'
 const s=schools[$('school').value]
 $('start').replaceChildren(...s.places.map(n=>new Option(n,n)))
 destinations();resetView();loadWeather()
}
$('school').onchange=selectSchool
$('weather').onchange=loadWeather
$('start').onchange=()=>{destinations();resetView();calculate()}
$('end').onchange=()=>{resetView();calculate()}
$('reverse').onclick=()=>{
 const prev=$('start').value
 $('start').value=$('end').value;destinations();$('end').value=prev;calculate()
}
$('play').onclick=()=>{
 if(playing)return pause()
 if(time>=current().time)time=0
 last=performance.now();playing=true;$('play').textContent='Ⅱ 정지'
}
$('seek').oninput=()=>{pause();time=current().time*$('seek').value/10000;update()}
$('nextBend').onclick=()=>{
 const turns=current().rows.filter(r=>r.f===0&&r.i>0&&track.tangent(r.d-2).dot(track.tangent(r.d+2))<.93)
 if(!turns.length){$('nextBend').textContent='코너 없음';return}
 const row=turns.find(r=>r.t>time+4.1)||turns[0]
 time=Math.max(0,row.t-3)
 if(!follow)$('follow').click()
 $('rate').value='1';update()
 if(!playing)$('play').click();else last=performance.now()
}
document.addEventListener("visibilitychange",()=>{if(document.hidden)pause()})
let last=0
function frame(now){
 const step=Math.max(0,(now-last)/1000)
 if(playing){
  clockFX+=step
  time=Math.min(current().time,time+step*Number($('rate').value))
  if(time>=current().time)pause()
  update()
 }
 last=now;requestAnimationFrame(frame)
}
const fields={weight:'체중 · kg',height:'키 · cm',inseam:'인심 · cm',torso:'상체 길이 · cm',arm:'팔 길이 · cm',posture:'상체 각도 · °',saddle:'안장 미세 조정 · mm',watts:'페달 한도 · W',bike:'차체 질량 · kg',motor:'모터 한도 · W',max_kmh:'속도 상한 · km/h',torque:'최대 토크 · Nm',threshold:'보조 시작 경사 · %',battery:'배터리 · Wh',charge:'초기 충전 · %'}
function reset(){
 const items=Object.entries(fields).map(([k,v])=>'<label>'+v+'<input type="number" step="any" id="'+k+'" '+(['arm','torso'].includes(k)?'placeholder="자동"':'value="'+defaults[k]+'"')+'></label>')
 $('inputs').innerHTML='<h2>라이더</h2>'+items.slice(0,3).join('')+'<details><summary>고급 설정</summary>'+items.slice(3).join('')+'</details>'
}
$('reset').onclick=()=>{reset();$('weather').value='clear';mode='ANN';objective='fast';loadWeather()}
$('inputs').onchange=calculate
initCinema()
fetch('/data').then(r=>r.json()).then(d=>{
 schools=d.schools;defaults=d.defaults
 $('school').innerHTML=Object.entries(schools).map(([k,s])=>'<option value="'+k+'">'+s.name+'</option>').join('')
 const t=d.stats
 const curve=t.history.map((v,i)=>i*50+','+(76-v*150)).join(' ')
 $('report').innerHTML='<p>합성 학습 '+t.train+'건 · 독립 평가 '+t.test+'건 · '+t.epochs+'회 반복 · '+t.seconds+'초</p><svg viewBox="0 0 600 80" preserveAspectRatio="none"><polyline points="'+curve+'" fill="none" stroke="#04785a" stroke-width="3"/></svg><p>훈련 평균 절대오차 (0 → 120회) · 평가 오차 '+(100*t.mae).toFixed(2)+'%p / 고정 평균값 '+(100*t.baseline).toFixed(2)+'%p</p><p>매 도로 구간에서 저항력, 맞바람, 강수, 잔량, 공기저항 계수, 페달 가용 출력, 모터 한도를 입력합니다. 은닉층 24개 뉴런이 순항 보조 비율을 예측하고 속도 오차로 출발·재가속을 보완합니다. 물리식으로 만든 목표를 학습한 시뮬레이션이며 실제 주행 정확도와는 다릅니다.</p>'
 reset();selectSchool();requestAnimationFrame(frame)
})
