import { useEffect, useRef, useState } from 'react';
import { Eye, EyeOff, RotateCcw, ZoomIn, ZoomOut } from 'lucide-react';
import type { CropRect } from '../core/types';

export interface CropViewportProps {
  imageUrl: string;
  naturalWidth: number;
  naturalHeight: number;
  targetAspect: number;
  onCropChange: (crop: CropRect) => void;
  disabled?: boolean;
}

interface CropState {
  x: number;
  y: number;
  zoom: number;
}

const MIN_ZOOM = 1.0;
const MAX_ZOOM = 3.0;

function computeBaseBox(
  naturalWidth: number,
  naturalHeight: number,
  targetAspect: number,
): { baseW: number; baseH: number } {
  const safeW = Math.max(1, naturalWidth);
  const safeH = Math.max(1, naturalHeight);
  const safeAspect = Number.isFinite(targetAspect) && targetAspect > 0
    ? targetAspect
    : safeW / safeH;

  const srcAspect = safeW / safeH;
  if (srcAspect > safeAspect) {
    return {
      baseW: Math.min(safeW, safeH * safeAspect),
      baseH: safeH,
    };
  }
  return {
    baseW: safeW,
    baseH: Math.min(safeH, safeW / safeAspect),
  };
}

function clampCropPosition(
  x: number,
  y: number,
  cropW: number,
  cropH: number,
  naturalWidth: number,
  naturalHeight: number,
): { x: number; y: number } {
  const maxX = Math.max(0, naturalWidth - cropW);
  const maxY = Math.max(0, naturalHeight - cropH);
  return {
    x: Math.max(0, Math.min(maxX, x)),
    y: Math.max(0, Math.min(maxY, y)),
  };
}

function buildCenteredState(
  naturalWidth: number,
  naturalHeight: number,
  targetAspect: number,
): CropState {
  const { baseW, baseH } = computeBaseBox(naturalWidth, naturalHeight, targetAspect);
  return {
    x: Math.max(0, (naturalWidth - baseW) / 2),
    y: Math.max(0, (naturalHeight - baseH) / 2),
    zoom: MIN_ZOOM,
  };
}

function toCropRect(
  state: CropState,
  naturalWidth: number,
  naturalHeight: number,
  targetAspect: number,
): CropRect {
  const { baseW, baseH } = computeBaseBox(naturalWidth, naturalHeight, targetAspect);
  const cropW = baseW / state.zoom;
  const cropH = baseH / state.zoom;
  const clamped = clampCropPosition(
    state.x,
    state.y,
    cropW,
    cropH,
    naturalWidth,
    naturalHeight,
  );
  const x = Math.max(0, Math.min(naturalWidth - 1, Math.round(clamped.x)));
  const y = Math.max(0, Math.min(naturalHeight - 1, Math.round(clamped.y)));
  const width = Math.max(1, Math.min(naturalWidth - x, Math.round(cropW)));
  const height = Math.max(1, Math.min(naturalHeight - y, Math.round(cropH)));
  return { x, y, width, height };
}

export default function CropViewport({
  imageUrl,
  naturalWidth,
  naturalHeight,
  targetAspect,
  onCropChange,
  disabled = false,
}: CropViewportProps) {
  const safeW = Math.max(1, naturalWidth);
  const safeH = Math.max(1, naturalHeight);
  const safeAspect =
    Number.isFinite(targetAspect) && targetAspect > 0
      ? targetAspect
      : safeW / safeH;

  const [state, setState] = useState<CropState>(() =>
    buildCenteredState(safeW, safeH, safeAspect),
  );
  const [showGuide, setShowGuide] = useState<boolean>(true);
  const [isDragging, setIsDragging] = useState<boolean>(false);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    pointerId: number;
    startClientX: number;
    startClientY: number;
    startX: number;
    startY: number;
    cropW: number;
    cropH: number;
    viewW: number;
    viewH: number;
  } | null>(null);
  const onCropChangeRef = useRef(onCropChange);
  onCropChangeRef.current = onCropChange;

  // Reset centered crop whenever the source image or target aspect changes.
  useEffect(() => {
    const centered = buildCenteredState(safeW, safeH, safeAspect);
    setState(centered);
    onCropChangeRef.current(toCropRect(centered, safeW, safeH, safeAspect));
  }, [imageUrl, safeW, safeH, safeAspect]);

  const { baseW, baseH } = computeBaseBox(safeW, safeH, safeAspect);
  const cropW = baseW / state.zoom;
  const cropH = baseH / state.zoom;

  const emitState = (next: CropState) => {
    setState(next);
    onCropChangeRef.current(toCropRect(next, safeW, safeH, safeAspect));
  };

  const handleZoomChange = (nextZoomRaw: number) => {
    if (disabled) return;
    const nextZoom = Math.max(
      MIN_ZOOM,
      Math.min(MAX_ZOOM, Number(nextZoomRaw.toFixed(2))),
    );
    const prevCropW = baseW / state.zoom;
    const prevCropH = baseH / state.zoom;
    const centerX = state.x + prevCropW / 2;
    const centerY = state.y + prevCropH / 2;

    const nextCropW = baseW / nextZoom;
    const nextCropH = baseH / nextZoom;
    const clamped = clampCropPosition(
      centerX - nextCropW / 2,
      centerY - nextCropH / 2,
      nextCropW,
      nextCropH,
      safeW,
      safeH,
    );
    emitState({
      x: clamped.x,
      y: clamped.y,
      zoom: nextZoom,
    });
  };

  const handleReset = () => {
    if (disabled) return;
    emitState(buildCenteredState(safeW, safeH, safeAspect));
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled) return;
    const el = containerRef.current;
    if (!el) return;

    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    e.preventDefault();
    el.setPointerCapture(e.pointerId);
    setIsDragging(true);
    dragRef.current = {
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startX: state.x,
      startY: state.y,
      cropW,
      cropH,
      viewW: rect.width,
      viewH: rect.height,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;

    const dxScreen = e.clientX - drag.startClientX;
    const dyScreen = e.clientY - drag.startClientY;
    const dxSrc = -(dxScreen / drag.viewW) * drag.cropW;
    const dySrc = -(dyScreen / drag.viewH) * drag.cropH;

    const clamped = clampCropPosition(
      drag.startX + dxSrc,
      drag.startY + dySrc,
      drag.cropW,
      drag.cropH,
      safeW,
      safeH,
    );
    emitState({
      x: clamped.x,
      y: clamped.y,
      zoom: state.zoom,
    });
  };

  const handlePointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    dragRef.current = null;
    setIsDragging(false);
    const el = containerRef.current;
    if (el && el.hasPointerCapture(e.pointerId)) {
      el.releasePointerCapture(e.pointerId);
    }
  };

  const imgWidthPercent = (safeW / cropW) * 100;
  const imgHeightPercent = (safeH / cropH) * 100;
  const leftPercent = -(state.x / cropW) * 100;
  const topPercent = -(state.y / cropH) * 100;

  const boxMaxWidth = Math.max(160, Math.min(340, Math.round(380 * safeAspect)));
  const svgH = Math.max(40, Math.round(100 / safeAspect));
  const headRx = Math.min(25, svgH * 0.21);
  const headRy = svgH * 0.22;
  const eyeY = svgH * 0.37;

  const currentRect = toCropRect(state, safeW, safeH, safeAspect);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs text-gray-600">
          拖拽画面调整构图 · 当前选区 {currentRect.width}×{currentRect.height} px
        </span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowGuide((v) => !v)}
            className="inline-flex items-center gap-1 rounded-md border border-gray-200 bg-surface px-2 py-1 text-[11px] font-medium text-gray-600 hover:bg-gray-50"
          >
            {showGuide ? (
              <>
                <EyeOff className="h-3 w-3" />
                隐藏参考线
              </>
            ) : (
              <>
                <Eye className="h-3 w-3" />
                显示参考线
              </>
            )}
          </button>
          <button
            type="button"
            onClick={handleReset}
            disabled={disabled}
            className="inline-flex items-center gap-1 rounded-md border border-gray-200 bg-surface px-2 py-1 text-[11px] font-medium text-gray-600 hover:bg-gray-50 disabled:opacity-50"
          >
            <RotateCcw className="h-3 w-3" />
            重置居中
          </button>
        </div>
      </div>

      {/* Aspect-locked interactive crop viewport */}
      <div className="flex justify-center rounded-xl border border-gray-200 bg-gray-100/70 p-3 sm:p-4">
        <div
          ref={containerRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerEnd}
          onPointerCancel={handlePointerEnd}
          style={{
            width: '100%',
            maxWidth: `${boxMaxWidth}px`,
            aspectRatio: String(safeAspect),
            touchAction: 'none',
          }}
          className={`relative overflow-hidden rounded-lg border-2 border-primary/80 bg-white shadow-xs select-none ${
            disabled
              ? 'cursor-not-allowed opacity-70'
              : isDragging
                ? 'cursor-grabbing'
                : 'cursor-grab'
          }`}
          aria-label="拖拽裁剪人像构图区域"
        >
          <img
            src={imageUrl}
            alt="待裁剪照片"
            draggable={false}
            style={{
              position: 'absolute',
              maxWidth: 'none',
              maxHeight: 'none',
              width: `${imgWidthPercent}%`,
              height: `${imgHeightPercent}%`,
              left: `${leftPercent}%`,
              top: `${topPercent}%`,
              imageOrientation: 'from-image',
            }}
            className="pointer-events-none select-none"
          />

          {showGuide && (
            <svg
              viewBox={`0 0 100 ${svgH}`}
              preserveAspectRatio="none"
              className="pointer-events-none absolute inset-0 h-full w-full"
              aria-hidden="true"
            >
              {/* Rule of thirds */}
              <line
                x1="33.33"
                y1="0"
                x2="33.33"
                y2={svgH}
                stroke="rgba(255,255,255,0.55)"
                strokeWidth="0.4"
              />
              <line
                x1="66.67"
                y1="0"
                x2="66.67"
                y2={svgH}
                stroke="rgba(255,255,255,0.55)"
                strokeWidth="0.4"
              />
              <line
                x1="0"
                y1={svgH * 0.333}
                x2="100"
                y2={svgH * 0.333}
                stroke="rgba(255,255,255,0.55)"
                strokeWidth="0.4"
              />
              <line
                x1="0"
                y1={svgH * 0.667}
                x2="100"
                y2={svgH * 0.667}
                stroke="rgba(255,255,255,0.55)"
                strokeWidth="0.4"
              />

              {/* Head guide ellipse */}
              <ellipse
                cx="50"
                cy={svgH * 0.38}
                rx={headRx}
                ry={headRy}
                fill="none"
                stroke="rgba(29,78,216,0.75)"
                strokeWidth="0.7"
                strokeDasharray="2.5 2"
              />
              {/* Eye alignment guide */}
              <line
                x1="22"
                y1={eyeY}
                x2="78"
                y2={eyeY}
                stroke="rgba(29,78,216,0.65)"
                strokeWidth="0.55"
                strokeDasharray="2 2"
              />
              {/* Shoulder guide */}
              <path
                d={`M 16 ${svgH} Q 22 ${svgH * 0.74} 50 ${svgH * 0.74} Q 78 ${svgH * 0.74} 84 ${svgH}`}
                fill="none"
                stroke="rgba(29,78,216,0.55)"
                strokeWidth="0.6"
                strokeDasharray="2.5 2"
              />
            </svg>
          )}
        </div>
      </div>

      {/* Zoom slider */}
      <div className="flex items-center gap-2.5 rounded-lg border border-gray-200 bg-paper px-3 py-2">
        <button
          type="button"
          onClick={() => handleZoomChange(state.zoom - 0.1)}
          disabled={disabled || state.zoom <= MIN_ZOOM}
          aria-label="缩小"
          className="rounded p-1 text-gray-600 hover:bg-gray-200/60 disabled:opacity-40"
        >
          <ZoomOut className="h-4 w-4" />
        </button>
        <input
          type="range"
          min={MIN_ZOOM}
          max={MAX_ZOOM}
          step={0.05}
          value={state.zoom}
          disabled={disabled}
          onChange={(e) => handleZoomChange(Number(e.target.value))}
          aria-label="裁剪缩放比例"
          className="h-1.5 w-full cursor-pointer accent-primary"
        />
        <button
          type="button"
          onClick={() => handleZoomChange(state.zoom + 0.1)}
          disabled={disabled || state.zoom >= MAX_ZOOM}
          aria-label="放大"
          className="rounded p-1 text-gray-600 hover:bg-gray-200/60 disabled:opacity-40"
        >
          <ZoomIn className="h-4 w-4" />
        </button>
        <span className="w-11 shrink-0 text-right font-mono text-xs text-gray-700">
          {state.zoom.toFixed(2)}x
        </span>
      </div>
    </div>
  );
}
