import catalog from './catalog.json';
export function classPackage(className:string,specialization:string,grade:number){
 const entry=catalog.classes.find(c=>c.name===className);if(!entry||grade<1||grade>4)return [];
 const roman:Record<string,number>={I:1,II:2,III:3,IV:4};const paragraphs=entry.text.split(/\n\s*\n/);const result:string[]=[];let currentGrade=0,inSpecialization=false,selected=false;
 for(const paragraph of paragraphs){const section=/^Grau (IV|III|II|I)\s*[—–-]/.exec(paragraph);if(section){currentGrade=roman[section[1]??'']??0;inSpecialization=false;continue;}
 const spec=/^Especialização\s*[—–-]\s*(.+)/.exec(paragraph);if(spec){inSpecialization=true;selected=spec[1]?.trim()===specialization;continue;}
 if(inSpecialization){const tier=/^(IV|III|II|I)\s*[•—–-]/.exec(paragraph);const n=tier?roman[tier[1]??'']??0:0;if(selected&&n>0&&n<=grade)result.push(paragraph);}else if(currentGrade>0&&currentGrade<=grade)result.push(paragraph);
 }
 return result;
}
