
import { supabase } from './supabase.js';

export async function requireAuth(req, res, next) {
  try {
    if (!supabase) {
      return res.status(503).json({
        error: '身分驗證服務尚未設定'
      });
    }

    const authorization = req.headers.authorization || '';

    const match = authorization.match(/^Bearer\s+(\S+)$/i);

    if (!match) {
      return res.status(401).json({
        error: '請先登入系統'
      });
    }

    const token = match[1];

    const { data, error } = await supabase.auth.getUser(token);


    if (error && (error.status === 0 || error.status === 429 || error.status >= 500)) {
      return res.status(503).json({
        error: '課程伺服器暫時無法連線至登入服務，請稍後重試'
      });
    }

    if (error || !data?.user) {
      return res.status(401).json({
        error: '登入憑證無效或已過期'
      });
    }

    req.user = data.user;
    req.accessToken = token;

    return next();

  } catch (error) {
    console.error('Authentication error:', error.message);

    return res.status(500).json({
      error: '身分驗證失敗'
    });
  }
}
