import { Box, Typography } from '@mui/material';
import { BRAND, PALETTE } from '../lib/brand';

/** Hub mark: a core with six connected request nodes. */
export function LogoMark({ size = 32 }: { size?: number }) {
  const nodes = [0, 60, 120, 180, 240, 300].map((deg) => {
    const r = (deg * Math.PI) / 180;
    return { x: 24 + 15 * Math.cos(r), y: 24 + 15 * Math.sin(r) };
  });
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" role="img" aria-hidden="true">
      <defs>
        <linearGradient id="rh-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={PALETTE.cyan} />
          <stop offset="1" stopColor={PALETTE.blue} />
        </linearGradient>
      </defs>
      <rect width="48" height="48" rx="12" fill={PALETTE.inkDeep} />
      {nodes.map((n, i) => (
        <line key={`l${i}`} x1="24" y1="24" x2={n.x} y2={n.y} stroke="url(#rh-g)" strokeWidth="2" strokeLinecap="round" opacity="0.75" />
      ))}
      <circle cx="24" cy="24" r="15" fill="none" stroke={PALETTE.cyan} strokeOpacity="0.25" strokeWidth="1.5" />
      {nodes.map((n, i) => (
        <circle key={`n${i}`} cx={n.x} cy={n.y} r="3.2" fill={i % 2 ? PALETTE.cyanSoft : PALETTE.cyan} />
      ))}
      <circle cx="24" cy="24" r="6" fill="url(#rh-g)" />
    </svg>
  );
}

/** Mark + wordmark. `tone="dark"` for dark surfaces. */
export function Logo({ size = 32, tone = 'dark' }: { size?: number; tone?: 'dark' | 'light' }) {
  const onDark = tone === 'dark';
  return (
    <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 1.25 }} aria-label={BRAND.name}>
      <LogoMark size={size} />
      <Typography component="span" sx={{ fontWeight: 800, fontSize: size * 0.62, letterSpacing: '-0.02em', lineHeight: 1 }}>
        <Box component="span" sx={{ color: onDark ? '#FFFFFF' : PALETTE.ink }}>Request</Box>
        <Box component="span" sx={{ color: onDark ? PALETTE.cyan : PALETTE.blue }}>Hub</Box>
      </Typography>
    </Box>
  );
}
