const API_BASE = import.meta.env.VITE_API_URL?.replace(/\/$/, '') ?? '';

export class ApiError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export async function apiFetch(path, options = {}, token) {
  const headers = new Headers(options.headers);
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });
  const text = await res.text();
  const data = text ? JSON.parse(text) : {};
  if (!res.ok) {
    throw new ApiError(
      res.status,
      data.error ?? 'API_ERROR',
      data.message ?? `Request failed (${res.status})`,
      data.details
    );
  }
  return data;
}

export function getStreamUrl(path, token) {
  const sep = path.includes('?') ? '&' : '?';
  return `${API_BASE}${path}${sep}token=${encodeURIComponent(token)}`;
}

export async function streamGenieChat(params, handlers) {
  const res = await fetch(`${API_BASE}/api/chat/stream`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${params.token}`,
    },
    body: JSON.stringify({
      message: params.message,
      conversationId: params.conversationId,
    }),
  });

  if (!res.ok || !res.body) {
    const errText = await res.text();
    let msg = `Chat stream failed (${res.status})`;
    try {
      const parsed = JSON.parse(errText);
      if (parsed.message) msg = parsed.message;
    } catch {
      // ignore
    }
    throw new Error(msg);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    let idx;
    while ((idx = buffer.indexOf('\n\n')) !== -1) {
      const rawEvent = buffer.slice(0, idx);
      buffer = buffer.slice(idx + 2);

      let eventName = 'message';
      let dataStr = '';
      for (const line of rawEvent.split('\n')) {
        if (line.startsWith('event:')) {
          eventName = line.slice(6).trim();
        } else if (line.startsWith('data:')) {
          dataStr += line.slice(5).trim();
        }
      }
      if (!dataStr) continue;
      const data = JSON.parse(dataStr);

      if (eventName === 'conversation') handlers.onConversation?.(data.conversationId);
      else if (eventName === 'status') handlers.onStatus?.(data.phase);
      else if (eventName === 'tool_call') handlers.onToolCall?.(data);
      else if (eventName === 'tool_result') handlers.onToolResult?.(data);
      else if (eventName === 'token') handlers.onToken?.(data.text);
      else if (eventName === 'done') handlers.onDone?.(data);
      else if (eventName === 'error') handlers.onError?.(data.message ?? 'Unknown error');
    }
  }
}

