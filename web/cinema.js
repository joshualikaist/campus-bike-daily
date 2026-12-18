// Scene lighting and optics. All movement is sampled at simulation time, including seeks.
let cinematic=true,shot=0,skyMap,filmSky,keyDir,screenPass,buffer,screenCamera,mapLength
function filming(){return cinematic&&follow}
function initCinema(){
 riderView.value=V()
 skyMap=new T.TextureLoader().load('web/horizon.svg',()=>{if(marker)draw()})
 skyMap.wrapS=T.RepeatWrapping
 skyMap.colorSpace=T.SRGBColorSpace
 $('cinema').onclick=()=>{
  if(!follow){cinematic=true;$('follow').click();return}
  cinematic=!cinematic
  if(cinematic){scale=1;$('scale').textContent='고도 ×1'}
  rebuild()
 }
 $('shot').onclick=()=>{
  shot=(shot+1)%3
  $('shot').textContent='카메라 · '+['연출','저공','항공'][shot]
  resetView()
 }
 $('expand').onclick=()=>{
  const big=$('terrain').classList.toggle('expanded')
  $('expand').setAttribute('aria-pressed',big)
  $('expand').textContent=big?'✕':'⛶'
  if(marker)draw()
 }
 document.addEventListener('keydown',e=>{
  if(e.repeat||e.ctrlKey||e.metaKey||e.altKey)return
  if(e.key==='Escape'&&$('terrain').classList.contains('expanded')||
     e.code==='KeyF'&&!e.target.matches('input,select,textarea'))$('expand').click()
 })
 $('ticks').innerHTML=Array.from({length:31},(_,i)=>
  '<path stroke="#fff" opacity=".78" d="M85 23v'+(i%5?3:7)+'" transform="rotate('+(-104+i*208/30)+' 85 79)"/>').join('')
}
let maneuvers=[]
function prepareDirections(){
 maneuvers=[]
 for(const d of track.ds.slice(1,-1)){
  const a=track.tangent(d-4,3.8),b=track.tangent(d+4,3.8)
  const angle=Math.atan2(a.x*b.z-a.z*b.x,a.x*b.x+a.z*b.z)
  if(Math.abs(angle)<.59)continue
  const prior=maneuvers.at(-1)
  if(prior&&d-prior.d<9&&prior.angle*angle>0){
   if(Math.abs(prior.angle)>Math.abs(angle))continue
   maneuvers.pop()
  }
  maneuvers.push({d,angle})
 }
}
function guidance(d){
 const turn=maneuvers.find(m=>m.d>d+.3)
 const next=turn?.d??track.length,left=turn?.angle<0
 const metres=Math.max(0,Math.round(next-d))
 const icon=$('turnIcon')
 icon.setAttribute('transform',left?'translate(32 0) scale(-1 1)':'')
 icon.setAttribute('d',turn?'M8 28V14Q8 10 12 10H27M21 4L27 10L21 16':'M16 28V4M8 12L16 4L24 12')
 $('turnText').textContent=metres===0&&!turn?'도착':metres+' m '+(turn?(left?'좌회전':'우회전'):'직진 후 도착')
}
function setupFilm(){
 box.classList.toggle('film',filming())
 $('cinema').setAttribute('aria-pressed',filming())
 camera.near=follow?.1:1
 camera.fov=filming()?44:39
 camera.updateProjectionMatrix()
 skyLight.color.set(0xffffff);skyLight.groundColor.set(0x9cafa7);skyLight.intensity=1.9
 sun.color.set(0xfff8e5)
 if(!filming())return
 $('filmName').textContent=school.name+'  /  '+(roadWet?'BLUE HOUR':'GOLDEN HOUR')
 const bounds=new T.Box3().setFromPoints(route.points.map(p=>world(p)))
 const mid=bounds.getCenter(V()),size=bounds.getSize(V())
 prepareDirections()
 const k=.57
 const project=([x,y])=>(70+(x-mid.x)*k).toFixed(1)+' '+(42+(-y-mid.z)*k).toFixed(1)
 $('miniStreets').setAttribute('d',school.streets.map(([kind,w,pts])=>'M'+pts.map(project).join('L')).join(''))
 const path=route.points.map(([x,y],i)=>(i?'L':'M')+(70+(x-mid.x)*k)+' '+(42+(-y-mid.z)*k)).join('')
 for(const id of ['mapShadow','mapLine','mapRun'])$(id).setAttribute('d',path)
 mapLength=$('mapLine').getTotalLength()
 keyDir=track.tangent(0,5).applyAxisAngle(V(0,1,0),-.17)
 keyDir.y=.247;keyDir.normalize()
 skyLight.color.set(roadWet?0x97bde9:0xe0eeff)
 skyLight.groundColor.set(roadWet?0x707d96:0xffc395)
 skyLight.intensity=roadWet?1.16:1.48
 sun.color.set(roadWet?0xaccfff:0xffc07a)
 sun.intensity=roadWet?1.5:4.5
 scene.fog=new T.FogExp2(roadWet?0x58789b:0xffc289,roadWet?.017:.010)
 filmSky=new T.Mesh(new T.SphereGeometry(295,48,32),new T.ShaderMaterial({
  depthWrite:false,side:T.BackSide,
  uniforms:{horizon:{value:skyMap},key:{value:keyDir},rain:{value:+roadWet}},
  vertexShader:`varying vec3 ray;
   void main(){ray=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader:`varying vec3 ray;
   uniform sampler2D horizon;
   uniform vec3 key;
   uniform float rain;
   void main(){
    vec3 v=normalize(ray);
    vec3 sky=texture2D(horizon,vec2(.5+atan(v.x,v.z)/6.283185,clamp(.31+1.67*v.y,.001,.999))).rgb;
    float d=length(v-key);
    vec3 dusk=sky*1.26+vec3(1.,.54,.2)*(.011/(.012+d*d)+7.*(1.-smoothstep(.026,.029,d)));
    vec3 storm=vec3(.074,.15,.265)*(.55+sky.r)+vec3(.12,.13,.16)*exp(-5.*d);
    gl_FragColor=vec4(mix(dusk,storm,rain),1.);
   }`
 }))
 filmSky.renderOrder=-100
 map.add(filmSky)
 practicalLights()
 if(!buffer)createOptics()
}
function filmDisplay(d,v,r,braking){
 const portion=clamp(d/track.length,0,1),length=portion*mapLength
 const p=$('mapLine').getPointAtLength(length)
 $('mini').querySelector('svg').setAttribute('viewBox',(p.x-77)+' '+(p.y-49)+' 154 98')
 guidance(d)
 $('mapDot').setAttribute('cx',p.x);$('mapDot').setAttribute('cy',p.y)
 $('mapRun').setAttribute('stroke-dasharray',length+' '+(mapLength+1))
 $('remain').textContent=Math.max(0,Math.round(track.length-d))+' m 남음'
 $('filmSpeed').textContent=(v*3.6).toFixed(1)
 $('speedArc').setAttribute('stroke-dasharray',Math.min(100,v*12)+' 101')
 $('filmPower').textContent=r.walking?'하차 · 도보':braking?'제동 중':route.kinds[r.i]==='experiment'?'가상 개방':'모터 '+Math.round(r.motor)+' W'
}
function windowMaterial(facade){
 const material=new T.MeshLambertMaterial({map:facade})
 if(filming())material.onBeforeCompile=shader=>{
  shader.uniforms.lit={value:roadWet?1.55:.46}
  shader.fragmentShader='uniform float lit;\n'+shader.fragmentShader.replace('#include <emissivemap_fragment>',`
   vec2 pane=fract(vMapUv);
   vec2 grid=floor(vMapUv);
   float rnd=fract(sin(dot(grid,vec2(31.3,17.7)))*4375.);
   if(pane.y>.25&&pane.y<.81&&abs(pane.x-.5)<.39&&abs(pane.x-.5)>.024&&rnd>.61)
    totalEmissiveRadiance+=lit*vec3(1.,.53,.19)*(.5+diffuseColor.g);
  `)
 }
 return material
}
function practicalLights(){
 const c=document.createElement('canvas')
 c.width=c.height=128
 const ctx=c.getContext('2d'),gradient=ctx.createRadialGradient(64,64,0,64,64,64)
 for(const [stop,alpha] of [[0,1],[.07,.95],[.18,.28],[.45,.08],[1,0]])
  gradient.addColorStop(stop,'rgba(255,255,255,'+alpha+')')
 ctx.fillStyle=gradient;ctx.fillRect(0,0,128,128)
 const glow=new T.CanvasTexture(c)
 function lamp(parent,p,size,color){
  const sprite=new T.Sprite(new T.SpriteMaterial({map:glow,color,blending:T.AdditiveBlending,depthWrite:false}))
  sprite.material.color.multiplyScalar(3)
  sprite.scale.setScalar(size);sprite.position.copy(p);parent.add(sprite)
 }
 for(const p of map.userData.lamps||[])lamp(map,p,roadWet?4:2.7,0xffbd67)
 lamp(cycle,V(-.335,.934,0),.37,0xff270e)
 lamp(cycle,V(.49,1,0),.35,0xffefbb)
 // A soft occlusion patch follows each contact point even under tree cover.
 for(const wheel of wheels){
  const patch=new T.Mesh(new T.PlaneGeometry(1.2,.46),new T.MeshBasicMaterial({
   map:glow,color:0x000000,transparent:true,opacity:.87,depthWrite:false,side:T.DoubleSide
  }))
  patch.rotation.x=-Math.PI/2
  patch.position.set(wheel.position.x,.006,0)
  cycle.add(patch)
 }
 const light=new T.SpotLight(0xffe1ab,roadWet?65:9,10,.42,.65,1.7)
 light.position.set(.72,1,0);light.target.position.set(4,0,0)
 cycle.add(light,light.target)
 const rim=new T.PointLight(roadWet?0xffae61:0xffd39e,4.5,4)
 rim.position.set(-1.1,2.55,1.2);cycle.add(rim)
}

// A single mip pyramid supplies both wide and narrow highlight diffusion.
function createOptics(){
 const hdr=renderer.extensions.has('EXT_color_buffer_float')
 buffer=new T.WebGLRenderTarget(1,1,{type:hdr?T.HalfFloatType:T.UnsignedByteType,
  minFilter:T.LinearMipmapLinearFilter,generateMipmaps:true,samples:renderer.capabilities.isWebGL2?2:0})
 screenCamera=new T.OrthographicCamera(-1,1,1,-1,0,2)
 screenPass=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
  uniforms:{frameTex:{value:buffer.texture}},
  depthTest:false,depthWrite:false,
  vertexShader:`varying vec2 st;
   void main(){st=uv;gl_Position=vec4(position.xy,0.,1.);}`,
  fragmentShader:`varying vec2 st;
   uniform sampler2D frameTex;
   void main(){
    vec3 c=texture2D(frameTex,st).rgb;
    vec3 nearGlow=texture2D(frameTex,st,3.).rgb;
    vec3 farGlow=texture2D(frameTex,st,5.5).rgb;
    c+=.17*max(nearGlow-.38,0.)+.18*max(farGlow-.28,0.);
    c+=vec3(.006,.016,.027)*exp(-5.*c);
    c*=1.-.82*dot(st-.5,st-.5);
    c=(c*(2.51*c+.03))/(c*(2.43*c+.59)+.14);
    gl_FragColor=vec4(clamp(c,0.,1.),1.);
    #include <colorspace_fragment>
   }`
 }))
 screenPass.frustumCulled=false
}
function renderFilm(){
 const orbit=shot===0?.19*Math.sin(time*.32):shot===1?.53:.22
 const angle=Math.atan2(-heading.x,-heading.z)+yaw+orbit
 const pitch=clamp(tilt-.275+[.07,-.055,.89][shot],-.1,1.4)
 const dolly=shot===0?4.05+.34*Math.sin(time*.46):shot===1?3.45:14
 const distance=dolly*Math.max(.72,zoom)/clamp(camera.aspect-.08,.55,1)
 const target=cycle.position.clone().add(V(0,1.05,0))
 camera.position.set(Math.sin(angle)*Math.cos(pitch),Math.sin(pitch),Math.cos(angle)*Math.cos(pitch))
 camera.position.multiplyScalar(distance).add(target)
 camera.position.y=Math.max(camera.position.y,height(camera.position.x,-camera.position.z)*scale+.42)
 camera.lookAt(target.addScaledVector(heading,shot===2?2:clamp(camera.aspect-1,.08,.92)))
 riderView.value.copy(cycle.position).add(V(0,1,0)).sub(camera.position).applyQuaternion(camera.quaternion.clone().invert())
 filmSky.position.copy(camera.position)
 sun.position.copy(shadowOrigin).addScaledVector(keyDir,106)
 buffer.setSize(renderer.domElement.width,renderer.domElement.height)
 renderer.setRenderTarget(buffer)
 renderer.render(scene,camera)
 renderer.setRenderTarget(null)
 renderer.render(screenPass,screenCamera)
}

// Break the canopy silhouette into clusters, sharing one geometry across each grove.
const riderView={value:null}
function clearSightline(material){
 material.onBeforeCompile=shader=>{
  shader.uniforms.riderView=riderView
  shader.vertexShader='uniform vec3 riderView;\n'+shader.vertexShader.replace('#include <project_vertex>',`
   vec3 centerView=(modelViewMatrix*instanceMatrix[3]).xyz;
   float along=clamp(dot(centerView,riderView)/dot(riderView,riderView),0.,1.);
   float clearance=length(centerView-along*riderView);
   float radius=max(length(instanceMatrix[0].xyz),length(instanceMatrix[2].xyz));
   transformed*=smoothstep(.35,1.,(clearance-.9)/max(radius,.25));
   #include <project_vertex>
  `)
 }
}
function canopy(pine){
 const pts=[]
 const tuft=new T.IcosahedronGeometry(1,0).attributes.position
 function cluster(x,y,z,r,h){
  for(let i=0;i<tuft.count;i++)pts.push(x+r*tuft.getX(i),y+h*tuft.getY(i),z+r*tuft.getZ(i))
 }
 if(pine){
  for(let i=0;i<22;i++){
   const a=i*2.4,y=i/22,r=(1-y)*.55
   cluster(r*Math.cos(a),y*.86-.4,r*Math.sin(a),r*.9+.06,.15)
  }
 }else{
  cluster(0,0,0,.88,.93)
  for(let i=0;i<19;i++){
   const a=i*2.4,y=(i-9)/10,r=.78*Math.sqrt(1-y*y)
   cluster(r*Math.cos(a),y*.77,r*Math.sin(a),.33+.09*Math.sin(13*i),.39)
  }
 }
 const g=new T.BufferGeometry()
 g.setAttribute('position',new T.Float32BufferAttribute(pts,3))
 g.computeVertexNormals()
 return g
}
function autumnRoad(){
 const leaves=stream()
 let n=777
 const rand=()=>((n=n*16807%2147483647)/2147483647)
 for(let d=-5;d<track.length;d+=.38){
  const t=track.tangent(d),p=track.at(d),side=V(-t.z,0,t.x).normalize()
  const sign=rand()<.5?-1:1
  for(let j=0;j<3;j++){
   const center=p.clone().addScaledVector(side,sign*(1.92-1.76*rand()**5)).addScaledVector(t,.33*rand())
   center.y+=.028
   const a=rand()*6.28,l=V(Math.cos(a),0,Math.sin(a)).multiplyScalar(.025+.057*rand())
   const w=V(-l.z,.015,l.x).multiplyScalar(.43)
   leaves.quad(center.clone().sub(l),center.clone().add(w),center.clone().add(l),center.clone().sub(w),[0xb25816,0xe49930,0xb32f11,0xffbd47][Math.floor(rand()*4)])
  }
 }
 leaves.finish(new T.MeshLambertMaterial())
}
