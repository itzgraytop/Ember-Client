import React, { useEffect, useRef, useState } from 'react';

interface MinecraftAvatarProps {
  uuid?: string | null;
  username?: string | null;
  skinUrl?: string | null;
  size?: number;
  borderRadius?: number;
}

const rendererSkinCache = new Map<string, string>();

/**
 * Renders the player's actual Minecraft skin head (base face + 2nd-layer hat/hair)
 * using crisp nearest-neighbor pixel art, with initials fallback while loading or offline.
 */
export const MinecraftAvatar: React.FC<MinecraftAvatarProps> = ({
  uuid,
  username,
  skinUrl,
  size = 36,
  borderRadius = 6,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [skinDataUrl, setSkinDataUrl] = useState<string | null>(() => {
    const key = (uuid || username || '').replace(/-/g, '').toLowerCase();
    return key ? rendererSkinCache.get(key) ?? null : null;
  });

  useEffect(() => {
    const key = (uuid || username || '').replace(/-/g, '').toLowerCase();
    if (!key) {
      setSkinDataUrl(null);
      return;
    }

    const cached = rendererSkinCache.get(key);
    if (cached) {
      setSkinDataUrl(cached);
      return;
    }

    let cancelled = false;
    window.ember.accounts
      .getSkin(uuid || username || '', skinUrl ?? undefined)
      .then((res) => {
        if (cancelled) return;
        if (res?.dataUrl) {
          rendererSkinCache.set(key, res.dataUrl);
          setSkinDataUrl(res.dataUrl);
        }
      })
      .catch(() => {
        // keep fallback initials
      });

    return () => {
      cancelled = true;
    };
  }, [uuid, username, skinUrl]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !skinDataUrl) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const img = new Image();
    img.onload = () => {
      const scaleX = img.width / 64;
      const scaleY = img.height >= img.width ? img.height / 64 : img.height / 32;

      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.imageSmoothingEnabled = false;

      // Base face: (8, 8, 8, 8)
      const pad = Math.round(canvas.width * 0.05);
      const inner = canvas.width - pad * 2;
      ctx.drawImage(
        img,
        8 * scaleX,
        8 * scaleY,
        8 * scaleX,
        8 * scaleY,
        pad,
        pad,
        inner,
        inner
      );

      // Hat / Hair / Helmet 2nd overlay layer: (40, 8, 8, 8) drawn slightly larger for authentic depth
      ctx.drawImage(
        img,
        40 * scaleX,
        8 * scaleY,
        8 * scaleX,
        8 * scaleY,
        0,
        0,
        canvas.width,
        canvas.height
      );
    };
    img.src = skinDataUrl;
  }, [skinDataUrl, size]);

  const fallbackText = username ? username.slice(0, 2).toUpperCase() : '?';

  return (
    <div
      className="account-avatar"
      style={{
        width: size,
        height: size,
        borderRadius,
        fontSize: Math.max(11, Math.round(size * 0.38)),
        position: 'relative',
      }}
    >
      {skinDataUrl ? (
        <canvas
          ref={canvasRef}
          width={size * 2}
          height={size * 2}
          style={{
            width: '100%',
            height: '100%',
            display: 'block',
            imageRendering: 'pixelated',
          }}
        />
      ) : (
        <span>{fallbackText}</span>
      )}
    </div>
  );
};
