// 後端與連線錯誤
export class ApiError extends Error {
  // extra：後端 error 物件的其他欄位（例如 CONFLICT 的 目前資料、INTERNAL 的 ref）
  constructor(code, message, network = false, extra = null) {
    super(message); this.code = code; this.network = network;
    if (extra) for (const [k, v] of Object.entries(extra)) if (!(k in this) && k !== 'message') this[k] = v;
  }
}
