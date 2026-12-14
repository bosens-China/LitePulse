import React from 'react';
import { useNavigate, useParams, useSearch } from '@tanstack/react-router';
import { PublicShareView } from '../components/PublicShareView';
import { useTheme } from '../hooks/useTheme';
import type { StatsRange } from '../../shared/types';

export function PublicSharePage() {
  const { shareToken } = useParams({ from: '/share/$shareToken' });
  const search = useSearch({ from: '/share/$shareToken' });
  const navigate = useNavigate();
  const { isDark, toggleTheme } = useTheme();

  const range: StatsRange = search.range ?? '7d';

  return (
    <PublicShareView
      shareToken={shareToken}
      range={range}
      onRangeChange={(nextRange) => {
        navigate({
          to: '/share/$shareToken',
          params: { shareToken },
          search: { range: nextRange },
          replace: true,
        });
      }}
      isDark={isDark}
      onToggleTheme={toggleTheme}
      onBackToConsole={() => {
        navigate({ to: '/', search: {} });
      }}
    />
  );
}

export default PublicSharePage;
