// Distance is the common parameter for road geometry, camera, bike and telemetry.
let track, shower, roadWet, shadowOrigin, env, clockFX=0
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x))
function buildTrack(){
 const pts=route.points.map(p=>world(p,follow?0:5))
 const ds=current().rows.filter(r=>r.f===0).map(r=>r.d).concat(current().distance)
 const length=ds.at(-1)
 function index(d){
  let l=0,r=ds.length-1
  while(r-l>1){const m=(l+r)>>1;if(ds[m]<=d)l=m;else r=m}
  return l
 }
 function raw(d){
  const i=index(d)
  return pts[i].clone().lerp(pts[i+1],(d-ds[i])/(ds[i+1]-ds[i]))
 }
 // Gaussian convolution rounds hard joins, with extrapolation at the endpoints.
 const n=Math.ceil(length/.45), samples=[]
 for(let i=0;i<=n;i++){
  const d=length*i/n, q=V()
  let sum=0
  for(let k=-14;k<=14;k++){
   const w=Math.exp(-k*k/56)
   sum+=w;q.addScaledVector(raw(d+k*.4),w)
  }
  samples.push(q.divideScalar(sum))
 }
 const start=pts[0].clone().sub(samples[0]),end=pts.at(-1).clone().sub(samples.at(-1))
 samples.forEach((q,i)=>q.addScaledVector(start,Math.exp(-i/8)).addScaledVector(end,Math.exp((i-n)/8)))
 function at(d){
  const u=d*n/length,i=clamp(Math.floor(u),0,n-1)
  const p=samples[i].clone().lerp(samples[i+1],u-i)
  if(follow)p.y=groundY(p.x,-p.z)
  return p
 }
 function tangent(d,span=1.25){return at(d+span).sub(at(d-span)).normalize()}
 return {at,index,tangent,length,ds}
}

function texture(size,paint){
 const canvas=document.createElement('canvas');canvas.width=canvas.height=size
 paint(canvas.getContext('2d'),size)
 const tex=new T.CanvasTexture(canvas)
 tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.colorSpace=T.SRGBColorSpace
 tex.anisotropy=Math.min(renderer.capabilities.getMaxAnisotropy(),4)
 return tex
}
function stream(){
 const xyz=[],uv=[],rgb=[]
 return {
  quad(a,b,c,d,col,u=1,v=1,y=0){
   const color=new T.Color(col)
   for(const p of [a,b,c,c,d,a]){
    xyz.push(p.x,p.y,p.z);rgb.push(color.r,color.g,color.b)
   }
   uv.push(0,y,u,y,u,y+v,u,y+v,0,y+v,0,y)
  },
  finish(material){
   if(!xyz.length)return
   const geo=new T.BufferGeometry()
   for(const [key,array,size] of [['position',xyz,3],['uv',uv,2],['color',rgb,3]])
    geo.setAttribute(key,new T.Float32BufferAttribute(array,size))
   geo.computeVertexNormals()
   material.vertexColors=true;material.side=T.DoubleSide
   const obj=new T.Mesh(geo,material)
   obj.receiveShadow=true;map.add(obj);return obj
  }
 }
}
// All surfaces share the ground triangulation. This avoids gaps at T junctions
// and prevents the terrain from poking through roads on steep slopes.
let atlas, atlasOwner
const terrainStep=4
function groundY(x,y){
 const u=Math.floor(x/terrainStep)*terrainStep,v=Math.floor(y/terrainStep)*terrainStep
 const a=(x-u)/terrainStep,b=(y-v)/terrainStep
 const nw=height(u,v+terrainStep),se=height(u+terrainStep,v)
 return scale*(a+b<=1?(1-a-b)*height(u,v)+a*se+b*nw:
  (a+b-1)*height(u+terrainStep,v+terrainStep)+(1-b)*se+(1-a)*nw)
}
function streetAtlas(){
 if(atlasOwner===school)return atlas
 const n=Math.min(renderer.capabilities.maxTextureSize,4096)
 const span=(school.grid.length-1)*20
 const canvas=document.createElement('canvas')
 canvas.width=canvas.height=n
 const groups=new Map(),occupied=new Set()
 for(const [kind,w,pts] of school.streets){
  const key=kind+w
  if(!groups.has(key))groups.set(key,{kind,w,line:new Path2D()})
  const line=groups.get(key).line
  line.moveTo(...pts[0])
  for(let i=1;i<pts.length;i++){
   const [x,y]=pts[i-1],[u,v]=pts[i]
   line.lineTo(u,v)
   const steps=Math.ceil(Math.hypot(u-x,v-y))
   for(let j=0;j<=steps;j++){
    const a=Math.round(x+(u-x)*j/(steps||1)),b=Math.round(y+(v-y)*j/(steps||1))
    const r=Math.ceil(w/2+1)
    for(let m=-r;m<=r;m++)for(let l=-r;l<=r;l++)
     if(m*m+l*l<(w/2+1.1)**2)occupied.add((a+m)*8192+b+l)
   }
  }
 }
 function raster(canvas,extent,x,y){
  const n=canvas.width
  const ctx=canvas.getContext('2d',{alpha:false})
  ctx.setTransform(1,0,0,1,n/2,n/2);ctx.scale(n/extent,-n/extent);ctx.translate(-x,-y)
  ctx.lineJoin=ctx.lineCap='round'
  ctx.fillStyle='#88a866';ctx.fillRect(-span/2,-span/2,span,span)
  for(const [type,pts] of school.parks){
   ctx.fillStyle=({water:'#498eae',pitch:'#649e74',grass:'#a6bd73',wood:'#668752',forest:'#5e8144'})[type]||'#93b771'
   ctx.beginPath()
   for(const p of pts)ctx.lineTo(...p)
   ctx.fill()
  }
  function stroke(kinds,extra,color){
   ctx.strokeStyle=color
   for(const {kind,line,w} of groups.values())if(kinds.includes(kind)){
    ctx.lineWidth=w+extra;ctx.stroke(line)
   }
  }
  const paths=['steps','path','crossing','cycle'],roads=['street','lane']
  stroke(paths,1,'#7e786b')
  stroke(paths,0,'#ccbaa0')
  stroke(['cycle'],0,'#aa6751')
  stroke(roads,2.1,'#727368')
  stroke(roads,1.8,'#c8c5ba')
  stroke(roads,.54,'#505053')
  stroke(roads,.28,'#e7dfc8')
  stroke(roads,0,'#65696e')
  if(extent<span){
   stroke(roads,-.35,'#dbdcd6')
   stroke(roads,-.55,'#65696e')
  }
 }
 raster(canvas,span,0,0)
 atlas={canvas,occupied,span,raster}
 atlasOwner=school
 return atlas
}
function terrainMaterial(){
 const {canvas,span}=streetAtlas()
 const tex=new T.CanvasTexture(canvas)
 tex.colorSpace=T.SRGBColorSpace
 tex.anisotropy=Math.min(renderer.capabilities.getMaxAnisotropy(),8)
 const localCanvas=document.createElement('canvas')
 localCanvas.width=localCanvas.height=follow?2048:1
 const detail=new T.CanvasTexture(localCanvas)
 detail.colorSpace=T.SRGBColorSpace;detail.anisotropy=tex.anisotropy
 const focus=new T.Vector2(1e5,1e5)
 map.userData.refreshRoad=()=>{
  const x=cycle.position.x,y=-cycle.position.z
  if(Math.max(Math.abs(x-focus.x),Math.abs(y-focus.y))<32)return
  focus.set(Math.round(x),Math.round(y))
  atlas.raster(localCanvas,160,focus.x,focus.y)
  detail.needsUpdate=true
 }
 const material=new T.MeshPhongMaterial({map:tex,shininess:roadWet?48:6,specular:roadWet?0x8399af:0x181818})
 material.addEventListener('dispose',()=>detail.dispose())
 material.onBeforeCompile=shader=>{
  shader.uniforms.localMap={value:detail}
  shader.uniforms.focusXY={value:focus}
  shader.uniforms.span={value:span}
  shader.uniforms.wet={value:Number(roadWet)}
  shader.fragmentShader='uniform sampler2D localMap;uniform vec2 focusXY;uniform float span;uniform float wet;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
   #include <map_fragment>
   vec2 p=vMapUv*span;
   vec2 delta=p-span*.5-focusXY;
   float proximity=1.-smoothstep(61.,79.,max(abs(delta.x),abs(delta.y)));
   diffuseColor.rgb=mix(diffuseColor.rgb,texture2D(localMap,delta/160.+.5).rgb,proximity);
   vec3 base=diffuseColor.rgb;
   float road=(base.b>base.r && base.g<.2)?1.:0.;
   float fine=1.-smoothstep(.02,.12,length(fwidth(p)));
   vec2 hash=fract(floor(p*74.)*vec2(.1031,.11369));
   hash+=dot(hash,hash.yx+19.19);
   float noise=fract(hash.x*hash.y)-.5;
   diffuseColor.rgb*=1.+fine*noise*.36;
   if(base.r>base.b && base.r>.35){
    vec2 tile=p*vec2(2.,4.);
    tile.x+=.5*mod(floor(tile.y),2.);
    vec2 gap=abs(fract(tile)-.5);
    diffuseColor.rgb*=1.-.33*fine*smoothstep(.445,.5,max(gap.x,gap.y));
   }
   float puddle=smoothstep(.97,1.45,sin(p.x*5.+sin(p.y*9.))+.65*cos(p.y*6.+p.x));
   diffuseColor.rgb*=1.-wet*road*(.63-.42*puddle);
  `).replace('#include <specularmap_fragment>',`
   #include <specularmap_fragment>
   specularStrength*=road*(.25+.75*puddle);
  `)
 }
 return material
}
// Crossing furniture is illustrative. Only place posts on the verge, never
// within a mapped street or on top of the route.
function crossingDetails(){
 const signs=stream(),posts=[],tiles=stream(),taken=[]
 const road=atlas.occupied
 for(const [kind,width,pts] of school.streets){
  if(kind!=='crossing')continue
  for(const reverse of [false,true]){
   const [x,y]=pts.at(reverse?-1:0),[u,v]=pts.at(reverse?-2:1)
   const len=Math.hypot(u-x,v-y)
   if(len<.3)continue
   const dx=(u-x)/len,dy=(v-y)/len
   const at=(a,b,h=0)=>{
    const px=x+dx*a-dy*b,py=y+dy*a+dx*b
    return V(px,groundY(px,py)+h,-py)
   }
   for(let i=-3;i<3;i++){
    const l=i*.31,r=l+.29
    tiles.quad(at(-.47,l,.042),at(-.47,r,.042),at(-.08,r,.042),at(-.08,l,.042),0xf1b52e)
    for(let j=0;j<3;j++){
     const b=l+.04+j*.095
     tiles.quad(at(-.4,b,.052),at(-.4,b+.04,.052),at(-.15,b+.04,.052),at(-.15,b,.052),0xffdc62)
    }
   }
   const offset=width*.5+1.3,p=at(-.55,offset)
   if(road.has(Math.round(p.x)*8192+Math.round(-p.z))||taken.some(q=>p.distanceToSquared(q)<36))continue
   if(school.buildings.some(b=>insideBlock(p.x,-p.z,b)))continue
   taken.push(p)
   posts.push([p.x,p.y+1.28,p.z,.055,2.68,.055,0x65727a],
    [p.x,p.y+.34,p.z,.089,.7,.089,0x233338],
    [p.x,p.y+.53,p.z,.093,.11,.093,0xffc638])
   const corner=(a,h)=>V(p.x+dx*a,p.y+h,p.z-dy*a)
   signs.quad(corner(-.43,2.16),corner(.43,2.16),corner(.43,3.02),corner(-.43,3.02),0xffffff)
  }
 }
 tiles.finish(new T.MeshLambertMaterial())
 if(!posts.length)return
 instances(new T.CylinderGeometry(1,1,1,8),posts)
 const plate=texture(128,c=>{
  c.fillStyle='#f5f6e9';c.fillRect(0,0,128,128)
  c.fillStyle='#1550a5';c.fillRect(4,4,120,120)
  c.fillStyle='white';c.fill(new Path2D('M64 11L117 105H11Z'))
  c.fillStyle='#13273c';c.beginPath();c.arc(69,45,7,0,Math.PI*2);c.fill()
  c.strokeStyle='#13273c';c.lineWidth=7;c.lineCap='round'
  c.stroke(new Path2D('M65 56L59 71L78 89M60 70L46 90M49 65L65 56L78 69'))
  c.lineWidth=3
  for(let x=30;x<105;x+=12)c.stroke(new Path2D('M'+x+' 97l5 -4'))
 })
 signs.finish(new T.MeshLambertMaterial({map:plate}))
}
function roadMarkings(){
 crossingDetails()
 const marks=stream()
 for(const [kind,width,pts] of school.streets){
  if(!['street','steps','crossing'].includes(kind))continue
  const main=kind==='street',step=kind==='steps'
  const interval=main?5:step?.39:.89
  let offset=0
  for(let i=1;i<pts.length;i++){
   const [x,y]=pts[i-1],[u,v]=pts[i],len=Math.hypot(u-x,v-y)
   if(len<.01)continue
   const dx=(u-x)/len,dy=(v-y)/len
   const at=(s,w)=>{
    const a=x+dx*s-dy*w,b=y+dy*s+dx*w
    return V(a,groundY(a,b)+.032,-b)
   }
   const r=main?.064:width*.44
   for(let d=-offset;d<len;d+=interval){
    const a=Math.max(d,0),b=Math.min(d+interval*(step?.32:.48),len)
    if(b<=a)continue
    const bands=Math.ceil(2*r)
    for(let j=0;j<bands;j++){
     const l=r*(2*j/bands-1),h=l+2*r/bands
     marks.quad(at(a,l),at(a,h),at(b,h),at(b,l),main?0xffcc64:step?0x76695f:0xfffbee)
    }
   }
   offset=(offset+len)%interval
  }
 }
 marks.finish(new T.MeshLambertMaterial({}))
}
function drawRoad(){
 const ground=map.userData.ground
 ground.material.dispose()
 ground.material=terrainMaterial()
 if(follow)roadMarkings()
 const guide=stream(),arrows=stream()
 const count=Math.ceil(track.length/(follow?.5:1.5))
 const half=follow?.18:Math.max(2.2,radius*.006)
 const point=(d,w,h)=>{
  const p=track.at(d),t=track.tangent(d)
  p.addScaledVector(V(-t.z,0,t.x).normalize(),w)
  p.y=groundY(p.x,-p.z)+(follow?h:1.2)
  return p
 }
 const walks=new Set(current().rows.filter(r=>r.walking).map(r=>r.i))
 for(let i=0;i<count;i++){
  const a=track.length*i/count,b=track.length*(i+1)/count
  const j=track.index((a+b)/2)
  const color=walks.has(j)?0xca70ff:route.kinds[j]==='experiment'?0xff9a30:follow?0x00eac9:0x005bdb
  guide.quad(point(a,-half,.05),point(a,half,.05),point(b,half,.05),point(b,-half,.05),color)
 }
 if(follow){
  for(let d=3;d<track.length-.7;d+=6){
   for(const offset of [0,.47])for(const sign of [-1,1]){
    const a=d+offset
    arrows.quad(point(a,.38*sign,.073),point(a+.15,.38*sign,.073),point(a+.45,0,.073),point(a+.3,0,.073),0xffffff)
   }
  }
 }
 const ribbon=guide.finish(new T.MeshBasicMaterial({transparent:true,opacity:follow?.66:1,depthWrite:false,depthTest:follow}))
 ribbon.renderOrder=3
 const chevrons=arrows.finish(new T.MeshBasicMaterial({transparent:true,depthWrite:false}))
 if(chevrons)chevrons.renderOrder=4
 if(filming())autumnRoad()
}

function buildings(random){
 const walls=stream(), trim=stream(), roof=[], vents=[]
 const facade=texture(256,(c,n)=>{
  c.fillStyle='#f3eee4';c.fillRect(0,0,n,n)
  c.fillStyle='#c9c5bd';c.fillRect(0,0,n,6);c.fillRect(0,245,n,11)
  for(let i=0;i<16;i++){c.fillStyle='rgba(120,100,90,.12)';c.fillRect(0,i*16,n,1)}
  c.fillStyle='#4e5657';c.fillRect(16,39,224,163)
  const glass=c.createLinearGradient(0,45,0,199)
  glass.addColorStop(0,'#304853');glass.addColorStop(.4,'#8fb3c2');glass.addColorStop(1,'#426576')
  c.fillStyle=glass;c.fillRect(22,46,212,149)
  c.fillStyle='#dad8cd';for(const x of [89,159])c.fillRect(x,45,5,152)
  c.fillRect(14,200,228,9);c.fillRect(22,85,212,4)
 })
 school.buildings.forEach((b,i)=>{
  const levels=b.map(([x,y])=>height(x,y)*scale)
  const count=school.features?.[i]?.[1]||[3,4,5,4,3,6][i%6]
  const top=Math.max(...levels)+count*3.45, bottom=Math.min(...levels)-3
  const tint=[0xf7e2ce,0xc7d1d1,0xf0c09c,0xfefafa,0xc9977e][i%5]
  for(let j=1;j<b.length;j++){
   const [x,y]=b[j-1],[u,v]=b[j],len=Math.hypot(u-x,v-y)
   if(len<.1)continue
   const floor=top-Math.ceil((top-bottom)/3.45)*3.45
   walls.quad(V(x,floor,-y),V(u,floor,-v),V(u,top,-v),V(x,top,-y),tint,Math.max(1,Math.round(len/3.75)),(top-floor)/3.45)
   trim.quad(V(x,top,-y),V(u,top,-v),V(u,top+.75,-v),V(x,top+.75,-y),0xddd9c9)
  }
  const shape=new T.Shape(b.map(([x,y])=>new T.Vector2(x,y)))
  const geom=new T.ShapeGeometry(shape)
  geom.rotateX(-Math.PI/2);geom.translate(0,top+.05,0)
  for(const id of geom.index.array)roof.push(...V().fromBufferAttribute(geom.attributes.position,id).toArray())
  geom.computeBoundingSphere()
  const mid=geom.boundingSphere.center
  if(follow&&geom.boundingSphere.radius>9&&school.features[i][0]){
   let longest=0,wall
   for(let j=1;j<b.length;j++){
    const a=b[j-1],q=b[j],len=Math.hypot(a[0]-q[0],a[1]-q[1])
    if(len>longest){longest=len;wall=[a,q]}
   }
   if(longest>12){
    const [[x,y],[u,v]]=wall
    const dx=(u-x)/longest,dz=(y-v)/longest
    const sign=insideBlock((x+u)/2-dz*.3,(y+v)/2-dx*.3,b)?-1:1
    const plate=texture(512,c=>{
     c.fillStyle='#16474b';c.fillRect(0,0,512,512)
     c.fillStyle='#d1ebbe';c.fillRect(0,0,17,512)
     c.fillStyle='#fff';c.textAlign='center';c.textBaseline='middle'
     c.scale(1,6);c.font='bold 43px Malgun Gothic, sans-serif'
     c.fillText(school.features[i][0],264,43,456)
    })
    const obj=new T.Mesh(new T.PlaneGeometry(10,1.6),new T.MeshBasicMaterial({map:plate}))
    obj.position.set((x+u)/2-sign*dz*.12,top-1.55,-(y+v)/2+sign*dx*.12)
    obj.rotation.y=Math.atan2(-sign*dz,sign*dx);map.add(obj)
   }
  }
  if(geom.boundingSphere.radius>11&&insideBlock(mid.x,-mid.z,b)){
   vents.push([mid.x,top+1,-mid.z,5,2,4,0xc5c7bb])
   vents.push([mid.x,top+2.12,-mid.z,5.5,.25,4.5,0x717e7d])
  }
  geom.dispose()
 })
 walls.finish(windowMaterial(facade)).castShadow=true
 trim.finish(new T.MeshLambertMaterial({}))
 const g=new T.BufferGeometry()
 g.setAttribute('position',new T.Float32BufferAttribute(roof,3));g.computeVertexNormals()
 const cap=mesh(g,0x9ca7a1,true);cap.castShadow=cap.receiveShadow=true
 instances(new T.BoxGeometry(),vents)
}
function insideBlock(x,y,b){
 let hit=false
 for(let i=0,j=b.length-1;i<b.length;j=i++){
  const [ax,ay]=b[i],[bx,by]=b[j]
  if((ay>y)!==(by>y)&&x<(bx-ax)*(y-ay)/(by-ay)+ax)hit=!hit
 }
 return hit
}
function instances(geometry,items){
 if(!items.length){geometry.dispose();return}
 if(follow&&items.length>100){
  const bins=new Map()
  for(const item of items){
   const key=Math.floor(item[0]/90)+Math.floor(item[2]/90)*10000
   if(!bins.has(key))bins.set(key,[])
   bins.get(key).push(item)
  }
  if(bins.size>1){
   for(const group of bins.values())instances(geometry,group)
   return
  }
 }
 const batch=new T.InstancedMesh(geometry,new T.MeshLambertMaterial({flatShading:true}),items.length)
 if(filming()&&geometry.type==='BufferGeometry')clearSightline(batch.material)
 const temp=new T.Object3D()
 items.forEach(([x,y,z,w,h,d,c],i)=>{
  temp.position.set(x,y,z);temp.scale.set(w,h,d)
  temp.updateMatrix();batch.setMatrixAt(i,temp.matrix);batch.setColorAt(i,new T.Color(c))
 })
 batch.castShadow=batch.receiveShadow=true;map.add(batch)
}

function landscape(random){
 const trunks=[],crowns=[],hedges=[],pines=[],posts=[]
 const wild=stream()
 const corridor=[]
 for(let d=0;d<track.length;d+=9)corridor.push(track.at(d))
 const occupied=new Set(), key=(x,y)=>Math.floor(x/4)+8192*Math.floor(y/4)
 const network=streetAtlas().occupied
 const bbox=school.buildings.map(b=>{
  const xs=b.map(p=>p[0]),ys=b.map(p=>p[1])
  return [Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys),b]
 })
 const water=school.parks.filter(([type])=>type==='water')
 function clear(x,y){
  if(network.has(Math.round(x)*8192+Math.round(y)))return false
  if(Math.max(Math.abs(x),Math.abs(y))>10*(school.grid.length-1)-1)return false
  return !bbox.some(([l,b,r,t,poly])=>l<x&&x<r&&b<y&&y<t&&insideBlock(x,y,poly))&&!water.some(([,poly])=>insideBlock(x,y,poly))
 }
 const leaves=filming()?[0xbc5325,0xd99a32,0x9daa52,0x396d53,0x739349,0xab4532,0xf1b343]:[0x457144,0x66954d,0x83a84d,0x2b7151,0x95af54,0x487c4e,0xbb9844]
 function plant(x,y,small=false){
  if(occupied.has(key(x,y))||!clear(x,y))return
  if(follow&&!corridor.some(p=>(p.x-x)**2+(p.z+y)**2<130**2))return
  occupied.add(key(x,y))
  const h=height(x,y)*scale,t=4.8+random()*4.5,c=leaves[Math.floor(random()*leaves.length)]
  if(small){hedges.push([x,h+.46,-y,1.3,1.1,1.4,c]);return}
  trunks.push([x,h+t*.22,-y,.18,t*.62,.18,0x684f35])
  if(random()<.21){
   for(let j=0;j<3;j++)pines.push([x,h+t*(.47+j*.18),-y,t*(.29-j*.05),t*.51,t*(.29-j*.05),0x295d43])
  }else{
   crowns.push([x,h+t*.74,-y,.35*t,.39*t,.34*t,c])
   if(follow&&corridor.some(p=>(p.x-x)**2+(p.z+y)**2<45**2))for(let j=0;j<3;j++)crowns.push([x+t*.2*Math.sin(j*2),h+t*(.66+.15*random()),-y+t*.2*Math.cos(j*2),t*.22,t*.29,t*.22,c])
  }
 }
 for(const [type,poly] of school.parks){
  const xs=poly.map(q=>q[0]),ys=poly.map(q=>q[1]),l=Math.min(...xs),b=Math.min(...ys),w=Math.max(...xs)-l,h=Math.max(...ys)-b
  const lake=type==='water'
  if(!lake&&type!=='pitch'){
   const density=['forest','wood'].includes(type)?65:190
   for(let i=0;i<Math.min(260,w*h/density);i++){
    const x=l+random()*w,y=b+random()*h
    if(insideBlock(x,y,poly))plant(x,y)
   }
  }
 }

 for(let i=0;i<1250;i++){
  const span=10*(school.grid.length-1)
  const x=(2*random()-1)*span,y=(2*random()-1)*span
  if(insideBlock(x,y,school.boundary))plant(x,y)
 }
 for(let d=3;d<track.length;d+=3){
  const p=track.at(d),t=track.tangent(d),side=V(-t.z,0,t.x).normalize()
  for(const sign of [-1,1]){
   const v=p.clone().addScaledVector(side,sign*(4.8+random()*3))
   if(d%12===3||random()<.25)plant(v.x,-v.z)
   else if(follow)plant(v.x,-v.z,true)
  }
  if(follow&&d%9===3){
   const v=p.clone().addScaledVector(side,(random()>.5?1:-1)*(4.6+random()*5))
   if(clear(v.x,-v.z)){
    for(let j=0;j<22;j++){
     const x=v.x+random()*2-1,z=v.z+random()*2-1,y=height(x,-z)*scale-.16
     const top=V(x+random()*.24,y+.28+random()*.38,z+.04)
     wild.quad(V(x-.08,y,z),V(x+.08,y,z+.06),top,top,random()<.4?0x718847:0x91af56)
     if(j%4===0){
      const a=top.clone().add(V(-.066,0,0)),b=top.clone().add(V(.066,0,0))
      wild.quad(a,b,b.clone().add(V(0,.09,.05)),a.clone().add(V(0,.09,.05)),j%8?0xffca58:0xffede2)
     }
    }
   }
  }
  if(d%33===3){
   const v=p.clone().addScaledVector(side,4.65)
   if(!clear(v.x,-v.z)||occupied.has(key(v.x,-v.z)))continue
   const h=height(v.x,-v.z)*scale
   if(filming())(map.userData.lamps??=[]).push(V(v.x,h+5.64,v.z))
   posts.push([v.x,h+2.6,v.z,.135,6.4,.135,0x35484b],[v.x,h+5.84,v.z,.65,.18,.65,0x364951],[v.x,h+5.64,v.z,.42,.22,.42,0xffecb2])
  }
 }
 wild.finish(new T.MeshLambertMaterial())
 instances(new T.CylinderGeometry(.65,1,1,7),trunks)
 instances(filming()?canopy(false):new T.IcosahedronGeometry(1,1),crowns)
 instances(new T.IcosahedronGeometry(1,0),hedges)
 instances(filming()?canopy(true):new T.ConeGeometry(1,1,8),pines)
 instances(new T.BoxGeometry(),posts)
}

function weatherFX(random){
 shower=null
 if(!env.rain||!follow)return
 const count=env.slick?1600:900, drops=[]
 for(let i=0;i<count;i++)drops.push([random()*22-11,random()*12,random()*22-11])
 const g=new T.BufferGeometry(),pos=new T.BufferAttribute(new Float32Array(count*6),3)
 g.setAttribute('position',pos)
 const obj=new T.LineSegments(g,new T.LineBasicMaterial({color:0xcdeafd,opacity:.48,transparent:true,depthWrite:false}))
 obj.frustumCulled=false;map.add(obj)
 const mist=new T.BufferGeometry(),spray=new T.BufferAttribute(new Float32Array(72*3),3)
 mist.setAttribute('position',spray)
 const flecks=new T.Points(mist,new T.PointsMaterial({size:.024,color:0xe0eff5,transparent:true,opacity:.62,depthWrite:false}))
 cycle.add(flecks)
 shower=()=>{
  const wind=env.wind*.65,theta=env.direction*Math.PI/180
  const dx=-wind*Math.sin(theta),dz=wind*Math.cos(theta)
  flecks.visible=!cycle.userData.walker?.visible&&time>0&&time<current().time
  obj.position.copy(cycle.position)
  for(let i=0;i<count;i++){
   let [x,y,z]=drops[i]
   x=T.MathUtils.euclideanModulo(x+clockFX*dx+11,22)-11
   z=T.MathUtils.euclideanModulo(z+clockFX*dz+11,22)-11
   y=T.MathUtils.euclideanModulo(y-clockFX*11,12)-1
   pos.setXYZ(i*2,x,y,z);pos.setXYZ(i*2+1,x+dx*.025,y-.275,z+dz*.025)
  }
  pos.needsUpdate=true
  for(let i=0;i<72;i++){
   const f=(clockFX*3.3+i*.38197)%1
   spray.setXYZ(i,-.45-f*(.35+.1*(i%7)),.04+f*(1-f)*.16*(1+i%8),f*.14*Math.sin(23*i))
  }
  spray.needsUpdate=true
 }
}
function dressScene(){
 env=result.environment
 roadWet=!!env.rain
 let seed=51
 const random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)
 scene.background.set(roadWet?0xb4c7d0:0xc5e3f3)
 scene.fog=follow?new T.FogExp2(scene.background,roadWet?.009:.0038):null
 camera.far=follow?340:15000;camera.updateProjectionMatrix()
 sun.intensity=roadWet?1.25:2.25
 shadowOrigin=null
 renderer.shadowMap.enabled=follow
 renderer.shadowMap.type=T.PCFShadowMap
 sun.castShadow=follow
 sun.shadow.mapSize.set(1024,1024)
 Object.assign(sun.shadow.camera,{left:-35,right:35,top:35,bottom:-35,near:1,far:200})
 sun.shadow.camera.updateProjectionMatrix();sun.shadow.bias=-.0005;sun.shadow.normalBias=.045
 if(!follow){sun.position.set(-600,950,400);sun.target.position.set(0,0,0)}
 buildings(random);landscape(random);drawRoad();weatherFX(random)
}
function lightFrame(){
 if(!follow)return
 map.userData.refreshRoad()
 if(!shadowOrigin||shadowOrigin.distanceTo(cycle.position)>16){
  shadowOrigin=cycle.position.clone()
  sun.position.copy(shadowOrigin).add(V(-44,75,35));sun.target.position.copy(shadowOrigin)
 }
 if(shower)shower()
}
