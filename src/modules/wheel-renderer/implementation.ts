import {
  TWO_PI,
  resolveSliceAtPointer,
  type WheelSlice,
} from "@/modules/wheel-engine";

export interface ViewportMetrics {
  /** Logical square size in CSS pixels. */
  readonly size: number;
  /** Device pixel ratio (window.devicePixelRatio). */
  readonly dpr: number;
}

export interface WheelRenderState {
  readonly slices: readonly WheelSlice[];
  readonly wheelAngle: number;
  readonly isSpinning: boolean;
  /** Mechanical flapper downward deflection in radians (default 0). */
  readonly flapperAngle?: number;
}

function getContrastingTextColor(hexColor: string): {
  fill: string;
  shadow: string;
} {
  const normalized = hexColor.replace("#", "").trim();
  if (normalized.length !== 6) {
    return { fill: "#F8FAFC", shadow: "rgba(9, 9, 11, 0.45)" };
  }

  const r = Number.parseInt(normalized.slice(0, 2), 16) / 255;
  const g = Number.parseInt(normalized.slice(2, 4), 16) / 255;
  const b = Number.parseInt(normalized.slice(4, 6), 16) / 255;

  const toLinear = (c: number) =>
    c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);

  const luminance =
    0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);

  if (luminance > 0.44) {
    return { fill: "#09090B", shadow: "rgba(255, 255, 255, 0.2)" };
  }
  return { fill: "#F8FAFC", shadow: "rgba(9, 9, 11, 0.5)" };
}

function truncateToWidth(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string {
  if (maxWidth <= 12) return "";
  if (ctx.measureText(text).width <= maxWidth) return text;

  const ellipsis = "…";
  let low = 0;
  let high = text.length;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    const candidate = `${text.slice(0, mid).trimEnd()}${ellipsis}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      low = mid;
    } else {
      high = mid - 1;
    }
  }

  return low > 0 ? `${text.slice(0, low).trimEnd()}${ellipsis}` : "";
}

export function renderWheelFrame(
  canvas: HTMLCanvasElement,
  metrics: ViewportMetrics,
  state: WheelRenderState,
): void {
  const size = Math.max(160, Math.floor(metrics.size));
  const dpr = Math.max(1, metrics.dpr || 1);

  const backingSize = Math.round(size * dpr);
  if (canvas.width !== backingSize || canvas.height !== backingSize) {
    canvas.width = backingSize;
    canvas.height = backingSize;
  }

  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, size, size);

  const cx = size / 2;
  const cy = size / 2;
  const outerMargin = Math.max(24, size * 0.058);
  const bezelRadius = size / 2 - outerMargin;
  const wheelRadius = bezelRadius - Math.max(8, size * 0.018);
  const hubRadius = Math.max(24, wheelRadius * 0.14);

  // 1. Machined outer bezel with studio elevation
  ctx.save();
  ctx.shadowColor = "rgba(0, 0, 0, 0.6)";
  ctx.shadowBlur = Math.max(18, size * 0.045);
  ctx.shadowOffsetY = Math.max(6, size * 0.014);
  ctx.beginPath();
  ctx.arc(cx, cy, bezelRadius, 0, TWO_PI);
  ctx.fillStyle = "#181A20";
  ctx.fill();
  ctx.restore();

  ctx.beginPath();
  ctx.arc(cx, cy, bezelRadius, 0, TWO_PI);
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = "#2C303C";
  ctx.stroke();

  // Inner bezel recess
  ctx.beginPath();
  ctx.arc(cx, cy, wheelRadius + 2, 0, TWO_PI);
  ctx.fillStyle = "#0B0C0F";
  ctx.fill();

  const { slices, wheelAngle } = state;
  const activeSlice = resolveSliceAtPointer(slices, wheelAngle);

  // 2. Empty state dial if no active slices exist
  if (slices.length === 0) {
    ctx.beginPath();
    ctx.arc(cx, cy, wheelRadius, 0, TWO_PI);
    ctx.fillStyle = "#12141A";
    ctx.fill();

    ctx.save();
    ctx.translate(cx, cy);
    for (let i = 0; i < 24; i += 1) {
      const tickAngle = (i / 24) * TWO_PI;
      ctx.save();
      ctx.rotate(tickAngle);
      ctx.beginPath();
      ctx.moveTo(wheelRadius - 12, 0);
      ctx.lineTo(wheelRadius - 4, 0);
      ctx.strokeStyle = "#272A34";
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();

    ctx.fillStyle = "#9498A6";
    ctx.font = `500 ${Math.max(13, Math.round(size * 0.032))}px "Plus Jakarta Sans", system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("Agrega opciones visibles", cx, cy);
    return;
  }

  // 3. Rotating wheel wedges & radial labels
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(wheelAngle);

  for (const slice of slices) {
    ctx.beginPath();
    if (slices.length === 1) {
      ctx.arc(0, 0, wheelRadius, 0, TWO_PI);
    } else {
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, wheelRadius, slice.startAngle, slice.endAngle);
      ctx.closePath();
    }
    ctx.fillStyle = slice.entry.color;
    ctx.fill();

    // Crisp outer rim highlight on the slice currently aligned with 0 rad pointer
    if (activeSlice && activeSlice.entry.id === slice.entry.id) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(
        0,
        0,
        wheelRadius - 2.5,
        slice.startAngle,
        slices.length === 1 ? TWO_PI : slice.endAngle,
      );
      ctx.strokeStyle = "rgba(255, 255, 255, 0.55)";
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.restore();
    }
  }

  // Seam lines between wedges
  if (slices.length > 1) {
    ctx.lineWidth = 1.75;
    ctx.strokeStyle = "#0B0C0F";
    for (const slice of slices) {
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(
        Math.cos(slice.startAngle) * wheelRadius,
        Math.sin(slice.startAngle) * wheelRadius,
      );
      ctx.stroke();
    }
  }

  // Radial labels anchored near the outer rim, upright when aligned at 0 rad
  const outerTextPadding = Math.max(14, wheelRadius * 0.068);
  const innerTextLimit = hubRadius + Math.max(10, wheelRadius * 0.045);
  const maxLabelWidth = wheelRadius - outerTextPadding - innerTextLimit;

  for (const slice of slices) {
    if (slice.sweepAngle < 0.055 || maxLabelWidth <= 20) continue;

    const chordAtMidRadius =
      2 * (wheelRadius * 0.62) * Math.sin(Math.min(Math.PI / 2, slice.sweepAngle / 2));
    const idealFontSize = Math.min(
      Math.max(11, wheelRadius * 0.064),
      Math.max(11, chordAtMidRadius * 0.46),
      16.5,
    );

    if (chordAtMidRadius < 11) continue;

    const { fill, shadow } = getContrastingTextColor(slice.entry.color);

    ctx.save();
    ctx.rotate(slice.midAngle);
    ctx.font = `600 ${Math.round(idealFontSize)}px "Bricolage Grotesque", "Plus Jakarta Sans", system-ui, sans-serif`;
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";

    const fitted = truncateToWidth(ctx, slice.entry.text.trim(), maxLabelWidth);
    if (fitted) {
      ctx.shadowColor = shadow;
      ctx.shadowBlur = 2;
      ctx.shadowOffsetY = 1;
      ctx.fillStyle = fill;
      ctx.fillText(fitted, wheelRadius - outerTextPadding, 0);
    }
    ctx.restore();
  }

  // Machined boundary pins at slice seams
  if (slices.length > 1 && slices.length <= 48) {
    const pinOrbit = wheelRadius - Math.max(5, wheelRadius * 0.025);
    const pinRadius = Math.max(2.2, Math.min(3.4, size * 0.006));
    for (const slice of slices) {
      const px = Math.cos(slice.startAngle) * pinOrbit;
      const py = Math.sin(slice.startAngle) * pinOrbit;
      ctx.beginPath();
      ctx.arc(px, py, pinRadius, 0, TWO_PI);
      ctx.fillStyle = "#F4F4F6";
      ctx.fill();
      ctx.lineWidth = 1;
      ctx.strokeStyle = "rgba(9, 9, 11, 0.75)";
      ctx.stroke();
    }
  }

  ctx.restore();

  // 4. Inner subtle vignette ring around wheel edge
  ctx.beginPath();
  ctx.arc(cx, cy, wheelRadius, 0, TWO_PI);
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = "rgba(9, 9, 11, 0.85)";
  ctx.stroke();

  // 5. Center machined hub cap
  ctx.save();
  ctx.shadowColor = "rgba(0, 0, 0, 0.5)";
  ctx.shadowBlur = 12;
  ctx.beginPath();
  ctx.arc(cx, cy, hubRadius, 0, TWO_PI);
  ctx.fillStyle = "#111216";
  ctx.fill();
  ctx.restore();

  ctx.beginPath();
  ctx.arc(cx, cy, hubRadius, 0, TWO_PI);
  ctx.lineWidth = 1.75;
  ctx.strokeStyle = "#2E323E";
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, cy, hubRadius * 0.66, 0, TWO_PI);
  ctx.fillStyle = "#1A1D24";
  ctx.fill();
  ctx.lineWidth = 1;
  ctx.strokeStyle = "#282C37";
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, cy, Math.max(3.5, hubRadius * 0.16), 0, TWO_PI);
  ctx.fillStyle = activeSlice ? activeSlice.entry.color : "#F4F4F6";
  ctx.fill();

  // 6. Mechanical pointer at 0 radians (right side, pivoted at jewelX, cy)
  const tipX = cx + wheelRadius - Math.max(9, size * 0.022);
  const shoulderX = cx + bezelRadius + Math.max(6, size * 0.014);
  const halfHeight = Math.max(10, size * 0.024);
  const jewelX = shoulderX + halfHeight * 0.2;
  const flapperAngle = state.flapperAngle ?? 0;

  ctx.save();
  ctx.translate(jewelX, cy);
  // Negative rotation tilts a left-pointing needle (-X) downward (+Y) with clockwise wheel motion
  ctx.rotate(-flapperAngle);
  ctx.translate(-jewelX, -cy);

  ctx.shadowColor = "rgba(0, 0, 0, 0.65)";
  ctx.shadowBlur = 10;
  ctx.shadowOffsetY = 3;

  ctx.beginPath();
  ctx.moveTo(tipX, cy);
  ctx.lineTo(shoulderX, cy - halfHeight);
  ctx.arcTo(
    shoulderX + halfHeight * 0.95,
    cy - halfHeight,
    shoulderX + halfHeight * 0.95,
    cy,
    halfHeight * 0.75,
  );
  ctx.arcTo(
    shoulderX + halfHeight * 0.95,
    cy + halfHeight,
    shoulderX,
    cy + halfHeight,
    halfHeight * 0.75,
  );
  ctx.lineTo(shoulderX, cy + halfHeight);
  ctx.closePath();

  ctx.fillStyle = "#F4F4F6";
  ctx.fill();
  ctx.lineWidth = 1.75;
  ctx.strokeStyle = "#09090B";
  ctx.stroke();
  ctx.restore();

  // Stationary pivot pin / indicator jewel synced with the exact slice under 0 rad
  ctx.save();
  ctx.beginPath();
  ctx.arc(jewelX, cy, Math.max(3.5, halfHeight * 0.32), 0, TWO_PI);
  ctx.fillStyle = activeSlice ? activeSlice.entry.color : "#181A20";
  ctx.fill();
  ctx.lineWidth = 1.25;
  ctx.strokeStyle = "#09090B";
  ctx.stroke();

  ctx.restore();
}
