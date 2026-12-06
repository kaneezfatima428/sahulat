import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import api from '../api/axios.js';
import { useAuth } from './AuthContext.jsx';
import { getErrorMessage } from '../utils/formatters.js';
import { toastError, toastSuccess } from '../utils/sweetAlert.js';

const SocketContext = createContext(null);

export const SocketProvider = ({ children }) => {
  const { token, user, refreshMe } = useAuth();
  const [socket, setSocket] = useState(null);
  const [connected, setConnected] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const socketRef = useRef(null);

  const fetchNotifications = useCallback(async () => {
    if (!localStorage.getItem('sahulat_token')) {
      setNotifications([]);
      setUnreadCount(0);
      return;
    }
    try {
      const { data } = await api.get('/api/notifications?limit=25');
      setNotifications(data.notifications || []);
      setUnreadCount(data.unreadCount || 0);
    } catch (error) {
      toastError('Could not load notifications', getErrorMessage(error));
    }
  }, []);

  useEffect(() => {
    if (!token || !user) {
      if (socketRef.current) {
        socketRef.current.disconnect();
        socketRef.current = null;
      }
      setSocket(null);
      setConnected(false);
      setNotifications([]);
      setUnreadCount(0);
      return;
    }

    fetchNotifications();

    const socketUrl = import.meta.env.VITE_SOCKET_URL || window.location.origin;
    const s = io(socketUrl, {
      auth: { token },
      transports: ['websocket', 'polling']
    });

    socketRef.current = s;
    setSocket(s);

    s.on('connect', () => setConnected(true));
    s.on('disconnect', () => setConnected(false));

    s.on('notification:new', (payload) => {
      setNotifications((prev) => {
        const exists = prev.some((n) => n._id === payload.notificationId);
        if (exists) return prev;
        return [
          {
            _id: payload.notificationId,
            type: payload.type,
            title: payload.title,
            message: payload.message,
            data: payload.data,
            isRead: false,
            createdAt: payload.createdAt
          },
          ...prev
        ].slice(0, 40);
      });
      setUnreadCount((c) => c + 1);
      toastSuccess(payload.title, payload.message);
    });

    s.on('provider:verification_updated', () => {
      refreshMe();
    });

    s.on('wallet:payment_received', () => {
      refreshMe();
    });

    return () => {
      s.disconnect();
      socketRef.current = null;
      setConnected(false);
    };
  }, [token, user?._id, fetchNotifications, refreshMe]);

  const markAsRead = async (notificationId) => {
    try {
      const { data } = await api.patch(`/api/notifications/${notificationId}/read`);
      setNotifications((prev) =>
        prev.map((n) => (n._id === notificationId ? { ...n, isRead: true } : n))
      );
      setUnreadCount(data.unreadCount ?? 0);
    } catch (error) {
      toastError('Could not mark notification as read', getErrorMessage(error));
    }
  };

  const markAllAsRead = async () => {
    try {
      await api.patch('/api/notifications/read-all');
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
      setUnreadCount(0);
    } catch (error) {
      toastError('Could not mark notifications as read', getErrorMessage(error));
    }
  };

  return (
    <SocketContext.Provider
      value={{
        socket,
        connected,
        notifications,
        unreadCount,
        fetchNotifications,
        markAsRead,
        markAllAsRead
      }}
    >
      {children}
    </SocketContext.Provider>
  );
};

export const useSocket = () => {
  const ctx = useContext(SocketContext);
  if (!ctx) throw new Error('useSocket must be used within SocketProvider');
  return ctx;
};
