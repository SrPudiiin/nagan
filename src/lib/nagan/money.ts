// Player — Planeta de Nagan, livro 0.19, seção 9.17 (Economia e comércio).
// Moedas oficiais com equivalência fixa: Nari (NR, bronze) = 1 NR;
// Lira (LI, prata) = 10 NR; Sol (SL, ouro) = 10 LI = 100 NR;
// Lúria (LU, imperial) = 100 SL = 10.000 NR.
// A carteira guarda a QUANTIDADE de cada moeda (o jogador escolhe quanto tem
// de cada); o total é sempre derivado em NR inteiro, sem float.
import { z } from 'zod';

export const coinCodes = ['nr', 'li', 'sl', 'lu'] as const;
export type CoinCode = (typeof coinCodes)[number];
export const coinValueNr: Record<CoinCode, number> = { nr: 1, li: 10, sl: 100, lu: 10000 };
export const coinNames: Record<CoinCode, string> = {
  nr: 'Nari',
  li: 'Lira',
  sl: 'Sol',
  lu: 'Lúria',
};
export const coinSymbols: Record<CoinCode, string> = { nr: 'NR', li: 'LI', sl: 'SL', lu: 'LU' };
export const coinDefinitions: { code: CoinCode; name: string; symbol: string; material: string; valueNr: number }[] = [
  { code: 'nr', name: 'Nari', symbol: 'NR', material: 'bronze', valueNr: 1 },
  { code: 'li', name: 'Lira', symbol: 'LI', material: 'prata', valueNr: 10 },
  { code: 'sl', name: 'Sol', symbol: 'SL', material: 'ouro', valueNr: 100 },
  { code: 'lu', name: 'Lúria', symbol: 'LU', material: 'imperial', valueNr: 10000 },
];

export const coinCountsSchema = z.object({
  nr: z.number().int().min(0).max(100000000).default(0),
  li: z.number().int().min(0).max(100000000).default(0),
  sl: z.number().int().min(0).max(100000000).default(0),
  lu: z.number().int().min(0).max(100000000).default(0),
});
export type CoinCounts = z.infer<typeof coinCountsSchema>;
export const emptyCoins = (): CoinCounts => ({ nr: 0, li: 0, sl: 0, lu: 0 });

export function totalNr(coins: CoinCounts): number {
  return coinCodes.reduce((sum, code) => sum + coins[code] * coinValueNr[code], 0);
}

// Decomposição canônica (maiores moedas primeiro) de um total em NR.
export function coinsFromNr(total: number): CoinCounts {
  let rest = Math.max(0, Math.round(total));
  const coins = emptyCoins();
  for (const code of ['lu', 'sl', 'li', 'nr'] as CoinCode[]) {
    coins[code] = Math.floor(rest / coinValueNr[code]);
    rest -= coins[code] * coinValueNr[code];
  }
  return coins;
}

// Preço do catálogo (float em SL, já parseado por modelProfile) -> NR inteiro.
// null = sem preço no livro (ex.: instalações 9.13): nunca cobrar 0 em silêncio.
export function priceToNr(priceSl: number | null | undefined): number | null {
  if (priceSl === null || priceSl === undefined || !Number.isFinite(priceSl)) return null;
  return Math.round(priceSl * 100);
}

export function addCoins(coins: CoinCounts, delta: CoinCounts): CoinCounts {
  return {
    nr: coins.nr + delta.nr,
    li: coins.li + delta.li,
    sl: coins.sl + delta.sl,
    lu: coins.lu + delta.lu,
  };
}

// Pagamento com troco: gasta primeiro as moedas menores que o jogador tem e
// só quebra uma moeda maior quando necessário, preservando as denominações
// escolhidas sempre que possível. Saldo insuficiente = erro, sem negativo.
export function payCoins(coins: CoinCounts, costNr: number): CoinCounts {
  const cost = Math.round(costNr);
  if (cost < 0) throw new Error('Custo inválido.');
  if (totalNr(coins) < cost) throw new Error('Moedas insuficientes para pagar.');
  if (cost === 0) return { ...coins };
  const result = { ...coins };
  let remaining = cost;
  // 1) moedas menores ou iguais ao que falta, da menor para a maior.
  for (const code of coinCodes) {
    if (remaining === 0) break;
    const value = coinValueNr[code];
    if (value > remaining) continue;
    const use = Math.min(result[code], Math.floor(remaining / value));
    result[code] -= use;
    remaining -= use * value;
  }
  // 2) ainda falta: quebra a menor moeda maior disponível e devolve o troco
  //    em denominações canônicas.
  while (remaining > 0) {
    const breaker = coinCodes.find((code) => coinValueNr[code] > remaining && result[code] > 0);
    if (!breaker) {
      // Sem moeda maior: o restante só pode vir de moedas menores já contadas;
      // total suficiente garante que isto não acontece, mas nunca negativar.
      throw new Error('Moedas insuficientes para pagar.');
    }
    result[breaker] -= 1;
    const change = coinsFromNr(coinValueNr[breaker] - remaining);
    for (const code of coinCodes) result[code] += change[code];
    remaining = 0;
  }
  return result;
}

// Ajuste manual da carteira (jogador/mestre define quanto tem de cada moeda).
export function setCoins(coins: CoinCounts): CoinCounts {
  return coinCountsSchema.parse(coins);
}

export function formatCoins(coins: CoinCounts): string {
  const parts = (['lu', 'sl', 'li', 'nr'] as CoinCode[])
    .filter((code) => coins[code] > 0)
    .map((code) => `${coins[code]} ${coinSymbols[code]}`);
  return parts.length ? parts.join(' · ') : '0 NR';
}

export function formatTotalNr(total: number): string {
  const sl = total / 100;
  const slText = Number.isInteger(sl) ? String(sl) : sl.toFixed(2).replace(/\.?0+$/, '');
  return `${slText} SL (${total} NR)`;
}
