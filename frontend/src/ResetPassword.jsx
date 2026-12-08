
import React, { useState } from 'react';
import { supabase } from './supabase';

export default function ResetPassword({ onSuccess }) {
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [completed, setCompleted] = useState(false);

  async function handleUpdate(e) {
    e.preventDefault();
    setMessage('');

    if (password.length < 8) {
      setMessage('新密碼至少需要 8 個字元');
      return;
    }

    if (password !== confirmPassword) {
      setMessage('兩次輸入的密碼不一致');
      return;
    }

    setLoading(true);

    try {
      const { error } = await supabase.auth.updateUser({
        password
      });

      if (error) throw error;

      setMessage('密碼已成功更新！');
      setPassword('');
      setConfirmPassword('');
      setCompleted(true);

    } catch (error) {
      setMessage('更新失敗：' + error.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="auth-container">
      <div className="auth-card">
        <h1>StudyFlow AI</h1>
        <h2>重新設定密碼</h2>
        <p>請輸入您的新密碼</p>

        {!completed && (
          <form onSubmit={handleUpdate}>
            <label>新密碼</label>

            <input
              type="password"
              placeholder="至少 8 個字元"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="new-password"
              minLength={8}
              required
            />

            <label>確認新密碼</label>

            <input
              type="password"
              placeholder="請再次輸入新密碼"
              value={confirmPassword}
              onChange={(e) =>
                setConfirmPassword(e.target.value)
              }
              autoComplete="new-password"
              required
            />

            <button type="submit" disabled={loading}>
              {loading ? '更新中...' : '更新密碼'}
            </button>
          </form>
        )}

        {message && <p role="status">{message}</p>}

        {completed && (
          <button onClick={() => onSuccess?.()}>
            繼續使用系統
          </button>
        )}
      </div>
    </div>
  );
}
