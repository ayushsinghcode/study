/**
 * Extracts a Google Drive file ID from a sharing URL or raw file ID string
 * and returns embed, direct-stream, and view URLs.
 */
export function parseDriveUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') {
    return { valid: false, error: 'Google Drive link or file ID is required.' };
  }

  const trimmed = rawUrl.trim();

  // Support pasting a raw Google Drive File ID directly (e.g. 1AbC_xYz...)
  if (/^[a-zA-Z0-9_-]{15,}$/.test(trimmed) && !trimmed.includes('.')) {
    return buildDriveResult(trimmed);
  }

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, error: 'Enter a Google Drive link (https://drive.google.com/...) or file ID.' };
  }

  if (parsed.hostname !== 'drive.google.com' && parsed.hostname !== 'drive.usercontent.google.com') {
    return { valid: false, error: 'URL must be a drive.google.com link or raw file ID.' };
  }

  if (parsed.pathname.includes('/folders/')) {
    return { valid: false, error: 'Folder links cannot be played. Paste a single video file link or ID.' };
  }

  const pathMatch = parsed.pathname.match(/\/file\/d\/([a-zA-Z0-9_-]{10,})/);
  const queryId = parsed.searchParams.get('id');
  const fileId = pathMatch?.[1] || (queryId && /^[a-zA-Z0-9_-]{10,}$/.test(queryId) ? queryId : null);

  if (!fileId) {
    return {
      valid: false,
      error: 'Could not find a Google Drive file ID. Use https://drive.google.com/file/d/FILE_ID/view or the file ID.'
    };
  }

  return buildDriveResult(fileId);
}

function buildDriveResult(fileId) {
  return {
    valid: true,
    kind: 'drive',
    fileId,
    viewUrl: `https://drive.google.com/file/d/${fileId}/view`,
    embedUrl: `https://drive.google.com/file/d/${fileId}/preview`,
    streamUrl: `https://drive.usercontent.google.com/download?id=${fileId}&export=download&confirm=t`,
    fallbackStreamUrl: `https://drive.google.com/uc?export=download&id=${fileId}`
  };
}

/**
 * Parses Google Drive (URL or raw file ID), YouTube, direct MP4/WebM URLs, or storage-video:// paths.
 */
export function parseVideoUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') {
    return { valid: false, error: 'Video link, Drive file ID, or uploaded video file is required.' };
  }

  const trimmed = rawUrl.trim();
  if (trimmed.startsWith('storage-video://')) {
    return { valid: true, kind: 'storage-video', embedUrl: trimmed };
  }

  if (/^[a-zA-Z0-9_-]{15,}$/.test(trimmed) && !trimmed.includes('.')) {
    return buildDriveResult(trimmed);
  }

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, error: 'Please enter a valid video URL or Google Drive file ID.' };
  }

  const host = parsed.hostname.replace(/^www\./, '').toLowerCase();

  if (host === 'drive.google.com' || host === 'drive.usercontent.google.com') {
    return parseDriveUrl(trimmed);
  }

  if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtu.be' || host === 'youtube-nocookie.com') {
    let ytId = null;
    if (host === 'youtu.be') {
      ytId = parsed.pathname.replace(/^\/+/, '').split('/')[0];
    } else if (parsed.pathname.startsWith('/shorts/') || parsed.pathname.startsWith('/embed/')) {
      ytId = parsed.pathname.split('/')[2];
    } else {
      ytId = parsed.searchParams.get('v');
    }

    if (!ytId || !/^[a-zA-Z0-9_-]{6,}$/.test(ytId)) {
      return { valid: false, error: 'Could not find a valid YouTube video ID.' };
    }

    return {
      valid: true,
      kind: 'youtube',
      videoId: ytId,
      viewUrl: `https://www.youtube.com/watch?v=${ytId}`,
      embedUrl: `https://www.youtube-nocookie.com/embed/${ytId}?playsinline=1&rel=0&modestbranding=1`
    };
  }

  if (/\.(mp4|webm|m4v|ogg|mov)(\?.*)?$/i.test(parsed.pathname + parsed.search)) {
    return { valid: true, kind: 'video', embedUrl: trimmed };
  }

  return {
    valid: false,
    error: 'Paste a Google Drive link/file ID, YouTube link, or direct .mp4/.webm URL.'
  };
}
