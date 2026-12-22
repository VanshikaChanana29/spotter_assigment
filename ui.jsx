import React,{useEffect,useRef,useState} from 'react'
import {createRoot} from 'react-dom/client'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import './style.css'

const levels=['Low','Moderate','High','Severe','No Travel']
const colors=['#119678','#d2a10b','#ef781a','#d83846','#772181']
const inks=['#2466d4','#654bc7','#127e92']
const letter=i=>'ABC'[i]
const time=s=>new Date(s*1000).toLocaleString('en-US',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})
const duration=s=>Math.floor(Math.round(s/60)/60)+'h '+Math.round(s/60)%60+'m'
const mi=n=>n.toFixed(1)
const eta=(d,p)=>time(d.start+p.sec)
const local=new Date(Date.now()+3600000)
const initial=new Date(+local-local.getTimezoneOffset()*60000).toISOString().slice(0,16)

function MapView({data,active,choose,hour,heat,focus}){
 const box=useRef(),map=useRef(),marks=useRef([])
 useEffect(()=>{
   const m=map.current=L.map(box.current,{preferCanvas:true,zoomControl:false})
   L.control.zoom({position:'topright'}).addTo(m)
   L.tileLayer('https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}.png',
     {maxZoom:19,attribution:'© OpenStreetMap contributors © CARTO'}).addTo(m)
   m.createPane('thermal').style.cssText='z-index:350;pointer-events:none'
   const observer=new ResizeObserver(()=>m.invalidateSize())
   observer.observe(box.current)
   return ()=>{observer.disconnect();m.remove()}
 },[])
 useEffect(()=>{
   map.current.fitBounds(data.routes.flatMap(r=>r.line),{paddingTopLeft:[44,60],paddingBottomRight:[44,146]})
 },[data])
 useEffect(()=>{
   const group=L.layerGroup().addTo(map.current)
   const order=[0,1,2].filter(i=>i!==active).concat(active)
   for(const i of order){
     const r=data.routes[i], selected=i===active
     L.polyline(r.line,{color:'white',weight:selected?9:7,interactive:false}).addTo(group)
     L.polyline(r.line,{color:inks[i],weight:selected?6:4,opacity:selected?1:.76})
      .bindTooltip('Route '+letter(i)+' · '+mi(r.miles)+' mi · '+duration(r.sec)+' · '+levels[r.counts.findLastIndex(Boolean)]+' · ETA '+eta(data,r))
      .on('click',()=>choose(i)).addTo(group)
   }
   for(const i of order){
     const r=data.routes[i]
     marks.current[i]=r.points.map((p,j)=>{
       const [w,rain,snow]=p.weather
       return L.circleMarker(p.pos,{color:'white',weight:2,fillOpacity:1,fillColor:colors[p.level],radius:i===active?7:5})
        .bindPopup('<b>Route '+letter(i)+' · '+mi(p.mi)+' mi · '+levels[p.level]+'</b><br>ETA '+eta(data,p)+'<br>Wind '+w.toFixed(1)+' mph<br>Rain '+rain.toFixed(3)+' in/h · Snow '+snow.toFixed(2)+' in/h')
        .addTo(group)
     })
   }
   const pts=data.routes[active].points
   for(const [p,title] of [[pts[0],'Start'],[pts.at(-1),'Finish']])
     L.marker(p.pos,{interactive:false,icon:L.divIcon({className:'flag',html:title,iconSize:[54,21],iconAnchor:[27,32]})}).addTo(group)
   return ()=>group.remove()
 },[active,data])
 useEffect(()=>{
   if(focus) marks.current[active][focus.j].openPopup()
 },[focus])
 useEffect(()=>{
   if(!heat)return
   const m=map.current, canvas=L.DomUtil.create('canvas','',m.getPane('thermal'))
   function draw(){
     const size=m.getSize()
     canvas.width=size.x; canvas.height=size.y
     L.DomUtil.setPosition(canvas,m.containerPointToLayerPoint([0,0]))
     const ctx=canvas.getContext('2d')
     const spots=data.routes.flatMap(r=>r.points).sort((a,b)=>a.heat[hour]-b.heat[hour])
     for(const p of spots){
       const {x,y}=m.latLngToContainerPoint(p.pos), c=colors[p.heat[hour]]
       const radius=Math.min(150,Math.max(38,data.step*2**(m.getZoom()-6)))
       const g=ctx.createRadialGradient(x,y,0,x,y,radius)
       g.addColorStop(0,c+'ac');g.addColorStop(1,c+'00')
       ctx.fillStyle=g;ctx.fillRect(x-radius,y-radius,2*radius,2*radius)
     }
   }
   draw();m.on('moveend resize',draw)
   return ()=>{m.off('moveend resize',draw);canvas.remove()}
 },[data,hour,heat])
 return <div ref={box} className="map"/>
}

function App(){
 const [data,setData]=useState(),[active,choose]=useState(0),[hour,slide]=useState(0)
 const [heat,toggle]=useState(true),[busy,wait]=useState(false),[error,warn]=useState('')
 const [focus,point]=useState(),form=useRef()
 async function run(demo){
   const input=Object.fromEntries(new FormData(form.current))
   wait(true);warn('')
   try{
     const res=await fetch('/api/plan',{method:'POST',headers:{'Content-Type':'application/json'},
       body:JSON.stringify({...input,start:+new Date(input.depart)/1000,demo})})
     const d=await res.json()
     if(!res.ok)throw Error(d.error)
     setData(d);choose(d.best??0);slide(0);point(null)
   }catch(e){warn(e.message);setData(null)}
   finally{wait(false)}
 }
 useEffect(()=>{run(true)},[])
 const r=data?.routes[active]
 return <>
 <header><strong><i>➤</i> Spotter</strong><span>Weather routing</span><button disabled={busy} onClick={()=>run(true)}>Load sample trip</button></header>
 <main>
 <form ref={form} onSubmit={e=>{e.preventDefault();run(false)}}>
 <label>Origin<input name="origin" required defaultValue="Chicago"/></label>
 <label>Destination<input name="destination" required defaultValue="Indianapolis"/></label>
 <label>Departure · device time<input name="depart" type="datetime-local" required defaultValue={initial}/></label>
 <label>Load (lb)<input name="load" type="number" min="0" required defaultValue="32000"/></label>
 <label>Checkpoints<select name="step" defaultValue="25">{[10,25,50].map(n=><option key={n} value={n}>{n} miles</option>)}</select></label>
 <button disabled={busy} className="primary">{busy?'Checking…':'Plan live trip →'}</button>
 </form>
 {error&&<p role="alert">{error}</p>}
 {data&&<section aria-busy={busy}>
 <aside>
 <div className="eyebrow">{data.demo?'Sample · simulated weather':'Live forecast · Open-Meteo'}</div>
 <h2>{data.labels.map(s=>s.split(',')[0]).join(' → ')}</h2>
 <small>{time(data.start)} · {data.load.toLocaleString()} lb · every {data.step} mi</small>
 {!data.demo&&<p>{data.labels.join(' → ')}</p>}
 {data.best===null&&<p role="alert">No Travel on every route. Change departure.</p>}
 {data.routes.map((a,i)=>{
 const worst=a.counts.findLastIndex(Boolean)
 return <button key={i} className={'card '+(active===i?'selected':'')} onClick={()=>choose(i)} style={{'--ink':inks[i]}}>
 <div><b><em>{letter(i)}</em> Route {letter(i)}</b>{i===data.best&&<strong>✓ Recommended</strong>}<b>{duration(a.sec)}</b></div>
 <div><span>{mi(a.miles)} mi</span>ETA {eta(data,a)}</div>
 <div className="bar">{a.counts.map((n,j)=><span key={j} style={{width:n/a.miles*100+'%',background:colors[j]}}/>)}</div>
 <div><b style={{color:colors[worst]}}>{levels[worst]}</b> Avg {a.avg.toFixed(2)}/4</div>
 <small>{mi(a.counts[3])} severe mi · {mi(a.counts[2])} high mi · {mi(a.counts[4])} blocked mi</small>
 </button>})}
 <p>Routes with No Travel are excluded. We compare severe miles, high miles, average risk, then drive time.</p>
 </aside>
 <article>
 <MapView {...{data,active,choose,hour,heat,focus}}/>
 <div className="legend">{levels.map((l,i)=><span key={l}><u style={{background:colors[i]}}/>{l}</span>)}</div>
 <div className="slider"><div><label><input type="checkbox" checked={heat} onChange={e=>toggle(e.target.checked)}/> Corridor forecast</label><b>+{hour}h · {time(data.start+hour*3600)}</b></div>
 <input aria-label="Forecast hours after departure" type="range" min="0" max="48" value={hour} disabled={!heat} onChange={e=>slide(+e.target.value)}/>
 <div><small>Departure</small><small>Dots show risk at ETA</small><small>48h</small></div></div>
 </article>
 </section>}
 {data&&<details open><summary>Route {letter(active)} · {r.points.length} checkpoints</summary>
 <table><thead><tr>{['Mile','ETA · device time','Risk','Wind (mph)','Rain (in/h)','Snow (in/h)'].map(x=><th key={x}>{x}</th>)}</tr></thead>
 <tbody>{r.points.map((p,j)=><tr key={j}><td><button onClick={()=>{point({j});document.querySelector('article').scrollIntoView({block:'center'})}}>{mi(p.mi)} ↗</button></td><td>{eta(data,p)}</td><td><u style={{background:colors[p.level]}}/>{levels[p.level]}</td>{p.weather.map((x,k)=><td key={k}>{x.toFixed(k?3:1)}</td>)}</tr>)}</tbody></table></details>}
 <p>Planning estimate only. OSRM driving routes omit truck restrictions, stops and live traffic. Verify clearances, road closures and official weather alerts before departure. Weather by Open-Meteo. Routing © OpenStreetMap contributors.</p>
 </main></>
}
createRoot(document.getElementById('root')).render(<App/>)
