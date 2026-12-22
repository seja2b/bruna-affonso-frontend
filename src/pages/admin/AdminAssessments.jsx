import React, { useEffect, useMemo, useRef, useState } from 'react'
import api from '../../services/api'
import './AdminAssessments.css'
import { usePrivateAssessmentPhoto } from '../../utils/usePrivateAssessmentPhoto'
import StrengthResults from '../../components/StrengthResults'
import { resistanceResults, strengthInputs, previousCycle } from '../../utils/strengthResults'

export const stageNames={ANAMNESIS:'Anamnese',BODY:'Avaliação antropométrica',POSTURAL:'Avaliação postural',STRENGTH:'Teste físico',ENDURANCE:'Teste cardiorrespiratório'}
const exercises={smithSquat:'Agachamento no Smith',closeGripPulldown:'Puxador Fechado',seatedDumbbellPress:'Desenvolvimento sentado',deadlift:'Levantamento Terra'}
const fieldNames={weightKg:'Peso (kg)',heightCm:'Altura (cm)',waistCm:'Cintura (cm)',hipCm:'Quadril (cm)',rightArmCm:'Braço direito (cm)',rightArmRelaxedCm:'Braço direito relaxado (cm)',rightArmContractedCm:'Braço direito contraído (cm)',leftArmCm:'Braço esquerdo (cm)',rightThighCm:'Coxa direita (cm)',leftThighCm:'Coxa esquerda (cm)',loadKg:'Carga (kg)',repetitions:'Repetições',estimatedOneRm:'1RM estimado (kg)',modality:'Modalidade',distanceMeters:'Distância (metros)',vamKmh:'VAM (km/h)',vo2Max:'VO₂ máximo (mL/kg/min)',pushUps:'Flexões até a falha',plankSeconds:'Prancha até a falha (segundos)',abdominalReps:'Abdominais em 1 minuto'}
function PrivateImage({ photo }) {
  const { src, error, retry } = usePrivateAssessmentPhoto(photo)
  return src ? <img src={src} alt={photo.view}/> : error
    ? <span>Foto indisponível. <button type="button" onClick={retry}>Tentar novamente</button></span> : <span>Carregando foto…</span>
}
export function delta(current,previous,key,suffix='') {
  const first=current?.[key], second=previous?.[key]
  if ([first,second].some(value => value === null || value === undefined || typeof value === 'boolean' || (typeof value === 'string' && !value.trim()))) return '—'
  const a=Number(first),b=Number(second)
  if(!Number.isFinite(a)||!Number.isFinite(b))return '—'
  const d=a-b
  return `${d>0?'+':''}${d.toFixed(1)}${suffix}`
}

export default function AdminAssessments(){
 const [students,setStudents]=useState([]),[studentId,setStudentId]=useState(''),[data,setData]=useState(null),[videos,setVideos]=useState({}),[message,setMessage]=useState(''),[busy,setBusy]=useState(false)
 const [listError,setListError]=useState(false),[loadError,setLoadError]=useState(false),[loadedStudent,setLoadedStudent]=useState(''),[retry,setRetry]=useState(0),[listRetry,setListRetry]=useState(0)
 const [videosLoaded,setVideosLoaded]=useState(false)
 const requestRef=useRef(null),actionRef=useRef(null)
 useEffect(()=>{
   const controller=new AbortController()
   let active=true
   setListError(false);setVideosLoaded(false)
   Promise.allSettled([
     api.get('/admin/students',{signal:controller.signal,timeout:15000}),
     api.get('/admin/assessment-videos',{signal:controller.signal,timeout:15000})
   ]).then(([studentsResponse,videosResponse])=>{
     if(!active)return
     if(studentsResponse.status==='fulfilled'){
       const approved=(Array.isArray(studentsResponse.value.data)?studentsResponse.value.data:[]).filter(x=>x.studentId&&x.status==='APPROVED')
       setStudents(approved)
       setStudentId(current=>approved.some(item=>item.studentId===current)?current:approved[0]?.studentId||'')
     }else setListError(true)
     if(videosResponse.status==='fulfilled'&&Array.isArray(videosResponse.value.data)){setVideos(Object.fromEntries(videosResponse.value.data.map(x=>[x.stage,x.youtubeUrl||''])));setVideosLoaded(true)}
     else setMessage('Não foi possível carregar o vídeo de orientação.')
   })
   return()=>{active=false;controller.abort();actionRef.current=null}
 },[listRetry])
 useEffect(()=>{
   if(!studentId)return
   const request={},controller=new AbortController()
   requestRef.current=request
   setData(null);setLoadedStudent('');setLoadError(false)
   api.get(`/admin/students/${studentId}/assessments`,{signal:controller.signal,timeout:15000}).then(({data})=>{
     if(requestRef.current!==request)return
     if(!Array.isArray(data?.cycles))throw new Error('Avaliações inválidas')
     setData(data);setLoadedStudent(studentId)
   }).catch(()=>{if(requestRef.current===request)setLoadError(true)})
   return()=>{controller.abort();if(requestRef.current===request)requestRef.current=null}
 },[studentId,retry])
 const shownData=loadedStudent===studentId?data:null
 async function release(){
   if(actionRef.current||!shownData||!studentId)return
   const action={}
   actionRef.current=action
   try{
     setBusy(true)
     await api.post(`/admin/students/${studentId}/reassessments`,undefined,{timeout:20000})
     if(actionRef.current!==action)return
     setMessage('Nova reavaliação liberada por 7 dias.')
     setLoadedStudent('')
     setRetry(value=>value+1)
   }catch(e){if(actionRef.current===action)setMessage(e.response?.data?.error||'Não foi possível confirmar a liberação. Atualize a lista antes de tentar novamente.')}
   finally{if(actionRef.current===action){actionRef.current=null;setBusy(false)}}
 }
 async function saveVideos(){
   if(actionRef.current||!videosLoaded)return
   const action={}
   actionRef.current=action
   try{setBusy(true);await api.put('/admin/assessment-videos',{videos},{timeout:20000});if(actionRef.current===action)setMessage('Vídeo de orientação atualizado.')}
   catch(e){if(actionRef.current===action)setMessage(e.response?.data?.error||'Revise o link informado.')}
   finally{if(actionRef.current===action){actionRef.current=null;setBusy(false)}}
 }
 const latest=shownData?.cycles?.at(-1),previous=latest ? previousCycle(shownData.cycles, latest) : undefined
 return <section className="admin-assessments"><header><div><span className="admin-eyebrow">Acompanhamento individual</span><h2>Avaliações e reavaliações</h2><p>Consulte dados privados, evolução e libere um novo ciclo somente quando fizer sentido para a aluna.</p></div><button disabled={!studentId||!shownData||busy} onClick={release}>Liberar reavaliação</button></header>{message&&<div className="aa-message" role="status">{message}</div>}{listError&&<div className="aa-message" role="alert">Não foi possível carregar as alunas. <button type="button" disabled={busy} onClick={()=>setListRetry(value=>value+1)}>Tentar novamente</button></div>}
 <div className="aa-grid"><aside><h3>Alunas</h3>{students.map(s=><button className={studentId===s.studentId?'active':''} disabled={busy} onClick={()=>setStudentId(s.studentId)} key={s.studentId}><strong>{s.name}</strong><span>{s.email}</span></button>)}</aside><main>{loadError?<div role="alert"><p>Não foi possível carregar as avaliações desta aluna.</p><button type="button" disabled={busy} onClick={()=>setRetry(value=>value+1)}>Tentar novamente</button></div>:!shownData?<p>{studentId?'Carregando avaliações…':'Selecione uma aluna.'}</p>:<><div className="aa-cycles">{shownData.cycles.map(c=><article key={c.id}><span>{c.sequence?`Reavaliação ${c.sequence}`:'Inicial'}</span><strong>{c.progress}%</strong><small>{c.status==='COMPLETED'?'Concluída':`${c.daysRemaining} dias restantes`}</small><div className="mini-progress"><i style={{width:`${c.progress}%`}}/></div></article>)}</div>{latest&&<Cycle cycle={latest}/>} {latest&&previous&&<Comparison current={latest} previous={previous}/>}</>}</main></div>
 <section className="aa-videos"><div><h3>Vídeo de orientação das avaliações</h3><p>Este único vídeo será exibido para a aluna assim que ela abrir a área de Avaliação.</p></div><div className="aa-video-fields"><label style={{gridColumn:'1 / -1'}}><span>Link do vídeo no YouTube</span><input disabled={busy||!videosLoaded} placeholder="https://youtube.com/watch?v=…" value={videos.ANAMNESIS||''} onChange={e=>setVideos(v=>({...v,ANAMNESIS:e.target.value}))}/></label></div><button disabled={busy||!videosLoaded} onClick={saveVideos}>Salvar vídeo de orientação</button>{!videosLoaded&&<button type="button" disabled={busy} onClick={()=>setListRetry(value=>value+1)}>Recarregar vídeo</button>}</section>
 </section>
}
function Cycle({cycle}){const strength=resistanceResults(cycle);const cardio=cycle.enduranceTest&&{modality:cycle.enduranceTest.modality,distanceMeters:cycle.enduranceTest.distanceMeters,vamKmh:cycle.enduranceTest.vamKmh,vo2Max:cycle.enduranceTest.vo2Max};return <section className="aa-detail"><h3>{cycle.sequence?`Reavaliação ${cycle.sequence}`:'Avaliação inicial'} — respostas atuais</h3><div className="aa-statuses">{Object.entries(cycle.stageStatuses||{}).map(([k,v])=><span key={k}><b>{stageNames[k]}</b>{v==='COMPLETED'?'Concluída':v==='IN_PROGRESS'?'Em andamento':'Pendente'}</span>)}</div><Data title="Anamnese (dados sensíveis)" data={cycle.anamnesis}/><Data title="Avaliação antropométrica" data={cycle.bodyAssessment}/><StrengthResults cycle={cycle}/><Data title="Cargas e repetições" data={strengthInputs(cycle)}/><Data title="Resistência de força" data={strength}/><Data title="Teste cardiorrespiratório" data={cardio}/>{cycle.photos?.length>0&&<div><h4>Fotos posturais privadas</h4><div className="aa-photos">{cycle.photos.map(p=><figure key={p.id}><PrivateImage photo={p}/><figcaption>{p.view}</figcaption></figure>)}</div></div>}</section>}
export function Data({title,data}){if(!data || Object.keys(data).length === 0)return <section className="aa-empty-data"><h4>{title}</h4><p>Nenhuma informação registrada.</p></section>;const groups=Object.entries(data).filter(([,value])=>value&&typeof value==='object'&&!Array.isArray(value));const fields=Object.entries(data).filter(([,value])=>!value||typeof value!=='object'||Array.isArray(value));return <details><summary>{title}</summary><div className="aa-readable-data">{fields.map(([key,value])=><Answer key={key} name={key} value={value}/>)}{groups.map(([key,value])=><section className="aa-answer-group" key={key}><h4>{exercises[key]||fieldNames[key]||humanize(key)}</h4><div>{Object.entries(value).map(([childKey,childValue])=><Answer key={childKey} name={childKey} value={childValue}/>)}</div></section>)}</div></details>}
function Answer({name,value}){const shown=value===null||value===undefined||value===''?'Não informado':Array.isArray(value)?value.join(', '):value==='WALKING_6MIN'?'Caminhada - 6 minutos':['TREADMILL','TREADMILL_5MIN'].includes(value)?'Corrida na esteira - 5 minutos':typeof value==='boolean'?(value?'Sim':'Não'):typeof value==='number'?value.toLocaleString('pt-BR',{maximumFractionDigits:2}):String(value);return <div className="aa-answer"><span>{fieldNames[name]||humanize(name)}</span><strong className={shown==='Não informado'?'empty':''}>{shown}</strong></div>}
function humanize(value){return value.replace(/([A-Z])/g,' $1').replace(/^./,letter=>letter.toUpperCase())}
function Comparison({current,previous}){const bodyKeys={weightKg:'Peso',waistCm:'Cintura',hipCm:'Quadril',rightArmCm:'Braço direito',rightArmRelaxedCm:'Braço direito relaxado',rightArmContractedCm:'Braço direito contraído',leftArmCm:'Braço esquerdo',rightThighCm:'Coxa direita',leftThighCm:'Coxa esquerda'};return <section className="aa-comparison"><h3>Comparativo automático</h3><StrengthResults cycle={current} previous={previous} comparison/><div className="comparison-table">{Object.entries(bodyKeys).map(([k,label])=><div key={k}><span>{label}</span><b>{previous.bodyAssessment?.[k]??'—'} → {current.bodyAssessment?.[k]??'—'}</b><em>{delta(current.bodyAssessment,previous.bodyAssessment,k,k==='weightKg'?' kg':' cm')}</em></div>)}{[['pushUps','Flexões'],['plankSeconds','Prancha'],['abdominalReps','Abdominal']].map(([k,label])=>{const before=previous.strengthTest?.[k]??previous.enduranceTest?.[k];const after=current.strengthTest?.[k]??current.enduranceTest?.[k];return <div key={k}><span>{label}</span><b>{before??'—'} → {after??'—'}</b><em>{delta({[k]:after},{[k]:before},k)}</em></div>})}<div><span>VAM</span><b>{previous.enduranceTest?.vamKmh??'—'} → {current.enduranceTest?.vamKmh??'—'}</b><em>{delta(current.enduranceTest,previous.enduranceTest,'vamKmh')}</em></div></div><PhotoComparison current={current} previous={previous}/></section>}
function PhotoComparison({current,previous}){const pairs=useMemo(()=>(current.photos||[]).map(photo=>[(previous.photos||[]).find(p=>p.view===photo.view),photo]).filter(([a])=>a),[current,previous]);if(!pairs.length)return null;return <div><h4>Antes × depois</h4><div className="aa-photo-compare">{pairs.map(([before,after])=><div key={after.view}><figure><PrivateImage photo={before}/><figcaption>Antes</figcaption></figure><figure><PrivateImage photo={after}/><figcaption>Atual</figcaption></figure></div>)}</div></div>}

