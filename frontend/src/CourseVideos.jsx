import React, { useImperativeHandle, useRef, useState } from 'react';
import { getPlayback } from './api';
import { supabase } from './supabase';

import { youtubeId } from './youtube.js';

export default function CourseVideos({ course, canAddVideo, onVideoAdded, playerRef }) {
  const [videoId, setVideoId] = useState('');
  const [url, setUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [playError, setPlayError] = useState('');
  const resumeAt = useRef(0);
  const player = useRef(null);
  const youtube = youtubeId(url);
  const request = useRef(0);
  const [startAt, setStartAt] = useState(0);

  async function play(id, position = 0) {
    const version = ++request.current;
    resumeAt.current = Number.isFinite(position) ? Math.max(0, Math.floor(position)) : 0;
    setStartAt(resumeAt.current);
    setVideoId(id);
    setUrl('');
    setPlayError('');
    setLoading(true);
    try {
      const { url } = await getPlayback(course.id, id);
      if (version === request.current) setUrl(url);
    } catch (error) {
      if (version === request.current) setPlayError(error.message);
    } finally {
      if (version === request.current) setLoading(false);
    }
  }

  useImperativeHandle(playerRef, () => ({ playAt: play }));

  return (
    <section className="panel">
      <h3>課程影片</h3>
      {!course.canPlay && <p>此課程影片僅開放給有觀看權限的帳號。</p>}
      {course.canPlay && !course.videos.length && <p>此課程目前沒有影片。</p>}
      {course.videos.length > 0 && (
        <div className="inline-form">
          <label htmlFor="course-video">選擇影片</label>
          <select id="course-video" value={videoId} disabled={loading}
            onChange={event => play(event.target.value)}>
            <option value="" disabled>請選擇</option>
            {course.videos.map(video => <option key={video.id} value={video.id}>{video.title}</option>)}
          </select>
          {videoId && (
            <button className="secondary" disabled={loading} onClick={() => play(videoId, player.current?.currentTime ?? resumeAt.current)}>
              重新載入影片
            </button>
          )}
        </div>
      )}
      {loading && <p role="status">正在載入影片…</p>}
      {playError && <p role="alert">{playError}</p>}
      {youtube && <>
        <iframe title={course.videos.find(video => video.id === videoId)?.title || 'YouTube 影片'}
          src={`https://www.youtube-nocookie.com/embed/${youtube}?start=${startAt}`}
          referrerPolicy="strict-origin-when-cross-origin" allowFullScreen
          style={{ width: '100%', aspectRatio: '16 / 9', border: 0 }} />
        <a href={`https://www.youtube.com/watch?v=${youtube}&t=${startAt}s`} target="_blank" rel="noreferrer">在 YouTube 開啟</a>
      </>}
      {url && !youtube && (
        <video
          ref={player}
          controls
          playsInline
          preload="metadata"
          style={{ display: 'block', width: '100%', marginTop: '1rem' }}
          src={url}
          onLoadedMetadata={event => {
            const video = event.currentTarget;
            if (resumeAt.current > 0 && resumeAt.current < video.duration) {
              video.currentTime = resumeAt.current;
            }
          }}
          onError={() => setPlayError('影片載入失敗，請重新載入影片。')}
        />
      )}
      {canAddVideo && <VideoLinkForm course={course} onVideoAdded={onVideoAdded} />}
    </section>
  );
}

function VideoLinkForm({ course, onVideoAdded }) {
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');

  async function save(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const title = fields.get('title').trim();
    const youtube = youtubeId(fields.get('url').trim());

    setStatus('');
    setError('');
    if (!title || !youtube) {
      setError('請輸入影片名稱及有效的 YouTube 影片網址。');
      return;
    }

    setSaving(true);
    try {
      const id = crypto.randomUUID();
      const result = await supabase.from('videos').insert({
        id,
        title,
        course_id: course.id,
        video_url: `https://www.youtube.com/watch?v=${youtube}`
      });
      if (result.error) throw new Error('影片連結儲存失敗，請確認課程權限及網路連線。');
      form.reset();
      onVideoAdded({ id, title });
      setStatus('影片連結已新增。');
    } catch (error) {
      setError(error.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={save}>
      <h3>新增 YouTube 課程影片</h3>
      <fieldset className="video-upload" disabled={saving}>
        <label htmlFor="video-title">影片名稱</label>
        <input id="video-title" name="title" required />
        <label htmlFor="video-url">YouTube 影片網址</label>
        <input id="video-url" name="url" type="url" placeholder="https://youtu.be/…" required />
        <button type="submit">{saving ? '儲存中…' : '新增影片'}</button>
      </fieldset>
      {status && <p role="status">{status}</p>}
      {error && <p role="alert">{error}</p>}
    </form>
  );
}
