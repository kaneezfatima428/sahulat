import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import api from '../api/axios.js';

const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
  const [token, setToken] = useState(() => localStorage.getItem('sahulat_token'));
  const [user, setUser] = useState(() => {
    try {
      const cached = localStorage.getItem('sahulat_user');
      return cached ? JSON.parse(cached) : null;
    } catch {
      return null;
    }
  });
  const [wallet, setWallet] = useState({ balance: 0, currency: 'PKR' });
  const [providerProfile, setProviderProfile] = useState(null);
  const [loading, setLoading] = useState(Boolean(localStorage.getItem('sahulat_token')));

  const clearSession = useCallback(() => {
    localStorage.removeItem('sahulat_token');
    localStorage.removeItem('sahulat_user');
    setToken(null);
    setUser(null);
    setWallet({ balance: 0, currency: 'PKR' });
    setProviderProfile(null);
  }, []);

  const refreshMe = useCallback(async () => {
    const activeToken = localStorage.getItem('sahulat_token');
    if (!activeToken) {
      setLoading(false);
      return null;
    }
    try {
      const { data } = await api.get('/api/auth/me');
      setUser(data.user);
      localStorage.setItem('sahulat_user', JSON.stringify(data.user));
      if (data.wallet) setWallet(data.wallet);
      setProviderProfile(data.providerProfile || null);
      return data;
    } catch {
      clearSession();
      return null;
    } finally {
      setLoading(false);
    }
  }, [clearSession]);

  useEffect(() => {
    refreshMe();
  }, [refreshMe]);

  useEffect(() => {
    const onUnauthorized = () => clearSession();
    window.addEventListener('sahulat:unauthorized', onUnauthorized);
    return () => window.removeEventListener('sahulat:unauthorized', onUnauthorized);
  }, [clearSession]);

  const login = async (credentials) => {
    const { data } = await api.post('/api/auth/login', credentials);
    localStorage.setItem('sahulat_token', data.token);
    localStorage.setItem('sahulat_user', JSON.stringify(data.user));
    setToken(data.token);
    setUser(data.user);
    if (data.wallet) setWallet(data.wallet);
    setProviderProfile(data.providerProfile || null);
    return data;
  };

  const register = async (payload) => {
    const { data } = await api.post('/api/auth/register', payload);
    localStorage.setItem('sahulat_token', data.token);
    localStorage.setItem('sahulat_user', JSON.stringify(data.user));
    setToken(data.token);
    setUser(data.user);
    if (data.wallet) setWallet(data.wallet);
    setProviderProfile(null);
    return data;
  };

  const logout = async () => {
    try {
      await api.post('/api/auth/logout');
    } catch {
      // Ignore network errors on logout
    }
    clearSession();
  };

  const getDashboardPath = (role = user?.role) => {
    if (role === 'Customer') return '/customer/dashboard';
    if (role === 'Provider') return '/provider/dashboard';
    if (role === 'Admin') return '/admin/dashboard';
    return '/';
  };

  return (
    <AuthContext.Provider
      value={{
        token,
        user,
        wallet,
        setWallet,
        providerProfile,
        setProviderProfile,
        loading,
        isAuthenticated: Boolean(token && user),
        login,
        register,
        logout,
        refreshMe,
        getDashboardPath
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
};
