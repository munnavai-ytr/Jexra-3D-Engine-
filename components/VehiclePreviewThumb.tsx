'use client';

import { useEffect, useRef } from 'react';
import { VehicleStyleId } from '@/types/scene';

interface VehiclePreviewThumbProps {
  styleId: VehicleStyleId;
  color: string;
  className?: string;
}

function drawWheel(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number) {
  ctx.fillStyle = '#0F172A';
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#CBD5E1';
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.56, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#334155';
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.22, 0, Math.PI * 2);
  ctx.fill();
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const rad = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

export function VehiclePreviewThumb({
  styleId,
  color,
  className = 'h-16 w-full',
}: VehiclePreviewThumbProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const w = 160;
    const h = 84;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const groundY = 70;
    // Soft ground shadow line
    ctx.fillStyle = '#E2E8F0';
    drawRoundedRect(ctx, 18, groundY - 2, 124, 5, 2.5);
    ctx.fill();

    if (styleId === 'motorcycle') {
      const wr = 13;
      const fx = 114;
      const rx = 46;
      const wy = groundY - wr;

      // Exhaust & Swingarm
      ctx.strokeStyle = '#94A3B8';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(rx - 4, wy + 2);
      ctx.lineTo(74, wy + 2);
      ctx.stroke();

      // Wheels
      drawWheel(ctx, rx, wy, wr);
      drawWheel(ctx, fx, wy, wr);

      // Engine block
      ctx.fillStyle = '#1E293B';
      drawRoundedRect(ctx, 64, wy - 14, 28, 18, 4);
      ctx.fill();

      // Front fork + handlebars
      ctx.strokeStyle = '#CBD5E1';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(fx, wy);
      ctx.lineTo(95, 28);
      ctx.stroke();

      ctx.strokeStyle = '#1E293B';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(91, 28);
      ctx.lineTo(100, 26);
      ctx.stroke();

      // Seat
      ctx.fillStyle = '#0F172A';
      drawRoundedRect(ctx, 48, 38, 28, 8, 4);
      ctx.fill();

      // Painted fuel tank & fenders
      ctx.fillStyle = color;
      drawRoundedRect(ctx, 73, 33, 24, 12, 6);
      ctx.fill();
      drawRoundedRect(ctx, fx - 12, wy - wr - 4, 18, 4, 2);
      ctx.fill();

      // Headlight
      ctx.fillStyle = '#FEF08A';
      ctx.beginPath();
      ctx.arc(105, 34, 4.5, 0, Math.PI * 2);
      ctx.fill();
      return;
    }

    if (styleId === 'bus') {
      const wr = 10.5;
      const wy = groundY - wr;
      // Body
      ctx.fillStyle = color;
      drawRoundedRect(ctx, 18, 18, 124, 44, 7);
      ctx.fill();

      // Roof AC
      ctx.fillStyle = '#CBD5E1';
      drawRoundedRect(ctx, 56, 13, 40, 5, 2.5);
      ctx.fill();

      // Passenger window row + front windshield
      ctx.fillStyle = '#1E3A5F';
      drawRoundedRect(ctx, 24, 24, 92, 16, 3);
      ctx.fill();
      drawRoundedRect(ctx, 122, 23, 18, 20, 3);
      ctx.fill();

      // Door
      ctx.fillStyle = '#334155';
      drawRoundedRect(ctx, 117, 25, 4, 33, 1.5);
      ctx.fill();

      // Bumpers & lights
      ctx.fillStyle = '#1E293B';
      drawRoundedRect(ctx, 16, 56, 128, 5, 2);
      ctx.fill();
      ctx.fillStyle = '#FEF08A';
      drawRoundedRect(ctx, 137, 48, 5, 5, 1.5);
      ctx.fill();
      ctx.fillStyle = '#EF4444';
      drawRoundedRect(ctx, 18, 46, 4, 7, 1);
      ctx.fill();

      drawWheel(ctx, 46, wy, wr);
      drawWheel(ctx, 114, wy, wr);
      return;
    }

    if (styleId === 'truck') {
      const wr = 10.5;
      const wy = groundY - wr;

      // Chassis frame
      ctx.fillStyle = '#0F172A';
      drawRoundedRect(ctx, 16, 52, 126, 8, 2);
      ctx.fill();

      // Cargo box
      ctx.fillStyle = '#F1F5F9';
      drawRoundedRect(ctx, 18, 16, 84, 38, 3);
      ctx.fill();
      ctx.strokeStyle = '#CBD5E1';
      ctx.lineWidth = 1;
      ctx.strokeRect(18.5, 16.5, 83, 37);

      // Exhaust stack
      ctx.fillStyle = '#94A3B8';
      drawRoundedRect(ctx, 103, 18, 3.5, 34, 1.5);
      ctx.fill();

      // Cab
      ctx.fillStyle = color;
      drawRoundedRect(ctx, 108, 24, 34, 30, 5);
      ctx.fill();

      // Cab windshield & window
      ctx.fillStyle = '#1E3A5F';
      drawRoundedRect(ctx, 116, 28, 24, 11, 2.5);
      ctx.fill();

      // Grille & headlights
      ctx.fillStyle = '#1E293B';
      drawRoundedRect(ctx, 138, 41, 4, 10, 1);
      ctx.fill();
      ctx.fillStyle = '#FEF08A';
      drawRoundedRect(ctx, 138, 47, 4, 4, 1);
      ctx.fill();

      // Fuel tank
      ctx.fillStyle = '#CBD5E1';
      drawRoundedRect(ctx, 76, 53, 22, 6, 3);
      ctx.fill();

      drawWheel(ctx, 33, wy, wr);
      drawWheel(ctx, 56, wy, wr);
      drawWheel(ctx, 124, wy, wr);
      return;
    }

    // 4-wheel passenger vehicles (sedan, sports, suv, pickup)
    const wr = styleId === 'sports' ? 11 : 12;
    const wy = groundY - wr;
    const fx = 114;
    const rx = 46;

    // Lower body
    ctx.fillStyle = color;
    if (styleId === 'sports') {
      drawRoundedRect(ctx, 22, 42, 116, 17, 6);
      ctx.fill();
      // Spoiler wing
      ctx.fillStyle = '#1E293B';
      drawRoundedRect(ctx, 22, 34, 14, 3.5, 1.5);
      ctx.fill();
      ctx.fillRect(27, 36, 3, 7);
    } else if (styleId === 'suv') {
      drawRoundedRect(ctx, 22, 38, 116, 21, 6);
      ctx.fill();
    } else if (styleId === 'pickup') {
      drawRoundedRect(ctx, 20, 39, 120, 20, 5);
      ctx.fill();
      // Bed wall liner contrast
      ctx.fillStyle = '#1E293B';
      drawRoundedRect(ctx, 24, 37, 42, 4, 1.5);
      ctx.fill();
    } else {
      drawRoundedRect(ctx, 22, 40, 116, 19, 6);
      ctx.fill();
    }

    // Cabin silhouette
    ctx.fillStyle = color;
    if (styleId === 'sports') {
      ctx.beginPath();
      ctx.moveTo(46, 43);
      ctx.lineTo(62, 29);
      ctx.lineTo(96, 29);
      ctx.lineTo(111, 43);
      ctx.closePath();
      ctx.fill();
    } else if (styleId === 'suv') {
      drawRoundedRect(ctx, 30, 22, 78, 19, 5);
      ctx.fill();
      // Roof rack
      ctx.fillStyle = '#1E293B';
      drawRoundedRect(ctx, 36, 19, 64, 3, 1.5);
      ctx.fill();
    } else if (styleId === 'pickup') {
      drawRoundedRect(ctx, 68, 22, 42, 19, 4);
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.moveTo(44, 41);
      ctx.lineTo(56, 25);
      ctx.lineTo(96, 25);
      ctx.lineTo(111, 41);
      ctx.closePath();
      ctx.fill();
    }

    // Glass windows
    ctx.fillStyle = '#1E3A5F';
    if (styleId === 'sports') {
      ctx.beginPath();
      ctx.moveTo(54, 41);
      ctx.lineTo(64, 31.5);
      ctx.lineTo(93, 31.5);
      ctx.lineTo(106, 41);
      ctx.closePath();
      ctx.fill();
    } else if (styleId === 'suv') {
      drawRoundedRect(ctx, 35, 25, 67, 13, 2.5);
      ctx.fill();
    } else if (styleId === 'pickup') {
      drawRoundedRect(ctx, 73, 25, 32, 13, 2.5);
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.moveTo(50, 39);
      ctx.lineTo(59, 28);
      ctx.lineTo(93, 28);
      ctx.lineTo(105, 39);
      ctx.closePath();
      ctx.fill();
    }

    // Headlight + taillight
    ctx.fillStyle = '#FEF08A';
    drawRoundedRect(ctx, 132, 44, 6, 5, 1.5);
    ctx.fill();
    ctx.fillStyle = '#DC2626';
    drawRoundedRect(ctx, 22, 44, 5, 5, 1.5);
    ctx.fill();

    // Wheels
    drawWheel(ctx, rx, wy, wr);
    drawWheel(ctx, fx, wy, wr);
  }, [styleId, color]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={className}
    />
  );
}
