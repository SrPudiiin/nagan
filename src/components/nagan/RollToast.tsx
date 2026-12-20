import { useEffect, useRef, useState } from 'react';
import { Dices, X } from 'lucide-react';
import type { RollCard } from '@/lib/nagan/roll-card';

// Retângulo de resultado de rolagem no canto inferior esquerdo (pedido do
// Emanuel). Fica acima do conteúdo sem bloquear a tela, some sozinho em
// 8 segundos e pode ser fechado. O histórico da aba Combate continua como
// segundo lugar de consulta.
const EVENT = 'player:roll-card';
const AUTO_DISMISS_MS = 8000;
const MAX_CARDS = 3;

type ShownCard = RollCard & { id: number };

export function showRollCard(card: RollCard) {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<RollCard>(EVENT, { detail: card }));
}

export function RollToastViewport() {
  const [cards, setCards] = useState<ShownCard[]>([]);
  const nextId = useRef(1);
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>());

  useEffect(() => {
    const dismiss = (id: number) => {
      const timer = timers.current.get(id);
      if (timer) clearTimeout(timer);
      timers.current.delete(id);
      setCards((current) => current.filter((card) => card.id !== id));
    };
    const onRoll = (event: Event) => {
      const detail = (event as CustomEvent<RollCard>).detail;
      if (!detail) return;
      const id = nextId.current++;
      setCards((current) => [...current.slice(-(MAX_CARDS - 1)), { ...detail, id }]);
      timers.current.set(id, setTimeout(() => dismiss(id), AUTO_DISMISS_MS));
    };
    window.addEventListener(EVENT, onRoll);
    const pending = timers.current;
    return () => {
      window.removeEventListener(EVENT, onRoll);
      pending.forEach((timer) => clearTimeout(timer));
      pending.clear();
    };
  }, []);

  if (!cards.length) return null;
  return (
    <div
      aria-live="polite"
      aria-label="Resultados de rolagem"
      className="pointer-events-none fixed bottom-4 left-4 z-50 flex w-[min(20rem,calc(100vw-2rem))] flex-col gap-2"
    >
      {cards.map((card) => (
        <div
          key={card.id}
          role="status"
          className="pointer-events-auto flex items-start gap-3 rounded-sm border border-primary/50 bg-background/95 p-3 shadow-[0_0_18px_rgba(56,189,248,0.25)] backdrop-blur"
        >
          <Dices className="mt-1 shrink-0 text-primary" size={22} aria-hidden />
          <div className="min-w-0 flex-1">
            {card.characterName && (
              <p className="truncate text-xs font-semibold tracking-wide text-primary">
                {card.characterName}
              </p>
            )}
            <p className="truncate text-xs text-muted-foreground">{card.title}</p>
            {card.total !== null && (
              <p className="font-mono text-3xl leading-none text-primary">{card.total}</p>
            )}
            <p className="mt-1 break-words font-mono text-xs text-muted-foreground">
              {card.summary}
            </p>
          </div>
          <button
            type="button"
            aria-label="Fechar resultado da rolagem"
            className="shrink-0 text-muted-foreground hover:text-foreground"
            onClick={() =>
              setCards((current) => current.filter((entry) => entry.id !== card.id))
            }
          >
            <X size={16} aria-hidden />
          </button>
        </div>
      ))}
    </div>
  );
}
