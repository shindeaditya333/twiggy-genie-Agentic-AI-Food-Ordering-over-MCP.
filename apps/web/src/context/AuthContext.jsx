import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { apiFetch, getStreamUrl, streamGenieChat } from '../lib/api';

const AuthContext = createContext(undefined);

const TOKEN_STORAGE_KEY = 'twiggy_genie_token';
const CONV_STORAGE_KEY_PREFIX = 'twiggy_genie_conv_';

export function AuthProvider({ children }) {
  const [token, setToken] = useState(() => {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    return sessionStorage.getItem(TOKEN_STORAGE_KEY);
  });
  const [user, setUser] = useState(null);
  const [cart, setCart] = useState(null);
  const [loading, setLoading] = useState(Boolean(sessionStorage.getItem(TOKEN_STORAGE_KEY)));

  // Persistent Genie chat state across tab switches & reloads
  const [chatMessages, setChatMessages] = useState([]);
  const [conversationId, setConversationId] = useState(undefined);
  const [chatSending, setChatSending] = useState(false);
  const [chatStatusLabel, setChatStatusLabel] = useState(null);
  const [chatError, setChatError] = useState(null);
  const loadedUserConvRef = useRef(null);
  const skipTokenEffectRef = useRef(null);
  const pageCacheRef = useRef(new Map());
  const seenOrderEventsRef = useRef(new Set());

  const getCachedPageData = useCallback((key) => pageCacheRef.current.get(key), []);
  const setCachedPageData = useCallback((key, value) => {
    pageCacheRef.current.set(key, value);
  }, []);
  const invalidatePageCache = useCallback((prefix) => {
    if (!prefix) {
      pageCacheRef.current.clear();
      return;
    }
    for (const k of pageCacheRef.current.keys()) {
      if (k.startsWith(prefix)) pageCacheRef.current.delete(k);
    }
  }, []);

  const restoreLatestConversation = useCallback(async (activeToken, userId, isEvalUser = false) => {
    if (!activeToken || !userId || loadedUserConvRef.current === userId) return;
    loadedUserConvRef.current = userId;
    try {
      const savedConvId = sessionStorage.getItem(`${CONV_STORAGE_KEY_PREFIX}${userId}`);
      if (savedConvId === '__NEW__') {
        setConversationId(undefined);
        setChatMessages([]);
        return;
      }

      let targetId = savedConvId;
      if (!targetId) {
        if (isEvalUser) return;
        const listRes = await apiFetch('/api/conversations', {}, activeToken);
        targetId = listRes.conversations?.[0]?.id;
      }
      if (!targetId) return;

      const convRes = await apiFetch(`/api/conversations/${targetId}`, {}, activeToken);
      const conv = convRes.conversation;
      if (conv && Array.isArray(conv.messages)) {
        setConversationId(conv.id);
        sessionStorage.setItem(`${CONV_STORAGE_KEY_PREFIX}${userId}`, conv.id);
        setChatMessages(
          conv.messages.map((m) => ({
            id: m.id,
            role: m.role,
            content: m.content,
            toolCalls: Array.isArray(m.toolCalls) ? m.toolCalls : undefined,
            streaming: false,
          }))
        );
      }
    } catch {
      // Ignore missing/expired saved conversation ID
    }
  }, []);

  const refreshProfile = useCallback(async (overrideToken) => {
    const activeToken = overrideToken ?? token;
    if (!activeToken) {
      setUser(null);
      return;
    }
    const profile = await apiFetch('/api/profile', {}, activeToken);
    setUser(profile);
  }, [token]);

  const setUserDirect = useCallback((nextUser) => {
    setUser(nextUser);
    invalidatePageCache('restaurants:');
    invalidatePageCache('menu:');
  }, [invalidatePageCache]);

  const refreshCart = useCallback(async (overrideToken) => {
    const activeToken = overrideToken ?? token;
    if (!activeToken) {
      setCart(null);
      return;
    }
    const nextCart = await apiFetch('/api/cart', {}, activeToken);
    setCart(nextCart);
  }, [token]);

  const loginWithToken = useCallback(
    async (newToken, initialData = {}) => {
      sessionStorage.setItem(TOKEN_STORAGE_KEY, newToken);
      loadedUserConvRef.current = null;
      skipTokenEffectRef.current = newToken;
      pageCacheRef.current.clear();
      setChatMessages([]);
      setConversationId(undefined);
      setChatError(null);
      setToken(newToken);

      if (initialData.user) {
        setUser(initialData.user);
        if (initialData.cart !== undefined) {
          setCart(initialData.cart);
        } else {
          void apiFetch('/api/cart', {}, newToken).then(setCart).catch(() => {});
        }
        setLoading(false);
        void restoreLatestConversation(newToken, initialData.user.id, initialData.user.isEvalUser);
        return;
      }

      setLoading(true);
      try {
        const [profile, nextCart] = await Promise.all([
          apiFetch('/api/profile', {}, newToken),
          apiFetch('/api/cart', {}, newToken),
        ]);
        setUser(profile);
        setCart(nextCart);
        setLoading(false);
        void restoreLatestConversation(newToken, profile.id, profile.isEvalUser);
      } finally {
        setLoading(false);
      }
    },
    [restoreLatestConversation]
  );

  const logout = useCallback(() => {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    sessionStorage.removeItem(TOKEN_STORAGE_KEY);
    loadedUserConvRef.current = null;
    skipTokenEffectRef.current = null;
    pageCacheRef.current.clear();
    seenOrderEventsRef.current.clear();
    setToken(null);
    setUser(null);
    setCart(null);
    setChatMessages([]);
    setConversationId(undefined);
    setChatSending(false);
    setChatStatusLabel(null);
    setChatError(null);
  }, []);

  const sendGenieMessage = useCallback(
    async (text) => {
      const trimmed = text.trim();
      if (!trimmed || !token || chatSending) return;

      setChatError(null);
      setChatSending(true);
      setChatStatusLabel('Connecting to Genie...');

      const userMsgId = `u_${Date.now()}`;
      const assistantMsgId = `a_${Date.now()}`;

      setChatMessages((prev) => [
        ...prev,
        { id: userMsgId, role: 'user', content: trimmed },
        { id: assistantMsgId, role: 'assistant', content: '', toolCalls: [], streaming: true },
      ]);

      try {
        await streamGenieChat(
          { message: trimmed, conversationId, token },
          {
            onConversation: (cid) => {
              setConversationId(cid);
              if (user?.id) {
                sessionStorage.setItem(`${CONV_STORAGE_KEY_PREFIX}${user.id}`, cid);
              }
            },
            onStatus: (phase) => {
              setChatStatusLabel(
                phase === 'thinking' ? 'Genie is reasoning...' : 'Synthesizing answer...'
              );
            },
            onToolCall: (tc) => {
              setChatStatusLabel(`Running MCP tool: ${tc.name}...`);
            },
            onToolResult: (tr) => {
              setChatMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantMsgId
                    ? { ...m, toolCalls: [...(m.toolCalls ?? []), tr] }
                    : m
                )
              );
            },
            onToken: (chunk) => {
              setChatStatusLabel(null);
              setChatMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantMsgId ? { ...m, content: m.content + chunk } : m
                )
              );
            },
            onDone: (payload) => {
              setChatStatusLabel(null);
              setConversationId(payload.conversationId);
              if (user?.id) {
                sessionStorage.setItem(`${CONV_STORAGE_KEY_PREFIX}${user.id}`, payload.conversationId);
              }
              setChatMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantMsgId
                    ? {
                        ...m,
                        content: payload.reply,
                        toolCalls: payload.toolCalls,
                        streaming: false,
                        latencyMs: payload.latencyMs,
                      }
                    : m
                )
              );
              if (payload.cart) {
                setCart(payload.cart);
              } else {
                void refreshCart();
              }
            },
            onError: (msg) => {
              setChatError(msg);
            },
          }
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Genie request failed';
        setChatError(msg);
        setChatMessages((prev) =>
          prev.map((m) =>
            m.id === assistantMsgId
              ? { ...m, content: `Unable to complete request: ${msg}`, streaming: false }
              : m
          )
        );
      } finally {
        setChatSending(false);
        setChatStatusLabel(null);
      }
    },
    [token, chatSending, conversationId, user?.id, refreshCart]
  );

  const resetGenieChat = useCallback(() => {
    setConversationId(undefined);
    setChatMessages([]);
    setChatError(null);
    setChatStatusLabel(null);
    if (user?.id) {
      sessionStorage.setItem(`${CONV_STORAGE_KEY_PREFIX}${user.id}`, '__NEW__');
    }
  }, [user?.id]);

  useEffect(() => {
    if (!token) {
      setLoading(false);
      return;
    }
    if (skipTokenEffectRef.current === token) {
      skipTokenEffectRef.current = null;
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const [profile, nextCart] = await Promise.all([
          apiFetch('/api/profile', {}, token),
          apiFetch('/api/cart', {}, token),
        ]);
        if (!cancelled) {
          setUser(profile);
          setCart(nextCart);
          setLoading(false);
          void restoreLatestConversation(token, profile.id, profile.isEvalUser);
        }
      } catch {
        if (!cancelled) {
          sessionStorage.removeItem(TOKEN_STORAGE_KEY);
          setToken(null);
          setUser(null);
          setCart(null);
          setLoading(false);
        }
      }
    })();
    useEffect(() => {
    if (!token || !user?.id) return;
    const es = new EventSource(getStreamUrl('/api/orders/stream', token));
    es.addEventListener('order_update', (rawEvent) => {
      try {
        const ev = JSON.parse(rawEvent.data);
        const dedupeKey = `${ev.orderId}:${ev.status}`;
        if (seenOrderEventsRef.current.has(dedupeKey)) return;
        seenOrderEventsRef.current.add(dedupeKey);
        pageCacheRef.current.delete('orders');
        const label = String(ev.status || '').replace(/_/g, ' ');
        const noteText = ev.note ? ` — ${ev.note}` : '';
        setChatMessages((prev) => [
          ...prev,
          {
            id: `order_sse_${ev.orderId}_${ev.status}`,
            role: 'assistant',
            content: `Live Order Update (${ev.orderId}): ${label}${noteText}`,
            isOrderStatusUpdate: true,
          },
        ]);
      } catch {
        // ignore malformed SSE payload
      }
    });
    return () => {
      es.close();
    };
  }, [token, user?.id]);

  return () => {
      cancelled = true;
    };
  }, [token, restoreLatestConversation]);

  useEffect(() => {
    if (!token || !user?.id) return;
    const es = new EventSource(getStreamUrl('/api/orders/stream', token));
    es.addEventListener('order_update', (rawEvent) => {
      try {
        const ev = JSON.parse(rawEvent.data);
        const dedupeKey = `${ev.orderId}:${ev.status}`;
        if (seenOrderEventsRef.current.has(dedupeKey)) return;
        seenOrderEventsRef.current.add(dedupeKey);
        pageCacheRef.current.delete('orders');
        const label = String(ev.status || '').replace(/_/g, ' ');
        const noteText = ev.note ? ` — ${ev.note}` : '';
        setChatMessages((prev) => [
          ...prev,
          {
            id: `order_sse_${ev.orderId}_${ev.status}`,
            role: 'assistant',
            content: `Live Order Update (${ev.orderId}): ${label}${noteText}`,
            isOrderStatusUpdate: true,
          },
        ]);
      } catch {
        // ignore malformed SSE payload
      }
    });
    return () => {
      es.close();
    };
  }, [token, user?.id]);

  return (
    <AuthContext.Provider
      value={{
        token,
        user,
        cart,
        loading,
        loginWithToken,
        logout,
        refreshProfile: () => refreshProfile(),
        setUserDirect,
        refreshCart: () => refreshCart(),
        setCartDirect: setCart,
        getCachedPageData,
        setCachedPageData,
        invalidatePageCache,
        chatMessages,
        conversationId,
        chatSending,
        chatStatusLabel,
        chatError,
        sendGenieMessage,
        resetGenieChat,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
