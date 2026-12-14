import React, { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import api from '../../services/api'
import './NotificationBell.css'
import './NotificationArrival.css'

const dateFormatter = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Sao_Paulo',
  day: '2-digit',
  month: '2-digit',
  hour: '2-digit',
  minute: '2-digit'
})

function BellIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" />
      <path d="M10 21h4" />
    </svg>
  )
}

const notificationDestinations = {
  TEACHER_FEEDBACK: '/aluno/acompanhamento',
  QUESTION_ANSWERED: '/aluno/perguntas',
  WEEK_RELEASED: '/aluno/treinos',
  WEEK_RELEASED_MANUAL: '/aluno/treinos',
  WEEK_COMPLETED: '/aluno/acompanhamento',
  VIDEO_CLASS_PUBLISHED: '/aluno/videos'
}

export default function NotificationBell() {
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [items, setItems] = useState([])
  const [unreadCount, setUnreadCount] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [arrival, setArrival] = useState(null)
  const knownIds = useRef(new Set())
  const initialized = useRef(false)

  useEffect(() => {
    loadNotifications()
    const interval = window.setInterval(() => loadNotifications(true), 30000)
    const refreshWhenVisible = () => { if (document.visibilityState === 'visible') loadNotifications(true) }
    document.addEventListener('visibilitychange', refreshWhenVisible)
    window.addEventListener('focus', refreshWhenVisible)
    return () => {
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', refreshWhenVisible)
      window.removeEventListener('focus', refreshWhenVisible)
    }
  }, [])

  useEffect(() => {
    if (!arrival) return undefined
    const timeout = window.setTimeout(() => setArrival(null), 9000)
    return () => window.clearTimeout(timeout)
  }, [arrival])

  async function loadNotifications(silent = false) {
    try {
      if (!silent) setLoading(true)
      setError('')
      const response = await api.get('/notifications')
      const notifications = response.data?.notifications || []
      const newestUnread = notifications.find((notification) => !notification.isRead && !knownIds.current.has(notification.id))
      if (newestUnread && (!initialized.current || knownIds.current.size > 0)) setArrival(newestUnread)
      knownIds.current = new Set(notifications.map((notification) => notification.id))
      initialized.current = true
      setItems(notifications)
      setUnreadCount(response.data?.unreadCount || 0)
    } catch (err) {
      setError('Não foi possível carregar as notificações.')
    } finally {
      setLoading(false)
    }
  }

  async function markRead(notification) {
    if (notification.isRead) return
    try {
      await api.put(`/notifications/${notification.id}/read`)
      setItems((current) => current.map((item) => item.id === notification.id ? { ...item, isRead: true } : item))
      setUnreadCount((count) => Math.max(0, count - 1))
    } catch (err) {
      setError('Não foi possível atualizar a notificação.')
    }
  }

  async function openNotification(notification) {
    await markRead(notification)
    setOpen(false)
    setArrival(null)
    navigate(notificationDestinations[notification.type] || '/aluno')
  }

  async function markAllRead() {
    if (unreadCount === 0) return
    try {
      await api.put('/notifications/read-all')
      setItems((current) => current.map((item) => ({ ...item, isRead: true })))
      setUnreadCount(0)
    } catch (err) {
      setError('Não foi possível marcar todas como lidas.')
    }
  }

  return (
    <div className="notification-center">
      <button className="notification-trigger" onClick={() => setOpen((value) => !value)} aria-label="Notificações" aria-expanded={open}>
        <BellIcon />
        {unreadCount > 0 && <span className="notification-count">{unreadCount > 99 ? '99+' : unreadCount}</span>}
      </button>

      {arrival && !open && <div className="notification-arrival" role="status" aria-live="polite"><strong>{arrival.title}</strong><span>{arrival.message}</span><button type="button" onClick={() => openNotification(arrival)}>Abrir conteúdo</button></div>}

      {open && (
        <div className="notification-panel">
          <div className="notification-panel-header">
            <div><span>Central</span><strong>Notificações</strong></div>
            <button onClick={markAllRead} disabled={unreadCount === 0}>Marcar todas como lidas</button>
          </div>

          {loading ? (
            <div className="notification-state">Carregando notificações...</div>
          ) : error ? (
            <div className="notification-state error"><p>{error}</p><button onClick={loadNotifications}>Tentar novamente</button></div>
          ) : items.length === 0 ? (
            <div className="notification-state">Você ainda não possui notificações.</div>
          ) : (
            <div className="notification-list">
              {items.slice(0, 12).map((notification) => (
                <button key={notification.id} className={`notification-item ${notification.isRead ? 'read' : 'unread'}`} onClick={() => openNotification(notification)}>
                  <span className="notification-dot" />
                  <span className="notification-copy">
                    <strong>{notification.title}</strong>
                    <span>{notification.message}</span>
                    <small>{dateFormatter.format(new Date(notification.createdAt))}</small>
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
