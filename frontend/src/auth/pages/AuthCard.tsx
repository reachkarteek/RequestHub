import BoltIcon from '@mui/icons-material/BoltOutlined';
import InsightsIcon from '@mui/icons-material/InsightsOutlined';
import ShieldIcon from '@mui/icons-material/ShieldOutlined';
import { Box, Paper, Stack, Typography } from '@mui/material';
import { alpha } from '@mui/material/styles';
import type { ReactNode } from 'react';
import { Logo } from '../../components/Logo';
import { BRAND, PALETTE as P } from '../../lib/brand';

const FEATURES = [
  { icon: <BoltIcon />, text: 'Raise requests in seconds — on the portal or by email' },
  { icon: <ShieldIcon />, text: 'SLA tracking with on-time alerts and a full audit trail' },
  { icon: <InsightsIcon />, text: 'Live dashboards and AI-assisted triage for support teams' },
];

/** Split-screen auth layout: branded panel (desktop) + form card. */
export function AuthCard({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  return (
    <Box sx={{ minHeight: '100vh', display: 'flex', bgcolor: 'background.default' }}>
      <Box
        sx={{
          display: { xs: 'none', md: 'flex' },
          flexDirection: 'column',
          justifyContent: 'space-between',
          width: '44%',
          maxWidth: 620,
          p: 6,
          color: P.onDark,
          position: 'relative',
          overflow: 'hidden',
          background: `radial-gradient(900px 500px at -10% -10%, ${alpha(P.cyan, 0.22)}, transparent 60%),
                       radial-gradient(700px 500px at 110% 110%, ${alpha(P.blue, 0.35)}, transparent 60%),
                       linear-gradient(160deg, ${P.inkDeep} 0%, ${P.ink} 100%)`,
        }}
      >
        <Logo size={40} tone="dark" />
        <Box>
          <Typography component="p" sx={{ fontSize: 40, fontWeight: 800, lineHeight: 1.1, letterSpacing: '-0.03em', color: '#FFFFFF' }}>
            {BRAND.tagline.split(',')[0]},
            <Box component="span" sx={{ color: P.cyan }}>{BRAND.tagline.split(',')[1]}</Box>
          </Typography>
          <Typography sx={{ mt: 2, color: P.onDarkMuted, fontSize: 17, maxWidth: 440 }}>{BRAND.description}</Typography>
          <Stack spacing={2} sx={{ mt: 5 }}>
            {FEATURES.map((f) => (
              <Stack key={f.text} direction="row" spacing={1.5} alignItems="center">
                <Box sx={{ display: 'grid', placeItems: 'center', width: 36, height: 36, borderRadius: 2, bgcolor: alpha(P.cyan, 0.12), color: P.cyan }}>
                  {f.icon}
                </Box>
                <Typography sx={{ color: P.onDark }}>{f.text}</Typography>
              </Stack>
            ))}
          </Stack>
        </Box>
        <Typography sx={{ color: P.onDarkMuted, fontSize: 13 }}>© {new Date().getFullYear()} {BRAND.name}</Typography>
      </Box>
      <Box sx={{ flex: 1, display: 'grid', placeItems: 'center', p: { xs: 2, sm: 4 } }}>
        <Box sx={{ width: '100%', maxWidth: 440 }}>
          <Box sx={{ display: { md: 'none' }, mb: 3 }}>
            <Logo size={34} tone="light" />
          </Box>
          <Paper sx={{ p: { xs: 3, sm: 4 }, borderRadius: 4, boxShadow: 4, border: 'none' }}>
            <Typography variant="h5" component="h1" gutterBottom>
              {title}
            </Typography>
            {subtitle && (
              <Typography color="text.secondary" sx={{ mb: 3 }}>
                {subtitle}
              </Typography>
            )}
            {children}
          </Paper>
        </Box>
      </Box>
    </Box>
  );
}
