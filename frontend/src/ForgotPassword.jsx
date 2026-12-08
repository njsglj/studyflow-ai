
import React, { useState } from 'react';
import { supabase } from './supabase';

export default function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');

  async function handleReset(e) {
    e.preventDefault();
    setLoading(true);
    setMessage('');

    try {
      const { error } =
        await supabase.auth.resetPasswordForEmail(
          email.trim(),
          {
            redirectTo: window.location.origin + '/'
          }
        );

      if (error) throw error;

      setMessage(
        '如果此電子郵件已註冊，請至信箱查看密碼重設信。'
      );
    } catch (error) {
      setMessage('寄送失敗，請稍後再試。');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="auth-container">
      <div className="auth-card">
        <h1>StudyFlow AI</h1>
        <h2>忘記密碼</h2>
        <p>請輸入您註冊時使用的電子郵件</p>

        <form onSubmit={handleReset}>
          <label>電子郵件</label>

          <input
            type="email"
            placeholder="請輸入電子郵件"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="email"
            required
          />

          <button type="submit" disabled={loading}>
            {loading ? '寄送中...' : '寄送密碼重設信'}
          </button>
        </form>

        {message && <p role="status">{message}</p>}
      </div>
    </div>
  );
}
