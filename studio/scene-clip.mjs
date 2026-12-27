// SPDX-License-Identifier: MIT
import { validateSceneKeys, keyValues } from './scene-motion.mjs';

export const sceneAsset = /^[a-f0-9]{64}\.glb$/;
export const MAX_SCENE_FRAMES = 1440;
export const sceneQualities = [4, 8, 16, 32, 64];
export const sceneDefaults = {
  version: 1, provider: 'cobalt3d', environment: 'studio', animation: -1, sourceFrames: 72,
  camera: { yawDegrees: 0, endYawDegrees: 0, zoom: 1 }, shutterFrames: .5, samples: 8,
};

const within = (value, min, max) => Number.isFinite(value) && value >= min && value <= max;
const fields = (value, names) => value && typeof value === 'object' && !Array.isArray(value) &&
  Object.keys(value).every(key => names.includes(key));

export function validateScene(scene, frames = scene?.sourceFrames) {
  if (!fields(scene, [...Object.keys(sceneDefaults), 'asset', 'build', 'variants', 'seed', 'modelKeys']) ||
      typeof scene.build !== 'string' || !/^[a-f0-9]{64}$/.test(scene.build) ||
      scene.version !== 1 || scene.provider !== 'cobalt3d' ||
      typeof scene.asset !== 'string' || !sceneAsset.test(scene.asset) ||
      !['studio','pond'].includes(scene.environment) || !Number.isInteger(scene.animation) || !within(scene.animation, -1, 127) ||
      !Number.isInteger(scene.sourceFrames) || !within(scene.sourceFrames, 1, MAX_SCENE_FRAMES) ||
      scene.sourceFrames !== frames || !sceneQualities.includes(scene.samples) ||
      (scene.environment === 'pond' && scene.shutterFrames !== 0) ||
      !within(scene.shutterFrames, 0, 1)) throw new Error('Invalid 3D scene, animation, quality or duration.');
  if (scene.seed !== undefined && (!Number.isInteger(scene.seed) || !within(scene.seed,0,65535)))
    throw new Error('Choose a sampling seed from 0 to 65535.');
  if (scene.modelKeys?.length && scene.environment==='pond') throw new Error('Remove model keys before switching to the pond.');
  validateSceneKeys(scene.modelKeys,'model');
  validateCamera(scene.camera);
  if (scene.variants !== undefined) {
    if (!Array.isArray(scene.variants) || scene.variants.length > 8) throw new Error('Invalid camera variants.');
    const seen = new Set();
    for (const variant of scene.variants) {
      if (!fields(variant, ['name','camera']) || typeof variant.name !== 'string' || !variant.name.trim() ||
          variant.name.length > 60 || seen.has(variant.name)) throw new Error('Give each camera a unique name.');
      seen.add(variant.name);
      validateCamera(variant.camera);
    }
  }
  return scene;
}

function validateCamera(c) {
  if (!fields(c, [...Object.keys(sceneDefaults.camera),'keys']) || !within(c.yawDegrees, -360, 360) ||
      !within(c.endYawDegrees, -360, 360) || !within(c.zoom, .25, 4))
    throw new Error('Invalid 3D camera.');
  validateSceneKeys(c.keys,'camera');
}

export function sceneForModel({ asset, build, animations }, index = animations[0]?.index ?? -1) {
  const clip = animations.find(a => a.index === index);
  return validateScene({ ...sceneDefaults, asset, build, camera: { ...sceneDefaults.camera }, animation: index,
    sourceFrames: Math.min(MAX_SCENE_FRAMES, clip?.frames ?? sceneDefaults.sourceFrames) });
}

export function sceneFit({ width, height }, maxWidth = 4096) {
  const scale = Math.min(1, maxWidth / width, 4096 / height, Math.sqrt(8294400 / (width * height)));
  const fit = v => Math.max(2, Math.floor(v * scale / 2) * 2);
  return { width: fit(width), height: fit(height) };
}

export function sceneIdentity(scene) {
  const { asset, version, provider, build, animation, sourceFrames, camera, shutterFrames, samples } = validateScene(scene);
  const identity = [version,provider,build,scene.environment,asset,animation,sourceFrames,camera.yawDegrees,
    camera.endYawDegrees,camera.zoom,shutterFrames,samples];
  if (scene.seed || camera.keys?.length || scene.modelKeys?.length)
    identity.push(scene.seed ?? 0,keyValues(camera.keys,'camera'),keyValues(scene.modelKeys,'model'));
  return JSON.stringify(identity);
}
