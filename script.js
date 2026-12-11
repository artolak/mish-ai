// Turn a wheel gesture into one full-screen transition, including trackpad inertia.
const sections = [...document.querySelectorAll('main > .screen')];
const carouselControls = new Map();
const videoModal = document.querySelector('#video-modal');
let wheelTotal = 0;
let lastWheelTime = 0;
let wheelLockedUntil = 0;
let lastWheelEventAt = -Infinity;
let wheelGestureHandled = false;
let wheelGestureHandledAt = -Infinity;
let wheelGesturePeak = 0;
let wheelGestureDirection = 0;
let recentWheelMagnitudes = [];
let verticalFrame = 0;

function scrollToSection(section) {
  cancelAnimationFrame(verticalFrame);
  const start = scrollY;
  const destination = section.offsetTop;
  const startedAt = performance.now();
  const duration = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 200;
  document.documentElement.classList.add('is-section-scrolling');
  function tick(now) {
    const progress = duration ? Math.min(1, (now - startedAt) / duration) : 1;
    const eased = 1 - Math.pow(1 - progress, 3);
    window.scrollTo({ top: start + (destination - start) * eased, behavior: 'instant' });
    if (progress < 1) verticalFrame = requestAnimationFrame(tick);
    else {
      verticalFrame = 0;
      document.documentElement.classList.remove('is-section-scrolling');
      scheduleMenuUpdate();
    }
  }
  verticalFrame = requestAnimationFrame(tick);
}

const floatingMenu = document.querySelector('.floating-menu');
const menuLinks = [...floatingMenu.querySelectorAll('a')];
let menuFrame = 0;
const menuViewport = floatingMenu.querySelector('.menu-viewport');
const menuTrack = floatingMenu.querySelector('.menu-track');
const menuLeft = floatingMenu.querySelector('.menu-scroll-left');
const menuRight = floatingMenu.querySelector('.menu-scroll-right');
let lastMenuSection = null;
let lastActiveSection = null;
function updateMenuEdges() {
  menuLeft.hidden = menuViewport.scrollLeft <= 1;
  menuRight.hidden = menuViewport.scrollLeft >= menuViewport.scrollWidth - menuViewport.clientWidth - 1;
}
menuViewport.addEventListener('scroll', updateMenuEdges, {passive:true});
menuLeft.addEventListener('click', () => menuViewport.scrollBy({left:-menuViewport.clientWidth * .65,behavior:'smooth'}));
menuRight.addEventListener('click', () => menuViewport.scrollBy({left:menuViewport.clientWidth * .65,behavior:'smooth'}));

function updateMenu() {
  menuFrame = 0;
  if (videoModal.open || document.documentElement.classList.contains('video-open')) return;
  const current = sections.reduce((nearest, section, index) =>
    Math.abs(section.offsetTop - scrollY) < Math.abs(sections[nearest].offsetTop - scrollY) ? index : nearest, 0);
  if (lastActiveSection !== sections[current]) {
    lastActiveSection?.classList.remove('is-active-case');
    lastActiveSection = sections[current];
    if (lastActiveSection.hasAttribute('data-carousel')) lastActiveSection.classList.add('is-active-case');
    carouselControls.get(lastActiveSection)?.enter();
  }
  const visible = sections[current].hasAttribute('data-carousel');
  floatingMenu.classList.toggle('is-visible', visible);
  floatingMenu.inert = !visible;
  floatingMenu.setAttribute('aria-hidden', String(!visible));
  menuLinks.forEach((link, index) => {
    if (link.hash === '#' + sections[current].id) link.setAttribute('aria-current', 'location');
    else link.removeAttribute('aria-current');
  });
  const activeLink = menuLinks.find(link => link.hash === '#' + sections[current].id);
  if (!activeLink) return;
  menuTrack.style.setProperty('--selection-x', `${activeLink.offsetLeft}px`);
  menuTrack.style.setProperty('--selection-width', `${activeLink.offsetWidth}px`);
  if (lastMenuSection !== sections[current].id) {
    lastMenuSection = sections[current].id;
    menuViewport.scrollTo({left:activeLink.offsetLeft - (menuViewport.clientWidth-activeLink.offsetWidth)/2,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
  }
  updateMenuEdges();
}
function scheduleMenuUpdate() {
  if (!menuFrame) menuFrame = requestAnimationFrame(updateMenu);
}
window.addEventListener('scroll', scheduleMenuUpdate, { passive: true });
window.addEventListener('resize', scheduleMenuUpdate);
window.addEventListener('pageshow', scheduleMenuUpdate);
new ResizeObserver(() => {lastMenuSection = null; scheduleMenuUpdate();}).observe(floatingMenu);
document.fonts.ready.then(scheduleMenuUpdate);
menuLinks.forEach((link) => link.addEventListener('click', (event) => {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  const target = document.querySelector(link.hash);
  carouselControls.get(target)?.enter();
  wheelTotal = 0;
  wheelLockedUntil = performance.now() + 200;
  if (location.hash !== link.hash) history.pushState(null, '', link.hash);
  scrollToSection(target);
  if (target === sections[0]) link.blur();
}));
updateMenu();

window.addEventListener('wheel', (event) => {
  if (videoModal.open) {
    event.preventDefault();
    return;
  }
  if (event.ctrlKey || event.target?.closest?.('.floating-menu') || (!event.deltaY && !event.deltaX)) return;
  const horizontal = Math.abs(event.deltaX) > Math.abs(event.deltaY);
  event.preventDefault();
  const now = performance.now();
  const delta = (horizontal ? event.deltaX : event.deltaY) * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? innerHeight : 1);
  const directionChanged = Math.sign(delta) !== wheelGestureDirection;
  if (now - lastWheelEventAt >= 180 || directionChanged) {
    wheelGestureHandled = false;
    wheelGesturePeak = 0;
    wheelTotal = 0;
    recentWheelMagnitudes = [];
  }
  lastWheelEventAt = now;
  wheelGestureDirection = Math.sign(delta);
  wheelGesturePeak = Math.max(wheelGesturePeak, Math.min(120, Math.abs(delta)));
  recentWheelMagnitudes.push(Math.abs(delta));
  if (recentWheelMagnitudes.length > 4) recentWheelMagnitudes.shift();
  const steadyInput = recentWheelMagnitudes.length === 4 && Math.abs(delta) >= 5 &&
    Math.min(...recentWheelMagnitudes) >= Math.max(...recentWheelMagnitudes) * 0.85;
  // Keep short gestures and fading inertia to one transition. Sustained rotation
  // can advance again after a fixed interval, without waiting for silence.
  const sustainedInput = now - wheelGestureHandledAt >= 400 &&
    (Math.abs(delta) >= wheelGesturePeak * 0.75 || steadyInput);
  if (wheelGestureHandled && !sustainedInput) return;
  if (now < wheelLockedUntil) {
    return;
  }
  if (now - lastWheelTime > 180 || Math.sign(delta) !== Math.sign(wheelTotal)) wheelTotal = 0;
  lastWheelTime = now;
  wheelTotal += delta;
  if (Math.abs(wheelTotal) < 20) return;
  wheelGestureHandled = true;
  wheelGestureHandledAt = now;

  const current = sections.reduce((nearest, section, index) =>
    Math.abs(section.offsetTop - scrollY) < Math.abs(sections[nearest].offsetTop - scrollY) ? index : nearest, 0);
  const direction = Math.sign(wheelTotal);
  const target = Math.max(0, Math.min(sections.length - 1, current + direction));
  wheelTotal = 0;
  wheelLockedUntil = now + 200;
  const carousel = carouselControls.get(sections[current]);
  if (carousel?.step(direction)) {
    wheelLockedUntil = now + 200;
    return;
  }
  if (horizontal) { wheelLockedUntil = now + 100; return; }
  if (target !== current) carouselControls.get(sections[target])?.enter(direction);
  scrollToSection(sections[target]);
}, { passive: false });

document.querySelectorAll('[data-carousel]').forEach((carousel) => {
  const track = carousel.querySelector('.carousel-track');
  const slides = [...track.children];
  const status = carousel.querySelector('.carousel-status');
  let index = 0;
  let drag = null;
  let suppressClickUntil = 0;
  const preparedImages = new WeakSet();

  function prepareSlides() {
    // Prepare nearby slides ahead of the gesture, without fetching every case.
    slides.slice(Math.max(0, index - 1), index + 2).forEach((slide) => {
      slide.querySelectorAll('img').forEach((image) => {
        if (preparedImages.has(image)) return;
        preparedImages.add(image);
        image.decoding = 'async';
        image.loading = 'eager';
        image.decode().catch(() => { preparedImages.delete(image); });
      });
    });
  }

  function maxOffset() {
    const inset = parseFloat(getComputedStyle(track).left);
    return Math.max(0, track.scrollWidth - carousel.clientWidth + inset * 2);
  }

  function render() {
    // Keep a glimpse of the adjacent slide at each end, as in the mockups.
    const inset = parseFloat(getComputedStyle(track).left);
    const maxOffset = Math.max(0, track.scrollWidth - carousel.clientWidth + inset * 2);
    const offset = index === slides.length - 1
      ? maxOffset
      : Math.max(0, slides[index].offsetLeft - inset * 4.75);
    track.style.transform = `translateX(${-offset}px)`;
    slides.forEach((slide, i) => { slide.inert = i !== index; });
    status.textContent = `Слайд ${index + 1} из ${slides.length}`;
    if (carousel.classList.contains('is-active-case')) prepareSlides();
  }

  function go(delta) {
    const oldIndex = index;
    index = Math.max(0, Math.min(slides.length - 1, index + delta));
    render();
    return index !== oldIndex;
  }
  carouselControls.set(carousel, {
    prepare: prepareSlides,
    step: (direction) => drag ? true : go(direction),
    enter() {
      index = 0;
      render();
    }
  });

  carousel.addEventListener('dragstart', (event) => event.preventDefault());
  carousel.addEventListener('pointerdown', (event) => {
    if (event.pointerType !== 'mouse' || event.button !== 0 || drag ||
        event.target.closest('a, button, input, textarea, select')) return;
    const transform = new DOMMatrixReadOnly(getComputedStyle(track).transform);
    drag = { id: event.pointerId, startX: event.clientX, dx: 0, offset: -transform.m41 };
    carousel.classList.add('is-dragging');
    // Freeze any ongoing slide transition at its current visual position.
    track.style.transform = `translateX(${-drag.offset}px)`;
    carousel.setPointerCapture(event.pointerId);
    event.preventDefault();
  });
  carousel.addEventListener('pointermove', (event) => {
    if (!drag || event.pointerId !== drag.id) return;
    drag.dx = event.clientX - drag.startX;
    const limit = maxOffset();
    let offset = drag.offset - drag.dx;
    // Add resistance at the first and last slides instead of exposing empty space.
    if (offset < 0) offset *= 0.15;
    if (offset > limit) offset = limit + (offset - limit) * 0.15;
    track.style.transform = `translateX(${-offset}px)`;
  });
  function finishDrag(event) {
    if (!drag || event.pointerId !== drag.id) return;
    const { dx, id } = drag;
    drag = null;
    carousel.classList.remove('is-dragging');
    if (carousel.hasPointerCapture(id)) carousel.releasePointerCapture(id);
    if (Math.abs(dx) > 5) suppressClickUntil = performance.now() + 300;
    if (event.type === 'pointerup' && Math.abs(dx) >= Math.min(60, carousel.clientWidth * 0.05)) {
      go(dx < 0 ? 1 : -1);
    } else {
      render();
    }
  }
  carousel.addEventListener('pointerup', finishDrag);
  carousel.addEventListener('pointercancel', finishDrag);
  carousel.addEventListener('lostpointercapture', finishDrag);
  carousel.addEventListener('click', (event) => {
    if (performance.now() < suppressClickUntil) {
      event.preventDefault();
      event.stopPropagation();
    }
  }, true);
  carousel.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      go(event.key === 'ArrowRight' ? 1 : -1);
    }
  });
  new ResizeObserver(render).observe(carousel);
  render();
});

const nearbyCases = new IntersectionObserver((entries) => {
  entries.forEach((entry) => {
    if (entry.isIntersecting) carouselControls.get(entry.target)?.prepare();
  });
}, { rootMargin: '50% 0px' });
carouselControls.forEach((control, carousel) => nearbyCases.observe(carousel));

const videoStage = videoModal.querySelector('.video-stage');
const videoPrevious = videoModal.querySelector('.video-previous');
const videoNext = videoModal.querySelector('.video-next');
const videoStatus = videoModal.querySelector('.video-status');
let videoOpener = null;
let videoScrollPosition = 0;
let videoPlaylist = [];
let videoIndex = 0;

function vimeoEmbedUrl(href) {
  const url = new URL(href, location.href);
  if (!['vimeo.com', 'www.vimeo.com', 'player.vimeo.com'].includes(url.hostname)) return null;
  const match = url.pathname.match(/(?:^|\/)(\d+)(?:\/([a-zA-Z0-9]+))?\/?$/);
  if (!match) return null;
  const embed = new URL(`https://player.vimeo.com/video/${match[1]}`);
  // Preserve the privacy hash for existing unlisted Vimeo links.
  const privacyHash = url.searchParams.get('h') || match[2];
  if (privacyHash) embed.searchParams.set('h', privacyHash);
  embed.searchParams.set('autoplay', '1');
  embed.searchParams.set('dnt', '1');
  return embed.href;
}

function renderVideo() {
  const link = videoPlaylist[videoIndex];
  const iframe = document.createElement('iframe');
  iframe.src = vimeoEmbedUrl(link.href);
  const caseTitle = link.closest('[data-carousel]')?.querySelector('h2')?.textContent;
  iframe.title = `Видео — ${caseTitle || 'Mish'}`;
  iframe.allow = 'autoplay; fullscreen; picture-in-picture; encrypted-media';
  iframe.allowFullscreen = true;
  iframe.referrerPolicy = 'strict-origin-when-cross-origin';
  // Replacing the iframe stops the previous video before loading the next one.
  videoStage.replaceChildren(iframe);
  const multiple = videoPlaylist.length > 1;
  videoModal.classList.toggle('has-playlist', multiple);
  videoPrevious.hidden = !multiple || videoIndex === 0;
  videoNext.hidden = !multiple || videoIndex === videoPlaylist.length - 1;
  videoStatus.textContent = multiple ? `Видео ${videoIndex + 1} из ${videoPlaylist.length}` : '';
  if (document.activeElement === videoNext && videoNext.hidden) videoPrevious.focus({ preventScroll: true });
  if (document.activeElement === videoPrevious && videoPrevious.hidden) videoNext.focus({ preventScroll: true });
}

function changeVideo(direction) {
  const nextIndex = Math.max(0, Math.min(videoPlaylist.length - 1, videoIndex + direction));
  if (nextIndex === videoIndex) return;
  videoIndex = nextIndex;
  renderVideo();
}

document.addEventListener('click', (event) => {
  if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  const link = event.target.closest('a[href]');
  if (!link) return;
  const embedUrl = vimeoEmbedUrl(link.href);
  if (!embedUrl) return;
  event.preventDefault();
  videoOpener = link;
  videoScrollPosition = scrollY;
  cancelAnimationFrame(verticalFrame);
  verticalFrame = 0;
  document.documentElement.classList.remove('is-section-scrolling');
  wheelTotal = 0;
  videoPlaylist = link.closest('#strophie')
    ? [...document.querySelectorAll('#strophie a[href]')].filter(item => vimeoEmbedUrl(item.href))
    : [link];
  videoIndex = videoPlaylist.indexOf(link);
  renderVideo();
  document.documentElement.style.setProperty('--video-scroll-top', `${-videoScrollPosition}px`);
  document.documentElement.classList.add('video-open');
  if (!videoModal.open) videoModal.showModal();
});

videoModal.querySelector('.video-close').addEventListener('click', () => videoModal.close());
videoPrevious.addEventListener('click', () => changeVideo(-1));
videoNext.addEventListener('click', () => changeVideo(1));
document.addEventListener('keydown', (event) => {
  if (!videoModal.open) return;
  if (['PageDown', 'PageUp', 'Home', 'End', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key)) {
    event.preventDefault();
    event.stopPropagation();
    if (event.key === 'ArrowLeft') changeVideo(-1);
    if (event.key === 'ArrowRight') changeVideo(1);
  }
}, true);
videoModal.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    event.preventDefault();
    videoModal.close();
  }
});
videoModal.addEventListener('click', (event) => {
  if (event.target !== videoModal) return;
  const bounds = videoModal.getBoundingClientRect();
  if (event.clientX < bounds.left || event.clientX > bounds.right ||
      event.clientY < bounds.top || event.clientY > bounds.bottom) videoModal.close();
});
videoModal.addEventListener('close', () => {
  // Removing the iframe stops playback and unloads the player immediately.
  videoStage.replaceChildren();
  videoPlaylist = [];
  videoIndex = 0;
  videoPrevious.hidden = true;
  videoNext.hidden = true;
  videoModal.classList.remove('has-playlist');
  videoStatus.textContent = '';
  document.documentElement.classList.remove('video-open');
  document.documentElement.style.removeProperty('--video-scroll-top');
  window.scrollTo({ top: videoScrollPosition, behavior: 'instant' });
  wheelTotal = 0;
  wheelGestureHandled = false;
  lastWheelEventAt = -Infinity;
  if (videoOpener?.isConnected) videoOpener.focus({ preventScroll: true });
  videoOpener = null;
});
