import { useEffect, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { listAdminRolls } from '@/lib/nagan/admin.functions';
import { showRollCard } from './RollToast';

// Feed de rolagens para quem está com a conta ADM: polling de 5s sobre o
// histórico persistido, só rolagens novas a partir da abertura da página
// (marca d'água inicial = agora), sem repetir a própria rolagem. Usuário
// comum recebe { admin: false } do servidor e o polling para.
export const ADMIN_ROLL_POLL_MS = 5000;

export function AdminRollFeed() {
  const list = useServerFn(listAdminRolls);
  const watermark = useRef(new Date().toISOString());
  const seen = useRef(new Set<string>());
  const query = useQuery({
    queryKey: ['admin-roll-feed'],
    queryFn: () => list({ data: { since: watermark.current } }),
    refetchInterval: (current) => (current.state.data?.admin === false ? false : ADMIN_ROLL_POLL_MS),
    refetchOnWindowFocus: false,
    retry: false,
  });

  useEffect(() => {
    const data = query.data;
    if (!data?.admin) return;
    for (const roll of data.rolls) {
      if (seen.current.has(roll.id)) continue;
      seen.current.add(roll.id);
      showRollCard({
        title: roll.title,
        total: roll.total,
        summary: roll.summary,
        characterName: roll.characterName,
      });
      if (roll.createdAt > watermark.current) watermark.current = roll.createdAt;
    }
    // Avança a marca mesmo sem rolagens para a janela ficar curta; o
    // servidor usa o relógio dele e a consulta é estritamente maior.
    if (data.serverNow > watermark.current && data.rolls.length === 0) {
      watermark.current = data.serverNow;
    }
  }, [query.data]);

  return null;
}
