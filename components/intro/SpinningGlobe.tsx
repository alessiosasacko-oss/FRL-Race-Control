"use client";

import { useEffect, useRef } from "react";
import { EARTH_TEXTURE } from "@/lib/intro/globe-start";

/** Seconds per turn. */
const TURN_SECONDS = 6;
/** Axial tilt and light direction (top left, slightly in front). */
const TILT = 0.38;
const LIGHT = (() => {
  const vector = [-0.55, -0.45, 0.7];
  const length = Math.hypot(...vector);
  return vector.map((value) => value / length);
})();

let texturePromise: Promise<{ data: Uint8ClampedArray; width: number; height: number }> | null = null;
function loadTexture() {
  texturePromise ??= new Promise((resolve, reject) => {
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.decoding = "async";
    image.onload = () => {
      const width = 1024;
      const height = 512;
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext("2d", { willReadFrequently: true });
      if (!context) return reject(new Error("NO_CANVAS"));
      context.drawImage(image, 0, 0, width, height);
      resolve({ data: context.getImageData(0, 0, width, height).data, width, height });
    };
    image.onerror = () => {
      texturePromise = null;
      reject(new Error("TEXTURE_FAILED"));
    };
    image.src = EARTH_TEXTURE;
  });
  return texturePromise;
}

/**
 * A real rotating earth (orthographic projection of the NASA Blue Marble map,
 * drawn on a canvas): shown while the app or the 3D intro loads, so there is
 * never a black screen. Light from the top left, night side and limb darken.
 */
export default function SpinningGlobe({ className = "" }: { className?: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const context = canvas.getContext("2d");
    if (!context) return;
    const size = Math.max(120, Math.min(520, Math.round(canvas.clientWidth * Math.min(window.devicePixelRatio || 1, 2))));
    canvas.width = size;
    canvas.height = size;
    const radius = size / 2;

    // Placeholder until the map is there: a dark ocean-blue ball.
    const placeholder = context.createRadialGradient(radius * 0.7, radius * 0.6, radius * 0.1, radius, radius, radius);
    placeholder.addColorStop(0, "#1d3b66");
    placeholder.addColorStop(1, "#040a16");
    context.fillStyle = placeholder;
    context.beginPath();
    context.arc(radius, radius, radius, 0, Math.PI * 2);
    context.fill();

    let frame = 0;
    let stopped = false;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    loadTexture().then((texture) => {
      if (stopped) return;
      // Pre-compute, for every pixel on the disc, where it looks on the map and how bright it is.
      const count = size * size;
      const inside = new Uint8Array(count);
      const longitude = new Float32Array(count);
      const row = new Uint32Array(count);
      const shade = new Float32Array(count);
      const cosTilt = Math.cos(TILT);
      const sinTilt = Math.sin(TILT);
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const nx = (x + 0.5 - radius) / radius;
          const ny = (y + 0.5 - radius) / radius;
          const r2 = nx * nx + ny * ny;
          if (r2 > 1) continue;
          const nz = Math.sqrt(1 - r2);
          const index = y * size + x;
          inside[index] = 1;
          // Screen y points down; tip the north pole a little towards the viewer.
          const up = -ny;
          const ty = up * cosTilt + nz * sinTilt;
          const tz = -up * sinTilt + nz * cosTilt;
          const lat = Math.asin(Math.max(-1, Math.min(1, ty)));
          longitude[index] = Math.atan2(nx, tz) / (2 * Math.PI) + 0.5;
          row[index] = Math.min(texture.height - 1, Math.max(0, Math.floor((0.5 - lat / Math.PI) * texture.height))) * texture.width;
          const light = Math.max(0, nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2]);
          const limb = 0.55 + 0.45 * nz;
          // Soft terminator, a little ambient light on the night side.
          shade[index] = Math.min(1.25, (0.06 + 1.15 * Math.pow(light, 0.8)) * limb);
          // Edge anti-aliasing.
          const edge = Math.min(1, (1 - Math.sqrt(r2)) * radius);
          shade[index] *= edge;
        }
      }
      const output = context.createImageData(size, size);
      const pixels = output.data;
      const source = texture.data;
      const width = texture.width;
      const started = performance.now();

      const draw = (now: number) => {
        if (stopped) return;
        const turn = reduce ? 0.12 : ((now - started) / 1000 / TURN_SECONDS) % 1;
        for (let index = 0; index < count; index++) {
          const target = index * 4;
          if (!inside[index]) {
            pixels[target + 3] = 0;
            continue;
          }
          // Eastward rotation: the map moves from left to right.
          let u = longitude[index] - turn;
          if (u < 0) u += 1;
          if (u >= 1) u -= 1;
          const from = (row[index] + Math.min(width - 1, Math.floor(u * width))) * 4;
          const light = shade[index];
          pixels[target] = source[from] * light;
          pixels[target + 1] = source[from + 1] * light;
          pixels[target + 2] = source[from + 2] * light;
          pixels[target + 3] = 255;
        }
        context.putImageData(output, 0, 0);
        if (!reduce) frame = requestAnimationFrame(draw);
      };
      frame = requestAnimationFrame(draw);
    }).catch(() => undefined);

    return () => {
      stopped = true;
      cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`rounded-full ${className}`}
      style={{ boxShadow: "0 0 28px 4px rgba(120,190,255,.30), 0 0 80px 14px rgba(80,150,255,.12)" }}
    />
  );
}
