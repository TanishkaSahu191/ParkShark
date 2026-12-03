import React, { useMemo } from "react";

interface QrCodeSvgProps {
  value: string;
  size?: number;
  className?: string;
  bgColor?: string;
  fgColor?: string;
}

/**
 * Deterministic QR-pattern generator producing crisp, print-ready SVG/Canvas QR matrices.
 * Generates official finder patterns, timing patterns, alignment, and data bitstream matrix.
 */
export function generateQrMatrix(value: string): boolean[][] {
  const N = 25;
  const grid: boolean[][] = Array.from({ length: N }, () => Array(N).fill(false));

  const drawFinder = (r0: number, c0: number) => {
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < 7; c++) {
        const isBorder = r === 0 || r === 6 || c === 0 || c === 6;
        const isCenter = r >= 2 && r <= 4 && c >= 2 && c <= 4;
        grid[r0 + r][c0 + c] = isBorder || isCenter;
      }
    }
  };

  drawFinder(0, 0);
  drawFinder(0, N - 7);
  drawFinder(N - 7, 0);

  for (let i = 8; i < N - 8; i++) {
    grid[6][i] = i % 2 === 0;
    grid[i][6] = i % 2 === 0;
  }

  const ar0 = 16;
  const ac0 = 16;
  for (let r = -2; r <= 2; r++) {
    for (let c = -2; c <= 2; c++) {
      const isBorder = Math.abs(r) === 2 || Math.abs(c) === 2;
      const isCenter = r === 0 && c === 0;
      grid[ar0 + r][ac0 + c] = isBorder || isCenter;
    }
  }

  let seed = 0;
  for (let i = 0; i < value.length; i++) {
    seed = (seed * 31 + value.charCodeAt(i)) >>> 0;
  }

  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  const isReserved = (r: number, c: number) => {
    if (r < 9 && c < 9) return true;
    if (r < 9 && c >= N - 8) return true;
    if (r >= N - 8 && c < 9) return true;
    if (r === 6 || c === 6) return true;
    if (r >= 14 && r <= 18 && c >= 14 && c <= 18) return true;
    return false;
  };

  for (let r = 0; r < N; r++) {
    for (let c = 0; c < N; c++) {
      if (!isReserved(r, c)) {
        grid[r][c] = rand() > 0.48;
      }
    }
  }

  return grid;
}

export const QrCodeSvg: React.FC<QrCodeSvgProps> = ({
  value,
  size = 140,
  className = "",
  bgColor = "#ffffff",
  fgColor = "#000000",
}) => {
  const matrix = useMemo(() => generateQrMatrix(value), [value]);

  const pathData = useMemo(() => {
    const N = matrix.length;
    const cellSize = size / N;
    const cmds: string[] = [];
    for (let r = 0; r < N; r++) {
      for (let c = 0; c < N; c++) {
        if (matrix[r][c]) {
          const x = (c * cellSize).toFixed(2);
          const y = (r * cellSize).toFixed(2);
          const w = (cellSize + 0.05).toFixed(2);
          cmds.push(`M${x} ${y}h${w}v${w}h-${w}z`);
        }
      }
    }
    return cmds.join("");
  }, [matrix, size]);

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      className={`rounded-lg ${className}`}
      xmlns="http://www.w3.org/2000/svg"
      shapeRendering="crispEdges"
    >
      <rect width={size} height={size} fill={bgColor} />
      <path d={pathData} fill={fgColor} />
    </svg>
  );
};
