import React, { useEffect, useMemo, useRef, useState } from 'react'
import api from '../../services/api'
import { useAuth } from '../../context/AuthContext'
import './StudentAssessments.css'
import StrengthResults, { ExerciseResult, StrengthExplanation } from '../../components/StrengthResults'
import { strengthExercises as exercises, previousCycle, resistanceResults } from '../../utils/strengthResults'
import { assessmentPhotoGuides as photoGuides } from '../../utils/assessmentPhotos'
import { prepareImageFile } from '../../utils/imageFiles'
import { usePrivateAssessmentPhoto } from '../../utils/usePrivateAssessmentPhoto'

const stages = [
  ['ANAMNESIS', 'Anamnese', 'Histórico de saúde, rotina e objetivos'], ['BODY', 'Avaliação Antropométrica', 'Medidas para acompanhar sua evolução'],
  ['POSTURAL', 'Avaliação Postural', `${photoGuides.length} fotos privadas para análise completa`], ['STRENGTH', 'Teste Físico', 'Força e resistência de força'],
  ['ENDURANCE', 'Teste Cardiorrespiratório', 'Corrida de 5 min ou caminhada de 6 min']
]

const statusLabel = { PENDING: 'Pendente', IN_PROGRESS: 'Em andamento', COMPLETED: 'Concluída' }

const assessmentPhotoMaxBytes = 12 * 1024 * 1024
async function prepareAssessmentPhoto(file) {
  return prepareImageFile(file, { maxBytes: assessmentPhotoMaxBytes, conversionThreshold: 7 * 1024 * 1024, maxDimension: 2200, quality: .88 })
}

function SavedPhoto({ photo }) {
  const { src, error, retry } = usePrivateAssessmentPhoto(photo)
  if (!photo) return null
  return <div className="saved-photo" aria-live="polite">
    {src ? <img src={src} alt="Foto anexada e salva" /> : error
      ? <span>Foto registrada; prévia indisponível. <button type="button" onClick={retry}>Tentar novamente</button></span>
      : <span>Carregando foto salva…</span>}
    <strong>Foto anexada e salva</strong>
  </div>
}

function Video({ url }) {
  const [expanded, setExpanded] = useState(false)
  useEffect(() => {
    if (!expanded) return undefined
    const closeOnEscape = (event) => { if (event.key === 'Escape') setExpanded(false) }
    document.addEventListener('keydown', closeOnEscape)
    return () => document.removeEventListener('keydown', closeOnEscape)
  }, [expanded])
  if (!url) return <p className="assessment-video-empty">O vídeo de orientação será disponibilizado em breve.</p>
  const id = url.match(/(?:youtu\.be\/|v=|embed\/)([\w-]{11})/)?.[1]
  if (!id) return null
  const player = (title, autoplay = false) => <iframe src={`https://www.youtube-nocookie.com/embed/${id}${autoplay ? '?autoplay=1' : ''}`} title={title} allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowFullScreen />
  return <>
    <div className="assessment-video-shell">
      <div className="assessment-video">{player('Orientação da Bruna')}</div>
      <button type="button" className="assessment-video-mobile-cover" onClick={() => setExpanded(true)} aria-label="Assistir vídeo de orientação ampliado">
        <img className="assessment-video-cover-foreground" src="/assessment-video-cover.png" alt="Como fazer a avaliação — Bruna Affonso" />
        <span className="assessment-video-play" aria-hidden="true">▶</span>
      </button>
      <button type="button" className="assessment-video-expand" onClick={() => setExpanded(true)} aria-label="Ampliar vídeo de orientação"><span aria-hidden="true">⛶</span> Ampliar vídeo</button>
    </div>
    {expanded && <div className="assessment-video-lightbox" role="dialog" aria-modal="true" aria-label="Vídeo de orientação ampliado" onMouseDown={(event) => { if (event.target === event.currentTarget) setExpanded(false) }}>
      <div className="assessment-video-lightbox-card">
        <button type="button" className="assessment-video-close" onClick={() => setExpanded(false)} aria-label="Fechar vídeo ampliado">×</button>
        <div className="assessment-video assessment-video-expanded">{player('Orientação da Bruna — visualização ampliada', true)}</div>
      </div>
    </div>}
  </>
}

export default function StudentAssessments({ mode = 'assessment' }) {
  const { user } = useAuth()
  const [payload, setPayload] = useState({ cycles: [], videos: [] })
  const [programWeeks, setProgramWeeks] = useState([])
  const [weeksError, setWeeksError] = useState(false)
  const [selectedId, setSelectedId] = useState(null)
  const [open, setOpen] = useState('ANAMNESIS')
  const [form, setForm] = useState({})
  const [message, setMessage] = useState('')
  const [loadState, setLoadState] = useState('loading')
  const [refreshError, setRefreshError] = useState(false)
  const [retryCount, setRetryCount] = useState(0)
  const [busy, setBusy] = useState(false)
  const [dirtyStages, setDirtyStages] = useState({})
  const [photoGuide, setPhotoGuide] = useState(null)
  const stagePanelRef = useRef(null)
  const jobRef = useRef(null)
  const readRef = useRef(null)

  const normalizePayload = data => {
    if (!Array.isArray(data?.cycles)) throw new Error('Resposta de avaliação inválida')
    return { ...data, cycles: data.cycles.map(cycle => ({ ...cycle, photos: Array.isArray(cycle.photos) ? cycle.photos : [], stageStatuses: cycle.stageStatuses || {} })), videos: Array.isArray(data.videos) ? data.videos : [] }
  }

  useEffect(() => {
    const controller = new AbortController()
    const read = {}
    readRef.current = read
    setLoadState('loading')
    api.get('/assessments', { signal: controller.signal, timeout: 15000 }).then(({ data }) => {
      if (readRef.current !== read) return
      setPayload(normalizePayload(data))
      setRefreshError(false)
      setLoadState('ready')
    }).catch(() => { if (readRef.current === read) setLoadState('error') })
    return () => {
      controller.abort()
      if (readRef.current === read) readRef.current = null
      jobRef.current = null
    }
  }, [mode, user.studentId, retryCount])

  // A tracking failure must not block the assessment itself.
  useEffect(() => {
    const controller = new AbortController()
    let active = true
    setProgramWeeks([])
    setWeeksError(false)
    if (mode === 'reassessment') api.get(`/tracking/student/${user.studentId}/weeks`, { signal: controller.signal, timeout: 15000 })
      .then(({ data }) => { if (active) setProgramWeeks(Array.isArray(data) ? data : []) })
      .catch(() => { if (active) setWeeksError(true) })
    return () => { active = false; controller.abort() }
  }, [mode, user.studentId, retryCount])

  const available = payload.cycles.filter(item => mode === 'reassessment' ? Boolean(item.sequence) : !item.sequence)
  const cycle = available.find(item => item.id === selectedId) || available.at(-1)
  const videos = useMemo(() => Object.fromEntries(payload.videos.map((item) => [item.stage, item.youtubeUrl])), [payload.videos])
  const orientationVideo = videos.ANAMNESIS || Object.values(videos).find(Boolean) || ''
  useEffect(() => {
    if (cycle) {
      setSelectedId(cycle.id)
      setForm({ ANAMNESIS: cycle.anamnesis || {}, BODY: cycle.bodyAssessment || {}, STRENGTH: { ...(cycle.strengthTest || {}), ...resistanceResults(cycle) }, ENDURANCE: cycle.enduranceTest || {}, healthConsent: Boolean(cycle.healthConsentAt) })
      setDirtyStages({})
    }
  }, [cycle?.id])
  useEffect(() => { if (!message) return undefined; const timeout = window.setTimeout(() => setMessage(''), 6500); return () => window.clearTimeout(timeout) }, [message])
  const unsaved = Object.values(dirtyStages).some(Boolean)
  useEffect(() => {
    if (!unsaved) return
    const warn = event => { event.preventDefault(); event.returnValue = '' }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [unsaved])
  const setField = (stage, key, value) => { setForm((old) => ({ ...old, [stage]: { ...(old[stage] || {}), [key]: value } })); setDirtyStages((old) => ({ ...old, [stage]: true })) }
  const setConsent = value => { setForm(old => ({ ...old, healthConsent: value })); setDirtyStages(old => ({ ...old, ANAMNESIS: true })) }
  function selectCycle(id) {
    if (busy || id === cycle?.id) return
    if (unsaved && !window.confirm('Há alterações não salvas. Deseja trocar de avaliação sem salvar?')) return
    setSelectedId(id)
    setOpen('ANAMNESIS')
    setMessage('')
  }
  const displayedCycle = dirtyStages.BODY || dirtyStages.STRENGTH ? { ...cycle, strengthTest: form.STRENGTH || {}, bodyAssessment: form.BODY || {}, strengthPreview: true } : cycle
  const editable = Boolean(cycle && cycle.status !== 'COMPLETED' && !cycle.expired)
  function advance(data) {
    const next = stages.find(([candidate]) => data.stageStatuses?.[candidate] !== 'COMPLETED')
    if (next) {
      setOpen(next[0])
      window.setTimeout(() => stagePanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80)
    }
  }
  function beginJob(requireEditable = true) {
    if (jobRef.current || (requireEditable && !editable)) return null
    const job = {}
    jobRef.current = job
    setBusy(true)
    return job
  }
  function finishJob(job) {
    if (jobRef.current === job) { jobRef.current = null; setBusy(false) }
  }
  function hasUnsavedBeforeCompletion(stage) {
    return stages.every(([key]) => key === stage || cycle.stageStatuses?.[key] === 'COMPLETED') &&
      Object.entries(dirtyStages).some(([key, dirty]) => key !== stage && dirty)
  }
  async function save(stage, complete) {
    if (complete && hasUnsavedBeforeCompletion(stage)) {
      setMessage('Salve as alterações das outras etapas antes de finalizar a avaliação.')
      return
    }
    const job = beginJob()
    if (!job) return
    try {
      setMessage(complete ? 'Concluindo etapa…' : 'Salvando rascunho…')
      const { data } = await api.patch(`/assessments/${cycle.id}/stages/${stage}`, { data: form[stage] || {}, complete, healthConsent: Boolean(form.healthConsent) }, { timeout: 20000 })
      if (jobRef.current !== job) return
      setPayload(old => ({ ...old, cycles: old.cycles.map(item => item.id === data.id ? { ...data, photos: data.photos || [], stageStatuses: data.stageStatuses || {} } : item) }))
      const key = { ANAMNESIS: 'anamnesis', BODY: 'bodyAssessment', STRENGTH: 'strengthTest', ENDURANCE: 'enduranceTest' }[stage]
      setForm(old => ({ ...old, [stage]: stage === 'STRENGTH' ? { ...(data[key] || {}), ...resistanceResults(data) } : data[key] || {} }))
      setDirtyStages(old => ({ ...old, [stage]: false }))
      setMessage(complete ? 'Etapa concluída com sucesso.' : 'Rascunho salvo com sucesso.')
      if (complete) advance(data)
    } catch (error) {
      if (jobRef.current === job) setMessage(error.response?.data?.error || 'Não foi possível confirmar o salvamento. Seus dados continuam no formulário; tente novamente.')
    } finally { finishJob(job) }
  }
  async function photo(view, file) {
    if (!file) return
    const views = new Set([...(cycle.photos || []).map(item => item.view), view])
    if (photoGuides.every(guide => views.has(guide.key)) && hasUnsavedBeforeCompletion('POSTURAL')) {
      setMessage('Salve as alterações das outras etapas antes de finalizar a avaliação.')
      return
    }
    const job = beginJob()
    if (!job) return
    try {
      setMessage('Preparando e enviando a foto…')
      const prepared = await prepareAssessmentPhoto(file)
      if (jobRef.current !== job) return
      const body = new FormData()
      body.append('photo', prepared)
      const { data: saved } = await api.post(`/assessments/${cycle.id}/photos/${view}`, body, { timeout: 60000 })
      if (jobRef.current !== job) return
      // The POST succeeded. Reflect the saved angle even if a later GET fails;
      // never say the upload failed merely because refreshing failed.
      const revision = saved.updatedAt || new Date().toISOString()
      setPayload(old => ({ ...old, cycles: old.cycles.map(item => item.id !== cycle.id ? item : {
        ...item, photos: [...(item.photos || []).filter(p => p.view !== view), { ...saved, view, updatedAt: revision, originalName: prepared.name, size: prepared.size }]
      }) }))
      try {
        const { data } = await api.get('/assessments', { timeout: 15000 })
        if (jobRef.current !== job) return
        const normalized = normalizePayload(data)
        setPayload(normalized)
        setRefreshError(false)
        setMessage('Foto anexada e salva com segurança. Ela continuará aqui quando você voltar.')
        const updated = normalized.cycles.find(item => item.id === cycle.id)
        if (updated?.stageStatuses?.POSTURAL === 'COMPLETED' && cycle.stageStatuses?.POSTURAL !== 'COMPLETED') advance(updated)
      } catch {
        if (jobRef.current === job) { setRefreshError(true); setMessage('Foto enviada. Não foi possível atualizar o progresso; tente atualizar os dados.') }
      }
    } catch (error) {
      if (jobRef.current === job) setMessage(error.response?.data?.error || error.message || 'Não foi possível enviar a foto.')
    } finally { finishJob(job) }
  }
  async function refreshProgress() {
    const job = beginJob(false)
    if (!job) return
    try {
      const { data } = await api.get('/assessments', { timeout: 15000 })
      if (jobRef.current !== job) return
      setPayload(normalizePayload(data))
      setRefreshError(false)
      setMessage('Dados atualizados.')
    } catch { if (jobRef.current === job) setMessage('Não foi possível atualizar os dados. Tente novamente.') }
    finally { finishJob(job) }
  }
  if (loadState === 'loading') return <div className="assessment-state" role="status">Carregando avaliação...</div>
  if (loadState === 'error') return <div className="assessment-state" role="alert"><p>Não foi possível carregar sua avaliação.</p><button type="button" onClick={() => setRetryCount(value => value + 1)}>Tentar novamente</button></div>
  if (!cycle) return <div className="assessment-state"><h2>{mode === 'reassessment' ? 'Reavaliação' : 'Avaliação inicial'}</h2><p>{mode === 'reassessment' ? 'Nenhuma reavaliação foi liberada para você ainda.' : 'Não encontramos sua avaliação. Tente atualizar.'}</p><button type="button" onClick={() => setRetryCount(value => value + 1)}>Atualizar</button></div>
  return <section className="assessments-page">
    <header className="assessment-hero"><div><span>Minha evolução</span><h2>{cycle.sequence ? `Reavaliação ${cycle.sequence}` : 'Avaliação inicial'}</h2><p>Faça as etapas na ordem que preferir. O prazo único é de 7 dias corridos.</p></div><div className="assessment-deadline"><strong>{cycle.progress}%</strong><span>{cycle.status === 'COMPLETED' ? 'Concluída' : `${cycle.daysRemaining} dias restantes`}</span></div></header>
    <section className="assessment-intro-video"><div className="assessment-video-copy"><span>Assista antes de começar</span><h3>Como realizar sua avaliação</h3><p>A Bruna explica neste vídeo como preencher as etapas e executar os testes corretamente.</p></div><Video url={orientationVideo} /></section>
    {mode === 'reassessment' && payload.cycles.filter((item) => item.sequence).length > 1 && <div className="cycle-tabs">{payload.cycles.map((item) => item.sequence ? <button disabled={busy} className={item.id === cycle.id ? 'active' : ''} onClick={() => selectCycle(item.id)} key={item.id}>{`Reavaliação ${item.sequence}`}</button> : null)}</div>}
    {mode === 'reassessment' && <aside className="reassessment-workout"><strong>Treino 01 da evolução</strong><span>{weeksError ? 'Acompanhamento temporariamente indisponível' : `${programWeeks.filter(item=>(item.trainingNumber||1)===1&&item.isCompleted).length} de 6 semanas concluídas`}</span><p>O primeiro treino permanece visível como referência durante esta reavaliação.</p></aside>}
    {message && <div className="assessment-message" role="status" aria-live="polite">{message}</div>}
    {refreshError && <div className="privacy-note">Foto enviada. Atualize os dados para conferir o progresso. <button type="button" disabled={busy} onClick={refreshProgress}>Atualizar dados</button></div>}
    {unsaved && editable && <small role="status">Você possui alterações ainda não salvas.</small>}
    <div className="assessment-layout"><nav className="stage-list">{stages.map(([key, title, description]) => { const status = cycle.stageStatuses[key] || 'PENDING'; return <button key={key} className={open === key ? 'active' : ''} disabled={busy} onClick={() => setOpen(key)}><span className={`stage-dot ${status.toLowerCase()}`}>✓</span><span className="stage-copy"><strong>{title}</strong><small>{description}</small></span><em className={`stage-card-status ${status.toLowerCase()}`}>{statusLabel[status]}</em></button> })}</nav>
      <article className="stage-panel" ref={stagePanelRef}><div className="stage-heading"><div><span>Etapa da avaliação</span><h3>{stages.find(([key]) => key === open)?.[1]}</h3></div><span className="stage-status">{statusLabel[cycle.stageStatuses[open] || 'PENDING']}</span></div>
        <fieldset className="assessment-fields" disabled={busy || !editable}>
        {open === 'ANAMNESIS' && (cycle.sequence ? <ReassessmentAnamnesis data={form.ANAMNESIS || {}} set={(k, v) => setField('ANAMNESIS', k, v)} consent={form.healthConsent} setConsent={setConsent} /> : <Anamnesis data={form.ANAMNESIS || {}} set={(k, v) => setField('ANAMNESIS', k, v)} consent={form.healthConsent} setConsent={setConsent} />)}
        {open === 'BODY' && <Body data={form.BODY || {}} set={(k, v) => setField('BODY', k, v)} />}
        {open === 'STRENGTH' && <Strength cycle={displayedCycle} disabled={busy || cycle.status === 'COMPLETED' || cycle.expired} data={form.STRENGTH || {}} set={(key, field, value) => setField('STRENGTH', key, field ? { ...(form.STRENGTH?.[key] || {}), [field]: value, ...(field === 'notPerformed' ? { loadKg: null, repetitions: null, notPerformedReason: null } : {}) } : value)} />}
        {open === 'ENDURANCE' && <Endurance data={form.ENDURANCE || {}} set={(k, v) => setField('ENDURANCE', k, v)} />}
        </fieldset>
        {open === 'POSTURAL' && <PosturalPhotos cycle={cycle} busy={busy} photo={photo} onPreview={setPhotoGuide} />}
        {open !== 'POSTURAL' && cycle.status !== 'COMPLETED' && !cycle.expired && <div className="stage-actions"><button disabled={busy} onClick={() => save(open, false)}>{busy ? 'Salvando…' : 'Salvar rascunho'}</button><button className="primary" disabled={busy} onClick={() => save(open, true)}>{busy ? 'Processando…' : 'Concluir etapa'}</button></div>}
      </article></div>
    {mode === 'reassessment' && <StrengthResults cycle={displayedCycle} previous={previousCycle(payload.cycles, cycle)} comparison />}
    {photoGuide && <div className="guide-lightbox" role="dialog" aria-modal="true" aria-label={`Demonstração: ${photoGuide.label}`} onClick={() => setPhotoGuide(null)}><div className="guide-lightbox-card" onClick={(event) => event.stopPropagation()}><button type="button" className="guide-lightbox-close" onClick={() => setPhotoGuide(null)} aria-label="Fechar demonstração">×</button><img src={photoGuide.image} alt={`Demonstração de ${photoGuide.label}`} /><div><h3>{photoGuide.label}</h3><p>{photoGuide.instructions}</p><strong>{photoGuide.purpose}</strong></div></div></div>}
  </section>
}

function PosturalPhotos({ cycle, busy, photo, onPreview }) {
  const canUpload = !busy && cycle.status !== 'COMPLETED' && !cycle.expired
  return <div><div className="privacy-note"><strong>Suas fotos são privadas.</strong><p>Use as demonstrações ao lado para repetir cada posição. Clique na imagem para ampliá-la. O envio permite somente a avaliação profissional.</p></div><div className="photo-grid">{photoGuides.map((guide) => {
    const existing = (cycle.photos || []).find((item) => item.view === guide.key)
    return <article className="photo-guide-card" key={guide.key}>
      <button type="button" className="photo-guide-preview" onClick={() => onPreview(guide)} aria-label={`Ampliar demonstração de ${guide.label}`}><img src={guide.image} alt={`Demonstração de ${guide.label}`} loading="lazy" /><span>Ampliar</span></button>
      <div className="photo-guide-content"><strong>{guide.label}</strong><p>{guide.instructions}</p><small>{guide.purpose}</small><SavedPhoto photo={existing} /><label className={`photo-upload ${!canUpload ? 'disabled' : ''}`}><span>{busy ? 'Enviando foto…' : existing ? 'Trocar foto salva' : 'Selecionar sua foto'}</span><input type="file" accept="image/*,.heic,.heif" disabled={!canUpload} onChange={(event) => { const file = event.target.files[0]; event.target.value = ''; photo(guide.key, file) }} /></label></div>
    </article>
  })}</div></div>
}

function Field({ label, children }) { return <label className="form-field"><span>{label}</span>{children}</label> }
const anamnesisQuestions=[
  ['motivationAndInstagram','O que te motivou a buscar a consultoria online? Como conheceu meu serviço? Deixe aqui seu Instagram para eu te seguir.'],
  ['personalTrainerExperience','Já treinou com personal trainer? E com consultoria online? Como foi sua experiência?'],
  ['routine','Conte sobre sua rotina: horários, ocupação, nível de atividade, trabalho ou faculdade, horário de treino e sono.'],
  ['trainingDifficulties','Quais são suas maiores dificuldades para seguir uma rotina de treinos?'],
  ['fatigueLevel','Qual seu nível de cansaço no dia a dia, de 0 a 10?','number',0,10],
  ['sleepHours','Quantas horas você dorme por dia?','number',0,24],
  ['sleepQuality','Como é a qualidade do seu sono?'],
  ['waterLiters','Quantos litros de água você bebe por dia?','number',0,20],
  ['nutrition','Tem cuidado da alimentação? Possui acompanhamento nutricional ou utiliza suplementos?'],
  ['smokingAndAlcohol','Você fuma ou consome bebida alcoólica? Com que frequência?'],
  ['healthAndMedication','Possui problema de saúde diagnosticado, tratamento médico ou usa medicação? Qual?'],
  ['currentSymptoms','Atualmente sente tonturas, dor de cabeça, desmaio, palpitação, dispneia, dor no peito ou enjoo?'],
  ['injuryHistory','Já sofreu alguma lesão muscular, óssea ou articular?'],
  ['surgeryHistory','Já fez alguma cirurgia? Qual?'],
  ['allergies','Possui alguma alergia?'],
  ['currentPain','Sente alguma dor atualmente? Onde e como?'],
  ['effortDiscomfort','Sente desconforto ao realizar esforço no dia a dia ou algum exercício de musculação?'],
  ['goals','Quais são seus principais objetivos?'],
  ['bodyPerception','Qual sua percepção corporal? Sente-se satisfeita ou insatisfeita? Por quê?'],
  ['currentExercises','Quais exercícios pratica atualmente, há quanto tempo, frequência, duração, séries, repetições e divisão semanal? Descreva o que faz hoje.'],
  ['cardio','Costuma fazer exercícios aeróbios? Quais? Se não, quais prefere fazer?'],
  ['weeklyFrequency','Quantas vezes por semana pretende treinar?','number',0,14],
  ['trainingLocation','Onde pretende treinar? Envie pelo WhatsApp um vídeo dos aparelhos disponíveis na academia.'],
  ['trainingMinutes','Quanto tempo, em minutos, tem disponível para treinar?','number',0,600],
  ['muscleEmphasis','Existe algum grupo muscular ao qual deseja dar mais ênfase?'],
  ['effortPreference','Prefere treinos com percepção de esforço maior ou menor?'],
  ['exercisePreferences','Quais exercícios mais gosta? Há algum que não gosta ou que cause incômodo?'],
  ['methodPreferences','Há alguma metodologia de treino que gosta ou não gosta? Possui outras preferências?'],
  ['relevantNotes','Alguma observação?']
]
function Anamnesis({ data, set, consent, setConsent }) { return <div className="assessment-form"><p className="form-intro">Responda com detalhes. Essas informações serão usadas exclusivamente para personalizar seu acompanhamento.</p>{anamnesisQuestions.map(([key,label,type,min,max],index)=><Field key={key} label={`${index+1}. ${label}`}>{type==='number'?<input type="number" min={min} max={max} step={key==='waterLiters'?'0.1':'1'} value={data[key]??''} onChange={e=>set(key,e.target.value)}/>:<textarea rows="4" value={data[key]||''} onChange={e=>set(key,e.target.value)}/>}</Field>)}<label className="consent"><input type="checkbox" checked={Boolean(consent)} onChange={(e) => setConsent(e.target.checked)} /><span>Concordo com o tratamento destes dados sensíveis exclusivamente para avaliação e prescrição do meu treinamento, conforme a Política de Privacidade.</span></label></div> }
function ReassessmentAnamnesis({data,set,consent,setConsent}){return <div className="assessment-form"><p className="form-intro">Conte o que mudou desde a última avaliação para ajustarmos a próxima etapa.</p><Field label="1. Desde a sua última avaliação, sua rotina mudou? Se sim, conte como."><textarea rows="4" value={data.routineChanges||''} onChange={e=>set('routineChanges',e.target.value)}/></Field><Field label="2. Você percebeu alguma mudança na disposição, qualidade do sono ou humor?"><textarea rows="4" value={data.wellbeingChanges||''} onChange={e=>set('wellbeingChanges',e.target.value)}/></Field><Field label="3. O formato dos treinos, a divisão e a seleção de exercícios agradam? Gostaria de algum ajuste?"><textarea rows="4" value={data.workoutFeedback||''} onChange={e=>set('workoutFeedback',e.target.value)}/></Field><Field label="4. Qual sua percepção corporal atual? Está satisfeita ou insatisfeita? Percebeu mudanças desde a última avaliação? Quais?"><textarea rows="4" value={data.currentBodyPerception||''} onChange={e=>set('currentBodyPerception',e.target.value)}/></Field><div className="form-grid"><Field label="5. Nota de dedicação aos treinos (0 a 10)"><input type="number" min="0" max="10" value={data.trainingDedicationScore??''} onChange={e=>set('trainingDedicationScore',e.target.value)}/></Field><Field label="Nota para alimentação e hidratação (0 a 10)"><input type="number" min="0" max="10" value={data.nutritionHydrationScore??''} onChange={e=>set('nutritionHydrationScore',e.target.value)}/></Field></div><label className="consent"><input type="checkbox" checked={Boolean(consent)} onChange={e=>setConsent(e.target.checked)}/><span>Concordo com o tratamento destes dados sensíveis exclusivamente para reavaliação e prescrição do meu treinamento, conforme a Política de Privacidade.</span></label></div>}
function Body({ data, set }) { const fields=[['weightKg','Peso (kg)'],['heightCm','Altura (cm)'],['waistCm','Cintura (cm)'],['hipCm','Quadril (cm)'],['rightArmRelaxedCm','Braço direito relaxado (cm)'],['rightArmContractedCm','Braço direito contraído (cm)'],['rightThighCm','Coxa direita (cm)']]; return <div className="assessment-form form-grid">{fields.map(([key,label]) => <Field key={key} label={label}><input type="number" step="0.1" value={data[key] ?? (key === 'rightArmRelaxedCm' ? data.rightArmCm : '') ?? ''} onChange={(e) => set(key,e.target.value)} /></Field>)}</div> }
export function Strength({ cycle, data, set, disabled = false }) {
  return <fieldset className="assessment-form strength-form" disabled={disabled}>
    <legend>Teste de Força</legend>
    <div className="privacy-note"><strong>Como realizar o teste de força</strong><p>Faça 3 séries de cada exercício. Nas duas primeiras, realize de 10 a 12 repetições, aquecendo e aumentando a carga aos poucos. Na última série, use uma carga desafiadora e faça o máximo de repetições possível. Filme a execução e anote a carga total e o número máximo de repetições.</p></div>
    <p>Preencha os quatro exercícios de força. Se algum não foi realizado, marque a opção e informe o motivo.</p>
    <div className="exercise-grid">{exercises.map(([key, label]) => {
      const item = data[key] || {}
      return <div className="exercise-card" key={key}>
        <strong>{label}</strong>
        <label className="exercise-not-performed"><input type="checkbox" checked={item.notPerformed === true} onChange={e => set(key, 'notPerformed', e.target.checked)} />Não realizei este exercício</label>
        {item.notPerformed ? <Field label="Motivo"><textarea maxLength="1500" value={item.notPerformedReason || ''} onChange={e => set(key, 'notPerformedReason', e.target.value)} /></Field> :
          <div className="form-grid"><Field label="Carga (kg)"><input type="number" min="0.01" max="1000" step="any" value={item.loadKg ?? ''} onChange={e => set(key, 'loadKg', e.target.value)} /></Field><Field label="Repetições"><input type="number" min="1" max="100" step="1" value={item.repetitions ?? ''} onChange={e => set(key, 'repetitions', e.target.value)} /></Field></div>}
        <ExerciseResult cycle={cycle} exercise={key} />
      </div>
    })}</div>
    <StrengthExplanation />
    <h4>Testes de resistência</h4>
    <div className="form-grid"><Field label="Flexões até a falha"><input type="number" min="0" max="10000" step="1" value={data.pushUps ?? ''} onChange={e => set('pushUps', null, e.target.value)} /></Field><Field label="Prancha até a falha (segundos)"><input type="number" min="0" max="86400" value={data.plankSeconds ?? ''} onChange={e => set('plankSeconds', null, e.target.value)} /></Field><Field label="Abdominal em 1 minuto"><input type="number" min="0" max="10000" step="1" value={data.abdominalReps ?? ''} onChange={e => set('abdominalReps', null, e.target.value)} /></Field></div>
  </fieldset>
}
function Endurance({ data, set }) { const modality=data.modality==='WALKING_6MIN'?'WALKING_6MIN':'TREADMILL_5MIN';const distance=Number(data.distanceMeters);const hasDistance=Number.isFinite(distance)&&distance>0;const vam=modality==='TREADMILL_5MIN'&&hasDistance?(distance/83.33).toFixed(2):null;const vo2=hasDistance?(modality==='WALKING_6MIN'?4.948+0.023*distance:Number(vam)*3.5).toFixed(2):'—';return <div className="assessment-form"><h4>Teste Cardiorrespiratório</h4><div className="form-grid"><Field label="Modalidade"><select value={modality} onChange={e=>set('modality',e.target.value)}><option value="TREADMILL_5MIN">Corrida na esteira - 5 minutos</option><option value="WALKING_6MIN">Caminhada - 6 minutos</option></select></Field><Field label="Distância percorrida (metros)"><input type="number" min="0" value={data.distanceMeters??''} onChange={e=>set('distanceMeters',e.target.value)}/></Field></div><div className="cardio-results"><div><span>Resultado da VAM</span>{modality==='TREADMILL_5MIN'?<strong>{vam||'—'} <small>km/h</small></strong>:<strong className="not-applicable">Não se aplica <small>à caminhada</small></strong>}</div><div><span>Resultado do VO₂ máximo</span><strong>{vo2} <small>mL/kg/min</small></strong></div></div><div className="privacy-note"><strong>{modality==='WALKING_6MIN'?'Caminhada de 6 minutos':'Corrida de 5 minutos'}</strong><p>{modality==='WALKING_6MIN'?'Indicado para quem não pode correr. Cálculo: 4,948 + (0,023 × distância em metros).':'O VO₂ máximo é calculado multiplicando o resultado da VAM por 3,5.'}</p></div></div> }

