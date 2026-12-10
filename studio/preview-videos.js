// SPDX-License-Identifier: MIT
import { hostMediaUrl } from './host.mjs';
import { VIDEO_FPS } from './video-clips.mjs';

export function releaseVideos(players) {
  for (const player of players.values()) {
    player.pause();
    player.removeAttribute('src');
    player.load();
  }
  players.clear();
}

export function syncVideos(players, layers, playing, redraw, error) {
  const cleanup = [];
  for (const [id, player] of players) {
    if (!layers.some(layer => layer.id === id && layer.video.asset === player.dataset.asset)) {
      player.pause();
      player.removeAttribute('src');
      player.load();
      players.delete(id);
    }
  }
  for (const layer of layers) {
    let player = players.get(layer.id);
    if (!player) {
      player = document.createElement('video');
      player.muted = true;
      player.playsInline = true;
      player.preload = 'auto';
      player.dataset.asset = layer.video.asset;
      player.src = hostMediaUrl('/media/videos/' + layer.video.asset);
      players.set(layer.id, player);
    }
    function sync() {
      if (!player.readyState) return;
      const time = (layer.frame + .1) / VIDEO_FPS;
      if (!playing) player.pause();
      if (Math.abs(player.currentTime - time) > (playing && !player.paused ? .1 : .001)) player.currentTime = time;
      if (playing && player.paused) player.play().catch(e => { if (e.name !== 'AbortError') error(e.message); });
      redraw();
    }
    const failed = () => error('Could not load ' + layer.video.name);
    player.addEventListener('loadeddata', sync);
    player.addEventListener('seeked', redraw);
    player.addEventListener('error', failed);
    sync();
    cleanup.push(() => {
      player.removeEventListener('loadeddata', sync);
      player.removeEventListener('seeked', redraw);
      player.removeEventListener('error', failed);
    });
  }
  return () => cleanup.forEach(remove => remove());
}
