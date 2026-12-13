import AddIcon from '@mui/icons-material/AddCircleOutline';
import AuditIcon from '@mui/icons-material/FactCheckOutlined';
import CategoryIcon from '@mui/icons-material/CategoryOutlined';
import DashboardIcon from '@mui/icons-material/InsightsOutlined';
import EmailIcon from '@mui/icons-material/MailOutline';
import GroupIcon from '@mui/icons-material/GroupsOutlined';
import HomeIcon from '@mui/icons-material/HomeOutlined';
import ListIcon from '@mui/icons-material/ListAltOutlined';
import LogoutIcon from '@mui/icons-material/LogoutOutlined';
import MenuIcon from '@mui/icons-material/Menu';
import PersonIcon from '@mui/icons-material/PersonOutline';
import QueueIcon from '@mui/icons-material/InboxOutlined';
import SettingsIcon from '@mui/icons-material/SettingsOutlined';
import TimerIcon from '@mui/icons-material/TimerOutlined';
import {
  AppBar, Avatar, Box, Button, Chip, Divider, Drawer, IconButton, List, ListItem, ListItemButton,
  ListItemIcon, ListItemText, ListSubheader, Menu, MenuItem, Toolbar, Typography, useMediaQuery, useTheme,
} from '@mui/material';
import { alpha } from '@mui/material/styles';
import { useState, type ReactNode } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../../auth/AuthProvider';
import { ROLE_LABELS } from '../../lib/format';
import { PALETTE as P } from '../../lib/brand';
import { Logo } from '../Logo';

export const DRAWER = 260;
type Role = 'REQUESTER' | 'ANALYST' | 'TEAM_LEAD' | 'ADMIN';
interface NavItem {
  to: string;
  label: string;
  icon: ReactNode;
  roles?: Role[];
}
interface NavGroup {
  title?: string;
  roles?: Role[];
  items: NavItem[];
}

const NAV: NavGroup[] = [
  {
    title: 'Workspace',
    items: [
      { to: '/home', label: 'Home', icon: <HomeIcon />, roles: ['ANALYST', 'TEAM_LEAD'] },
      { to: '/queue', label: 'Queue', icon: <QueueIcon />, roles: ['ANALYST', 'TEAM_LEAD', 'ADMIN'] },
      { to: '/tickets', label: 'Tickets', icon: <ListIcon /> },
      { to: '/tickets/new', label: 'New Request', icon: <AddIcon /> },
    ],
  },
  {
    title: 'Insights',
    roles: ['TEAM_LEAD', 'ADMIN'],
    items: [{ to: '/dashboards/open-tickets', label: 'Dashboards', icon: <DashboardIcon /> }],
  },
  {
    title: 'Administration',
    roles: ['ADMIN'],
    items: [
      { to: '/admin/users', label: 'Users', icon: <PersonIcon /> },
      { to: '/admin/teams', label: 'Teams', icon: <GroupIcon /> },
      { to: '/admin/categories', label: 'Categories', icon: <CategoryIcon /> },
      { to: '/admin/sla-policies', label: 'SLA Policies', icon: <TimerIcon /> },
      { to: '/admin/settings', label: 'Settings', icon: <SettingsIcon /> },
      { to: '/admin/email-log', label: 'Email Log', icon: <EmailIcon /> },
      { to: '/admin/audit', label: 'Audit Log', icon: <AuditIcon /> },
    ],
  },
];

const initials = (name?: string) =>
  (name ?? '?')
    .split(/\s+/)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

/** Shell: dark React-palette sidebar with role-aware navigation, light content area. */
export function AppLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const theme = useTheme();
  const desktop = useMediaQuery(theme.breakpoints.up('md'));
  const [open, setOpen] = useState(false);
  const [menu, setMenu] = useState<HTMLElement | null>(null);
  const role = user?.role as Role | undefined;
  const allowed = (roles?: Role[]) => !roles || (role && roles.includes(role));

  const drawer = (
    <Box
      role="navigation"
      aria-label="Main"
      sx={{ height: '100%', bgcolor: P.ink, color: P.onDark, display: 'flex', flexDirection: 'column' }}
    >
      <Box sx={{ px: 2.5, py: 2.25 }}>
        <Logo size={34} tone="dark" />
      </Box>
      <Divider sx={{ borderColor: alpha('#FFFFFF', 0.08) }} />
      <Box sx={{ flex: 1, overflowY: 'auto', py: 1 }}>
        {NAV.filter((g) => allowed(g.roles)).map((g, i) => (
          <Box key={i} sx={{ px: 1.5, pt: 1 }}>
            {g.title && (
              <ListSubheader
                component="div"
                disableSticky
                sx={{ bgcolor: 'transparent', color: P.onDarkMuted, fontSize: 11, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', lineHeight: '32px', px: 1.5 }}
              >
                {g.title}
              </ListSubheader>
            )}
            <List dense disablePadding aria-label={g.title}>
              {g.items
                .filter((it) => allowed(it.roles))
                .map((it) => (
                  <ListItem key={it.to} disablePadding sx={{ mb: 0.25 }}>
                    <ListItemButton
                      component={NavLink}
                      to={it.to}
                      end={it.to === '/tickets'}
                      onClick={() => setOpen(false)}
                      sx={{
                        borderRadius: 2,
                        py: 0.9,
                        color: P.onDark,
                        '& .MuiListItemIcon-root': { color: P.onDarkMuted, minWidth: 38 },
                        '&:hover': { bgcolor: alpha('#FFFFFF', 0.06) },
                        '&.active': {
                          bgcolor: alpha(P.cyan, 0.12),
                          color: P.cyan,
                          boxShadow: `inset 3px 0 0 ${P.cyan}`,
                          '& .MuiListItemIcon-root': { color: P.cyan },
                        },
                      }}
                    >
                      <ListItemIcon>{it.icon}</ListItemIcon>
                      <ListItemText primary={it.label} slotProps={{ primary: { sx: { fontWeight: 600, fontSize: 14 } } }} />
                    </ListItemButton>
                  </ListItem>
                ))}
            </List>
          </Box>
        ))}
      </Box>
      {user && (
        <Box sx={{ p: 2, borderTop: `1px solid ${alpha('#FFFFFF', 0.08)}`, display: 'flex', alignItems: 'center', gap: 1.5 }}>
          <Avatar sx={{ width: 34, height: 34, bgcolor: P.cyan, color: P.ink, fontSize: 14, fontWeight: 800 }}>
            {initials(user.displayName)}
          </Avatar>
          <Box sx={{ minWidth: 0 }}>
            <Typography sx={{ fontWeight: 650, fontSize: 14, color: '#FFFFFF' }} noWrap>{user.displayName}</Typography>
            <Typography sx={{ fontSize: 12, color: P.onDarkMuted }} noWrap>
              {ROLE_LABELS[user.role ?? ''] ?? user.role}{user.team ? ` · ${user.team.name}` : ''}
            </Typography>
          </Box>
        </Box>
      )}
    </Box>
  );

  return (
    <Box sx={{ display: 'flex', minHeight: '100vh' }}>
      <AppBar
        position="fixed"
        color="inherit"
        elevation={0}
        sx={{
          width: { md: `calc(100% - ${DRAWER}px)` },
          ml: { md: `${DRAWER}px` },
          bgcolor: alpha('#FFFFFF', 0.85),
          backdropFilter: 'saturate(180%) blur(12px)',
          borderBottom: `1px solid ${P.line}`,
        }}
      >
        <Toolbar sx={{ gap: 1 }}>
          {!desktop && (
            <IconButton edge="start" aria-label="Open navigation" onClick={() => setOpen(true)}>
              <MenuIcon />
            </IconButton>
          )}
          {!desktop && <Logo size={26} tone="light" />}
          <Box sx={{ flexGrow: 1 }} />
          {user && (
            <>
              <Button
                variant="contained"
                startIcon={<AddIcon />}
                onClick={() => navigate('/tickets/new')}
                sx={{ display: { xs: 'none', sm: 'inline-flex' } }}
              >
                New request
              </Button>
              <Button
                onClick={(e) => setMenu(e.currentTarget)}
                aria-label={`Account menu for ${user.displayName}`}
                sx={{ color: P.ink, gap: 1, pl: 1, pr: 1.5 }}
              >
                <Avatar sx={{ width: 30, height: 30, bgcolor: P.ink, color: P.cyan, fontSize: 13, fontWeight: 800 }}>
                  {initials(user.displayName)}
                </Avatar>
                <Box component="span" sx={{ display: { xs: 'none', sm: 'inline' } }}>{user.displayName}</Box>
              </Button>
              <Menu anchorEl={menu} open={!!menu} onClose={() => setMenu(null)} anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }} transformOrigin={{ vertical: 'top', horizontal: 'right' }}>
                <Box sx={{ px: 2, py: 1 }}>
                  <Typography sx={{ fontWeight: 700 }}>{user.displayName}</Typography>
                  <Typography variant="body2" color="text.secondary">{user.email}</Typography>
                  <Chip size="small" label={ROLE_LABELS[user.role ?? ''] ?? user.role} sx={{ mt: 1 }} />
                </Box>
                <Divider />
                <MenuItem onClick={() => { setMenu(null); navigate('/profile'); }}>
                  <ListItemIcon><PersonIcon fontSize="small" /></ListItemIcon>Profile
                </MenuItem>
                <MenuItem onClick={() => { setMenu(null); navigate('/change-password'); }}>
                  <ListItemIcon><SettingsIcon fontSize="small" /></ListItemIcon>Change password
                </MenuItem>
              </Menu>
              <Button
                startIcon={<LogoutIcon />}
                sx={{ color: P.muted }}
                onClick={async () => {
                  await logout();
                  navigate('/login');
                }}
              >
                Sign out
              </Button>
            </>
          )}
        </Toolbar>
      </AppBar>
      <Drawer
        variant={desktop ? 'permanent' : 'temporary'}
        open={desktop || open}
        onClose={() => setOpen(false)}
        sx={{ width: DRAWER, flexShrink: 0, '& .MuiDrawer-paper': { width: DRAWER, boxSizing: 'border-box', border: 'none' } }}
      >
        {drawer}
      </Drawer>
      <Box component="main" sx={{ flexGrow: 1, p: { xs: 2, md: 3.5 }, minWidth: 0, maxWidth: 1600 }}>
        <Toolbar />
        <Outlet />
      </Box>
    </Box>
  );
}
