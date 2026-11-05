export function normalizeLearningVideo(value) {
  if (value == null || value === '') return null;
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.username || url.password || url.port)
    throw new TypeError('INVALID_VIDEO');
  let id;
  if (url.hostname === 'youtu.be') id = url.pathname.slice(1);
  else if (['youtube.com', 'www.youtube.com', 'm.youtube.com'].includes(url.hostname)) {
    if (url.pathname === '/watch') id = url.searchParams.get('v');
    else id = url.pathname.match(/^\/(?:embed|shorts|live)\/([a-zA-Z0-9_-]{11})\/?$/)?.[1];
  } else if (['vimeo.com', 'www.vimeo.com'].includes(url.hostname)) {
    const video = url.pathname.match(/^\/([0-9]{1,20})\/?$/)?.[1];
    if (video) return `https://vimeo.com/${video}`;
  }
  if (/^[a-zA-Z0-9_-]{11}$/.test(id || '')) return `https://www.youtube.com/watch?v=${id}`;
  throw new TypeError('INVALID_VIDEO');
}

export function learningVideoEmbed(value) {
  if (!value) return null;
  try {
    const canonical = new URL(normalizeLearningVideo(value));
    return canonical.hostname === 'vimeo.com'
      ? `https://player.vimeo.com/video${canonical.pathname}`
      : `https://www.youtube-nocookie.com/embed/${canonical.searchParams.get('v')}`;
  } catch {
    return null;
  }
}
