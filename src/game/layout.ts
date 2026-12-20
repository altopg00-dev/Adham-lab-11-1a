export type GameViewport = { width: number; height: number };

export type ShardPosition = { x: number; y: number };

export type SceneLayout = {
  portrait: boolean;
  groundCenterY: number;
  groundTopY: number;
  playerStart: { x: number; y: number };
  platform: { x: number; y: number; width: number };
  shards: ShardPosition[];
  gate: { x: number; y: number };
};

export function scaleCoordinateBetweenViewports(position: number, previousExtent: number, nextExtent: number): number {
  return position / previousExtent * nextExtent;
}

export function getGameViewport(viewWidth: number, viewHeight: number): GameViewport {
  const portrait = viewHeight > viewWidth;
  const aspect = portrait ? 9 / 16 : 16 / 9;
  const width = portrait ? 540 : 960;
  return { width, height: Math.round(width / aspect) };
}

export function getSceneLayout(width: number, height: number): SceneLayout {
  const portrait = height > width;
  const groundCenterY = height - (portrait ? 35 : 65);
  const groundTopY = groundCenterY - 35;
  const landscapeScaleX = width / 960;
  const landscapeScaleY = height / 540;
  const platform = portrait
    ? { x: width * 0.5, y: groundTopY - 145, width: width * 0.48 }
    : { x: 475 * landscapeScaleX, y: 360 * landscapeScaleY, width: 180 * landscapeScaleX };
  const shards = Array.from({ length: 10 }, (_, index) => ({
    x: portrait ? width * (0.12 + index * 0.084) : (180 + index * 66) * landscapeScaleX,
    y: portrait
      ? (index % 2 === 0 ? groundTopY - 80 : platform.y - 100)
      : (index % 2 === 0 ? 410 : 310) * landscapeScaleY,
  }));

  return {
    portrait,
    groundCenterY,
    groundTopY,
    playerStart: portrait
      ? { x: width * 0.12, y: groundTopY - 75 }
      : { x: 90 * landscapeScaleX, y: groundTopY - 50 },
    platform,
    shards,
    gate: portrait
      ? { x: width - 50, y: groundTopY - 55 }
      : { x: 900 * landscapeScaleX, y: 420 * landscapeScaleY },
  };
}
