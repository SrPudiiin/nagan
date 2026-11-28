import type { Database,Json } from '@/integrations/supabase/types';
// Pending additive schema. Replace this extension with generated types when
// db/nagan-sheets.sql can be applied; never edit the generated database file.
export type SheetRow = {id:string;record_id:string|null;owner_id:string;status:string;sheet:Json;version:number;updated_at:string};
export type HistoryRow = {id:string;sheet_id:string;version:number;actor_id:string;sheet:Json;status:string;created_at:string};
type Table<Row> = {Row:Row;Insert:Partial<Row>;Update:Partial<Row>;Relationships:[]};
export type NaganDatabase = Omit<Database,'public'> & {public:Omit<Database['public'],'Tables'|'Functions'> & {
 Tables:Database['public']['Tables'] & {player_character_sheets:Table<SheetRow>;player_character_sheet_history:Table<HistoryRow>};
 Functions:Database['public']['Functions'] & {
 commit_nagan_sheet:{Args:{_actor:string;_id:string|null;_expected_version:number;_sheet:Json;_status:string;_resources:Json};Returns:string};
 delete_nagan_sheet:{Args:{_actor:string;_id:string};Returns:undefined};
 };
}};
