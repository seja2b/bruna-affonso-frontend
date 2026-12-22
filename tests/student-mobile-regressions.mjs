import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

const assessments = fs.readFileSync(new URL('../src/pages/student/StudentAssessments.jsx', import.meta.url), 'utf8')
const privatePhoto = fs.readFileSync(new URL('../src/utils/usePrivateAssessmentPhoto.js', import.meta.url), 'utf8')
const styles = fs.readFileSync(new URL('../src/pages/student/StudentAssessments.css', import.meta.url), 'utf8')
const shell = fs.readFileSync(new URL('../src/components/student/StudentShell.css', import.meta.url), 'utf8')
const weeks = fs.readFileSync(new URL('../src/components/StudentWeeks.jsx', import.meta.url), 'utf8')
const videoStyles = fs.readFileSync(new URL('../src/components/StudentVideos.css', import.meta.url), 'utf8')
const profile = fs.readFileSync(new URL('../src/pages/student/StudentProfile.jsx', import.meta.url), 'utf8')
const loginStyles = fs.readFileSync(new URL('../src/pages/Login.css', import.meta.url), 'utf8')

test('mobile login card stays inside the viewport', () => {
  assert.match(loginStyles, /\.login-container \{[\s\S]*?max-width: 100%;[\s\S]*?box-sizing: border-box;/)
  assert.match(loginStyles, /@media \(max-width: 520px\)[\s\S]*?\.login-container \{ width: 100%; max-width: 100%;/)
})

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
  assert.match(privatePhoto, /responseType: 'blob'/)
  assert.match(assessments, /Foto anexada e salva com segurança/)
  assert.match(styles, /\.saved-photo/)
})

test('week completion is not blocked by a field absent from the form', () => {
  const completionRule = weeks.match(/const canComplete =[\s\S]*?\n\s*\)/)?.[0] || ''
  assert.doesNotMatch(completionRule, /trainingType/)
  assert.match(completionRule, /exerciseName/)
  assert.match(completionRule, /weight/)
  assert.match(completionRule, /reps/)
})

test('profile photos support phone formats and mobile videos use a vertical player', () => {
  assert.match(profile, /accept="image\/\*,\.heic,\.heif"/)
  assert.match(profile, /prepareImageFile/)
  assert.match(videoStyles, /\.student-video-player\{width:100%;aspect-ratio:9\/16/)
})

