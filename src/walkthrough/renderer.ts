import {
  CROSSFADE_SEC,
  type WalkthroughProject,
  type WalkthroughScene,
} from "./config";

export type LoadedAssetsMap = Map<string, HTMLImageElement>;

function clamp(v: number, min = 0, max = 1): number {
  return Math.max(min, Math.min(max, v));
}

function easeOutCubic(t: number): number {
  const x = clamp(t);
  return 1 - Math.pow(1 - x, 3);
}

function easeInOutCubic(t: number): number {
  const x = clamp(t);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

function easeOutQuart(t: number): number {
  const x = clamp(t);
  return 1 - Math.pow(1 - x, 4);
}

export async function loadProjectAssets(
  project: WalkthroughProject,
  existingMap?: LoadedAssetsMap
): Promise<LoadedAssetsMap> {
  const urls = new Set<string>();
  if (project.logoSrc) urls.add(project.logoSrc);
  if (project.introImageSrc) urls.add(project.introImageSrc);
  if (project.outroImageSrc) urls.add(project.outroImageSrc);
  for (const item of project.mediaItems) {
    if (item.imageSrc) urls.add(item.imageSrc);
  }

  const map: LoadedAssetsMap = new Map(existingMap ?? []);

  const toLoad = Array.from(urls).filter((u) => !map.has(u));

  await Promise.all(
    toLoad.map(
      (url) =>
        new Promise<void>((resolve) => {
          const img = new Image();
          img.crossOrigin = "anonymous";
          img.onload = () => {
            map.set(url, img);
            resolve();
          };
          img.onerror = () => {
            resolve();
          };
          img.src = url;
        })
    )
  );

  return map;
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  width: number,
  height: number,
  scale: number,
  panX: number,
  panY: number,
  alpha = 1,
  filter = "none"
) {
  if (!img.naturalWidth || !img.naturalHeight) return;
  const imgRatio = img.naturalWidth / img.naturalHeight;
  const canvasRatio = width / height;

  let baseW: number;
  let baseH: number;
  if (imgRatio > canvasRatio) {
    baseH = height;
    baseW = height * imgRatio;
  } else {
    baseW = width;
    baseH = width / imgRatio;
  }

  const drawW = baseW * scale;
  const drawH = baseH * scale;
  const slackX = Math.max(0, (drawW - width) * 0.5);
  const slackY = Math.max(0, (drawH - height) * 0.5);

  const dx = (width - drawW) * 0.5 - panX * slackX;
  const dy = (height - drawH) * 0.5 - panY * slackY;

  ctx.save();
  ctx.globalAlpha = clamp(alpha);
  if (filter !== "none") {
    ctx.filter = filter;
  }
  ctx.drawImage(img, dx, dy, drawW, drawH);
  ctx.restore();
}

function drawSceneBackdrop(
  ctx: CanvasRenderingContext2D,
  scene: WalkthroughScene,
  assets: LoadedAssetsMap,
  width: number,
  height: number,
  timeSec: number,
  alpha: number
) {
  const isOutro = scene.category === "outro";
  const img = scene.imageSrc ? assets.get(scene.imageSrc) : undefined;

  const duration = Math.max(0.01, scene.endSec - scene.startSec);
  const progress = clamp((timeSec - scene.startSec) / duration);
  const eased = easeInOutCubic(progress);

  const baseOverscan = scene.minOverscan ?? 1.03;
  const scale =
    (scene.fromScale + (scene.toScale - scene.fromScale) * eased) * baseOverscan;
  const panX = scene.fromPanX + (scene.toPanX - scene.fromPanX) * eased;
  const panY = scene.fromPanY + (scene.toPanY - scene.fromPanY) * eased;

  if (img) {
    const filter = isOutro
      ? "brightness(0.54) contrast(1.06) saturate(1.05)"
      : scene.category === "intro"
        ? "brightness(0.74) contrast(1.05)"
        : "brightness(0.96) contrast(1.03) saturate(1.05)";
    drawCoverImage(ctx, img, width, height, scale, panX, panY, alpha, filter);
  } else {
    ctx.save();
    ctx.globalAlpha = clamp(alpha);
    const grad = ctx.createLinearGradient(0, 0, width, height);
    grad.addColorStop(0, "#1c1917");
    grad.addColorStop(0.55, "#18181b");
    grad.addColorStop(1, "#09090b");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }
}

function drawBrandMark(
  ctx: CanvasRenderingContext2D,
  logo: HTMLImageElement | undefined,
  brandName: string,
  cx: number,
  cy: number,
  targetWidth: number,
  alpha: number,
  withRadialGlow = false
) {
  if (alpha <= 0.005) return;

  ctx.save();
  ctx.globalAlpha = clamp(alpha);

  if (logo && logo.naturalWidth && logo.naturalHeight) {
    const aspect = logo.naturalHeight / logo.naturalWidth;
    const w = targetWidth;
    const h = targetWidth * aspect;

    if (withRadialGlow) {
      const glowR = Math.max(w, h) * 0.92;
      const radial = ctx.createRadialGradient(cx, cy, glowR * 0.1, cx, cy, glowR);
      radial.addColorStop(0, "rgba(9, 9, 11, 0.56)");
      radial.addColorStop(0.6, "rgba(9, 9, 11, 0.24)");
      radial.addColorStop(1, "rgba(9, 9, 11, 0)");
      ctx.fillStyle = radial;
      ctx.beginPath();
      ctx.arc(cx, cy, glowR, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.shadowColor = "rgba(0, 0, 0, 0.55)";
    ctx.shadowBlur = Math.max(8, targetWidth * 0.08);
    ctx.shadowOffsetY = Math.max(2, targetWidth * 0.02);

    ctx.drawImage(logo, cx - w / 2, cy - h / 2, w, h);
  } else {
    // Elegant typographic fallback monogram when no logo PNG is uploaded yet
    const fontSize = Math.max(14, Math.round(targetWidth * 0.22));
    ctx.shadowColor = "rgba(0, 0, 0, 0.65)";
    ctx.shadowBlur = 14;
    ctx.fillStyle = "#ffffff";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = `600 ${fontSize}px "Cormorant Garamond", Georgia, serif`;
    ctx.fillText(brandName || "Your Brand", cx, cy);
  }

  ctx.restore();
}

export function renderWalkthroughFrame(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  rawTimeSec: number,
  assets: LoadedAssetsMap,
  project: WalkthroughProject,
  scenes: WalkthroughScene[]
) {
  if (scenes.length === 0) return;

  const totalDur = Math.max(1, project.totalDurationSec);
  const introEnd = scenes[0].endSec;
  const outroStart = scenes[scenes.length - 1].startSec;

  const timeSec = clamp(rawTimeSec, 0, totalDur);
  const isVertical = height > width;
  const isSquare = Math.abs(width - height) < 4;
  const unit = Math.min(width, height);

  ctx.save();
  ctx.fillStyle = "#09090b";
  ctx.fillRect(0, 0, width, height);

  // Locate active & previous scenes for smooth cross-dissolve
  let activeIndex = scenes.length - 1;
  for (let i = 0; i < scenes.length; i++) {
    const s = scenes[i];
    if (timeSec >= s.startSec && timeSec < s.endSec) {
      activeIndex = i;
      break;
    }
  }

  const activeScene = scenes[activeIndex];
  const prevScene = activeIndex > 0 ? scenes[activeIndex - 1] : null;
  const timeIntoScene = timeSec - activeScene.startSec;

  if (prevScene && timeIntoScene < CROSSFADE_SEC) {
    const blend = easeInOutCubic(timeIntoScene / CROSSFADE_SEC);
    drawSceneBackdrop(ctx, prevScene, assets, width, height, timeSec, 1);
    drawSceneBackdrop(ctx, activeScene, assets, width, height, timeSec, blend);
  } else {
    drawSceneBackdrop(ctx, activeScene, assets, width, height, timeSec, 1);
  }

  // Subtle architectural film vignette
  const vignette = ctx.createRadialGradient(
    width * 0.5,
    height * 0.48,
    unit * 0.25,
    width * 0.5,
    height * 0.5,
    Math.max(width, height) * 0.78
  );
  vignette.addColorStop(0, "rgba(0, 0, 0, 0)");
  vignette.addColorStop(1, "rgba(6, 6, 9, 0.42)");
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, width, height);

  const logo = project.logoSrc ? assets.get(project.logoSrc) : undefined;
  const logoAspect =
    logo && logo.naturalWidth && logo.naturalHeight
      ? logo.naturalHeight / logo.naturalWidth
      : 0.48;

  // Persistent top-right small logo geometry
  const cornerMarginX = isVertical ? width * 0.065 : isSquare ? width * 0.05 : width * 0.042;
  const cornerMarginY = isVertical ? height * 0.042 : isSquare ? height * 0.05 : height * 0.055;
  const cornerLogoW = isVertical ? width * 0.19 : isSquare ? width * 0.145 : width * 0.105;
  const cornerLogoCx = width - cornerMarginX - cornerLogoW * 0.5;
  const cornerLogoCy = cornerMarginY + cornerLogoW * logoAspect * 0.5;

  // Center intro logo geometry
  const introLogoW = isVertical ? width * 0.46 : isSquare ? width * 0.34 : width * 0.23;
  const introCenterCx = width * 0.5;
  const introCenterCy = isVertical ? height * 0.44 : height * 0.44;

  const glideStart = Math.max(0.8, introEnd - 0.65);

  // =========================================================
  // 1. INTRO ANIMATED LOGO (0.0s – introEnd)
  // =========================================================
  if (timeSec < introEnd + 0.05) {
    const introScrimAlpha =
      timeSec < glideStart
        ? 0.55
        : 0.55 * (1 - easeInOutCubic((timeSec - glideStart) / (introEnd - glideStart)));
    const introGrad = ctx.createRadialGradient(
      introCenterCx,
      introCenterCy,
      unit * 0.04,
      introCenterCx,
      introCenterCy,
      Math.max(width, height) * 0.68
    );
    introGrad.addColorStop(0, `rgba(9, 9, 14, ${introScrimAlpha})`);
    introGrad.addColorStop(1, `rgba(9, 9, 14, ${introScrimAlpha * 0.72})`);
    ctx.fillStyle = introGrad;
    ctx.fillRect(0, 0, width, height);

    if (timeSec < glideStart) {
      const enterP = easeOutQuart(clamp((timeSec - 0.12) / 0.95));
      const scale = 0.8 + 0.2 * enterP;
      const liftY = (1 - enterP) * unit * 0.03;
      drawBrandMark(
        ctx,
        logo,
        project.brandName,
        introCenterCx,
        introCenterCy + liftY,
        introLogoW * scale,
        enterP,
        false
      );

      const subEnter = easeOutCubic(clamp((timeSec - 0.8) / 0.6));
      const subFadeStart = Math.max(1.4, glideStart - 0.4);
      const subExit =
        timeSec > subFadeStart
          ? 1 - easeInOutCubic(clamp((timeSec - subFadeStart) / 0.4))
          : 1;
      const subAlpha = subEnter * subExit;

      if (subAlpha > 0.01) {
        const lineY =
          introCenterCy + introLogoW * logoAspect * 0.5 + unit * 0.045;
        const halfRule = unit * (isVertical ? 0.16 : 0.12) * subEnter;

        ctx.save();
        ctx.globalAlpha = subAlpha;
        ctx.strokeStyle = "rgba(249, 115, 22, 0.85)";
        ctx.lineWidth = Math.max(1.5, unit * 0.0025);
        ctx.beginPath();
        ctx.moveTo(introCenterCx - halfRule, lineY);
        ctx.lineTo(introCenterCx + halfRule, lineY);
        ctx.stroke();

        ctx.textAlign = "center";
        ctx.textBaseline = "top";
        ctx.fillStyle = "#ffffff";
        ctx.font = `600 ${Math.round(unit * (isVertical ? 0.038 : 0.032))}px "Plus Jakarta Sans", sans-serif`;
        ctx.fillText(
          project.propertyTagline || project.projectName,
          introCenterCx,
          lineY + unit * 0.024
        );

        const locationCombined = [project.projectName, project.locationLine]
          .filter(Boolean)
          .join(" · ");
        if (locationCombined) {
          ctx.fillStyle = "rgba(228, 228, 231, 0.88)";
          ctx.font = `500 ${Math.round(unit * (isVertical ? 0.028 : 0.022))}px "Plus Jakarta Sans", sans-serif`;
          ctx.fillText(
            locationCombined,
            introCenterCx,
            lineY + unit * (isVertical ? 0.078 : 0.068)
          );
        }
        ctx.restore();
      }
    } else {
      const glideP = easeInOutCubic(
        clamp((timeSec - glideStart) / Math.max(0.1, introEnd - glideStart))
      );
      const curCx = introCenterCx + (cornerLogoCx - introCenterCx) * glideP;
      const curCy = introCenterCy + (cornerLogoCy - introCenterCy) * glideP;
      const curW = introLogoW + (cornerLogoW - introLogoW) * glideP;
      drawBrandMark(
        ctx,
        logo,
        project.brandName,
        curCx,
        curCy,
        curW,
        1,
        glideP > 0.35
      );
    }
  }

  // =========================================================
  // 2. PERSISTENT TOP-RIGHT SMALL LOGO (introEnd – outroStart)
  // =========================================================
  if (timeSec >= introEnd) {
    let cornerAlpha = 1;
    if (!project.keepCornerLogoOnOutro && timeSec >= outroStart) {
      cornerAlpha = 1 - easeInOutCubic(clamp((timeSec - outroStart) / 0.45));
    }
    if (cornerAlpha > 0.01) {
      drawBrandMark(
        ctx,
        logo,
        project.brandName,
        cornerLogoCx,
        cornerLogoCy,
        cornerLogoW,
        cornerAlpha,
        true
      );
    }
  }

  // =========================================================
  // 3. WALKTHROUGH LOWER-THIRD & SCENE CAPTION
  // =========================================================
  const barStart = Math.max(0.5, introEnd - 0.45);
  if (timeSec >= barStart && timeSec < outroStart + 0.45) {
    const barEnter = easeOutCubic(clamp((timeSec - barStart) / 0.55));
    const barExit =
      timeSec > outroStart - 0.3
        ? 1 - easeInOutCubic(clamp((timeSec - (outroStart - 0.3)) / 0.48))
        : 1;
    const barAlpha = barEnter * barExit;

    if (barAlpha > 0.01) {
      const scrimH = isVertical ? height * 0.23 : height * 0.25;
      const bottomScrim = ctx.createLinearGradient(0, height - scrimH, 0, height);
      bottomScrim.addColorStop(0, "rgba(9, 9, 11, 0)");
      bottomScrim.addColorStop(0.55, `rgba(9, 9, 11, ${0.58 * barAlpha})`);
      bottomScrim.addColorStop(1, `rgba(9, 9, 11, ${0.88 * barAlpha})`);
      ctx.fillStyle = bottomScrim;
      ctx.fillRect(0, height - scrimH, width, scrimH);

      if (
        project.showSubtleCaptions &&
        (activeScene.category === "exterior" || activeScene.category === "interior")
      ) {
        const sceneDuration = Math.max(0.2, activeScene.endSec - activeScene.startSec);
        const localT = timeSec - activeScene.startSec;
        const capIn = easeOutCubic(clamp(localT / 0.35));
        const capOut =
          localT > sceneDuration - 0.3
            ? 1 - easeInOutCubic(clamp((localT - (sceneDuration - 0.3)) / 0.3))
            : 1;
        const capAlpha = capIn * capOut * barAlpha;

        if (capAlpha > 0.01) {
          const padX = isVertical ? width * 0.065 : width * 0.045;
          const captionBaseY = isVertical ? height * 0.865 : height * 0.845;
          const slideY = (1 - capIn) * unit * 0.012;

          ctx.save();
          ctx.globalAlpha = capAlpha;
          ctx.textAlign = "left";
          ctx.textBaseline = "bottom";

          ctx.fillStyle = "#fb923c";
          ctx.font = `600 ${Math.round(unit * (isVertical ? 0.024 : 0.018))}px "Plus Jakarta Sans", sans-serif`;
          const kicker = project.projectName
            ? `${activeScene.chapterLabel}  ·  ${project.projectName}`
            : activeScene.chapterLabel;
          ctx.fillText(
            kicker,
            padX,
            captionBaseY - unit * (isVertical ? 0.044 : 0.036) + slideY
          );

          ctx.fillStyle = "#ffffff";
          ctx.font = `600 ${Math.round(unit * (isVertical ? 0.042 : 0.032))}px "Cormorant Garamond", Georgia, serif`;
          ctx.fillText(activeScene.title, padX, captionBaseY + slideY);
          ctx.restore();
        }
      }

      if (project.bottomText.trim()) {
        const contactBarY = isVertical ? height * 0.935 : height * 0.932;
        const ruleY = contactBarY - unit * (isVertical ? 0.044 : 0.038);
        const marginX = isVertical ? width * 0.065 : width * 0.045;

        ctx.save();
        ctx.globalAlpha = barAlpha;

        ctx.strokeStyle = "rgba(255, 255, 255, 0.22)";
        ctx.lineWidth = Math.max(1, unit * 0.0016);
        ctx.beginPath();
        ctx.moveTo(marginX, ruleY);
        ctx.lineTo(width - marginX, ruleY);
        ctx.stroke();

        ctx.strokeStyle = "#f97316";
        ctx.lineWidth = Math.max(2, unit * 0.003);
        ctx.beginPath();
        ctx.moveTo(marginX, ruleY);
        ctx.lineTo(marginX + unit * 0.09, ruleY);
        ctx.stroke();

        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = "#ffffff";
        ctx.shadowColor = "rgba(0, 0, 0, 0.75)";
        ctx.shadowBlur = 10;
        ctx.font = `600 ${Math.round(unit * (isVertical ? 0.034 : 0.028))}px "Plus Jakarta Sans", sans-serif`;
        ctx.fillText(project.bottomText, width * 0.5, contactBarY);
        ctx.restore();
      }
    }
  }

  // =========================================================
  // 4. FINAL END FRAME (outroStart – totalDur)
  // =========================================================
  if (timeSec >= outroStart - 0.05) {
    const outroT = timeSec - outroStart;
    const enterP = easeOutQuart(clamp(outroT / 0.8));

    const overlay = ctx.createLinearGradient(0, 0, 0, height);
    overlay.addColorStop(0, `rgba(9, 9, 13, ${0.58 * enterP})`);
    overlay.addColorStop(0.5, `rgba(12, 10, 14, ${0.68 * enterP})`);
    overlay.addColorStop(1, `rgba(9, 9, 13, ${0.84 * enterP})`);
    ctx.fillStyle = overlay;
    ctx.fillRect(0, 0, width, height);

    const logoCenterY = isVertical ? height * 0.38 : height * 0.38;
    const warmGlow = ctx.createRadialGradient(
      width * 0.5,
      logoCenterY,
      unit * 0.02,
      width * 0.5,
      logoCenterY,
      unit * 0.45
    );
    warmGlow.addColorStop(0, `rgba(234, 88, 12, ${0.18 * enterP})`);
    warmGlow.addColorStop(1, "rgba(234, 88, 12, 0)");
    ctx.fillStyle = warmGlow;
    ctx.fillRect(0, 0, width, height);

    const outroLogoW = isVertical ? width * 0.44 : width * 0.22;
    const logoScale = 0.88 + 0.12 * enterP;
    drawBrandMark(
      ctx,
      logo,
      project.brandName,
      width * 0.5,
      logoCenterY,
      outroLogoW * logoScale,
      enterP,
      false
    );

    const textEnter = easeOutCubic(clamp((outroT - 0.3) / 0.7));
    if (textEnter > 0.01) {
      const logoBottomY = logoCenterY + outroLogoW * logoAspect * 0.5;
      const dividerY = logoBottomY + unit * (isVertical ? 0.05 : 0.045);
      const slide = (1 - textEnter) * unit * 0.024;

      ctx.save();
      ctx.globalAlpha = textEnter;

      const halfDiv = unit * (isVertical ? 0.18 : 0.14) * textEnter;
      ctx.strokeStyle = "rgba(249, 115, 22, 0.9)";
      ctx.lineWidth = Math.max(1.5, unit * 0.0026);
      ctx.beginPath();
      ctx.moveTo(width * 0.5 - halfDiv, dividerY);
      ctx.lineTo(width * 0.5 + halfDiv, dividerY);
      ctx.stroke();

      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.shadowColor = "rgba(0, 0, 0, 0.65)";
      ctx.shadowBlur = 12;

      const kickerText = [project.propertyTagline, project.locationLine]
        .filter(Boolean)
        .join(" · ");
      if (kickerText) {
        ctx.fillStyle = "rgba(251, 146, 60, 0.95)";
        ctx.font = `600 ${Math.round(unit * (isVertical ? 0.026 : 0.02))}px "Plus Jakarta Sans", sans-serif`;
        ctx.fillText(kickerText, width * 0.5, dividerY + unit * 0.032 + slide);
      }

      if (project.outroLine1.trim()) {
        ctx.fillStyle = "#ffffff";
        ctx.font = `700 ${Math.round(unit * (isVertical ? 0.055 : 0.045))}px "Plus Jakarta Sans", sans-serif`;
        ctx.fillText(
          project.outroLine1,
          width * 0.5,
          dividerY + unit * (isVertical ? 0.095 : 0.082) + slide
        );
      }

      if (project.outroLine2.trim()) {
        ctx.fillStyle = "rgba(244, 244, 245, 0.92)";
        ctx.font = `500 ${Math.round(unit * (isVertical ? 0.034 : 0.028))}px "Plus Jakarta Sans", sans-serif`;
        ctx.fillText(
          project.outroLine2,
          width * 0.5,
          dividerY + unit * (isVertical ? 0.185 : 0.155) + slide
        );
      }

      ctx.restore();
    }
  }

  ctx.restore();
}
