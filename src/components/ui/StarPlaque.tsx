import React, { useEffect, useState } from 'react';
import { Award, Crown, Star } from 'lucide-react';
import { getInitials } from '../../lib/format';
import { getStarTemplate, type StarTemplateSpec } from '../../lib/starTemplates';
import type { StarRecord } from '../../types';

interface StarPlaqueProps {
  star: StarRecord;
  compact?: boolean;
  onSelectStudent?: (studentId: string) => void;
}

/** Crisp 4-point sparkle star used sparingly for joyful brilliance */
function FourPointStar({
  x,
  y,
  size,
  color,
  opacity = 0.85,
}: {
  x: number;
  y: number;
  size: number;
  color: string;
  opacity?: number;
}) {
  const s = size;
  const i = size * 0.28;
  return (
    <path
      d={`M${x},${y - s} Q${x + i},${y - i} ${x + s},${y} Q${x + i},${y + i} ${x},${y + s} Q${x - i},${y + i} ${x - s},${y} Q${x - i},${y - i} ${x},${y - s} Z`}
      fill={color}
      opacity={opacity}
    />
  );
}

/** Full-certificate bespoke SVG ornament layer (arch border, sunburst, corners, motif art) */
function CertificateArtwork({ spec }: { spec: StarTemplateSpec }) {
  const rayCount = 16;
  const cx = 200;
  const cy = 215;

  return (
    <svg
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 w-full h-full"
      viewBox="0 0 400 520"
      preserveAspectRatio="xMidYMid slice"
    >
      <defs>
        <radialGradient id={`glow-${spec.id}`} cx="50%" cy="42%" r="45%">
          <stop offset="0%" stopColor={spec.isLight ? '#ffffff' : spec.accent} stopOpacity={spec.isLight ? '0.85' : '0.28'} />
          <stop offset="60%" stopColor={spec.accent} stopOpacity={spec.isLight ? '0.12' : '0.08'} />
          <stop offset="100%" stopColor={spec.accent} stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* Soft luminous spotlight behind portrait */}
      <rect x="0" y="0" width="400" height="520" fill={`url(#glow-${spec.id})`} />

      {/* Subtle joyful sunburst rays radiating behind portrait */}
      <g opacity={spec.isLight ? 0.085 : 0.07}>
        {Array.from({ length: rayCount }).map((_, idx) => {
          const a1 = (idx / rayCount) * Math.PI * 2;
          const a2 = ((idx + 0.36) / rayCount) * Math.PI * 2;
          const r = 340;
          const x1 = cx + Math.cos(a1) * r;
          const y1 = cy + Math.sin(a1) * r;
          const x2 = cx + Math.cos(a2) * r;
          const y2 = cy + Math.sin(a2) * r;
          return (
            <path
              key={idx}
              d={`M${cx},${cy} L${x1.toFixed(1)},${y1.toFixed(1)} L${x2.toFixed(1)},${y2.toFixed(1)} Z`}
              fill={spec.accent}
            />
          );
        })}
      </g>

      {/* Outer crisp certificate frame */}
      <rect
        x="10"
        y="10"
        width="380"
        height="500"
        rx="24"
        fill="none"
        stroke={spec.outerBorder}
        strokeWidth="2.4"
        opacity="0.88"
      />

      {/* Inner arched dome diploma frame */}
      <path
        d="M24,496 L24,116 Q24,48 92,36 Q155,26 200,18 Q245,26 308,36 Q376,48 376,116 L376,496 Q376,498 374,498 L26,498 Q24,498 24,496 Z"
        fill="none"
        stroke={spec.innerBorder}
        strokeWidth="1.4"
      />

      {/* Corner quarter-circle medallions */}
      <g fill="none" stroke={spec.outerBorder} strokeWidth="1.4" opacity="0.6">
        <path d="M10,36 A26,26 0 0,0 36,10" />
        <path d="M364,10 A26,26 0 0,0 390,36" />
        <path d="M10,484 A26,26 0 0,1 36,510" />
        <path d="M364,510 A26,26 0 0,1 390,484" />
      </g>
      <circle cx="23" cy="23" r="3" fill={spec.accent} opacity="0.85" />
      <circle cx="377" cy="23" r="3" fill={spec.accent} opacity="0.85" />
      <circle cx="23" cy="497" r="3" fill={spec.accent} opacity="0.85" />
      <circle cx="377" cy="497" r="3" fill={spec.accent} opacity="0.85" />

      {/* Delicate festive hanging bunting streamers at upper corners */}
      <path
        d="M24,62 Q72,96 106,66"
        fill="none"
        stroke={spec.outerBorder}
        strokeWidth="1.1"
        opacity="0.4"
      />
      <path
        d="M376,62 Q328,96 294,66"
        fill="none"
        stroke={spec.outerBorder}
        strokeWidth="1.1"
        opacity="0.4"
      />

      {/* Motif-specific refined joyful artwork */}
      {spec.motif === 'lantern' && (
        <g opacity="0.92">
          {/* Left Lantern */}
          <line x1="56" y1="12" x2="56" y2="54" stroke={spec.accent} strokeWidth="1.5" />
          <path d="M44,58 L68,58 L74,74 L67,102 L45,102 L38,74 Z" fill={spec.accent} />
          <path d="M48,64 L64,64 L68,75 L63,96 L49,96 L44,75 Z" fill="#fff9db" opacity="0.9" />
          <circle cx="56" cy="108" r="3" fill={spec.accent} />
          {/* Right Lantern */}
          <line x1="344" y1="12" x2="344" y2="54" stroke={spec.accent} strokeWidth="1.5" />
          <path d="M332,58 L356,58 L362,74 L355,102 L333,102 L326,74 Z" fill={spec.accent} />
          <path d="M336,64 L352,64 L356,75 L351,96 L337,96 L332,75 Z" fill="#fff9db" opacity="0.9" />
          <circle cx="344" cy="108" r="3" fill={spec.accent} />
        </g>
      )}

      {spec.motif === 'crescent' && (
        <g>
          <path
            d="M72,62 A22,22 0 1,0 92,98 A17,17 0 1,1 72,62 Z"
            fill={spec.accent}
            opacity="0.9"
          />
          <FourPointStar x={98} y={64} size={8} color={spec.accent} opacity={0.95} />
          <FourPointStar x={338} y={76} size={9} color={spec.accentAlt} opacity={0.85} />
          <FourPointStar x={312} y={108} size={6} color={spec.accent} opacity={0.8} />
        </g>
      )}

      {spec.motif === 'sky_stars' && (
        <g opacity="0.8">
          {/* Soft joyful bottom clouds */}
          <path
            d="M24,498 L24,458 Q48,438 74,452 Q96,428 128,450 Q152,448 164,474 L164,498 Z"
            fill="#ffffff"
            opacity="0.65"
          />
          <path
            d="M376,498 L376,458 Q352,438 326,452 Q304,428 272,450 Q248,448 236,474 L236,498 Z"
            fill="#ffffff"
            opacity="0.65"
          />
          <FourPointStar x={58} y={118} size={10} color={spec.accent} opacity={0.9} />
          <FourPointStar x={342} y={114} size={11} color={spec.accentAlt} opacity={0.9} />
        </g>
      )}

      {(spec.motif === 'meadow' || spec.motif === 'botanical') && (
        <g opacity="0.72">
          {/* Graceful botanical sprigs cradling lower corners */}
          <path
            d="M32,482 Q66,448 92,398"
            fill="none"
            stroke={spec.outerBorder}
            strokeWidth="2"
            strokeLinecap="round"
          />
          <ellipse cx="52" cy="442" rx="11" ry="5" transform="rotate(-38 52 442)" fill={spec.outerBorder} opacity="0.55" />
          <ellipse cx="76" cy="422" rx="10" ry="4.5" transform="rotate(-24 76 422)" fill={spec.outerBorder} opacity="0.55" />
          <circle cx="92" cy="396" r="8" fill={spec.accent} opacity="0.7" />
          <circle cx="92" cy="396" r="3" fill="#fff9db" />

          <path
            d="M368,482 Q334,448 308,398"
            fill="none"
            stroke={spec.outerBorder}
            strokeWidth="2"
            strokeLinecap="round"
          />
          <ellipse cx="348" cy="442" rx="11" ry="5" transform="rotate(38 348 442)" fill={spec.outerBorder} opacity="0.55" />
          <ellipse cx="324" cy="422" rx="10" ry="4.5" transform="rotate(24 324 422)" fill={spec.outerBorder} opacity="0.55" />
          <circle cx="308" cy="396" r="8" fill={spec.accentAlt} opacity="0.7" />
          <circle cx="308" cy="396" r="3" fill="#fff9db" />
        </g>
      )}

      {/* Subtle golden laurel arcs flanking the portrait centerpiece */}
      <g opacity="0.55" fill="none" stroke={spec.outerBorder} strokeWidth="1.6" strokeLinecap="round">
        <path d="M98,218 A106,106 0 0,0 132,296" />
        <path d="M302,218 A106,106 0 0,1 268,296" />
      </g>
      <g fill={spec.accent} opacity="0.72">
        <ellipse cx="97" cy="232" rx="6.5" ry="3" transform="rotate(28 97 232)" />
        <ellipse cx="104" cy="256" rx="6.5" ry="3" transform="rotate(42 104 256)" />
        <ellipse cx="117" cy="279" rx="6.5" ry="3" transform="rotate(56 117 279)" />
        <ellipse cx="303" cy="232" rx="6.5" ry="3" transform="rotate(-28 303 232)" />
        <ellipse cx="296" cy="256" rx="6.5" ry="3" transform="rotate(-42 296 256)" />
        <ellipse cx="283" cy="279" rx="6.5" ry="3" transform="rotate(-56 283 279)" />
      </g>

      {/* Sparse joyful floating confetti ribbons & sparkles */}
      <FourPointStar x={52} y={148} size={8} color={spec.confettiColors[0]} opacity={0.85} />
      <FourPointStar x={348} y={148} size={9} color={spec.confettiColors[1]} opacity={0.85} />
      <FourPointStar x={66} y={322} size={7} color={spec.accent} opacity={0.8} />
      <FourPointStar x={334} y={322} size={7} color={spec.confettiColors[2] || spec.accentAlt} opacity={0.8} />
      <rect x="44" y="218" width="12" height="5" rx="2.5" transform="rotate(-28 50 220)" fill={spec.confettiColors[2] || spec.accent} opacity="0.7" />
      <rect x="344" y="228" width="12" height="5" rx="2.5" transform="rotate(28 350 230)" fill={spec.confettiColors[0]} opacity="0.7" />
      <circle cx="58" cy="278" r="3.5" fill={spec.confettiColors[1] || spec.accentAlt} opacity="0.68" />
      <circle cx="342" cy="284" r="3.5" fill={spec.confettiColors[3] || spec.accent} opacity="0.68" />
    </svg>
  );
}

/** Authentic folded 3D-style honor ribbon banner */
function HonorRibbon({ spec }: { spec: StarTemplateSpec }) {
  return (
    <div className="relative flex items-center justify-center select-none">
      {/* Folded swallow-tail ribbon wings */}
      <svg
        aria-hidden="true"
        className="absolute -bottom-1.5 w-[270px] sm:w-[300px] h-9"
        viewBox="0 0 300 36"
        preserveAspectRatio="none"
      >
        <polygon points="0,4 44,4 44,32 0,32 14,18" fill={spec.outerBorder} opacity="0.82" />
        <polygon points="300,4 256,4 256,32 300,32 286,18" fill={spec.outerBorder} opacity="0.82" />
      </svg>

      {/* Main elevated center ribbon */}
      <div
        className="relative z-10 inline-flex items-center gap-2 px-6 sm:px-7 py-2 rounded-full shadow-md"
        style={{
          backgroundColor: spec.ribbonBg,
          color: spec.ribbonText,
          border: `1.5px solid ${spec.isLight ? 'rgba(255,255,255,0.75)' : 'rgba(255,255,255,0.32)'}`,
        }}
      >
        {spec.motif === 'crown' ? (
          <Crown className="w-4 h-4 shrink-0" />
        ) : (
          <Star className="w-4 h-4 fill-current shrink-0" />
        )}
        <span className="text-sm sm:text-[15px] font-bold tracking-wide whitespace-nowrap">
          شهادة تكريم · نجم الأسبوع
        </span>
      </div>
    </div>
  );
}

export function StarPlaque({ star, compact = false, onSelectStudent }: StarPlaqueProps) {
  const spec = getStarTemplate(star.design_template);
  const photoAllowed = star.show_photo !== 0 && star.show_photo !== false;
  const photo = photoAllowed ? star.enhanced_photo_url || star.photo_url || star.student_photo_url : '';
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [photo]);

  return (
    <div
      onClick={() => onSelectStudent?.(star.student_id)}
      role={onSelectStudent ? 'button' : undefined}
      tabIndex={onSelectStudent ? 0 : undefined}
      onKeyDown={(e) => {
        if (onSelectStudent && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault();
          onSelectStudent(star.student_id);
        }
      }}
      className={`relative overflow-hidden rounded-[26px] text-center transition-transform duration-200 flex flex-col justify-between print-break-inside-avoid ${
        onSelectStudent
          ? 'cursor-pointer hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--gold)]'
          : ''
      } ${compact ? 'px-5 py-6 min-h-[300px]' : 'px-6 py-8 sm:px-9 sm:py-10 min-h-[430px]'}`}
      style={{
        backgroundColor: spec.bg,
        backgroundImage: spec.bgGradient,
        boxShadow: 'var(--shadow-plaque)',
      }}
    >
      {/* Bespoke Illustrated Certificate Background */}
      <CertificateArtwork spec={spec} />

      <div className="relative z-10 flex flex-col items-center justify-between flex-1">
        {/* Top Crest + Folded Honor Ribbon */}
        <div className="flex flex-col items-center">
          <HonorRibbon spec={spec} />

          {star.week_label && (
            <div
              className="mt-3 text-xs font-semibold tracking-wide"
              style={{ color: spec.metaColor }}
            >
              {star.week_label}
            </div>
          )}
        </div>

        {/* Centerpiece Elevated Portrait Frame */}
        <div className="relative my-4 sm:my-5 flex items-center justify-center">
          {/* Tiny Crown / Star Top Medallion */}
          <div
            aria-hidden="true"
            className="absolute -top-3 left-1/2 -translate-x-1/2 z-20 w-8 h-8 rounded-full flex items-center justify-center shadow-md"
            style={{
              backgroundColor: spec.accent,
              color: '#ffffff',
              border: `2.5px solid ${spec.isLight ? '#ffffff' : spec.bg}`,
            }}
          >
            {spec.motif === 'crown' ? (
              <Crown className="w-4 h-4" />
            ) : (
              <Star className="w-4 h-4 fill-current" />
            )}
          </div>

          {photo && !imgFailed ? (
            <div
              className={`rounded-full p-2 shadow-xl ${
                compact ? 'w-28 h-28' : 'w-36 h-36 sm:w-44 sm:h-44'
              }`}
              style={{
                background: spec.isLight ? '#ffffff' : 'rgba(255,255,255,0.2)',
                border: `3.5px solid ${spec.outerBorder}`,
                boxShadow: `0 0 0 5px ${spec.accentSoft}, 0 12px 28px rgba(0,0,0,0.14)`,
              }}
            >
              <img
                src={photo}
                alt={star.student_name}
                referrerPolicy="no-referrer"
                onError={() => setImgFailed(true)}
                className="w-full h-full rounded-full object-cover object-top"
              />
            </div>
          ) : (
            <div
              className={`rounded-full flex flex-col items-center justify-center shadow-xl ${
                compact ? 'w-28 h-28' : 'w-36 h-36 sm:w-40 sm:h-40'
              }`}
              style={{
                backgroundColor: spec.emblemBg,
                color: spec.emblemText,
                border: `3.5px solid ${spec.outerBorder}`,
                boxShadow: `0 0 0 5px ${spec.accentSoft}, 0 12px 28px rgba(0,0,0,0.12)`,
              }}
            >
              {photoAllowed ? (
                <span className={`font-display font-bold ${compact ? 'text-3xl' : 'text-5xl'}`}>
                  {getInitials(star.student_name)}
                </span>
              ) : (
                <Award className={compact ? 'w-12 h-12' : 'w-16 h-16'} style={{ color: spec.accent }} />
              )}
            </div>
          )}
        </div>

        {/* Name, Circle, Encouragement & Authentic Seal */}
        <div className="flex flex-col items-center w-full">
          <h3
            className={`font-display font-bold leading-[1.3] ${
              compact ? 'text-2xl' : 'text-[2rem] sm:text-[2.45rem]'
            }`}
            style={{ color: spec.nameColor, textWrap: 'balance' }}
          >
            {star.student_name}
          </h3>

          {star.circle_name && (
            <p className="mt-1 text-xs sm:text-sm font-semibold" style={{ color: spec.titleColor }}>
              {star.circle_name}
            </p>
          )}

          {/* Ornamental Divider */}
          <div className="my-3 flex items-center gap-2.5" aria-hidden="true">
            <span className="w-12 h-[1.5px] rounded-full" style={{ backgroundColor: spec.dividerColor }} />
            <Star className="w-3.5 h-3.5" style={{ color: spec.accent, fill: spec.accent }} />
            <span className="w-12 h-[1.5px] rounded-full" style={{ backgroundColor: spec.dividerColor }} />
          </div>

          {star.encouragement && (
            <p
              className={`leading-[1.85] font-medium max-w-sm ${
                compact ? 'text-xs line-clamp-2' : 'text-sm sm:text-[15px]'
              }`}
              style={{ color: spec.bodyColor }}
            >
              {star.encouragement}
            </p>
          )}

          {/* Authentic Bottom Certificate Seal */}
          <div
            className="mt-4 inline-flex items-center gap-2 px-4 py-1.5 rounded-full"
            style={{
              backgroundColor: spec.accentSoft,
              color: spec.titleColor,
              border: `1.5px solid ${spec.innerBorder}`,
            }}
          >
            <Award className="w-3.5 h-3.5 shrink-0" style={{ color: spec.accent }} />
            <span className="text-[11px] sm:text-xs font-bold whitespace-nowrap">{spec.sealLabel}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
