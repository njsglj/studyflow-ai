import React, { useRef, useState } from 'react';
import { getPlayback } from './api';
import { supabase } from './supabase';

const maxBytes = 50 * 1024 * 1024;

export default function CourseVideos({ course, canUpload, onUploaded }) {
  const [videoId, setVideoId] = useState('');
  const [url, setUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [playError, setPlayError] = useState('');
  const resumeAt = useRef(0);
  const player = useRef(null);

  async function play(id, resume = false) {
    resumeAt.current = resume ? player.current?.currentTime || resumeAt.current : 0;
    setVideoId(id);
    setUrl('');
    setPlayError('');
    setLoading(true);
    try {
      const { url } = await getPlayback(course.id, id);
      setUrl(url);
    } catch (error) {
      setPlayError(error.message);
    } finally {
      setLoading(false);
    }
  }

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
            <button className="secondary" disabled={loading} onClick={() => play(videoId, true)}>
              重新載入影片
            </button>
          )}
        </div>
      )}
      {loading && <p role="status">正在載入影片…</p>}
      {playError && <p role="alert">{playError}</p>}
      {url && (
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
      {canUpload && <UploadForm course={course} onUploaded={onUploaded} />}
    </section>
  );
}

function UploadForm({ course, onUploaded }) {
  const [uploading, setUploading] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');

  async function upload(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const title = fields.get('title').trim();
    const file = fields.get('file');

    setStatus('');
    setError('');
    if (!title || !file?.size || file.size > maxBytes ||
        !/\.mp4$/i.test(file.name) || (file.type && file.type !== 'video/mp4')) {
      setError('請輸入影片名稱並選擇 50 MB 以下的 MP4 檔案。');
      return;
    }

    setUploading(true);
    try {
      const id = crypto.randomUUID();
      const path = `${course.teacherId}/${course.id}/${id}.mp4`;
      const bucket = supabase.storage.from('course-videos');
      const { error: uploadError } = await bucket.upload(path, file, {
        contentType: 'video/mp4',
        upsert: false
      });
      if (uploadError) throw new Error('影片上傳失敗，請確認檔案及課程權限。');

      const result = await supabase.from('videos').insert({
        id,
        title,
        course_id: course.id,
        storage_path: path
      });
      if (result.error) {
        // A database rejection is safe to roll back. A connection failure may hide a committed row.
        if (/^(22|23|42)[0-9A-Z]{3}$/.test(result.error.code)) {
          const { error: cleanupError } = await bucket.remove([path]);
          if (!cleanupError) throw new Error('影片資料儲存失敗，請確認課程權限後重試。');
        }
        throw new Error('無法確認影片資料是否儲存。請先重新開啟課程確認影片清單。');
      }
      form.reset();
      onUploaded({ id, title });
      setStatus('影片已上傳。');
    } catch (error) {
      setError(error.message);
    } finally {
      setUploading(false);
    }
  }

  return (
    <form onSubmit={upload}>
      <h3>上傳課程影片</h3>
      <fieldset className="video-upload" disabled={uploading}>
        <label htmlFor="video-title">影片名稱</label>
        <input id="video-title" name="title" required />
        <label htmlFor="video-file">MP4 檔案（最大 50 MB）</label>
        <input id="video-file" name="file" type="file" accept=".mp4,video/mp4" required />
        <button type="submit">{uploading ? '上傳中…' : '上傳影片'}</button>
      </fieldset>
      {status && <p role="status">{status}</p>}
      {error && <p role="alert">{error}</p>}
    </form>
  );
}
