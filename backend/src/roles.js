
import { createClient } from '@supabase/supabase-js';

const VALID_ROLES = ['student', 'teacher', 'admin'];

export function requireRole(...allowedRoles) {
  return async function (req, res, next) {
    try {
      if (!req.user || !req.accessToken) {
        return res.status(401).json({
          error: '請先登入系統'
        });
      }

      const client = createClient(
        process.env.SUPABASE_URL,
        process.env.SUPABASE_PUBLISHABLE_KEY,
        {
          global: {
            headers: {
              Authorization: `Bearer ${req.accessToken}`
            }
          },
          auth: {
            persistSession: false,
            autoRefreshToken: false,
            detectSessionInUrl: false
          }
        }
      );

      const { data: profile, error } = await client
        .from('profiles')
        .select('id, full_name, role')
        .eq('id', req.user.id)
        .single();

      if (error || !profile) {
        return res.status(403).json({
          error: '無法取得使用者權限'
        });
      }

      if (
        !VALID_ROLES.includes(profile.role) ||
        !allowedRoles.includes(profile.role)
      ) {
        return res.status(403).json({
          error: '您沒有權限使用此功能'
        });
      }

      req.db = client;
      req.profile = profile;
      req.role = profile.role;

      return next();

    } catch (error) {
      console.error('Role verification failed:', error.message);

      return res.status(500).json({
        error: '角色權限驗證失敗'
      });
    }
  };
}
