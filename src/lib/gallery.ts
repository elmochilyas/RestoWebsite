/** Native, progressively enhanced gallery with tap-to-load video playback. */
export function setupGallery(section: HTMLElement) {
  if (section.dataset.galleryReady) return;
  section.dataset.galleryReady = 'true';
  const find = <T extends HTMLElement>(selector: string) => section.querySelector<T>(selector)!;
  const track = find<HTMLElement>('[data-gallery-track]');
  const cards = Array.from(track.querySelectorAll<HTMLElement>('[data-gallery-item]'));
  const inlineCards = Array.from(section.querySelectorAll<HTMLElement>('[data-inline-video]'));
  const inlineVideos = new WeakMap<HTMLElement, HTMLVideoElement>();
  const createInlineVideo = (card: HTMLElement) => {
    const existing = inlineVideos.get(card);
    if (existing) return existing;
    const sourceUrl = card.dataset.video;
    if (!sourceUrl) return null;
    const video = document.createElement('video');
    video.className = 'gallery-reel-video';
    video.autoplay = false;
    video.muted = true;
    video.loop = true;
    video.playsInline = true;
    video.preload = 'metadata';
    video.poster = card.dataset.image ?? '';
    video.setAttribute('aria-label', `${card.dataset.videoPlayLabel ?? ''} : ${card.dataset.title ?? ''}`);
    const source = document.createElement('source');
    source.src = sourceUrl;
    source.type = 'video/mp4';
    video.append(source);
    if (card.dataset.captions) {
      const caption = document.createElement('track');
      caption.kind = 'captions';
      caption.src = card.dataset.captions;
      caption.srclang = card.dataset.captionsLang ?? 'fr';
      caption.label = card.dataset.captionsLabel ?? '';
      caption.default = true;
      video.append(caption);
    }
    const poster = card.querySelector<HTMLImageElement>('.gallery-reel-video-poster');
    poster?.replaceWith(video);
    inlineVideos.set(card, video);
    return video;
  };
  const syncInlineControls = (card: HTMLElement, video: HTMLVideoElement | null) => {
    const playButton = card?.querySelector<HTMLButtonElement>('[data-inline-play]');
    const muteButton = card?.querySelector<HTMLButtonElement>('[data-inline-mute]');
    const pauseIcon = playButton?.querySelector<SVGElement>('[data-inline-pause]');
    const playIcon = playButton?.querySelector<SVGElement>('[data-inline-play-icon]');
    const mutedIcon = muteButton?.querySelector<SVGElement>('[data-inline-muted]');
    const unmutedIcon = muteButton?.querySelector<SVGElement>('[data-inline-unmuted]');
    if (!playButton || !muteButton || !pauseIcon || !playIcon || !mutedIcon || !unmutedIcon) return;
    const paused = !video || video.paused;
    pauseIcon.style.display = paused ? 'none' : '';
    playIcon.style.display = paused ? '' : 'none';
    mutedIcon.style.display = !video || video.muted ? '' : 'none';
    unmutedIcon.style.display = video && !video.muted ? '' : 'none';
    playButton.setAttribute('aria-label', paused ? card.dataset.videoPlayLabel ?? '' : card.dataset.videoPauseLabel ?? '');
    playButton.setAttribute('title', paused ? card.dataset.videoPlayLabel ?? '' : card.dataset.videoPauseLabel ?? '');
    muteButton.setAttribute('aria-label', !video || video.muted ? card.dataset.videoUnmuteLabel ?? '' : card.dataset.videoMuteLabel ?? '');
    muteButton.setAttribute('title', !video || video.muted ? card.dataset.videoUnmuteLabel ?? '' : card.dataset.videoMuteLabel ?? '');
  };
  inlineCards.forEach((card) => {
    const playButton = card.querySelector<HTMLButtonElement>('[data-inline-play]');
    const muteButton = card.querySelector<HTMLButtonElement>('[data-inline-mute]');
    if (!playButton || !muteButton) return;
    const bind = (video: HTMLVideoElement) => {
      video.addEventListener('play', () => syncInlineControls(card, video));
      video.addEventListener('pause', () => syncInlineControls(card, video));
      video.addEventListener('volumechange', () => syncInlineControls(card, video));
      syncInlineControls(card, video);
    };
    playButton.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      const video = createInlineVideo(card);
      if (!video) return;
      if (!video.dataset.bound) {
        video.dataset.bound = 'true';
        bind(video);
      }
      if (video.paused) void video.play().catch(() => {});
      else video.pause();
      syncInlineControls(card, video);
    });
    muteButton.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      const video = createInlineVideo(card);
      if (!video) return;
      if (!video.dataset.bound) {
        video.dataset.bound = 'true';
        bind(video);
      }
      video.muted = !video.muted;
      syncInlineControls(card, video);
    });
    syncInlineControls(card, null);
  });
  const controls = find<HTMLElement>('[data-gallery-controls]');
  const previous = find<HTMLButtonElement>('[data-gallery-prev]');
  const next = find<HTMLButtonElement>('[data-gallery-next]');
  const position = find<HTMLElement>('[data-gallery-position]');
  const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let active = 0;

  const sync = () => {
    controls.hidden = track.scrollWidth <= track.clientWidth + 2;
    const trackRect = track.getBoundingClientRect();
    const rtl = getComputedStyle(track).direction === 'rtl';
    active = cards.reduce((nearest, card, index) =>
      Math.abs((rtl ? card.getBoundingClientRect().right - trackRect.right : card.getBoundingClientRect().left - trackRect.left)) <
      Math.abs((rtl ? cards[nearest].getBoundingClientRect().right - trackRect.right : cards[nearest].getBoundingClientRect().left - trackRect.left)) ? index : nearest, 0);
    previous.disabled = active === 0;
    next.disabled = active === cards.length - 1;
    position.textContent = `${String(active + 1).padStart(2, '0')} / ${String(cards.length).padStart(2, '0')}`;
  };
  const step = (direction: number) => {
    const card = cards[Math.max(0, Math.min(cards.length - 1, active + direction))];
    card.scrollIntoView({ block: 'nearest', inline: 'start', behavior: reduceMotion() ? 'instant' : 'smooth' });
  };
  previous.addEventListener('click', () => step(-1));
  next.addEventListener('click', () => step(1));
  track.addEventListener('scroll', sync, { passive: true });
  track.addEventListener('keydown', (event) => {
    if (event.target !== track || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
    event.preventDefault();
    step(event.key === 'ArrowRight' ? 1 : -1);
  });
  new ResizeObserver(sync).observe(track);
  sync();

  const dialog = find<HTMLDialogElement>('[data-gallery-dialog]');
  if (typeof dialog.showModal !== 'function') return;
  const items = Array.from(section.querySelectorAll<HTMLElement>('[data-gallery-item]'));
  const image = find<HTMLImageElement>('[data-gallery-full-image]');
  const videoContainer = find<HTMLElement>('[data-gallery-video-container]');
  const viewerVideoLabel = section.dataset.viewerVideoLabel ?? '';
  const viewerPhotoLabel = section.dataset.viewerPhotoLabel ?? '';
  const viewerVideoAria = section.dataset.viewerVideoAria ?? '';
  const captionLanguageLabel = section.dataset.captionLanguageLabel ?? '';
  const title = find<HTMLElement>('[data-gallery-viewer-title]');
  const count = find<HTMLElement>('[data-gallery-viewer-count]');
  const error = find<HTMLElement>('[data-gallery-error]');
  const original = find<HTMLAnchorElement>('[data-gallery-original]');
  const viewerPrevious = find<HTMLButtonElement>('[data-gallery-viewer-prev]');
  const viewerNext = find<HTMLButtonElement>('[data-gallery-viewer-next]');
  let current = 0;
  let trigger: HTMLElement | undefined;
  let previousOverflow = '';
  let viewerVideo: HTMLVideoElement | null = null;

  const clearMedia = () => {
    viewerVideo?.pause();
    viewerVideo?.remove();
    viewerVideo = null;
    image.hidden = true;
    image.removeAttribute('src');
    error.hidden = true;
  };
  const show = (index: number) => {
    current = Math.max(0, Math.min(items.length - 1, index));
    const item = items[current];
    clearMedia();
    title.textContent = item.dataset.title ?? '';
    count.textContent = `${item.dataset.video ? viewerVideoLabel : viewerPhotoLabel} · ${current + 1} / ${items.length}`;
    viewerPrevious.disabled = current === 0;
    viewerNext.disabled = current === items.length - 1;
    original.href = item.dataset.video ?? item.dataset.image ?? (item instanceof HTMLAnchorElement ? item.href : '#');
    if (item.dataset.video) {
      const video = document.createElement('video');
      video.className = 'gallery-viewer-video';
      video.controls = true;
      video.playsInline = true;
      video.preload = 'metadata';
      video.poster = item.dataset.image ?? '';
      video.setAttribute('aria-label', item.dataset.title ?? viewerVideoAria);
      video.src = item.dataset.video;
      video.addEventListener('error', onError);
      if (item.dataset.captions) {
        const caption = document.createElement('track');
        caption.kind = 'captions';
        caption.src = item.dataset.captions;
        caption.srclang = item.dataset.captionsLang ?? 'fr';
        caption.label = item.dataset.captionsLabel ?? captionLanguageLabel;
        caption.default = true;
        video.append(caption);
      }
      viewerVideo = video;
      videoContainer.append(video);
      // User-initiated only; native controls remain available if play is blocked.
      void video.play().catch(() => {});
    } else {
      image.alt = item.dataset.alt ?? '';
      image.src = item.dataset.image ?? (item instanceof HTMLAnchorElement ? item.href : '');
      image.hidden = false;
    }
  };
  items.forEach((item, index) => {
    item.addEventListener('click', (event) => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
      event.preventDefault();
      trigger = item;
      previousOverflow = document.documentElement.style.overflow;
      dialog.showModal();
      document.documentElement.style.overflow = 'hidden';
      show(index);
    });
    if (item.dataset.inlineVideo) {
      item.addEventListener('keydown', (event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        trigger = item;
        previousOverflow = document.documentElement.style.overflow;
        dialog.showModal();
        document.documentElement.style.overflow = 'hidden';
        show(index);
      });
    }
  });
  const onError = () => {
    if (!dialog.open) return;
    image.hidden = true;
    if (viewerVideo) viewerVideo.hidden = true;
    error.hidden = false;
    error.setAttribute('role', 'status');
  };
  image.addEventListener('error', onError);
  viewerPrevious.addEventListener('click', () => show(current - 1));
  viewerNext.addEventListener('click', () => show(current + 1));
  find<HTMLButtonElement>('[data-gallery-close]').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (event) => {
    if (event.target !== dialog) return;
    const bounds = dialog.getBoundingClientRect();
    if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) dialog.close();
  });
  dialog.addEventListener('keydown', (event) => {
    // Preserve native video seek/volume keyboard shortcuts.
    if (event.target === viewerVideo || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
    event.preventDefault();
    show(current + (event.key === 'ArrowRight' ? 1 : -1));
  });
  dialog.addEventListener('close', () => {
    clearMedia();
    document.documentElement.style.overflow = previousOverflow;
    trigger?.focus({ preventScroll: true });
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) viewerVideo?.pause();
  });
}
