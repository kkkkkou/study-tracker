/**
 * 霸王龍（T-Rex）五階段成長像素圖與情緒互動渲染器
 *
 * 圖片資源（16-bit 復古像素風透明去背 PNG）：
 * 0 - ./icons/dino/stage-0.png : 霸王龍蛋（孵蛋中）
 * 1 - ./icons/dino/stage-1.png : 霸王龍幼龍（破殼而出）
 * 2 - ./icons/dino/stage-2.png : 少年霸王龍
 * 3 - ./icons/dino/stage-3.png : 成年霸王龍
 * 4 - ./icons/dino/stage-4.png : 究極霸王龍之王
 */

const STAGE_IMAGE_PATHS = [
  './icons/dino/stage-0.png',
  './icons/dino/stage-1.png',
  './icons/dino/stage-2.png',
  './icons/dino/stage-3.png',
  './icons/dino/stage-4.png',
];

export function getStageImagePath(stageIndex) {
  const idx = Math.max(0, Math.min(STAGE_IMAGE_PATHS.length - 1, Number(stageIndex) || 0));
  return STAGE_IMAGE_PATHS[idx];
}

export function renderDinoIllustration(dinoState) {
  const { stageIndex, mood, currentStage } = dinoState;
  const src = getStageImagePath(stageIndex);
  const alt = currentStage?.name || '霸王龍';

  const moodOverlay =
    mood === 'hungry'
      ? `<span class="dino-mood-float hungry" aria-hidden="true">💧 肚餓</span>`
      : mood === 'happy'
      ? `<span class="dino-mood-float happy" aria-hidden="true">✨</span>`
      : '';

  return `
    <div class="dino-sprite-stage mood-${mood} stage-${stageIndex}">
      <div class="dino-aura-ring"></div>
      <img
        src="${src}"
        alt="${alt}"
        class="dino-pixel-img"
        decoding="async"
      />
      ${moodOverlay}
    </div>
  `;
}

export function renderStageThumb(stageIndex, alt = '') {
  const src = getStageImagePath(stageIndex);
  return `<img src="${src}" alt="${alt}" class="codex-thumb-img" decoding="async" />`;
}
