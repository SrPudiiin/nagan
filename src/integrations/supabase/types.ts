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
          sheet: Json
          sheet_id: string
          status: string
          version: number
        }
        Insert: {
          actor_id: string
          created_at?: string
          id?: string
          sheet: Json
          sheet_id: string
          status: string
          version: number
        }
        Update: {
          actor_id?: string
          created_at?: string
          id?: string
          sheet?: Json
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
          id: string
          owner_id: string
          record_id: string | null
          sheet: Json
          status: string
          updated_at: string
          version: number
        }
        Insert: {
          id?: string
          owner_id: string
          record_id?: string | null
          sheet?: Json
          status?: string
          updated_at?: string
          version?: number
        }
        Update: {
          id?: string
          owner_id?: string
          record_id?: string | null
          sheet?: Json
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
      player_party_members: {
        Row: {
          character_id: string
          id: string
          party_id: string
        }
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
      profiles: {
        Row: {
          created_at: string
          id: string
          username: string | null
        }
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
      [_ in never]: never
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
      consume_player_admin_attempt: {
        Args: { _user_id: string }
        Returns: boolean
      }
      delete_nagan_sheet: {
        Args: { _actor: string; _id: string }
        Returns: undefined
      }
      has_player_admin: { Args: never; Returns: boolean }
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
