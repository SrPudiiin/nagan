export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      player_admin_attempts: {
        Row: {
          attempts: number
          user_id: string
          window_started: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          user_id: string
          window_started?: string
        }
        Update: {
          attempts?: number
          user_id?: string
          window_started?: string
        }
        Relationships: []
      }
      player_character_sheet_history: {
        Row: {
          actor_id: string
          created_at: string
          id: string
          sheet: NonNullable<Json>
          sheet_id: string
          status: string
          version: number
        }
        ComputedFields: never
        Insert: {
          actor_id: string
          created_at?: string
          id?: string
          sheet: NonNullable<Json>
          sheet_id: string
          status: string
          version: number
        }
        Update: {
          actor_id?: string
          created_at?: string
          id?: string
          sheet?: NonNullable<Json>
          sheet_id?: string
          status?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "player_character_sheet_history_sheet_id_fkey"
            columns: ["sheet_id"]
            isOneToOne: false
            referencedRelation: "player_character_sheets"
            referencedColumns: ["id"]
          },
        ]
      }
      player_character_sheets: {
        Row: {
          combat_state: NonNullable<Json>
          id: string
          owner_id: string
          record_id: string | null
          sheet: NonNullable<Json>
          status: string
          updated_at: string
          version: number
        }
        ComputedFields: never
        Insert: {
          combat_state?: NonNullable<Json>
          id?: string
          owner_id: string
          record_id?: string | null
          sheet?: NonNullable<Json>
          status?: string
          updated_at?: string
          version?: number
        }
        Update: {
          combat_state?: NonNullable<Json>
          id?: string
          owner_id?: string
          record_id?: string | null
          sheet?: NonNullable<Json>
          status?: string
          updated_at?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "player_character_sheets_record_id_fkey"
            columns: ["record_id"]
            isOneToOne: true
            referencedRelation: "player_records"
            referencedColumns: ["id"]
          },
        ]
      }
      player_item_catalog: {
        Row: {
          category: string
          created_by: string | null
          custom: boolean
          id: string
          legacy_id: string
          model: NonNullable<Json>
          name: string
          source_section: string
        }
        ComputedFields: never
        Insert: {
          category: string
          created_by?: string | null
          custom?: boolean
          id: string
          legacy_id?: string
          model: NonNullable<Json>
          name: string
          source_section: string
        }
        Update: {
          category?: string
          created_by?: string | null
          custom?: boolean
          id?: string
          legacy_id?: string
          model?: NonNullable<Json>
          name?: string
          source_section?: string
        }
        Relationships: []
      }
      player_item_instances: {
        Row: {
          bound: boolean
          dur: number
          id: string
          loaded: number
          material: string
          model_id: string
          notes: string
          profile: NonNullable<Json>
          pv: number
          quality: string
          quantity: number
          sheet_id: string
          slot: string
        }
        ComputedFields: never
        Insert: {
          bound?: boolean
          dur?: number
          id?: string
          loaded?: number
          material?: string
          model_id: string
          notes?: string
          profile: NonNullable<Json>
          pv?: number
          quality: string
          quantity?: number
          sheet_id: string
          slot?: string
        }
        Update: {
          bound?: boolean
          dur?: number
          id?: string
          loaded?: number
          material?: string
          model_id?: string
          notes?: string
          profile?: NonNullable<Json>
          pv?: number
          quality?: string
          quantity?: number
          sheet_id?: string
          slot?: string
        }
        Relationships: [
          {
            foreignKeyName: "player_item_instances_sheet_id_fkey"
            columns: ["sheet_id"]
            isOneToOne: false
            referencedRelation: "player_character_sheets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "player_item_instances_model_fk"
            columns: ["model_id"]
            isOneToOne: false
            referencedRelation: "player_item_catalog"
            referencedColumns: ["id"]
          },
        ]
      }
      player_item_id_map: {
        Row: {
          created_at: string
          kind: string
          legacy_id: string
          stable_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          kind: string
          legacy_id: string
          stable_id: string
        }
        Update: {
          created_at?: string
          kind?: string
          legacy_id?: string
          stable_id?: string
        }
        Relationships: []
      }
      player_item_materials: {
        Row: {
          definition: NonNullable<Json>
          id: string
          legacy_id: string
          name: string
          source_section: string
          tier: string
        }
        ComputedFields: never
        Insert: {
          definition: NonNullable<Json>
          id: string
          legacy_id?: string
          name: string
          source_section?: string
          tier: string
        }
        Update: {
          definition?: NonNullable<Json>
          id?: string
          legacy_id?: string
          name?: string
          source_section?: string
          tier?: string
        }
        Relationships: []
      }
      player_item_properties: {
        Row: {
          definition: NonNullable<Json>
          description: string
          id: string
          kind: string
          legacy_id: string
          name: string
          source_section: string
        }
        ComputedFields: never
        Insert: {
          definition: NonNullable<Json>
          description: string
          id: string
          name: string
          source_section: string
        }
        Update: {
          definition?: NonNullable<Json>
          description?: string
          id?: string
          name?: string
          source_section?: string
        }
        Relationships: []
      }
      player_party_members: {
        Row: {
          character_id: string
          id: string
          party_id: string
        }
        ComputedFields: never
        Insert: {
          character_id: string
          id?: string
          party_id: string
        }
        Update: {
          character_id?: string
          id?: string
          party_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "player_party_members_character_id_fkey"
            columns: ["character_id"]
            isOneToOne: false
            referencedRelation: "player_records"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "player_party_members_party_id_fkey"
            columns: ["party_id"]
            isOneToOne: false
            referencedRelation: "player_records"
            referencedColumns: ["id"]
          },
        ]
      }
      player_wallet: {
        Row: {
          initial_granted_at: string | null
          initial_nr: number | null
          initial_state: string
          li: number
          lu: number
          nr: number
          received_nr: number
          sheet_id: string
          sl: number
          spent_nr: number
          updated_at: string
          version: number
        }
        ComputedFields: never
        Insert: {
          initial_granted_at?: string | null
          initial_nr?: number | null
          initial_state?: string
          li?: number
          lu?: number
          nr?: number
          received_nr?: number
          sheet_id: string
          sl?: number
          spent_nr?: number
          updated_at?: string
          version?: number
        }
        Update: {
          initial_granted_at?: string | null
          initial_nr?: number | null
          initial_state?: string
          li?: number
          lu?: number
          nr?: number
          received_nr?: number
          sheet_id?: string
          sl?: number
          spent_nr?: number
          updated_at?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "player_wallet_sheet_id_fkey"
            columns: ["sheet_id"]
            isOneToOne: true
            referencedRelation: "player_character_sheets"
            referencedColumns: ["id"]
          },
        ]
      }
      player_admin_audit: {
        Row: {
          action: string
          actor_id: string
          created_at: string
          details: Json
          id: string
          reason: string
          sheet_id: string
          sheet_name: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id: string
          created_at?: string
          details?: Json
          id?: string
          reason?: string
          sheet_id: string
          sheet_name?: string
        }
        Update: {
          action?: string
          actor_id?: string
          created_at?: string
          details?: Json
          id?: string
          reason?: string
          sheet_id?: string
          sheet_name?: string
        }
        Relationships: []
      }
      player_progression: {
        Row: {
          allow_manual: boolean
          initial_pt_amount: number | null
          initial_pt_granted_at: string | null
          initial_pt_state: string
          pa: number
          pa_received: number
          pa_spent: number
          pt: number
          pt_received: number
          pt_spent: number
          sheet_id: string
          state: NonNullable<Json>
          version: number
        }
        ComputedFields: never
        Insert: {
          allow_manual?: boolean
          initial_pt_amount?: number | null
          initial_pt_granted_at?: string | null
          initial_pt_state?: string
          pa?: number
          pa_received?: number
          pa_spent?: number
          pt?: number
          pt_received?: number
          pt_spent?: number
          sheet_id: string
          state?: NonNullable<Json>
          version?: number
        }
        Update: {
          allow_manual?: boolean
          initial_pt_amount?: number | null
          initial_pt_granted_at?: string | null
          initial_pt_state?: string
          pa?: number
          pa_received?: number
          pa_spent?: number
          pt?: number
          pt_received?: number
          pt_spent?: number
          sheet_id?: string
          state?: NonNullable<Json>
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "player_progression_sheet_id_fkey"
            columns: ["sheet_id"]
            isOneToOne: true
            referencedRelation: "player_character_sheets"
            referencedColumns: ["id"]
          },
        ]
      }
      player_progression_history: {
        Row: {
          actor_id: string
          created_at: string
          details: NonNullable<Json>
          id: string
          kind: string
          pa_after: number
          pa_delta: number
          pt_after: number
          pt_delta: number
          reason: string
          request_id: string
          sheet_id: string
        }
        ComputedFields: never
        Insert: {
          actor_id: string
          created_at?: string
          details?: NonNullable<Json>
          id?: string
          kind: string
          pa_after: number
          pa_delta: number
          pt_after: number
          pt_delta: number
          reason: string
          request_id: string
          sheet_id: string
        }
        Update: {
          actor_id?: string
          created_at?: string
          details?: NonNullable<Json>
          id?: string
          kind?: string
          pa_after?: number
          pa_delta?: number
          pt_after?: number
          pt_delta?: number
          reason?: string
          request_id?: string
          sheet_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "player_progression_history_sheet_id_fkey"
            columns: ["sheet_id"]
            isOneToOne: false
            referencedRelation: "player_character_sheets"
            referencedColumns: ["id"]
          },
        ]
      }
      player_progression_requests: {
        Row: {
          created_at: string
          id: string
          owner_id: string
          payload: NonNullable<Json>
          review_note: string
          reviewer_id: string | null
          sheet_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          owner_id: string
          payload: NonNullable<Json>
          review_note?: string
          reviewer_id?: string | null
          sheet_id: string
          status?: string
        }
        Update: {
          created_at?: string
          id?: string
          owner_id?: string
          payload?: NonNullable<Json>
          review_note?: string
          reviewer_id?: string | null
          sheet_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "player_progression_requests_sheet_id_fkey"
            columns: ["sheet_id"]
            isOneToOne: false
            referencedRelation: "player_character_sheets"
            referencedColumns: ["id"]
          },
        ]
      }
      player_ranking: {
        Row: {
          class_name: string
          continent: string
          created_at: string
          description: string
          id: string
          listed: boolean
          name: string
          portrait: string
          position: number | null
          pr: number
          race: string
          recent_change: number
          recognized: boolean
          record_id: string | null
          registration: number
          status: string
          title: string
          unranker: boolean
        }
        ComputedFields: never
        Insert: {
          class_name?: string
          continent?: string
          created_at?: string
          description?: string
          id?: string
          listed?: boolean
          name: string
          portrait?: string
          position?: number | null
          pr?: number
          race?: string
          recent_change?: number
          recognized?: boolean
          record_id?: string | null
          registration?: never
          status?: string
          title?: string
          unranker?: boolean
        }
        Update: {
          class_name?: string
          continent?: string
          created_at?: string
          description?: string
          id?: string
          listed?: boolean
          name?: string
          portrait?: string
          position?: number | null
          pr?: number
          race?: string
          recent_change?: number
          recognized?: boolean
          record_id?: string | null
          registration?: never
          status?: string
          title?: string
          unranker?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "player_ranking_record_id_fkey"
            columns: ["record_id"]
            isOneToOne: true
            referencedRelation: "player_records"
            referencedColumns: ["id"]
          },
        ]
      }
      player_ranking_events: {
        Row: {
          actor_id: string
          created_at: string
          description: string
          evaluation: NonNullable<Json>
          id: string
          name: string
          result: string
          undo_of: string | null
        }
        ComputedFields: never
        Insert: {
          actor_id: string
          created_at?: string
          description?: string
          evaluation?: NonNullable<Json>
          id: string
          name: string
          result?: string
          undo_of?: string | null
        }
        Update: {
          actor_id?: string
          created_at?: string
          description?: string
          evaluation?: NonNullable<Json>
          id?: string
          name?: string
          result?: string
          undo_of?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "player_ranking_events_undo_of_fkey"
            columns: ["undo_of"]
            isOneToOne: true
            referencedRelation: "player_ranking_events"
            referencedColumns: ["id"]
          },
        ]
      }
      player_ranking_history: {
        Row: {
          actor_id: string
          created_at: string
          event_id: string
          id: string
          participant_id: string
          position_after: number | null
          position_before: number | null
          pr_after: number
          pr_before: number
          reason: string
          title_after: string
          title_before: string
        }
        ComputedFields: never
        Insert: {
          actor_id: string
          created_at?: string
          event_id: string
          id?: string
          participant_id: string
          position_after?: number | null
          position_before?: number | null
          pr_after: number
          pr_before: number
          reason: string
          title_after: string
          title_before: string
        }
        Update: {
          actor_id?: string
          created_at?: string
          event_id?: string
          id?: string
          participant_id?: string
          position_after?: number | null
          position_before?: number | null
          pr_after?: number
          pr_before?: number
          reason?: string
          title_after?: string
          title_before?: string
        }
        Relationships: [
          {
            foreignKeyName: "player_ranking_history_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "player_ranking_events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "player_ranking_history_participant_id_fkey"
            columns: ["participant_id"]
            isOneToOne: false
            referencedRelation: "player_ranking"
            referencedColumns: ["id"]
          },
        ]
      }
      player_ranking_notifications: {
        Row: {
          created_at: string
          history_id: string
          id: string
          read_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          history_id: string
          id?: string
          read_at?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          history_id?: string
          id?: string
          read_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "player_ranking_notifications_history_id_fkey"
            columns: ["history_id"]
            isOneToOne: false
            referencedRelation: "player_ranking_history"
            referencedColumns: ["id"]
          },
        ]
      }
      player_records: {
        Row: {
          additional_info: string
          category: string
          created_at: string
          description: string
          floor_number: number | null
          hp_current: number
          hp_max: number
          id: string
          karma: number
          kind: string
          mana_current: number
          mana_max: number
          manual_rank: number | null
          name: string
          owner_id: string | null
          rewards: string
          status: string
          visibility: string
        }
        ComputedFields: never
        Insert: {
          additional_info?: string
          category?: string
          created_at?: string
          description?: string
          floor_number?: number | null
          hp_current?: number
          hp_max?: number
          id?: string
          karma?: number
          kind: string
          mana_current?: number
          mana_max?: number
          manual_rank?: number | null
          name: string
          owner_id?: string | null
          rewards?: string
          status?: string
          visibility?: string
        }
        Update: {
          additional_info?: string
          category?: string
          created_at?: string
          description?: string
          floor_number?: number | null
          hp_current?: number
          hp_max?: number
          id?: string
          karma?: number
          kind?: string
          mana_current?: number
          mana_max?: number
          manual_rank?: number | null
          name?: string
          owner_id?: string | null
          rewards?: string
          status?: string
          visibility?: string
        }
        Relationships: []
      }
      player_sheet_actions: {
        Row: {
          actor_id: string
          created_at: string
          details: NonNullable<Json>
          id: string
          kind: string
          label: string
          sheet_id: string
        }
        ComputedFields: never
        Insert: {
          actor_id: string
          created_at?: string
          details: NonNullable<Json>
          id: string
          kind: string
          label: string
          sheet_id: string
        }
        Update: {
          actor_id?: string
          created_at?: string
          details?: NonNullable<Json>
          id?: string
          kind?: string
          label?: string
          sheet_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "player_sheet_actions_sheet_id_fkey"
            columns: ["sheet_id"]
            isOneToOne: false
            referencedRelation: "player_character_sheets"
            referencedColumns: ["id"]
          },
        ]
      }
      player_special_entities: {
        Row: {
          aura_property: Json | null
          base_model_id: string
          base_profile: NonNullable<Json>
          bearer_sheet_id: string | null
          class_name: string
          composition_effects: number
          created_at: string
          created_by: string | null
          creation_request_id: string | null
          current_form: string
          dur: number
          goals: string
          heritage: string
          human_form: string
          id: string
          identity: string
          intrinsic_power: string
          item_instance_id: string | null
          kind: string
          material: string
          memories: string
          name: string
          notes: string
          personality: string
          profile: NonNullable<Json>
          pv: number
          resources: NonNullable<Json>
          stage: string | null
          updated_at: string
          version: number
          weapon_form: string
        }
        ComputedFields: never
        Insert: {
          aura_property?: Json | null
          base_model_id?: string
          base_profile: NonNullable<Json>
          bearer_sheet_id?: string | null
          class_name?: string
          composition_effects?: number
          created_at?: string
          created_by?: string | null
          creation_request_id?: string | null
          current_form?: string
          dur?: number
          goals?: string
          heritage?: string
          human_form?: string
          id?: string
          identity?: string
          intrinsic_power?: string
          item_instance_id?: string | null
          kind: string
          material?: string
          memories?: string
          name: string
          notes?: string
          personality?: string
          profile: NonNullable<Json>
          pv?: number
          resources?: NonNullable<Json>
          stage?: string | null
          updated_at?: string
          version?: number
          weapon_form?: string
        }
        Update: {
          aura_property?: Json | null
          base_model_id?: string
          base_profile?: NonNullable<Json>
          bearer_sheet_id?: string | null
          class_name?: string
          composition_effects?: number
          created_at?: string
          created_by?: string | null
          creation_request_id?: string | null
          current_form?: string
          dur?: number
          goals?: string
          heritage?: string
          human_form?: string
          id?: string
          identity?: string
          intrinsic_power?: string
          item_instance_id?: string | null
          kind?: string
          material?: string
          memories?: string
          name?: string
          notes?: string
          personality?: string
          profile?: NonNullable<Json>
          pv?: number
          resources?: NonNullable<Json>
          stage?: string | null
          updated_at?: string
          version?: number
          weapon_form?: string
        }
        Relationships: [
          {
            foreignKeyName: "player_special_entities_bearer_sheet_id_fkey"
            columns: ["bearer_sheet_id"]
            isOneToOne: false
            referencedRelation: "player_character_sheets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "player_special_entities_item_instance_id_fkey"
            columns: ["item_instance_id"]
            isOneToOne: true
            referencedRelation: "player_item_instances"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          created_at: string
          id: string
          username: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id: string
          username?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          username?: string | null
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          expires_at: string
          id: string
          role: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          expires_at?: string
          id?: string
          role?: string
          user_id: string
        }
        Update: {
          expires_at?: string
          id?: string
          role?: string
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      player_progression_initial_pt_diagnostic: {
        Row: {
          initial_pt_amount: number | null
          initial_pt_granted_at: string | null
          initial_pt_state: string | null
          owner_id: string | null
          pa: number | null
          pt: number | null
          pt_received: number | null
          pt_spent: number | null
          sheet_id: string | null
          status: string | null
          updated_at: string | null
        }
        Relationships: []
      }
    }
    Functions: {
      commit_nagan_sheet: {
        Args: {
          _actor: string
          _expected_version?: number
          _id?: string
          _resources?: Json
          _sheet?: Json
          _status?: string
        }
        Returns: string
      }
      commit_player_progression: {
        Args: {
          _actor: string
          _approval_id?: string
          _details?: Json
          _kind: string
          _manual?: boolean
          _pa_delta: number
          _pt_delta: number
          _reason: string
          _request_id: string
          _resources: Json
          _sheet: Json
          _sheet_id: string
          _sheet_version: number
          _state: Json
          _version: number
        }
        Returns: undefined
      }
      commit_custom_item: {
        Args: {
          _actor: string
          _details: Json
          _instances: Json
          _label: string
          _model: Json
          _request_id: string
          _sheet_id: string | null
        }
        Returns: string
      }
      commit_item_transfer: {
        Args: {
          _actor: string
          _dest_sheet_id: string
          _details_in: Json
          _details_out: Json
          _item_id: string
          _label_in: string
          _label_out: string
          _new_item_id: string
          _origin_combat: Json
          _origin_resources: Json
          _origin_sheet: Json
          _origin_sheet_id: string
          _origin_version: number
          _quantity: number
          _request_id: string
          _request_id_dest: string
        }
        Returns: undefined
      }
      commit_player_ranking: {
        Args: {
          _actor: string
          _changes: Json
          _description: string
          _event_id: string
          _name: string
          _result: string
          _undo_of?: string
        }
        Returns: undefined
      }
      commit_player_sheet_action: {
        Args: {
          _actor: string
          _combat: Json
          _details: Json
          _items: Json
          _kind: string
          _label: string
          _request_id: string
          _resources: Json
          _sheet: Json
          _money_delta_nr?: number
          _sheet_id: string
          _version: number
          _wallet?: Json
        }
        Returns: undefined
      }
      admin_adjust_points: {
        Args: {
          _actor: string
          _details?: Json
          _pa_delta: number
          _pt_delta: number
          _reason: string
          _request_id: string
          _resources: Json
          _sheet: Json
          _sheet_id: string
          _sheet_version: number
          _state: Json
          _version: number
        }
        Returns: undefined
      }
      admin_delete_sheet: {
        Args: {
          _actor: string
          _confirm_name: string
          _reason: string
          _sheet_id: string
        }
        Returns: undefined
      }
      admin_set_attributes: {
        Args: {
          _actor: string
          _after: Json
          _before: Json
          _reason: string
          _resources: Json
          _sheet: Json
          _sheet_id: string
          _sheet_version: number
        }
        Returns: undefined
      }
      commit_special_entity: {
        Args: {
          _actor: string
          _details: Json
          _entity: Json
          _expected_version: number
          _instance: Json | null
          _label: string
          _remove_instance_id: string | null
          _request_id: string
        }
        Returns: string
      }
      consume_player_admin_attempt: {
        Args: { _user_id: string }
        Returns: boolean
      }
      delete_nagan_sheet: {
        Args: { _actor: string; _id: string }
        Returns: undefined
      }
      has_player_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      ranking_title: {
        Args: { _position: number; _recognized: boolean; _unranker: boolean }
        Returns: string
      }
      username_available: { Args: { _name: string }; Returns: boolean }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
