let youtubeAPI;
export function youtubeErrorMessage(code) {
  const message = {
    2: 'Invalid video ID or player parameters.',
    5: 'The browser could not play this video.',
    100: 'The video is missing, private, or removed.',
    101: 'The owner does not allow this video to play in embeds.',
    150: 'The owner does not allow this video to play in embeds.',
    153: 'YouTube did not receive the required player referral information.',
  }[code] ?? 'YouTube could not play this video in the stage.';
  return 'YouTube'+(Number.isInteger(code)?' '+code:'')+': '+message;
}

function loadAPI() {
  if (globalThis.YT?.Player) return Promise.resolve(globalThis.YT);
  return youtubeAPI ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    const timeout = setTimeout(() => failed(), 12000);
    function failed() {
      clearTimeout(timeout);
      script.remove();
      youtubeAPI = undefined;
      reject(new Error('YouTube player did not load'));
    }
    globalThis.onYouTubeIframeAPIReady = () => {
      clearTimeout(timeout);
      resolve(globalThis.YT);
    };
    script.src = 'https://www.youtube.com/iframe_api';
    script.onerror = failed;
    document.head.append(script);
  });
}

export function createStagePlayer(frame, setStatus) {
  let player, ready = false, closed = false, blocked = false, latest = null, retryable = true;
  const expected = () => latest.position + (latest.playing ? Math.max(0, performance.now() - latest.receivedAt) / 1000 : 0);
  function sync(force = false) {
    if (closed || !ready || !latest) return;
    const duration = player.getDuration();
    const target = Math.min(duration > 0 ? duration : Infinity, expected());
    const time = player.getCurrentTime();
    const state = player.getPlayerState();
    const atEnd = duration > 0 && target >= duration - 0.3;
    if (force || (state === 1 && Math.abs(target - time) > 2)) {
      player.seekTo(target, true);
    }
    if (latest.playing && !atEnd && (!blocked || force) && (force || state === 2 || state === 5 || state === -1)) {
      blocked = false;
      player.playVideo();
    } else if ((!latest.playing || atEnd) && (force || state === 1 || state === 3)) {
      player.pauseVideo();
    }
  }
  function connect() {
    if (closed || !retryable) return;
    retryable = false;
    loadAPI().then(YT => {
      if (closed || !frame.isConnected) return;
      player = new YT.Player(frame, { events: {
        onReady: () => { if (closed) return; ready = true; setStatus(''); sync(true); },
        onAutoplayBlocked: () => { if (closed) return; blocked = true; setStatus('Click Sync to room to allow playback.'); },
        onError: event => { if (closed) return; ready = false; setStatus(youtubeErrorMessage(event.data)); },
        onStateChange: event => { if (!closed && event.data === 1) setStatus(''); },
      } });
    }).catch(() => {
      if (closed) return;
      retryable = true;
      setStatus('YouTube did not load. Click Sync to room to retry.');
    });
  }
  connect();
  const interval = setInterval(() => {
    if (!frame.isConnected) return dispose();
    if (!blocked) sync();
  }, 4000);
  function dispose() {
    if (closed) return;
    closed = true;
    clearInterval(interval);
    player?.destroy?.();
  }
  return {
    update(stage, force = false) {
      const receivedAt = stage.receivedAt ?? performance.now();
      const apply = force || !latest || latest.timelineRevision !== stage.timelineRevision || latest.playing !== stage.playing || Math.abs(expected() - stage.position) > 1.5;
      latest = { ...stage, receivedAt };
      if (apply) sync(true);
    },
    click() { connect(); sync(true); },
    position() { return latest ? expected() : 0; },
    dispose,
  };
}
