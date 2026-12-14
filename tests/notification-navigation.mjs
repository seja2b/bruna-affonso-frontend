import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const source = readFileSync(new URL('../src/components/student/NotificationBell.jsx', import.meta.url), 'utf8')

const routes = {
  TEACHER_FEEDBACK: '/aluno/acompanhamento',
  QUESTION_ANSWERED: '/aluno/perguntas',
  WEEK_RELEASED: '/aluno/treinos',
  WEEK_RELEASED_MANUAL: '/aluno/treinos',
  WEEK_COMPLETED: '/aluno/acompanhamento',
  VIDEO_CLASS_PUBLISHED: '/aluno/videos'
}

for (const [type, path] of Object.entries(routes)) {
  assert.match(source, new RegExp(`${type}: ['\"]${path.replaceAll('/', '\\/')}['\"]`), `${type} deve abrir ${path}`)
}

assert.match(source, /onClick=\{\(\) => openNotification\(notification\)\}/, 'cada notificação deve executar a navegação')
assert.match(source, /await markRead\(notification\)[\s\S]*navigate\(/, 'o clique deve marcar como lida e navegar')

console.log('PASS: todas as notificações levam ao conteúdo correto')
