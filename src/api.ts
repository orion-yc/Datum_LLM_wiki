import { useEffect, useRef, useState } from 'react';

export class ApiError extends Error {
  constructor(message: string, public status: number) { super(message); }
}

const transientGatewayStatuses = new Set([408, 502, 503, 504, 520, 521, 522, 523, 524]);

function waitForRetry(ms: number, signal?: AbortSignal | null) {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) { reject(signal.reason); return; }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', abort);
      resolve();
    }, ms);
    function abort() {
      clearTimeout(timer);
      reject(signal?.reason);
    }
    signal?.addEventListener('abort', abort, { once: true });
  });
}

export async function api<T = any>(path: string, options: RequestInit = {}): Promise<T> {
  const form = options.body instanceof FormData;
  const headers = new Headers(options.headers);
  if (!form && options.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  const retries = (options.method ?? 'GET').toUpperCase() === 'GET' ? 2 : 0;
  for (let attempt = 0; ; attempt++) {
    let response: Response;
    try {
      response = await fetch(path, { ...options, headers });
    } catch (error) {
      if (options.signal?.aborted || !(error instanceof TypeError)) throw error;
      if (attempt >= retries) {
        // Preserve TypeError for callers that handle an unconfirmed write or resume an upload.
        throw new TypeError('网络连接暂时中断，请稍后重试。', { cause: error });
      }
      await waitForRetry(300 * 2 ** attempt, options.signal);
      continue;
    }
    if (attempt < retries && transientGatewayStatuses.has(response.status)) {
      void response.body?.cancel().catch(() => {});
      await waitForRetry(300 * 2 ** attempt, options.signal);
      continue;
    }
    return readResponse<T>(path, response, options);
  }
}

async function readResponse<T>(path: string, response: Response, options: RequestInit): Promise<T> {
  const data = await response.json().catch(() => null);
  options.signal?.throwIfAborted();
  if (response.status === 401 && !path.startsWith('/api/auth')) window.dispatchEvent(new Event('auth-expired'));
  if (data === null) {
    const uploading = path.startsWith('/api/uploads') || path === '/api/sources/upload';
    throw new ApiError(response.status === 504 || response.status === 524
      ? (uploading ? '上传请求超时，请重试。已保存的分块会保留。' : '服务器响应超时，请稍后重试。')
      : `服务器响应异常（HTTP ${response.status}），请稍后重试。`, response.status);
  }
  if (!response.ok) {
    throw new ApiError(data.error || `请求未完成（${response.status}）`, response.status);
  }
  return data;
}
export const post = <T = any>(path: string, body?: unknown) => api<T>(path, { method: 'POST', body: body === undefined ? undefined : JSON.stringify(body) });
export const put = <T = any>(path: string, body: unknown) => api<T>(path, { method: 'PUT', body: JSON.stringify(body) });
export const remove = (path: string) => api(path, { method: 'DELETE' });
export function useData<T>(path: string | null, revision = 0, poll = 0, keepData = false) {
  const [data, setData] = useState<T | null>(null), [error, setError] = useState(''), [loading, setLoading] = useState(true);
  const previousPath = useRef<string | null>(null);
  useEffect(() => {
    const samePath = path === previousPath.current;
    previousPath.current = path;
    if (!path) { setData(null); setLoading(false); return; }
    const controller = new AbortController();
    let timeout: number | undefined;
    setLoading(true); setError('');
    if (!keepData || !samePath) setData(null);
    const load = async () => {
      try { const result = await api<T>(path, { signal: controller.signal }); if (!controller.signal.aborted) { setData(result); setError(''); } }
      catch (e) { if (!controller.signal.aborted) setError((e as Error).message); }
      finally {
        if (!controller.signal.aborted) {
          setLoading(false);
          if (poll) timeout = window.setTimeout(load, poll);
        }
      }
    };
    void load();
    return () => { controller.abort(); clearTimeout(timeout); };
  }, [path, revision, poll, keepData]);
  return { data, error, loading, setData };
}
export function navigate(path: string) { window.location.hash = path; }
export function useRoute() {
  const [route, setRoute] = useState(window.location.hash.slice(1) || '/');
  useEffect(() => { const update = () => setRoute(window.location.hash.slice(1) || '/'); window.addEventListener('hashchange', update); return () => window.removeEventListener('hashchange', update); }, []);
  const [pathname, query = ''] = route.split('?');
  return { pathname, page: pathname.split('/')[1] || 'home', id: pathname.split('/')[2] || '', query: new URLSearchParams(query) };
}
export const formatDate = (value?: string | null) => value ? new Date(value.includes('T') ? value : value + 'T00:00:00').toLocaleDateString('zh-CN', { month: 'short', day: 'numeric' }) : '未设置';
export function today() { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
export function fileSize(bytes: number) { return bytes < 1048576 ? `${(bytes / 1024).toFixed(0)} KB` : `${(bytes / 1048576).toFixed(1)} MB`; }
