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
 const [tileError,setTileError]=useState(false)
 const box=useRef(),map=useRef(),marks=useRef([])
 useEffect(()=>{
   const m=map.current=L.map(box.current,{preferCanvas:true,zoomControl:false})
   L.control.zoom({position:'topright'}).addTo(m)
   L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',
     {maxZoom:19,attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>'})
     .on('loading',()=>setTileError(false))
     .on('tileerror',()=>setTileError(true)).addTo(m)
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
 return <><div ref={box} className="map"/>
 {tileError&&<div className="tile-warning" role="status">Some map tiles are unavailable. Check your connection or use the checkpoint list.</div>}</>
}

function recommendation(data){
 const best=data.routes[data.best]
 if(!best) return 'All routes have No Travel miles. Try another departure.'
 const other=data.routes.filter(r=>r!==best && !r.counts[4])
 const name='Route '+letter(data.best)
 if(!other.length) return name+' is the only route without No Travel miles.'
 const byRisk=(a,b)=>a.counts[3]-b.counts[3] || a.counts[2]-b.counts[2] || a.avg-b.avg || a.sec-b.sec
 const next=other.sort(byRisk)[0]
 const reason=best.counts[3]<next.counts[3]?'fewer severe miles':
   best.counts[2]<next.counts[2]?'fewer high-risk miles':
   best.avg<next.avg?'lower average risk':
   best.sec<next.sec?'a shorter drive at the same risk':'the same risk and drive time'
 return name+' has '+reason+' compared with Route '+letter(data.routes.indexOf(next))+'.'
}

const pageSize=5
function validate(input,demo){
 const {origin,destination,load,depart}=input
 if(!demo){
   for(const field of ['origin','destination']){
     const value=input[field].trim()
     if(!value) return [field,'Enter a city or latitude and longitude.']
     if(/^(india|united states( of america)?|usa|canada|australia|united kingdom|uk)$/i.test(value))
       return [field,'Enter a city instead of a country. For example, try Delhi to Jaipur or Chicago to Indianapolis.']
     const coords=value.split(',').map(s=>s.trim())
     if(coords.length===2 && coords.every(s=>s && Number.isFinite(Number(s))) &&
       (Math.abs(coords[0])>90 || Math.abs(coords[1])>180))
       return [field,'Use latitude from −90 to 90 and longitude from −180 to 180.']
   }
   if(origin.trim().toLowerCase()===destination.trim().toLowerCase())
     return ['destination','Choose a destination different from your origin.']
 }
 const ahead=Date.parse(depart)-Date.now()
 if(!Number.isFinite(ahead)) return ['depart','Choose a departure date and time.']
 if(!demo && (ahead < -60000 || ahead > 12*86400000))
   return ['depart','Choose a departure between now and 12 days from today, in your device’s time zone.']
 if(!load || !Number.isInteger(+load) || +load<0 || +load>1000000)
   return ['load','Enter a whole number from 0 to 1,000,000 lb.']
}

function App(){
 const [data,setData]=useState(),[active,setActive]=useState(0),[hour,slide]=useState(0)
 const [heat,toggle]=useState(true),[busy,wait]=useState(false),[error,warn]=useState('')
 const [focus,point]=useState(),form=useRef()
 function showError(field,message){
   warn({field,message})
   setData(null)
   if(field) form.current.elements.namedItem(field)?.focus()
 }
 function fieldProps(name){
   return {name,disabled:busy,'aria-invalid':error?.field===name,
     'aria-describedby':error?.field===name?'trip-error':undefined}
 }
 async function run(demo){
   const fields=form.current.elements
   if(demo){
     fields.namedItem('origin').value='Chicago'
     fields.namedItem('destination').value='Indianapolis'
   }
   const input=Object.fromEntries(new FormData(form.current))
   const invalid=validate(input,demo)
   if(invalid) return showError(...invalid)
   wait(true);warn(null);setData(null)
   try{
     const res=await fetch('/api/plan',{method:'POST',headers:{'Content-Type':'application/json'},
       signal:AbortSignal.timeout(60000),
       body:JSON.stringify({...input,start:+new Date(input.depart)/1000,demo})})
     const d=await res.json().catch(()=>null)
     if(!res.ok || !d?.routes){
       showError(d?.field,d?.error || 'The trip planner is temporarily unavailable. Try again in a minute.')
       return
     }
     setData(d);choose(d.best??0);slide(0);point(null)
   }catch(e){
     showError(null,e.name==='TimeoutError'?'The trip took too long to calculate. Retry or choose a shorter trip.':
       'Could not reach the trip planner. Check your connection and try again.')
   }finally{wait(false)}
 }
 useEffect(()=>{run(true)},[])
 const [page,setPage]=useState(0)
 function choose(i){
   setActive(i)
   setPage(0)
   point(null)
 }
 const r=data?.routes[active]
 const offset=page*pageSize
 const pages=r?Math.ceil(r.points.length/pageSize):0
 return <>
 <header><strong><i>➤</i> Spotter</strong><span>Weather routing</span><button disabled={busy} onClick={()=>run(true)}>Try sample</button></header>
 <main>
 <h1>Plan your trip</h1>
 <form noValidate onInput={()=>warn(null)} ref={form} onSubmit={e=>{e.preventDefault();run(false)}}>
 <label>Origin<input {...fieldProps('origin')} required defaultValue="Chicago"/></label>
 <label>Destination<input {...fieldProps('destination')} required defaultValue="Indianapolis"/></label>
 <label>Departure · device time<input {...fieldProps('depart')} type="datetime-local" required defaultValue={initial}/></label>
 <label>Load (lb)<input {...fieldProps('load')} type="number" min="0" required defaultValue="32000"/></label>
 <label>Check every<select {...fieldProps('step')} defaultValue="25">{[10,25,50].map(n=><option key={n} value={n}>{n} miles</option>)}</select></label>
 <button disabled={busy} className="primary">{busy?<><span className="spinner" aria-hidden="true"/>Checking…</>:'Compare routes'}</button>
 </form>
 {busy&&<p role="status">Finding routes and checking the weather…</p>}
 {error&&<div id="trip-error" role="alert"><strong>{{origin:'Origin',destination:'Destination',depart:'Departure',load:'Load'}[error.field] || 'Trip unavailable'}</strong>
 <span>{error.message}</span>
 {!error.field&&<button onClick={()=>run(false)}>Retry</button>}</div>}
 {data&&<section aria-busy={busy}>
 <aside>
 <div className="eyebrow">{data.demo?'Sample · simulated weather':'Live forecast · Open-Meteo'}</div>
 <h2>{data.labels.map(s=>s.split(',')[0]).join(' → ')}</h2>
 <small>{time(data.start)} · {data.load.toLocaleString()} lb · every {data.step} mi</small>
 {!data.demo&&<p>{data.labels.join(' → ')}</p>}
 <p className="reason" role={data.best===null?"alert":"status"}>{recommendation(data)}</p>
 {data.routes.map((a,i)=>{
 const worst=a.counts.findLastIndex(Boolean)
 return <button key={i} aria-pressed={active===i} className={'card '+(active===i?'selected':'')} onClick={()=>choose(i)} style={{'--ink':inks[i]}}>
 <div><b><em/> Route {letter(i)}</b>{i===data.best&&<strong>Best option</strong>}<b>{duration(a.sec)}</b></div>
 <div><span>{mi(a.miles)} mi</span>ETA {eta(data,a)}</div>
 <div className="risk"><span><u style={{background:colors[worst]}}/>{levels[worst]}</span>
 {a.counts[4]>0&&<span>{mi(a.counts[4])} mi blocked</span>}</div>
 </button>})}
 <details className="why"><summary>How routes are ranked</summary>
 <p>We exclude routes with No Travel miles. We then compare severe miles, high-risk miles, average risk and drive time, in that order.</p>
 {data.routes.map((a,i)=><p key={i}><b>{letter(i)}</b> · {mi(a.counts[3])} severe mi · {mi(a.counts[2])} high mi · {a.avg.toFixed(2)}/4 avg</p>)}
 </details>
 </aside>
 <article>
 <MapView {...{data,active,choose,hour,heat,focus}}/>
 <div className="legend">{levels.map((l,i)=><span key={l}><u style={{background:colors[i]}}/>{l}</span>)}</div>
 <div className="slider"><div><label><input type="checkbox" checked={heat} onChange={e=>toggle(e.target.checked)}/> Weather map</label><b>+{hour}h · {time(data.start+hour*3600)}</b></div>
 <input aria-label="Forecast hours after departure" type="range" min="0" max="48" value={hour} disabled={!heat} onChange={e=>slide(+e.target.value)}/>
 <div><small>Departure</small><small>Dots show risk on arrival</small><small>48h</small></div></div>
 </article>
 </section>}
 {data&&<div className="checkpoints">
 <h2>Route {letter(active)} checkpoints</h2>
 <small>Choose a mile to see it on the map. Times use your device’s time zone.</small>
 <div className="scroll">
 <table><thead><tr>{['Mile','Arrival','Risk','Wind (mph)','Rain (in/h)','Snow (in/h)'].map(x=><th key={x}>{x}</th>)}</tr></thead>
 <tbody>{r.points.slice(offset,offset+pageSize).map((p,j)=><tr key={offset+j}><td><button onClick={()=>{point({j:offset+j});document.querySelector('article').scrollIntoView({block:'center'})}}>{mi(p.mi)} ↗</button></td><td>{eta(data,p)}</td><td><u style={{background:colors[p.level]}}/>{levels[p.level]}</td>{p.weather.map((x,k)=><td key={k}>{x.toFixed(k?3:1)}</td>)}</tr>)}</tbody></table></div>
 <nav aria-label="Checkpoint pages">
 <small aria-live="polite">{offset+1}–{Math.min(offset+pageSize,r.points.length)} of {r.points.length} checkpoints</small>
 <button disabled={!page} onClick={()=>setPage(page-1)}>Previous</button>
 <span>Page {page+1} of {pages}</span>
 <button disabled={page+1>=pages} onClick={()=>setPage(page+1)}>Next</button>
 </nav></div>}
 <p>Planning estimate only. OSRM driving routes omit truck restrictions, stops and live traffic. Verify clearances, road closures and official weather alerts before departure. Weather by Open-Meteo. Routing © OpenStreetMap contributors.</p>
 </main></>
}
createRoot(document.getElementById('root')).render(<App/>)
