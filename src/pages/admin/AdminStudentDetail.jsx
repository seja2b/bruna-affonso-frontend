import React, { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import api from '../../services/api'
import { generateAssessmentPdf } from '../../utils/assessmentPdf'
import { clickPdfDownload } from '../../utils/pdfDownload'
import { Data, stageNames } from './AdminAssessments'
import './AdminStudentDetail.css'
import StrengthResults from '../../components/StrengthResults'
import { previousCycle, resistanceResults, strengthInputs } from '../../utils/strengthResults'
import { assessmentPhotoViews } from '../../utils/assessmentPhotos'

export default function AdminStudentDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const [student, setStudent] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [assessmentData, setAssessmentData] = useState({ cycles: [] })
  const [loadedId, setLoadedId] = useState(null)
  const [retry, setRetry] = useState(0)
  const [assessmentError, setAssessmentError] = useState(false)
  const [trackingError, setTrackingError] = useState(false)
  const [trackingWeeks, setTrackingWeeks] = useState([])
  const [resetting, setResetting] = useState(false)
  const [pdfStatus, setPdfStatus] = useState(null)
  const pdfJob = useRef(null)
  const pdfUrl = useRef(null)

  // Keep the generated PDF available for a direct tap on mobile, without
  // leaving private Blob URLs alive when the user opens another profile.
  useEffect(() => {
    setPdfStatus(null)
    return () => {
      pdfJob.current = null
      if (pdfUrl.current) URL.revokeObjectURL(pdfUrl.current)
      pdfUrl.current = null
    }
  }, [id, retry])

  useEffect(() => {
    const controller = new AbortController()
    let active = true
    async function loadStudent() {
      try {
        setLoading(true)
        setError('')
        setAssessmentError(false)
        setTrackingError(false)
        setAssessmentData({ cycles: [] })
        setTrackingWeeks([])
        setLoadedId(null)
        const response = await api.get(`/admin/students/${id}`, { signal: controller.signal, timeout: 15000 })
        if (!active) return
        setStudent(response.data)
        if (response.data.studentId) {
          const [assessments, tracking] = await Promise.allSettled([
            api.get(`/admin/students/${response.data.studentId}/assessments`, { signal: controller.signal, timeout: 15000 }),
            api.get(`/tracking/admin/student/${response.data.studentId}/weeks`, { signal: controller.signal, timeout: 15000 })
          ])
          if (!active) return
          if (assessments.status === 'fulfilled' && Array.isArray(assessments.value.data?.cycles)) setAssessmentData(assessments.value.data)
          else setAssessmentError(true)
          if (tracking.status === 'fulfilled' && Array.isArray(tracking.value.data)) setTrackingWeeks(tracking.value.data)
          else setTrackingError(true)
        }
      } catch (err) {
        if (active) setError(err.response?.data?.error || 'Não foi possível carregar este aluno.')
      } finally {
        if (active) { setLoadedId(id); setLoading(false) }
      }
    }
    loadStudent()
    return () => { active = false; controller.abort() }
  }, [id, retry])

  const recentWeeks = useMemo(() => student?.weeks?.filter((week) => week.isReleased).slice(-6).reverse() || [], [student])

  if (loading || loadedId !== id) return <div className="admin-detail-state">Carregando perfil do aluno...</div>
  if (error || !student) return <div className="admin-detail-state error">{error || 'Aluno não encontrado.'} <button type="button" onClick={() => setRetry(value => value + 1)}>Tentar novamente</button></div>

  const progress = student.metrics.totalWeeks
    ? Math.round((student.metrics.completedWeeks / student.metrics.totalWeeks) * 100)
    : 0

  async function exportAssessment(cycle) {
    if (pdfJob.current) return
    const job = {}
    pdfJob.current = job
    if (pdfUrl.current) URL.revokeObjectURL(pdfUrl.current)
    pdfUrl.current = null
    setPdfStatus({ cycleId: cycle.id, busy: true, message: 'Preparando PDF...' })
    try {
      const report = await generateAssessmentPdf({
        cycle, previous: previousCycle(assessmentData.cycles, cycle), student,
        professional: true, weeks: trackingWeeks, trackingAvailable: !trackingError,
        onProgress: ({ processedPhotos, totalPhotos }) => {
          if (pdfJob.current === job) setPdfStatus({ cycleId: cycle.id, busy: true, message: `Preparando fotos (${processedPhotos}/${totalPhotos})...` })
        }
      })
      if (pdfJob.current !== job) return
      const url = URL.createObjectURL(report.blob)
      pdfUrl.current = url
      setPdfStatus({
        cycleId: cycle.id, busy: false, url, filename: report.filename,
        message: [
          'PDF pronto.',
          report.unavailablePhotos.length ? `${report.unavailablePhotos.length} foto(s) indisponível(is); o relatório indica quais.` : '',
          trackingError ? 'A evolução de cargas não pôde ser consultada.' : '',
          'Se o download não começou, toque em Baixar PDF.'
        ].filter(Boolean).join(' ')
      })
      // Some mobile browsers block async downloads. The visible link below
      // provides a second, explicit user gesture and retains the same PDF.
      try { clickPdfDownload(url, report.filename) } catch { /* manual download remains available */ }
    } catch {
      if (pdfJob.current === job) setPdfStatus({ cycleId: cycle.id, busy: false, error: true, message: 'Não foi possível gerar o PDF. Tente novamente.' })
    } finally {
      if (pdfJob.current === job) pdfJob.current = null
    }
  }

  async function resetStudentData() {
    const confirmed = window.confirm(`Reiniciar todos os dados de ${student.name}? O cadastro e a senha serão preservados.`)
    if (!confirmed) return

    try {
      setResetting(true)
      await api.post(`/admin/students/${student.id}/reset-data`, { confirmEmail: student.email })
      window.location.reload()
    } catch (err) {
      setError(err.response?.data?.error || 'Não foi possível reiniciar os dados desta aluna.')
      setResetting(false)
    }
  }

  return (
    <section className="admin-student-detail">
      <button className="detail-back" onClick={() => navigate('/admin/alunos')}>← Voltar para alunos</button>

      <div className="detail-hero">
        <div className="detail-avatar">
          {student.profilePhoto ? <img src={student.profilePhoto} alt={student.name} /> : student.name?.charAt(0)?.toUpperCase()}
        </div>
        <div className="detail-hero-copy">
          <span className={`status-pill ${student.status.toLowerCase()}`}>{student.status}</span>
          <h1>{student.name}</h1>
          <p>{student.email}</p>
          <small>{student.phone || 'Telefone não informado'} · cadastro em {new Date(student.createdAt).toLocaleDateString('pt-BR')}</small>
        </div>
        <button className="detail-reset-button" onClick={resetStudentData} disabled={resetting}>
          {resetting ? 'Reiniciando...' : 'Reiniciar dados de teste'}
        </button>
      </div>

      <div className="detail-metrics-grid">
        <Metric label="Progresso" value={`${progress}%`} />
        <Metric label="Semanas concluídas" value={`${student.metrics.completedWeeks}/${student.metrics.totalWeeks}`} />
        <Metric label="Pontos" value={student.metrics.totalPoints} />
        <Metric label="Treinos concluídos" value={`${student.metrics.completedWorkouts}/${student.metrics.assignedWorkouts}`} />
        <Metric label="Perguntas pendentes" value={student.metrics.pendingQuestions} />
        <Metric label="Perguntas totais" value={student.metrics.totalQuestions} />
      </div>

      <section className="detail-card detail-assessments-overview">
        <div className="detail-card-heading"><h2>Avaliação e reavaliações</h2><span>{assessmentData.cycles.length} ciclos</span></div>
        {trackingError && <div role="alert" className="detail-pdf-status error">Não foi possível carregar a evolução de cargas. <button type="button" disabled={pdfStatus?.busy} onClick={() => setRetry(value => value + 1)}>Tentar novamente</button></div>}
        {assessmentError ? <div role="alert">Não foi possível carregar as avaliações. <button type="button" onClick={() => setRetry(value => value + 1)}>Tentar novamente</button></div> : assessmentData.cycles.length === 0 ? <p className="detail-empty">Nenhuma avaliação iniciada.</p> : assessmentData.cycles.map((cycle) => (
          <article className="detail-assessment-cycle" key={cycle.id}>
            <div><strong>{cycle.sequence ? `Reavaliação ${cycle.sequence}` : 'Avaliação inicial'}</strong><small>{cycle.progress}% concluído · {cycle.status === 'COMPLETED' ? 'Finalizada' : `${cycle.daysRemaining} dias restantes`}</small></div>
            <div className="detail-assessment-stages">{Object.entries(cycle.stageStatuses || {}).map(([stage, status]) => <span key={stage}>{stageNames[stage] || stage}: {status === 'COMPLETED' ? 'Concluída' : status === 'IN_PROGRESS' ? 'Em andamento' : 'Pendente'}</span>)}</div>
            <button type="button" disabled={Boolean(pdfStatus?.busy)} onClick={() => exportAssessment(cycle)}>{pdfStatus?.busy && pdfStatus.cycleId === cycle.id ? 'Gerando PDF...' : 'Gerar PDF profissional'}</button>
            {pdfStatus?.cycleId === cycle.id && <div className={`detail-pdf-status${pdfStatus.error ? ' error' : ''}`} role={pdfStatus.error ? 'alert' : 'status'} aria-live="polite">
              <span>{pdfStatus.message}</span>
              {pdfStatus.url && <a href={pdfStatus.url} download={pdfStatus.filename}>Baixar PDF</a>}
            </div>}
            <details className="detail-assessment-data">
              <summary>Ver todos os dados deste ciclo</summary>
              <Data title="Anamnese" data={cycle.anamnesis} />
              <Data title="Medidas corporais" data={cycle.bodyAssessment} />
              <StrengthResults cycle={cycle} previous={previousCycle(assessmentData.cycles, cycle)} comparison={Boolean(cycle.sequence)} />
              <Data title="Cargas e repetições" data={strengthInputs(cycle)} />
              <Data title="Resistência de força" data={resistanceResults(cycle)} />
              <Data title="Teste cardiorrespiratório" data={cycle.enduranceTest && { modality: cycle.enduranceTest.modality, distanceMeters: cycle.enduranceTest.distanceMeters, vamKmh: cycle.enduranceTest.vamKmh, vo2Max: cycle.enduranceTest.vo2Max }} />
              <div><strong>Fotos posturais privadas</strong><p>{cycle.photos?.length || 0} de {assessmentPhotoViews.length} fotos recebidas. As imagens completas ficam disponíveis na área administrativa de Avaliações.</p></div>
            </details>
          </article>
        ))}
      </section>

      <div className="detail-grid-two">
        <section className="detail-card">
          <div className="detail-card-heading"><h2>Semanas recentes</h2><span>{student.metrics.releasedWeeks} liberadas</span></div>
          {recentWeeks.length === 0 ? (
            <p className="detail-empty">Nenhuma semana liberada ainda.</p>
          ) : (
            <div className="detail-week-list">
              {recentWeeks.map((week) => (
                <div key={week.id} className="detail-week-row">
                  <div><strong>Semana {week.weekNumber}</strong><small>{week.exercises.length} exercícios</small></div>
                  <span className={`week-state ${week.isCompleted ? 'done' : 'open'}`}>{week.isCompleted ? 'Concluída' : 'Em andamento'}</span>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="detail-card">
          <div className="detail-card-heading"><h2>Perguntas</h2><span>{student.questions.length} registradas</span></div>
          {student.questions.length === 0 ? (
            <p className="detail-empty">Nenhuma pergunta registrada.</p>
          ) : (
            <div className="detail-question-list">
              {student.questions.slice(0, 6).map((question) => (
                <div key={question.id} className="detail-question-row">
                  <div><strong>{question.title || 'Pergunta'}</strong><p>{question.text}</p></div>
                  <span className={`question-state ${question.status.toLowerCase()}`}>{question.status === 'ANSWERED' ? 'Respondida' : 'Pendente'}</span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <section className="detail-card">
        <div className="detail-card-heading"><h2>Treinos atribuídos</h2><span>{student.metrics.assignedWorkouts} no total</span></div>
        {student.workouts.length === 0 ? (
          <p className="detail-empty">Nenhum treino atribuído.</p>
        ) : (
          <div className="detail-workout-list">
            {student.workouts.map((item) => (
              <div key={item.id} className="detail-workout-row">
                <div><strong>{item.workout.title}</strong><small>{item.workout.module || (item.workout.week ? `Semana ${item.workout.week}` : 'Treino')}</small></div>
                <span>{item.completed ? 'Concluído' : `${item.progress || 0}%`}</span>
              </div>
            ))}
          </div>
        )}
      </section>
    </section>
  )
}

function Metric({ label, value }) {
  return <div className="detail-metric"><span>{label}</span><strong>{value}</strong></div>
}

