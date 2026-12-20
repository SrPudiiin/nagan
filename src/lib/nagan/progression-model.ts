import { z } from 'zod';
import { abilityParamsSchema } from './power-model';
export { abilityParamsSchema };
export type { AbilityParams } from './power-model';
export const abilitySchema=z.object({id:z.string(),kind:z.enum(['physical','karma','unique']),name:z.string().trim().min(1).max(120),level:z.number().int().min(1).max(5),description:z.string().max(10000),cost:z.number().int().min(0).max(25),complexity:z.enum(['Simples','Intermediária','Avançada','Excepcional']).optional(),params:abilityParamsSchema.optional()});
export const progressionSchema=z.object({attributes:z.record(z.number().int().min(0).max(20)).default({}),skills:z.record(z.number().int().min(0).max(3)).default({}),proficiencies:z.array(z.string()).default([]),abilities:z.array(abilitySchema).default([]),classGrade:z.number().int().min(0).max(4).default(0),egoStage:z.string().max(120).default('')});
export type Progression=z.infer<typeof progressionSchema>;
export const emptyProgression=()=>progressionSchema.parse({});
export const attributeCost=(current:number,target:number)=>{if(!Number.isInteger(current)||!Number.isInteger(target)||current<0||target<=current||target>20)throw new Error('O atributo deve aumentar até o limite 20.');let cost=0;for(let n=current+1;n<=target;n++)cost+=Math.ceil(n/5);return cost;};
export const skillTotals=[0,1,3,6] as const;
export const uniqueTotals=[0,2,5,9,15,25] as const;
export const karmaTotals=[0,1,3,6] as const;
export const intelligenceMinimum=[0,0,3,5,7,9] as const;
export const classHearts=[0,5,10,15,20] as const;
export function levelCost(kind:'skill'|'karma'|'unique',current:number,target:number){const costs=kind==='skill'?skillTotals:kind==='karma'?karmaTotals:uniqueTotals;const a=costs[current],b=costs[target];if(a===undefined||b===undefined||target<=current)throw new Error('Escolha um grau superior válido.');return b-a;}
export const physicalRanges={Simples:[1,2],Intermediária:[3,4],Avançada:[5,6],Excepcional:[7,9]} as const;

// PT iniciais — padrão configurável (Fase 6 / Frente D).
// Livro v0.19, 10.2: cada personagem inicia com 5 PT livres, além das
// perícias e proficiências iniciais. Trava de criação (especificação, seção
// 4): durante a criação só Destreinado/Treinado (grau máximo 1); os PT
// iniciais são liberados somente após a finalização da ficha, nunca para
// começar Experiente/Expert. Espelho no banco: migração 0010
// (grant_initial_pt) concede este valor uma única vez por ficha na
// finalização; fichas finalizadas antes da migração não têm saldo alterado
// (marcadas 'legacy_unverified' para diagnóstico). Para ajustar/reverter no
// feedback: mudar initialPt aqui E o valor em grant_initial_pt via nova
// migração; fichas já concedidas não são debitadas automaticamente.
export const progressionConfig = {
  initialPt: 5,
  initialPtRelease: 'after-finalization',
  creationSkillGradeMax: 1,
} as const;
export const INITIAL_PT = progressionConfig.initialPt;
export type InitialPtState = 'pending' | 'granted' | 'legacy_unverified';
