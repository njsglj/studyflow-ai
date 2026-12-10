import React, { useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { getPlayback } from './api';
import { readPosition, savePosition } from './progress';
import YouTubePlayer from './YouTubePlayer';
import { supabase } from './supabase';

import { youtubeId } from './youtube.js';
import { uploadPrivateVideo } from './privateVideo.js';

export default function CourseVideos({ course, canAddVideo, onVideoAdded, playerRef, studentId }) {
  const [videoId, setVideoId] = useState('');
  const [url, setUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [playError, setPlayError] = useState('');
  const resumeAt = useRef(0);
  const player = useRef(null);
  const youtube = youtubeId(url);
  const request = useRef(0);
  const [startAt, setStartAt] = useState(0);

  const [progressError, setProgressError] = useState(false);
  const saved = useRef(new Map());
  const pending = useRef(Promise.resolve());
  const lastSample = useRef(null);

  const persist = useCallback((id, position) => {
    if (!studentId || !Number.isFinite(position) || position < 0 || position >= 2147483647) return;
    const seconds = Math.floor(position);
    if (saved.current.get(id) === seconds) return;
    saved.current.set(id, seconds);
    pending.current = pending.current.then(async () => {
      try {
        await savePosition(studentId, id, seconds);
        setProgressError(false);
      } catch {
        if (saved.current.get(id) === seconds) saved.current.delete(id);
        setProgressError(true);
      }
    });
  }, [studentId]);

  const flush = useCallback(() => {
    const sample = lastSample.current;
    if (sample) persist(sample.id, sample.position);
  }, [persist]);

  useEffect(() => () => flush(), [flush]);

  async function play(id, position) {
    flush();
    lastSample.current = null;
    const version = ++request.current;
    setVideoId(id);
    setUrl('');
    setPlayError('');
    setLoading(true);
    try {
      const { url } = await getPlayback(course.id, id);
      let start = position;
      if (studentId && start === undefined) {
        try {
          await pending.current;
          start = await readPosition(studentId, id);
          if (version === request.current) {
            saved.current.set(id, start);
            setProgressError(false);
          }
        } catch {
          if (version === request.current) setProgressError(true);
        }
      }
      if (version !== request.current) return;
      resumeAt.current = Number.isFinite(start) ? Math.max(0, Math.floor(start)) : 0;
      setStartAt(resumeAt.current);
      setUrl(url);
    } catch (error) {
      if (version === request.current) setPlayError(error.message);
    } finally {
      if (version === request.current) setLoading(false);
    }
  }

  const playbackVersion = request.current;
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
            <button className="secondary" disabled={loading} onClick={() => play(videoId, player.current?.currentTime ?? lastSample.current?.position ?? resumeAt.current)}>
              重新載入影片
            </button>
          )}
        </div>
      )}
      {loading && <p role="status">正在載入影片…</p>}
      {studentId && progressError && <p role="status">目前無法同步觀看進度，仍可繼續播放。</p>}
      {playError && <p role="alert">{playError}</p>}
      {youtube && <>
        <YouTubePlayer
          key={playbackVersion}
          id={youtube}
          title={course.videos.find(video => video.id === videoId)?.title || 'YouTube 影片'}
          startAt={startAt}
          onPosition={studentId ? position => {
            if (Number.isFinite(position) && request.current === playbackVersion) {
              lastSample.current = { id: videoId, position };
            }
            persist(videoId, position);
          } : undefined}
          onUnavailable={() => {
            if (request.current === playbackVersion) setProgressError(true);
          }}
        />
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
          onTimeUpdate={event => {
            if (!studentId || event.currentTarget.paused) return;
            const position = event.currentTarget.currentTime;
            lastSample.current = { id: videoId, position };
            if (Math.abs(position - (saved.current.get(videoId) ?? startAt)) >= 10) flush();
          }}
          onPause={event => {
            if (lastSample.current?.id === videoId) persist(videoId, event.currentTarget.currentTime);
          }}
          onEnded={event => persist(videoId, event.currentTarget.currentTime)}
          onLoadedMetadata={event => {
            const video = event.currentTarget;
            if (resumeAt.current > 0 && resumeAt.current < video.duration) {
              video.currentTime = resumeAt.current;
            }
          }}
          onError={() => setPlayError('影片載入失敗，請重新載入影片。')}
        />
      )}
      {canAddVideo && <>
        <VideoLinkForm course={course} onVideoAdded={onVideoAdded} />
        <PrivateVideoForm course={course} onVideoAdded={onVideoAdded} />
      </>}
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

function PrivateVideoForm({ course, onVideoAdded }) {
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const busy = useRef(false);

  async function save(event) {
    event.preventDefault();
    if (busy.current) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    busy.current = true;
    setSaving(true);
    setStatus('');
    setError('');
    try {
      const video = await uploadPrivateVideo(supabase, course, fields.get('title'), fields.get('file'));
      form.reset();
      onVideoAdded(video);
      setStatus('私密影片已新增，可從課程影片清單播放。');
    } catch (err) {
      setError(err.message || '影片上傳失敗，請稍後再試。');
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }

  return (
    <form onSubmit={save}>
      <h3>上傳私密 MP4 課程影片</h3>
      <p>限 MP4、50 MB 以內。只有有課程觀看權限的帳號才能取得播放連結。</p>
      <fieldset className="video-upload" disabled={saving}>
        <label htmlFor="private-video-title">影片名稱</label>
        <input id="private-video-title" name="title" maxLength={200} required />
        <label htmlFor="private-video-file">MP4 影片檔案</label>
        <input id="private-video-file" name="file" type="file" accept=".mp4,video/mp4" required />
        <button type="submit">{saving ? '影片上傳中…' : '上傳私密影片'}</button>
      </fieldset>
      {status && <p role="status">{status}</p>}
      {error && <p role="alert">{error}</p>}
    </form>
  );
}
