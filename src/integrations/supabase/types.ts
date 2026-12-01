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
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      account_login_limits: {
        Row: {
          attempts: number
          bucket_key: string
          window_started_at: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          bucket_key: string
          window_started_at?: string
        }
        Update: {
          attempts?: number
          bucket_key?: string
          window_started_at?: string
        }
        Relationships: []
      }
      membership_applications: {
        Row: {
          age: number | null
          agreement_statement: string | null
          contribution: string
          created_at: string
          dbg_account: string | null
          discord_experience: string | null
          discord_username: string
          email: string
          exposure_risk_understanding: string | null
          id: string
          invited_by: string | null
          no_sharing_agreement: string | null
          offensive_language_comfort: string | null
          only_rule: string | null
          opsec_meaning: string | null
          preferred_name: string
          rc_meaning: string | null
          rc_purchasing_experience: string | null
          reason: string
          request_id: string
          rule_importance: string | null
          staff_authority_understanding: string | null
          three_warn_policy_agreement: string | null
          vendor_affiliation: string | null
        }
        ComputedFields: never
        Insert: {
          age?: number | null
          agreement_statement?: string | null
          contribution?: string
          created_at?: string
          dbg_account?: string | null
          discord_experience?: string | null
          discord_username: string
          email: string
          exposure_risk_understanding?: string | null
          id?: string
          invited_by?: string | null
          no_sharing_agreement?: string | null
          offensive_language_comfort?: string | null
          only_rule?: string | null
          opsec_meaning?: string | null
          preferred_name: string
          rc_meaning?: string | null
          rc_purchasing_experience?: string | null
          reason: string
          request_id: string
          rule_importance?: string | null
          staff_authority_understanding?: string | null
          three_warn_policy_agreement?: string | null
          vendor_affiliation?: string | null
        }
        Update: {
          age?: number | null
          agreement_statement?: string | null
          contribution?: string
          created_at?: string
          dbg_account?: string | null
          discord_experience?: string | null
          discord_username?: string
          email?: string
          exposure_risk_understanding?: string | null
          id?: string
          invited_by?: string | null
          no_sharing_agreement?: string | null
          offensive_language_comfort?: string | null
          only_rule?: string | null
          opsec_meaning?: string | null
          preferred_name?: string
          rc_meaning?: string | null
          rc_purchasing_experience?: string | null
          reason?: string
          request_id?: string
          rule_importance?: string | null
          staff_authority_understanding?: string | null
          three_warn_policy_agreement?: string | null
          vendor_affiliation?: string | null
        }
        Relationships: []
      }
      profiles: {
        Row: {
          created_at: string
          discord_username: string | null
          display_name: string
          id: string
          username: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          discord_username?: string | null
          display_name: string
          id: string
          username: string
        }
        Update: {
          created_at?: string
          discord_username?: string | null
          display_name?: string
          id?: string
          username?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      allow_account_login: { Args: { _bucket_key: string }; Returns: boolean }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
    }
    Enums: {
      app_role: "admin" | "member" | "moderator" | "staff"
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
    Enums: {
      app_role: ["admin", "member", "moderator", "staff"],
    },
  },
} as const
