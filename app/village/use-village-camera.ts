"use client";

import { useCallback, useLayoutEffect, useMemo, useState, type CSSProperties } from "react";
import { MIN_VILLAGE_TILE_SIZE, villageCamera, villagePanFocus, type VillageCameraFrame } from "@/lib/village-camera";
import type { Tile } from "@/lib/village";

/** Measure the stationary viewport, never the translated world inside it. */
export function useVillageCamera(pose: Tile, { minTileSize = MIN_VILLAGE_TILE_SIZE }: { minTileSize?: number } = {}) {
  const [element, setElement] = useState<HTMLDivElement | null>(null);
  const [viewport, setViewport] = useState({ width: 0, height: 0 });
  const [manualFocus, setManualFocus] = useState<Tile | null>(null);
  const viewportRef = useCallback((node: HTMLDivElement | null) => { setElement(node); }, []);

  useLayoutEffect(() => {
    if (!element) return;
    let disposed = false;
    const measure = () => {
      if (disposed) return;
      const width = element.clientWidth, height = element.clientHeight;
      setViewport(previous => previous.width === width && previous.height === height ? previous : { width, height });
    };
    measure();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    observer?.observe(element);
    window.addEventListener("resize", measure);
    window.visualViewport?.addEventListener("resize", measure);
    return () => {
      disposed = true;
      observer?.disconnect();
      window.removeEventListener("resize", measure);
      window.visualViewport?.removeEventListener("resize", measure);
    };
  }, [element]);

  const focus = manualFocus ?? pose;
  const camera = useMemo(() => villageCamera({ viewportWidth: viewport.width, viewportHeight: viewport.height, pose: focus, minTileSize }), [viewport.width, viewport.height, focus.x, focus.y, minTileSize]);
  const recenter = useCallback(() => setManualFocus(null), []);
  const panFrom = useCallback((frame: VillageCameraFrame, dx: number, dy: number) => setManualFocus(villagePanFocus(frame, viewport, dx, dy)), [viewport]);
  const worldStyle = useMemo<CSSProperties>(() => ({
    position: "absolute", left: 0, top: 0,
    width: camera.worldWidth, height: camera.worldHeight,
    transform: `translate3d(${camera.translateX}px, ${camera.translateY}px, 0)`,
  }), [camera]);

  return { viewportRef, worldStyle, camera, viewport, recenter, panFrom, lookAt: setManualFocus, following: manualFocus === null, ready: Boolean(element && viewport.width > 0 && viewport.height > 0) };
}
