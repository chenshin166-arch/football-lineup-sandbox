import React, { useState, useEffect, useRef, useId, useCallback } from 'react';
import { motion } from 'framer-motion';
import type { SquadPlayer } from '../../shared/types';

export interface SuperstarRevealModalProps {
  player: SquadPlayer | null;
  onClose?: () => void;
}

const GoldenCrownSilhouetteSvg: React.FC<{ uid: string }> = ({ uid }) => {
  const goldGradId = `superstar-gold-${uid}`;
  const bodyGradId = `superstar-body-${uid}`;
  return (
    <svg
      viewBox="0 0 200 240"
      className="w-full h-full object-contain select-none pointer-events-none"
      style={{ filter: 'drop-shadow(0 0 16px rgba(251,191,36,0.8))' }}
      fill="none"
    >
      <defs>
        <linearGradient id={goldGradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#fef08a" />
          <stop offset="35%" stopColor="#fbbf24" />
          <stop offset="70%" stopColor="#d97706" />
          <stop offset="100%" stopColor="#fef08a" />
        </linearGradient>
        <linearGradient id={bodyGradId} x1="50%" y1="0%" x2="50%" y2="100%">
          <stop offset="0%" stopColor="#fde68a" />
          <stop offset="45%" stopColor="#f59e0b" />
          <stop offset="85%" stopColor="#78350f" />
          <stop offset="100%" stopColor="#1c1917" stopOpacity="0.9" />
        </linearGradient>
      </defs>
      {/* 3D 金色皇冠 */}
      <path
        d="M64 46 L76 22 L100 38 L124 22 L136 46 Z"
        fill={`url(#${goldGradId})`}
        stroke="#fef08a"
        strokeWidth="2"
      />
      <circle cx="76" cy="18" r="3.5" fill="#fef08a" />
      <circle cx="100" cy="14" r="4.5" fill="#fef08a" />
      <circle cx="124" cy="18" r="3.5" fill="#fef08a" />
      {/* 球星头部与肩部 3D 质感剪影 */}
      <circle
        cx="100"
        cy="82"
        r="28"
        fill={`url(#${bodyGradId})`}
        stroke={`url(#${goldGradId})`}
        strokeWidth="2"
      />
      <path
        d="M34 218 C36 154 62 124 100 124 C138 124 164 154 166 218 Z"
        fill={`url(#${bodyGradId})`}
        stroke={`url(#${goldGradId})`}
        strokeWidth="2.2"
      />
      <path
        d="M72 132 L100 168 L128 132"
        stroke="#fef08a"
        strokeWidth="2"
        strokeOpacity="0.65"
      />
    </svg>
  );
};

export const SuperstarRevealModal: React.FC<SuperstarRevealModalProps> = ({
  player,
  onClose,
}) => {
  const rawUid = useId();
  const uid = rawUid.replace(/[^a-zA-Z0-9_-]/g, '');
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [isRevealed, setIsRevealed] = useState(false);
  const [showFlash, setShowFlash] = useState(false);
  const [videoError, setVideoError] = useState(false);
  const [pngError, setPngError] = useState(false);
  const [fallbackAvatarError, setFallbackAvatarError] = useState(false);
  const flashTriggeredRef = useRef(false);
  const flashTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fallbackCloseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const handleClose = useCallback(() => {
    if (flashTimerRef.current) {
      clearTimeout(flashTimerRef.current);
      flashTimerRef.current = null;
    }
    if (fallbackCloseTimerRef.current) {
      clearTimeout(fallbackCloseTimerRef.current);
      fallbackCloseTimerRef.current = null;
    }
    onClose?.();
  }, [onClose]);

  useEffect(() => {
    setIsRevealed(false);
    setShowFlash(false);
    setVideoError(false);
    setPngError(false);
    setFallbackAvatarError(false);
    flashTriggeredRef.current = false;
  }, [player?.canonicalName, player?.slotIndex]);

  useEffect(() => {
    if (!player) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        handleClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      if (flashTimerRef.current) {
        clearTimeout(flashTimerRef.current);
      }
      if (fallbackCloseTimerRef.current) {
        clearTimeout(fallbackCloseTimerRef.current);
      }
    };
  }, [player, handleClose]);

  useEffect(() => {
    const videoEl = videoRef.current;
    if (!videoEl || !player || videoError) return;
    videoEl.currentTime = 0;
    const playPromise = videoEl.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        videoEl.muted = true;
        void videoEl.play().catch(() => {});
      });
    }
  }, [player, videoError]);

  const handleVideoError = useCallback(() => {
    setVideoError(true);
    if (!flashTriggeredRef.current) {
      flashTriggeredRef.current = true;
      setIsRevealed(true);
      setShowFlash(true);
      flashTimerRef.current = setTimeout(() => {
        setShowFlash(false);
      }, 300);
    }
    if (!fallbackCloseTimerRef.current) {
      fallbackCloseTimerRef.current = setTimeout(() => {
        handleClose();
      }, 4200);
    }
  }, [handleClose]);

  const handleTimeUpdate = () => {
    const currentTime = videoRef.current?.currentTime ?? 0;
    if (currentTime >= 4.8 && !flashTriggeredRef.current) {
      flashTriggeredRef.current = true;
      setIsRevealed(true);
      setShowFlash(true);
      flashTimerRef.current = setTimeout(() => {
        setShowFlash(false);
      }, 300);
    }
  };

  if (!player || !player.isSuperstar) return null;

  const posCode = (player.primaryPosition || player.positionLabel || 'ST').trim().toUpperCase();
  const formattedTag = player.drawnTag
    ? player.drawnTag.startsWith('【')
      ? player.drawnTag
      : `【${player.drawnTag}】`
    : '【超级球星】';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`超级巨星出场动画：${player.canonicalName}`}
      className="fixed inset-0 z-[100] bg-black flex items-center justify-center overflow-hidden select-none"
    >
      {/* 右上角半透明跳过动画按钮 */}
      <button
        type="button"
        onClick={handleClose}
        className="fixed top-4 right-4 z-[120] px-3.5 py-1.5 rounded-lg bg-slate-950/65 hover:bg-slate-900/90 text-amber-200 hover:text-amber-100 border border-amber-400/50 backdrop-blur-md text-xs sm:text-sm font-mono font-bold tracking-wide transition-all shadow-[0_0_15px_rgba(251,191,36,0.25)] active:scale-95"
      >
        [跳过动画 (Esc)]
      </button>

      {/* 16:9 视频与合成基准容器（视频缺失时自动降级为黑金聚光灯动效背景） */}
      <div className="relative w-full max-w-[177.78vh] aspect-video max-h-screen flex items-center justify-center overflow-hidden">
        {!videoError ? (
          <video
            ref={videoRef}
            src="/videos/superstar_reveal.mp4"
            autoPlay
            playsInline
            onTimeUpdate={handleTimeUpdate}
            onEnded={handleClose}
            onError={handleVideoError}
            className="w-full h-full object-contain pointer-events-none"
          />
        ) : (
          <div className="relative w-full h-full flex items-center justify-center bg-[radial-gradient(circle_at_50%_50%,rgba(120,53,15,0.45)_0%,rgba(15,23,42,0.92)_48%,rgba(0,0,0,1)_82%)] pointer-events-none">
            <motion.div
              animate={{ rotate: 360 }}
              transition={{ duration: 16, repeat: Infinity, ease: 'linear' }}
              className="w-[75vmin] h-[75vmin] rounded-full opacity-35 blur-2xl"
              style={{
                background:
                  'conic-gradient(from 0deg, rgba(251,191,36,0.55), transparent 28%, rgba(245,158,11,0.4) 52%, transparent 78%, rgba(251,191,36,0.55))',
              }}
            />
          </div>
        )}

        {/* 4.8s 瞬间闪光过渡（持续 0.3s 的中央金色径向闪光） */}
        {showFlash && (
          <motion.div
            initial={{ opacity: 1, scale: 0.75 }}
            animate={{ opacity: 0, scale: 1.35 }}
            transition={{ duration: 0.3, ease: 'easeOut' }}
            className="absolute inset-0 z-30 pointer-events-none"
            style={{
              background:
                'radial-gradient(circle at 50% 53%, rgba(254,240,138,0.95) 0%, rgba(251,191,36,0.75) 22%, rgba(217,119,6,0.25) 48%, rgba(0,0,0,0) 72%)',
            }}
          />
        )}

        {/* 盾牌内嵌容器定位：left: 50%, top: 53%, width: 18.5%, height: 43% */}
        <div
          className="absolute z-20 pointer-events-none transition-opacity duration-150"
          style={{
            left: '50%',
            top: '53%',
            transform: 'translate(-50%, -50%)',
            width: '18.5%',
            height: '43%',
            opacity: isRevealed ? 1 : 0,
          }}
        >
          {/* 盾形遮罩裁剪层 */}
          <div
            className="relative w-full h-full flex flex-col justify-between overflow-hidden"
            style={{
              clipPath: 'polygon(12% 8%, 88% 8%, 96% 25%, 92% 72%, 50% 98%, 8% 72%, 4% 25%)',
            }}
          >
            {/* 顶层角标：左上金色位置缩写 + 右上 ★ SUPERSTAR */}
            <div className="relative z-20 flex items-start justify-between px-[13%] pt-[11%]">
              <span className="font-mono font-black text-[clamp(10px,1.35vw,20px)] leading-none text-amber-300 drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)]">
                {posCode}
              </span>
              <span className="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-300/60 font-mono font-black text-[clamp(7px,0.68vw,11px)] leading-none text-amber-200 tracking-tighter drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]">
                ★ SUPERSTAR
              </span>
            </div>

            {/* 中央主体：优先加载 /avatars/${player.canonicalName}.png，其次项目内球员头像，失败降级 3D 皇冠球星剪影 */}
            <div className="relative z-10 flex-1 min-h-0 w-full flex items-center justify-center px-[10%] -mt-[4%]">
              {!pngError ? (
                <img
                  src={`/avatars/${player.canonicalName}.png`}
                  alt={player.canonicalName}
                  onError={() => setPngError(true)}
                  className="w-full h-full object-contain object-bottom select-none"
                  style={{
                    filter: 'drop-shadow(0 0 16px rgba(251,191,36,0.8))',
                  }}
                />
              ) : player.avatarUrl && !fallbackAvatarError ? (
                <img
                  src={player.avatarUrl}
                  alt={player.canonicalName}
                  onError={() => setFallbackAvatarError(true)}
                  className="w-full h-full object-contain object-bottom select-none"
                  style={{
                    filter: 'drop-shadow(0 0 16px rgba(251,191,36,0.8))',
                  }}
                />
              ) : (
                <div className="w-[78%] h-[88%] flex items-center justify-center">
                  <GoldenCrownSilhouetteSvg uid={uid} />
                </div>
              )}
            </div>

            {/* 底部铭牌：黑金渐变底衬 + 金属渐变大字球员名 + 抽中词条标签 */}
            <motion.div
              initial={false}
              animate={
                isRevealed
                  ? { scale: 1, opacity: 1 }
                  : { scale: 0.85, opacity: 0 }
              }
              transition={{ duration: 0.4, ease: 'easeOut' }}
              className="relative z-20 w-full pt-[6%] pb-[14%] px-[10%] text-center bg-gradient-to-t from-black via-slate-950/95 to-transparent border-t border-amber-400/40"
            >
              <div className="font-display font-black text-[clamp(11px,1.45vw,22px)] leading-tight tracking-wider bg-gradient-to-b from-amber-100 via-amber-300 to-amber-600 bg-clip-text text-transparent drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)] truncate">
                {player.canonicalName}
              </div>
              <div className="mt-0.5 font-mono font-bold text-[clamp(8px,0.85vw,13px)] leading-tight text-amber-300/95 drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)] truncate">
                {formattedTag}
              </div>
            </motion.div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default SuperstarRevealModal;
