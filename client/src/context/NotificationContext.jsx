import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import api from '../api/axios.js'
import { useAuth } from './AuthContext.jsx'
import usePolling from '../hooks/usePolling.js'
import { getErrorMessage } from '../utils/formatters.js'
import { toastError, toastSuccess } from '../utils/sweetAlert.js'

const NotificationContext = createContext(null)

export const NotificationProvider = ({ children }) => {
  const { token, user } = useAuth()
  const [notifications, setNotifications] = useState([])
  const [unreadCount, setUnreadCount] = useState(0)
  const lastUnreadCount = useRef(null)

  const fetchNotifications = useCallback(async ({ signal, isInitial, isManual } = {}) => {
    if (!localStorage.getItem('sahulat_token')) {
      setNotifications([])
      setUnreadCount(0)
      lastUnreadCount.current = null
      return
    }
    try {
      const { data } = await api.get('/api/notifications?limit=25', { signal })
      const nextNotifications = data.notifications || []
      const nextUnreadCount = data.unreadCount || 0
      if (lastUnreadCount.current !== null && nextUnreadCount > lastUnreadCount.current) {
        const newestUnread = nextNotifications.find((notification) => !notification.isRead)
        if (newestUnread) toastSuccess(newestUnread.title, newestUnread.message)
      }
      lastUnreadCount.current = nextUnreadCount
      setNotifications(nextNotifications)
      setUnreadCount(nextUnreadCount)
    } catch (error) {
      if ((isInitial || isManual) && !signal?.aborted) {
        toastError('Could not load notifications', getErrorMessage(error))
      }
      throw error
    }
  }, [])

  const refresh = usePolling(fetchNotifications, 5000, Boolean(token && user))

  useEffect(() => {
    if (!token || !user) {
      setNotifications([])
      setUnreadCount(0)
      lastUnreadCount.current = null
    }
  }, [token, user])

  const markAsRead = async (notificationId) => {
    try {
      const { data } = await api.patch(`/api/notifications/${notificationId}/read`)
      setNotifications((previous) =>
        previous.map((notification) =>
          notification._id === notificationId ? { ...notification, isRead: true } : notification
        )
      )
      setUnreadCount(data.unreadCount ?? 0)
      lastUnreadCount.current = data.unreadCount ?? 0
    } catch (error) {
      toastError('Could not mark notification as read', getErrorMessage(error))
    }
  }

  const markAllAsRead = async () => {
    try {
      await api.patch('/api/notifications/read-all')
      setNotifications((previous) => previous.map((notification) => ({ ...notification, isRead: true })))
      setUnreadCount(0)
      lastUnreadCount.current = 0
    } catch (error) {
      toastError('Could not mark notifications as read', getErrorMessage(error))
    }
  }

  return (
    <NotificationContext.Provider value={{ notifications, unreadCount, refresh, markAsRead, markAllAsRead }}>
      {children}
    </NotificationContext.Provider>
  )
}

export const useNotifications = () => {
  const context = useContext(NotificationContext)
  if (!context) throw new Error('useNotifications must be used within NotificationProvider')
  return context
}
