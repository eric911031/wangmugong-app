// API 呼叫：依 API 合約 POST JSON（text/plain 避開 CORS 預檢）。
import { config, DEV_TOOLS } from './config.js';
import { auth } from './auth.js';

import { ApiError } from './errors.js';
export { ApiError };

let mockMod;
async function mockCall(action, data) {
  mockMod ||= await import('./mock.js');
  return mockMod.handle(action, data, auth.token());
}

export async function call(action, data = {}) {
  // DEV_TOOLS 是建置時常數：正式建置會把假資料整段移除
  if (!navigator.onLine) throw new ApiError('NETWORK', '目前沒有網路', true);
  if (DEV_TOOLS && config.mock) return mockCall(action, data);
  if (!config.apiUrl) throw new ApiError('CONFIG', '尚未設定後端網址');
  const token = auth.token();
  const body = JSON.stringify({ action, idToken: token, data });
  let res;
  try {
    res = await fetch(config.apiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body,
      signal: AbortSignal.timeout?.(action === 'generateRoster' ? 330e3 : 60e3),
      redirect: 'follow'
    });
  } catch {
    throw new ApiError('NETWORK', '連線失敗，請確認網路', true);
  }
  if (!res.ok) throw new ApiError('NETWORK', `伺服器暫時無法回應（${res.status}）`, true);
  let json;
  try { json = await res.json(); } catch { throw new ApiError('NETWORK', '伺服器回應格式錯誤', true); }
  if (!json.ok) {
    const err = json.error || {};
    const { code, message, ...extra } = err;
    throw new ApiError(code || 'ERROR', message || '發生錯誤', false, extra);
  }
  return json.data;
}

export function errText(e) {
  if (!e) return '';
  return e.message || String(e);
}
