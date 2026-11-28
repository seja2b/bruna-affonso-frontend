import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

const assessments = fs.readFileSync(new URL('../src/pages/student/StudentAssessments.jsx', import.meta.url), 'utf8')
const styles = fs.readFileSync(new URL('../src/pages/student/StudentAssessments.css', import.meta.url), 'utf8')
const shell = fs.readFileSync(new URL('../src/components/student/StudentShell.css', import.meta.url), 'utf8')

test('expanded assessment video is not artificially cropped on mobile', () => {
  assert.match(styles, /assessment-video-lightbox-card \.assessment-video-expanded iframe\{inset:0;width:100%;height:100%;transform:none\}/)
  assert.doesNotMatch(styles.slice(styles.lastIndexOf('Correções mobile')), /width:316%|translateX\(-62%\)/)
})

test('assessment completion always gives visible progress and feedback', () => {
  assert.match(assessments, /Etapa concluída com sucesso/)
  assert.match(assessments, /Processando…/)
  assert.match(assessments, /aria-live="polite"/)
  assert.match(assessments, /scrollIntoView/)
  assert.match(styles, /\.assessment-message\{position:fixed/)
})

test('postural photo cards and bottom spacing are mobile-safe', () => {
  assert.match(styles, /\.photo-guide-card\{grid-template-columns:1fr/)
  assert.match(styles, /\.photo-guide-preview\{width:100%;height:auto;min-height:280px;aspect-ratio:3\/4\}/)
  assert.match(shell, /\.student-page\{padding-bottom:126px\}/)
})

test('student photos accept phone formats and remain visibly saved', () => {
  assert.match(assessments, /accept="image\/\*,\.heic,\.heif"/)
  assert.match(assessments, /prepareAssessmentPhoto/)
  assert.match(assessments, /responseType: 'blob'/)
  assert.match(assessments, /Foto anexada e salva com segurança/)
  assert.match(styles, /\.saved-photo/)
})
