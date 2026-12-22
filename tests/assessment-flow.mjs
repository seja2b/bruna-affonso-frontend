import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { rm } from 'node:fs/promises'
import React from 'react'
import { create, act } from 'react-test-renderer'
import axios from 'axios'

const output = 'tests/assessment-flow.tmp.mjs'
const wait = () => new Promise(resolve => setImmediate(resolve))
const flush = async () => { await act(async()=>{ await wait(); await wait() }) }
const pending = () => { let resolve,reject; const promise=new Promise((a,b)=>{resolve=a;reject=b});return {promise,resolve,reject} }
const response=(config,data)=>({data,status:200,statusText:'OK',headers:{},config})
const status={ANAMNESIS:'PENDING',BODY:'PENDING',POSTURAL:'PENDING',STRENGTH:'PENDING',ENDURANCE:'PENDING'}
const cycle=(id,extra={})=>({id,sequence:0,progress:0,status:'IN_PROGRESS',daysRemaining:5,stageStatuses:status,photos:[],...extra})
const button=(root,label)=>root.findAllByType('button').find(item=>item.children.join('')===label)
const text=root=>JSON.stringify(root.toJSON())
let router
globalThis.localStorage={getItem:key=>key==='token'?'fixture-token':null,removeItem(){},setItem(){}}
globalThis.window={setTimeout,clearTimeout,addEventListener(){},removeEventListener(){},confirm:()=>true}
try {
  await build({stdin:{contents:`
    import React from 'react'
    import { AuthProvider,useAuth } from './src/context/AuthContext.jsx'
    import StudentAssessments from './src/pages/student/StudentAssessments.jsx'
    import AdminAssessments,{delta} from './src/pages/admin/AdminAssessments.jsx'
    import { usePrivateAssessmentPhoto } from './src/utils/usePrivateAssessmentPhoto'
    function Student(props){const {user}=useAuth();return user?<StudentAssessments {...props}/>:null}
    export function StudentHarness(props){return <AuthProvider><Student {...props}/></AuthProvider>}
    export function PhotoProbe({photo}){const result=usePrivateAssessmentPhoto(photo);return <p>{result.error?'ERROR':result.src||'LOADING'}</p>}
    export {AdminAssessments,delta}
  `,resolveDir:process.cwd(),loader:'jsx'},bundle:true,platform:'node',format:'esm',packages:'external',loader:{'.css':'empty'},define:{'import.meta.env':'{}'},outfile:output})
  let handler
  axios.defaults.adapter = config => handler(config)
  const { StudentHarness,AdminAssessments,PhotoProbe,delta }=await import('./assessment-flow.tmp.mjs')
  // Initial GET fails, the student sees a retry instead of an infinite spinner.
  let failed=true,saving=pending(),saveCalls=0
  handler=async config=>{
    if(config.url==='/auth/me')return response(config,{id:'user-1',studentId:'s1',role:'STUDENT',status:'APPROVED'})
    if(config.url==='/assessments'&&config.method==='get'){
      if(failed)throw new Error('offline')
      return response(config,{cycles:[cycle('c1')],videos:[]})
    }
    if(config.method==='patch'&&config.url.endsWith('/ANAMNESIS')){saveCalls++;const data=await saving.promise;return response(config,data)}
    throw new Error('Unexpected '+config.url)
  }
  await act(async()=>{router=create(React.createElement(StudentHarness));await wait()})
  await flush()
  assert.match(text(router),/Não foi possível carregar sua avaliação/)
  failed=false
  await act(async()=>{button(router.root,'Tentar novamente').props.onClick();await wait()})
  await flush()
  assert.match(text(router),/Avaliação inicial/)
  await act(async()=>{router.root.findAllByType('textarea')[0].props.onChange({target:{value:'Rascunho fictício'}})})
  assert.match(text(router),/alterações ainda não salvas/)
  const save=button(router.root,'Salvar rascunho')
  await act(async()=>{save.props.onClick();save.props.onClick();await wait()})
  assert.equal(saveCalls,1)
  assert.equal(router.root.findAllByType('fieldset')[0].props.disabled,true)
  await act(async()=>{saving.reject(new Error('offline'));await wait()})
  await flush()
  assert.equal(router.root.findAllByType('textarea')[0].props.value,'Rascunho fictício')
  assert.match(text(router),/Seus dados continuam no formulário/)
  await act(async()=>router.unmount())
  // A stale administrative response must never appear under the newly selected student.
  const a=pending(),b=pending()
  handler=async config=>{
    if(config.url==='/admin/students')return response(config,[{studentId:'A',name:'AAA',status:'APPROVED'},{studentId:'B',name:'BBB',status:'APPROVED'}])
    if(config.url==='/admin/assessment-videos')return response(config,[])
    if(config.url.includes('/students/A/assessments'))return response(config,await a.promise)
    if(config.url.includes('/students/B/assessments'))return response(config,await b.promise)
    throw new Error('Unexpected '+config.url)
  }
  await act(async()=>{router=create(React.createElement(AdminAssessments));await wait()})
  await flush()
  const bButton=router.root.findAllByType('button').find(item=>item.findAllByType('strong').some(x=>x.children.join('')==='BBB'))
  await act(async()=>{bButton.props.onClick();await wait()})
  await act(async()=>{b.resolve({cycles:[cycle('b',{anamnesis:{routine:'DADOS-B'}})]});await wait()})
  assert.match(text(router),/DADOS-B/)
  await act(async()=>{a.resolve({cycles:[cycle('a',{anamnesis:{routine:'DADOS-A'}})]});await wait()})
  assert.doesNotMatch(text(router),/DADOS-A/)
  assert.match(text(router),/DADOS-B/)
  assert.equal(delta({weightKg:null},{weightKg:50},'weightKg',' kg'),'—')
  assert.equal(delta({weightKg:60},{weightKg:50},'weightKg',' kg'),'+10.0 kg')
  await act(async()=>router.unmount())
  // Replacing a photo under the same id must fetch the new revision and clear old previews.
  const reads=[]
  handler=async config=>{const d=pending();reads.push(d);return response(config,await d.promise)}
  const photo={id:'same',url:'/assessments/photos/same',updatedAt:'2026-01-01'}
  await act(async()=>{router=create(React.createElement(PhotoProbe,{photo}));await wait()})
  await act(async()=>{reads[0].resolve(new Blob(['fixture'],{type:'image/jpeg'}));await wait()})
  const old=router.root.findByType('p').children[0]
  assert.match(old,/^blob:/)
  await act(async()=>{router.update(React.createElement(PhotoProbe,{photo:{...photo,updatedAt:'2026-01-02'}}));await wait()})
  assert.equal(router.root.findByType('p').children[0],'LOADING')
  assert.equal(reads.length,2)
  await act(async()=>{reads[1].resolve(new Blob(['new'],{type:'image/jpeg'}));await wait()})
  assert.notEqual(router.root.findByType('p').children[0],old)
  await act(async()=>router.unmount())
  router=null
  console.log('PASS: retry, rascunho preservado, clique duplicado, dados administrativos isolados, comparação e atualização de foto')
} finally {
  if(router)await act(async()=>router.unmount())
  await rm(output,{force:true})
}
