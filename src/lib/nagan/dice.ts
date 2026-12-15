import { DiceRoll,NumberGenerator } from '@dice-roller/rpg-dice-roller';
export function rollDice(formula:string,variables:Record<string,number>={}){
 const expanded=formula.replace(/\b(?:FOR|AGI|VIG|INT|ESP|COR|Treinamento|Modificador)\b/gi,name=>String(variables[name.toUpperCase()]??0)).replace(/(^|[^\d])d/gi,'$11d').replace(/\s+/g,'');
 if(!expanded||expanded.length>200||!/^[\d+dD\-()*/.]+$/.test(expanded))throw new Error('Fórmula inválida. Use dados, atributos e modificadores numéricos.');
 let count=0;for(const m of expanded.matchAll(/(\d+)[dD](\d+)/g)){count+=Number(m[1]);if(![4,6,8,10,12,20,100].includes(Number(m[2])))throw new Error('Dados permitidos: d4, d6, d8, d10, d12, d20 e d100.');}if(count>100||/\d{8}/.test(expanded))throw new Error('Limite de 100 dados por rolagem.');
 NumberGenerator.generator.engine={next:()=>{const n=new Int32Array(1);crypto.getRandomValues(n);return n[0]??0;}};
 const roll=new DiceRoll(expanded);if(!Number.isFinite(roll.total))throw new Error('Resultado inválido.');
 return {formula,expanded,output:roll.output,total:roll.total,dice:JSON.parse(JSON.stringify(roll.rolls)) as unknown};
}
