
import React, { useState } from 'react';
import { supabase } from './supabase';

export default function Register() {
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');

  async function handleRegister(e) {
    e.preventDefault();
    setMessage('');

    if (!fullName.trim()) {
      setMessage('請輸入姓名');
      return;
    }

    if (password.length < 8) {
      setMessage('密碼至少需要 8 個字元');
      return;
    }

    if (password !== confirmPassword) {
      setMessage('兩次輸入的密碼不一致');
      return;
    }

    setLoading(true);

    try {
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          emailRedirectTo: window.location.origin + '/',
          data: {
            full_name: fullName.trim()
          }
        }
      });

      if (error) throw error;

      if (data.session) {
        setMessage('註冊成功，已登入系統！');
      } else {
        setMessage('註冊申請已送出，請至電子郵件信箱確認驗證信。');
      }

      setPassword('');
      setConfirmPassword('');

    } catch (error) {
      setMessage('註冊失敗：' + error.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="auth-container">
      <div className="auth-card">
        <h1>StudyFlow AI</h1>
        <h2>會員註冊</h2>
        <p>建立您的智慧學習帳號</p>

        <form onSubmit={handleRegister}>
          <label>姓名</label>
          <input
            type="text"
            placeholder="請輸入姓名"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            autoComplete="name"
            required
          />

          <label>電子郵件</label>
          <input
            type="email"
            placeholder="請輸入電子郵件"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="email"
            required
          />

          <label>密碼</label>
          <input
            type="password"
            placeholder="至少 8 個字元"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="new-password"
            minLength={8}
            required
          />

          <label>確認密碼</label>
          <input
            type="password"
            placeholder="請再次輸入密碼"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            autoComplete="new-password"
            required
          />

          <button type="submit" disabled={loading}>
            {loading ? '註冊中...' : '建立帳號'}
          </button>
        </form>

        {message && <p role="status">{message}</p>}
      </div>
    </div>
  );
}
