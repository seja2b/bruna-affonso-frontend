import { useEffect, useState } from 'react'
import api from '../services/api'

// The server reuses the same photo id when a student replaces an angle.
// Include its revision and never display a result from an older request.
export function usePrivateAssessmentPhoto(photo) {
  const key = photo ? JSON.stringify([photo.id, photo.url, photo.updatedAt, photo.originalName, photo.size]) : ''
  const [result, setResult] = useState({ key: '', src: '', error: false })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!photo?.url) return
    const controller = new AbortController()
    let active = true
    let objectUrl
    setResult({ key, src: '', error: false })
    api.get(photo.url, { responseType: 'blob', signal: controller.signal, timeout: 15000 })
      .then(({ data }) => {
        if (!active) return
        if (!(data instanceof Blob) || !data.size || !data.type.startsWith('image/')) throw new Error('Foto inválida')
        objectUrl = URL.createObjectURL(data)
        setResult({ key, src: objectUrl, error: false })
      })
      .catch(() => { if (active) setResult({ key, src: '', error: true }) })
    return () => {
      active = false
      controller.abort()
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [key, attempt])

  return {
    src: result.key === key ? result.src : '',
    error: result.key === key && result.error,
    retry: () => { setResult({ key, src: '', error: false }); setAttempt(value => value + 1) }
  }
}
