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
      account_invite_permissions: {
        Row: {
          user_id: string
        }
        ComputedFields: never
        Insert: {
          user_id: string
        }
        Update: {
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "account_invite_permissions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      account_invite_uses: {
        Row: {
          invite_id: string
          used_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          invite_id: string
          used_at?: string
          user_id: string
        }
        Update: {
          invite_id?: string
          used_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "account_invite_uses_invite_id_fkey"
            columns: ["invite_id"]
            isOneToOne: false
            referencedRelation: "account_invites"
            referencedColumns: ["id"]
          },
        ]
      }
      account_invites: {
        Row: {
          claim_id: string | null
          claimed_at: string | null
          created_at: string
          created_by: string
          customer_grant: boolean
          expires_at: string
          id: string
          max_uses: number | null
          multi_use: boolean
          revoked_at: string | null
          revoked_by: string | null
          token_hash: string
          used_at: string | null
          used_by: string | null
          vendor_id: string | null
        }
        ComputedFields: never
        Insert: {
          claim_id?: string | null
          claimed_at?: string | null
          created_at?: string
          created_by: string
          customer_grant?: boolean
          expires_at: string
          id?: string
          max_uses?: number | null
          multi_use?: boolean
          revoked_at?: string | null
          revoked_by?: string | null
          token_hash: string
          used_at?: string | null
          used_by?: string | null
          vendor_id?: string | null
        }
        Update: {
          claim_id?: string | null
          claimed_at?: string | null
          created_at?: string
          created_by?: string
          customer_grant?: boolean
          expires_at?: string
          id?: string
          max_uses?: number | null
          multi_use?: boolean
          revoked_at?: string | null
          revoked_by?: string | null
          token_hash?: string
          used_at?: string | null
          used_by?: string | null
          vendor_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "account_invites_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      account_ip_bans: {
        Row: {
          acted_by: string
          created_at: string
          ip: unknown
          target_user_id: string
        }
        ComputedFields: never
        Insert: {
          acted_by: string
          created_at?: string
          ip: unknown
          target_user_id: string
        }
        Update: {
          acted_by?: string
          created_at?: string
          ip?: unknown
          target_user_id?: string
        }
        Relationships: []
      }
      account_login_history: {
        Row: {
          device: string
          id: string
          ip: unknown
          signed_in_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          device?: string
          id?: string
          ip: unknown
          signed_in_at?: string
          user_id: string
        }
        Update: {
          device?: string
          id?: string
          ip?: unknown
          signed_in_at?: string
          user_id?: string
        }
        Relationships: []
      }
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
      account_observed_ips: {
        Row: {
          ip: unknown
          last_seen_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          ip: unknown
          last_seen_at?: string
          user_id: string
        }
        Update: {
          ip?: unknown
          last_seen_at?: string
          user_id?: string
        }
        Relationships: []
      }
      account_panic_locks: {
        Row: {
          cleared_at: string | null
          cleared_by: string | null
          id: string
          ip: unknown
          locked_at: string
          target_is_admin: boolean
          user_id: string
        }
        ComputedFields: never
        Insert: {
          cleared_at?: string | null
          cleared_by?: string | null
          id?: string
          ip?: unknown
          locked_at?: string
          target_is_admin?: boolean
          user_id: string
        }
        Update: {
          cleared_at?: string | null
          cleared_by?: string | null
          id?: string
          ip?: unknown
          locked_at?: string
          target_is_admin?: boolean
          user_id?: string
        }
        Relationships: []
      }
      account_restrictions: {
        Row: {
          acted_by: string | null
          banned_at: string | null
          invalid_before: string | null
          ip_banned_at: string | null
          muted_until: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          acted_by?: string | null
          banned_at?: string | null
          invalid_before?: string | null
          ip_banned_at?: string | null
          muted_until?: string | null
          user_id: string
        }
        Update: {
          acted_by?: string | null
          banned_at?: string | null
          invalid_before?: string | null
          ip_banned_at?: string | null
          muted_until?: string | null
          user_id?: string
        }
        Relationships: []
      }
      account_security_alerts: {
        Row: {
          created_at: string
          details: NonNullable<Json>
          id: string
          kind: string
          reviewed_at: string | null
          reviewed_by: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          details?: NonNullable<Json>
          id?: string
          kind: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          details?: NonNullable<Json>
          id?: string
          kind?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          user_id?: string
        }
        Relationships: []
      }
      badges: {
        Row: {
          audience: string
          category: string
          created_at: string
          created_by: string | null
          description: string
          detail: string | null
          id: string
          image_path: string | null
          name: string
          rule: string | null
          threshold: number | null
        }
        ComputedFields: never
        Insert: {
          audience?: string
          category?: string
          created_at?: string
          created_by?: string | null
          description?: string
          detail?: string | null
          id?: string
          image_path?: string | null
          name: string
          rule?: string | null
          threshold?: number | null
        }
        Update: {
          audience?: string
          category?: string
          created_at?: string
          created_by?: string | null
          description?: string
          detail?: string | null
          id?: string
          image_path?: string | null
          name?: string
          rule?: string | null
          threshold?: number | null
        }
        Relationships: []
      }
      cart_items: {
        Row: {
          created_at: string
          id: string
          locked_price_cents: number | null
          option_id: string
          price_locked_until: string | null
          quantity: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          locked_price_cents?: number | null
          option_id: string
          price_locked_until?: string | null
          quantity?: number
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          locked_price_cents?: number | null
          option_id?: string
          price_locked_until?: string | null
          quantity?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cart_items_option_id_fkey"
            columns: ["option_id"]
            isOneToOne: false
            referencedRelation: "product_options"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_accounts: {
        Row: {
          created_at: string
          matrix_password: string
          matrix_user_id: string
          restriction_access_token: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          matrix_password: string
          matrix_user_id: string
          restriction_access_token?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          matrix_password?: string
          matrix_user_id?: string
          restriction_access_token?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_accounts_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_categories: {
        Row: {
          created_at: string
          id: string
          minimum_role: Database["public"]["Enums"]["app_role"]
          name: string
          position: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          minimum_role?: Database["public"]["Enums"]["app_role"]
          name: string
          position?: number
        }
        Update: {
          created_at?: string
          id?: string
          minimum_role?: Database["public"]["Enums"]["app_role"]
          name?: string
          position?: number
        }
        Relationships: []
      }
      chat_emojis: {
        Row: {
          created_at: string
          created_by: string
          id: string
          name: string
          path: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          id?: string
          name: string
          path: string
        }
        Update: {
          created_at?: string
          created_by?: string
          id?: string
          name?: string
          path?: string
        }
        Relationships: []
      }
      chat_messages: {
        Row: {
          attachments: string[]
          author_id: string
          body: string
          created_at: string
          edited_at: string | null
          id: string
          removed_at: string | null
          removed_by: string | null
          reply_to_id: string | null
          room_id: string
        }
        ComputedFields: never
        Insert: {
          attachments?: string[]
          author_id: string
          body: string
          created_at?: string
          edited_at?: string | null
          id?: string
          removed_at?: string | null
          removed_by?: string | null
          reply_to_id?: string | null
          room_id: string
        }
        Update: {
          attachments?: string[]
          author_id?: string
          body?: string
          created_at?: string
          edited_at?: string | null
          id?: string
          removed_at?: string | null
          removed_by?: string | null
          reply_to_id?: string | null
          room_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_messages_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chat_messages_removed_by_fkey"
            columns: ["removed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chat_messages_room_id_fkey"
            columns: ["room_id"]
            isOneToOne: false
            referencedRelation: "chat_rooms"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_moderation_service: {
        Row: {
          access_token: string
          saved_at: string
          singleton: boolean
        }
        ComputedFields: never
        Insert: {
          access_token: string
          saved_at?: string
          singleton?: boolean
        }
        Update: {
          access_token?: string
          saved_at?: string
          singleton?: boolean
        }
        Relationships: []
      }
      chat_room_access: {
        Row: {
          access: string
          room_id: string
          updated_at: string
          updated_by: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          access: string
          room_id: string
          updated_at?: string
          updated_by?: string | null
          user_id: string
        }
        Update: {
          access?: string
          room_id?: string
          updated_at?: string
          updated_by?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_room_access_room_id_fkey"
            columns: ["room_id"]
            isOneToOne: false
            referencedRelation: "chat_rooms"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chat_room_access_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chat_room_access_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_rooms: {
        Row: {
          category_id: string | null
          created_at: string
          created_by: string | null
          description: string
          id: string
          kind: string
          minimum_role: Database["public"]["Enums"]["app_role"]
          minimum_tier: Database["public"]["Enums"]["membership_tier"]
          name: string
          parent_id: string | null
          position: number
          slug: string
          vendor_id: string | null
        }
        ComputedFields: never
        Insert: {
          category_id?: string | null
          created_at?: string
          created_by?: string | null
          description?: string
          id?: string
          kind?: string
          minimum_role?: Database["public"]["Enums"]["app_role"]
          minimum_tier?: Database["public"]["Enums"]["membership_tier"]
          name: string
          parent_id?: string | null
          position?: number
          slug: string
          vendor_id?: string | null
        }
        Update: {
          category_id?: string | null
          created_at?: string
          created_by?: string | null
          description?: string
          id?: string
          kind?: string
          minimum_role?: Database["public"]["Enums"]["app_role"]
          minimum_tier?: Database["public"]["Enums"]["membership_tier"]
          name?: string
          parent_id?: string | null
          position?: number
          slug?: string
          vendor_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "chat_rooms_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "chat_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chat_rooms_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chat_rooms_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "chat_rooms"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chat_rooms_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      device_unlock_settings: {
        Row: {
          enforcement_enabled: boolean
          max_unlock_seconds: number
          pilot_user_id: string | null
          singleton: boolean
        }
        ComputedFields: never
        Insert: {
          enforcement_enabled?: boolean
          max_unlock_seconds?: number
          pilot_user_id?: string | null
          singleton?: boolean
        }
        Update: {
          enforcement_enabled?: boolean
          max_unlock_seconds?: number
          pilot_user_id?: string | null
          singleton?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "device_unlock_settings_pilot_user_id_fkey"
            columns: ["pilot_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      discord_update_posts: {
        Row: {
          id: string
          message_url: string
          notes: string
          posted_at: string
          posted_by: string
          request_id: string
          version: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          message_url: string
          notes: string
          posted_at?: string
          posted_by: string
          request_id: string
          version: string
        }
        Update: {
          id?: string
          message_url?: string
          notes?: string
          posted_at?: string
          posted_by?: string
          request_id?: string
          version?: string
        }
        Relationships: []
      }
      email_notification_sends: {
        Row: {
          kind: string
          sent_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          kind: string
          sent_at?: string
          user_id: string
        }
        Update: {
          kind?: string
          sent_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "email_notification_sends_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      email_outbox: {
        Row: {
          created_at: string
          kind: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          kind: string
          user_id: string
        }
        Update: {
          created_at?: string
          kind?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "email_outbox_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      founding_settings: {
        Row: {
          launch_date: string | null
          required_ms: number
          singleton: boolean
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          launch_date?: string | null
          required_ms?: number
          singleton?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          launch_date?: string | null
          required_ms?: number
          singleton?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "founding_settings_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      founding_time_baselines: {
        Row: {
          baseline_ms: number
          created_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          baseline_ms: number
          created_at?: string
          user_id: string
        }
        Update: {
          baseline_ms?: number
          created_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "founding_time_baselines_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      landing_visits: {
        Row: {
          details: NonNullable<Json>
          device: string
          id: string
          ip: unknown
          seen_at: string
          user_agent: string
        }
        ComputedFields: never
        Insert: {
          details?: NonNullable<Json>
          device: string
          id?: string
          ip: unknown
          seen_at?: string
          user_agent?: string
        }
        Update: {
          details?: NonNullable<Json>
          device?: string
          id?: string
          ip?: unknown
          seen_at?: string
          user_agent?: string
        }
        Relationships: []
      }
      location_check_passes: {
        Row: {
          passed_at: string
          session_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          passed_at?: string
          session_id: string
          user_id: string
        }
        Update: {
          passed_at?: string
          session_id?: string
          user_id?: string
        }
        Relationships: []
      }
      location_false_positives: {
        Row: {
          id: string
          marked_at: string
          marked_by: string
          match_event_id: string | null
          note: string | null
          station_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          marked_at?: string
          marked_by: string
          match_event_id?: string | null
          note?: string | null
          station_id: string
          user_id: string
        }
        Update: {
          id?: string
          marked_at?: string
          marked_by?: string
          match_event_id?: string | null
          note?: string | null
          station_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "location_false_positives_match_event_id_fkey"
            columns: ["match_event_id"]
            isOneToOne: false
            referencedRelation: "location_match_events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "location_false_positives_station_id_fkey"
            columns: ["station_id"]
            isOneToOne: false
            referencedRelation: "police_stations"
            referencedColumns: ["id"]
          },
        ]
      }
      location_match_events: {
        Row: {
          admin_dismissed_at: string | null
          caused_lockdown: boolean
          created_at: string
          distance_ft: number
          id: string
          known_false_positive: boolean
          marked_by: string | null
          marked_false_positive_at: string | null
          state: string | null
          station_id: string | null
          station_latitude: number
          station_longitude: number
          station_name: string
          street_address: string | null
          town_or_city: string | null
          user_id: string
          username: string | null
          zip: string | null
        }
        ComputedFields: never
        Insert: {
          admin_dismissed_at?: string | null
          caused_lockdown?: boolean
          created_at?: string
          distance_ft: number
          id?: string
          known_false_positive?: boolean
          marked_by?: string | null
          marked_false_positive_at?: string | null
          state?: string | null
          station_id?: string | null
          station_latitude: number
          station_longitude: number
          station_name: string
          street_address?: string | null
          town_or_city?: string | null
          user_id: string
          username?: string | null
          zip?: string | null
        }
        Update: {
          admin_dismissed_at?: string | null
          caused_lockdown?: boolean
          created_at?: string
          distance_ft?: number
          id?: string
          known_false_positive?: boolean
          marked_by?: string | null
          marked_false_positive_at?: string | null
          state?: string | null
          station_id?: string | null
          station_latitude?: number
          station_longitude?: number
          station_name?: string
          street_address?: string | null
          town_or_city?: string | null
          user_id?: string
          username?: string | null
          zip?: string | null
        }
        Relationships: []
      }
      login_security_settings: {
        Row: {
          officer_user_id: string | null
          singleton: boolean
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          officer_user_id?: string | null
          singleton?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          officer_user_id?: string | null
          singleton?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      mainnet_xmr_ledger: {
        Row: {
          created_at: string
          delta_atomic: string
          id: string
          kind: string
          operation_id: string | null
          order_id: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          delta_atomic: string
          id?: string
          kind: string
          operation_id?: string | null
          order_id?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          delta_atomic?: string
          id?: string
          kind?: string
          operation_id?: string | null
          order_id?: string | null
          user_id?: string
        }
        Relationships: []
      }
      market_categories: {
        Row: {
          id: string
          name: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          name: string
        }
        Update: {
          id?: string
          name?: string
        }
        Relationships: []
      }
      market_dispute_losses: {
        Row: {
          created_at: string
          decided_by: string
          id: string
          loser_id: string
          order_id: string
          reason: string
          winner_side: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          decided_by: string
          id?: string
          loser_id: string
          order_id: string
          reason: string
          winner_side: string
        }
        Update: {
          created_at?: string
          decided_by?: string
          id?: string
          loser_id?: string
          order_id?: string
          reason?: string
          winner_side?: string
        }
        Relationships: []
      }
      market_featured_vendors: {
        Row: {
          month: string
          promotion_kind: string
          slot: number
          updated_at: string
          updated_by: string | null
          vendor_id: string
        }
        ComputedFields: never
        Insert: {
          month?: string
          promotion_kind: string
          slot: number
          updated_at?: string
          updated_by?: string | null
          vendor_id: string
        }
        Update: {
          month?: string
          promotion_kind?: string
          slot?: number
          updated_at?: string
          updated_by?: string | null
          vendor_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "market_featured_vendors_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "market_featured_vendors_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      market_images: {
        Row: {
          deleting_at: string | null
          path: string
          unused_since: string | null
        }
        ComputedFields: never
        Insert: {
          deleting_at?: string | null
          path: string
          unused_since?: string | null
        }
        Update: {
          deleting_at?: string | null
          path?: string
          unused_since?: string | null
        }
        Relationships: []
      }
      market_order_events: {
        Row: {
          actor_id: string | null
          created_at: string
          details: NonNullable<Json>
          from_status: string | null
          id: string
          kind: string
          order_id: string
          to_status: string
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          created_at?: string
          details?: NonNullable<Json>
          from_status?: string | null
          id?: string
          kind: string
          order_id: string
          to_status: string
        }
        Update: {
          actor_id?: string | null
          created_at?: string
          details?: NonNullable<Json>
          from_status?: string | null
          id?: string
          kind?: string
          order_id?: string
          to_status?: string
        }
        Relationships: [
          {
            foreignKeyName: "market_order_events_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "market_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      market_order_shipments: {
        Row: {
          evidence_path: string | null
          evidence_text: string
          late_submission: boolean
          order_id: string
          review_note: string
          review_status: string
          reviewed_at: string | null
          reviewed_by: string | null
          submitted_at: string
          submitted_by: string
        }
        ComputedFields: never
        Insert: {
          evidence_path?: string | null
          evidence_text: string
          late_submission?: boolean
          order_id: string
          review_note?: string
          review_status?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          submitted_at?: string
          submitted_by: string
        }
        Update: {
          evidence_path?: string | null
          evidence_text?: string
          late_submission?: boolean
          order_id?: string
          review_note?: string
          review_status?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          submitted_at?: string
          submitted_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "market_order_shipments_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "market_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      market_order_stock: {
        Row: {
          order_id: string
          product_id: string
          quantity: number
        }
        ComputedFields: never
        Insert: {
          order_id: string
          product_id: string
          quantity: number
        }
        Update: {
          order_id?: string
          product_id?: string
          quantity?: number
        }
        Relationships: [
          {
            foreignKeyName: "market_order_stock_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "market_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "market_order_stock_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      market_orders: {
        Row: {
          accept_deadline: string | null
          accepted_at: string | null
          buyer_id: string
          buyer_refund_address: string | null
          buyer_username: string
          close_reason: string | null
          closed_at: string | null
          completed_at: string | null
          created_at: string
          dispute_reason: string | null
          dispute_resolved_at: string | null
          dispute_resolved_by: string | null
          dispute_winner: string | null
          disputed_at: string | null
          escrow_at: string | null
          extension_count: number
          finalize_at: string | null
          id: string
          items: NonNullable<Json>
          items_cents: number
          last_extended_at: string | null
          manual_acknowledgement_at: string | null
          network_fee_cap_atomic: string | null
          network_fee_policy: string | null
          network_fee_reserve_atomic: string | null
          payment_method: string
          payment_reference: string
          pending_close_status: string | null
          personal_info_erased_at: string | null
          recipient_name: string | null
          request_id: string
          shipped_at: string | null
          shipping_address: string | null
          shipping_cents: number
          shipping_deadline: string | null
          status: string
          total_cents: number
          vendor_id: string
          vendor_payout_address: string | null
          workflow: string
          xmr_atomic: string | null
          xmr_rate_usd_cents: number | null
        }
        ComputedFields: never
        Insert: {
          accept_deadline?: string | null
          accepted_at?: string | null
          buyer_id: string
          buyer_refund_address?: string | null
          buyer_username: string
          close_reason?: string | null
          closed_at?: string | null
          completed_at?: string | null
          created_at?: string
          dispute_reason?: string | null
          dispute_resolved_at?: string | null
          dispute_resolved_by?: string | null
          dispute_winner?: string | null
          disputed_at?: string | null
          escrow_at?: string | null
          extension_count?: number
          finalize_at?: string | null
          id?: string
          items: NonNullable<Json>
          items_cents: number
          last_extended_at?: string | null
          manual_acknowledgement_at?: string | null
          network_fee_cap_atomic?: string | null
          network_fee_policy?: string | null
          network_fee_reserve_atomic?: string | null
          payment_method: string
          payment_reference?: string
          pending_close_status?: string | null
          personal_info_erased_at?: string | null
          recipient_name?: string | null
          request_id: string
          shipped_at?: string | null
          shipping_address?: string | null
          shipping_cents: number
          shipping_deadline?: string | null
          status?: string
          total_cents: number
          vendor_id: string
          vendor_payout_address?: string | null
          workflow?: string
          xmr_atomic?: string | null
          xmr_rate_usd_cents?: number | null
        }
        Update: {
          accept_deadline?: string | null
          accepted_at?: string | null
          buyer_id?: string
          buyer_refund_address?: string | null
          buyer_username?: string
          close_reason?: string | null
          closed_at?: string | null
          completed_at?: string | null
          created_at?: string
          dispute_reason?: string | null
          dispute_resolved_at?: string | null
          dispute_resolved_by?: string | null
          dispute_winner?: string | null
          disputed_at?: string | null
          escrow_at?: string | null
          extension_count?: number
          finalize_at?: string | null
          id?: string
          items?: NonNullable<Json>
          items_cents?: number
          last_extended_at?: string | null
          manual_acknowledgement_at?: string | null
          network_fee_cap_atomic?: string | null
          network_fee_policy?: string | null
          network_fee_reserve_atomic?: string | null
          payment_method?: string
          payment_reference?: string
          pending_close_status?: string | null
          personal_info_erased_at?: string | null
          recipient_name?: string | null
          request_id?: string
          shipped_at?: string | null
          shipping_address?: string | null
          shipping_cents?: number
          shipping_deadline?: string | null
          status?: string
          total_cents?: number
          vendor_id?: string
          vendor_payout_address?: string | null
          workflow?: string
          xmr_atomic?: string | null
          xmr_rate_usd_cents?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "market_orders_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      market_subcategories: {
        Row: {
          category_id: string
          id: string
          name: string
        }
        ComputedFields: never
        Insert: {
          category_id: string
          id?: string
          name: string
        }
        Update: {
          category_id?: string
          id?: string
          name?: string
        }
        Relationships: [
          {
            foreignKeyName: "market_subcategories_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "market_categories"
            referencedColumns: ["id"]
          },
        ]
      }
      market_xmr_ledger: {
        Row: {
          created_at: string
          delta_atomic: string
          id: string
          kind: string
          order_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          delta_atomic: string
          id?: string
          kind: string
          order_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          delta_atomic?: string
          id?: string
          kind?: string
          order_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "market_xmr_ledger_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "market_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      market_xmr_transfers: {
        Row: {
          amount_atomic: string
          confirmations: number
          created_at: string
          destination_address: string
          destination_user_id: string | null
          fee_atomic: string | null
          fee_policy: string
          kind: string
          max_fee_atomic: string | null
          operation_id: string
          order_id: string
          recipient_amount_atomic: string | null
          relayed_at: string | null
          reserve_recipient_amount_atomic: string | null
          reserve_return_address: string | null
          reserve_return_amount_atomic: string | null
          reserve_return_user_id: string | null
          source_user_id: string | null
          source_wallet: string
          state: string
          subtract_fee_from_output: boolean
          txid: string | null
          unlocked: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount_atomic: string
          confirmations?: number
          created_at?: string
          destination_address: string
          destination_user_id?: string | null
          fee_atomic?: string | null
          fee_policy: string
          kind: string
          max_fee_atomic?: string | null
          operation_id: string
          order_id: string
          recipient_amount_atomic?: string | null
          relayed_at?: string | null
          reserve_recipient_amount_atomic?: string | null
          reserve_return_address?: string | null
          reserve_return_amount_atomic?: string | null
          reserve_return_user_id?: string | null
          source_user_id?: string | null
          source_wallet: string
          state?: string
          subtract_fee_from_output: boolean
          txid?: string | null
          unlocked?: boolean
          updated_at?: string
        }
        Update: {
          amount_atomic?: string
          confirmations?: number
          created_at?: string
          destination_address?: string
          destination_user_id?: string | null
          fee_atomic?: string | null
          fee_policy?: string
          kind?: string
          max_fee_atomic?: string | null
          operation_id?: string
          order_id?: string
          recipient_amount_atomic?: string | null
          relayed_at?: string | null
          reserve_recipient_amount_atomic?: string | null
          reserve_return_address?: string | null
          reserve_return_amount_atomic?: string | null
          reserve_return_user_id?: string | null
          source_user_id?: string | null
          source_wallet?: string
          state?: string
          subtract_fee_from_output?: boolean
          txid?: string | null
          unlocked?: boolean
          updated_at?: string
        }
        Relationships: []
      }
      member_agreement_acceptances: {
        Row: {
          accepted_at: string
          acknowledgements: NonNullable<Json>
          user_id: string
          version: string
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string
          acknowledgements: NonNullable<Json>
          user_id: string
          version: string
        }
        Update: {
          accepted_at?: string
          acknowledgements?: NonNullable<Json>
          user_id?: string
          version?: string
        }
        Relationships: [
          {
            foreignKeyName: "member_agreement_acceptances_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      member_badges: {
        Row: {
          awarded_by: string | null
          badge_id: string
          earned_at: string
          shown_position: number | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          awarded_by?: string | null
          badge_id: string
          earned_at?: string
          shown_position?: number | null
          user_id: string
        }
        Update: {
          awarded_by?: string | null
          badge_id?: string
          earned_at?: string
          shown_position?: number | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "member_badges_badge_id_fkey"
            columns: ["badge_id"]
            isOneToOne: false
            referencedRelation: "badges"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "member_badges_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      member_device_unlocks: {
        Row: {
          expires_at: string
          session_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          expires_at: string
          session_id: string
          user_id: string
        }
        Update: {
          expires_at?: string
          session_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "member_device_unlocks_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      member_discord_links: {
        Row: {
          discord_user_id: string
          user_id: string
          verified_at: string
          verified_by: string | null
        }
        ComputedFields: never
        Insert: {
          discord_user_id: string
          user_id: string
          verified_at?: string
          verified_by?: string | null
        }
        Update: {
          discord_user_id?: string
          user_id?: string
          verified_at?: string
          verified_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "member_discord_links_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      member_email_notifications: {
        Row: {
          created_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "member_email_notifications_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      member_feature_overrides: {
        Row: {
          access: string
          feature: string
          updated_at: string
          updated_by: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          access: string
          feature: string
          updated_at?: string
          updated_by?: string | null
          user_id: string
        }
        Update: {
          access?: string
          feature?: string
          updated_at?: string
          updated_by?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "member_feature_overrides_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "member_feature_overrides_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      member_feature_policies: {
        Row: {
          feature: string
          minimum_tier: Database["public"]["Enums"]["membership_tier"]
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          feature: string
          minimum_tier?: Database["public"]["Enums"]["membership_tier"]
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          feature?: string
          minimum_tier?: Database["public"]["Enums"]["membership_tier"]
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "member_feature_policies_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      member_feedback: {
        Row: {
          body: string
          id: string
          request_id: string
          reviewed_at: string | null
          reviewed_by: string | null
          submitted_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          body: string
          id?: string
          request_id: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          submitted_at?: string
          user_id: string
        }
        Update: {
          body?: string
          id?: string
          request_id?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          submitted_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "member_feedback_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "member_feedback_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      member_form_drafts: {
        Row: {
          field_key: string
          form_key: string
          updated_at: string
          user_id: string
          value: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          field_key: string
          form_key: string
          updated_at?: string
          user_id: string
          value: NonNullable<Json>
        }
        Update: {
          field_key?: string
          form_key?: string
          updated_at?: string
          user_id?: string
          value?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "member_form_drafts_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      member_friends: {
        Row: {
          friend_id: string
          owner_id: string
        }
        ComputedFields: never
        Insert: {
          friend_id: string
          owner_id: string
        }
        Update: {
          friend_id?: string
          owner_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "member_friends_friend_id_fkey"
            columns: ["friend_id"]
            isOneToOne: false
            referencedRelation: "member_profiles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "member_friends_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      member_presence: {
        Row: {
          active: boolean
          last_seen_at: string
          session_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          last_seen_at?: string
          session_id: string
          user_id: string
        }
        Update: {
          active?: boolean
          last_seen_at?: string
          session_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "member_presence_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      member_privacy_pins: {
        Row: {
          failed_attempts: number
          panic_hash: string
          pin_hash: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          failed_attempts?: number
          panic_hash: string
          pin_hash: string
          updated_at?: string
          user_id: string
        }
        Update: {
          failed_attempts?: number
          panic_hash?: string
          pin_hash?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      member_profiles: {
        Row: {
          avatar_path: string | null
          banner_path: string | null
          bio: string
          discord_name: string | null
          discord_user_id: string | null
          discord_verified_at: string | null
          discord_verified_by: string | null
          display_name: string
          favorite_product_id: string | null
          favorite_vendor_id: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          avatar_path?: string | null
          banner_path?: string | null
          bio?: string
          discord_name?: string | null
          discord_user_id?: string | null
          discord_verified_at?: string | null
          discord_verified_by?: string | null
          display_name: string
          favorite_product_id?: string | null
          favorite_vendor_id?: string | null
          user_id: string
        }
        Update: {
          avatar_path?: string | null
          banner_path?: string | null
          bio?: string
          discord_name?: string | null
          discord_user_id?: string | null
          discord_verified_at?: string | null
          discord_verified_by?: string | null
          display_name?: string
          favorite_product_id?: string | null
          favorite_vendor_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "member_profiles_favorite_product_id_fkey"
            columns: ["favorite_product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "member_profiles_favorite_vendor_id_fkey"
            columns: ["favorite_vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "member_profiles_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      member_push_devices: {
        Row: {
          created_at: string
          last_seen_at: string
          token: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          last_seen_at?: string
          token: string
          user_id: string
        }
        Update: {
          created_at?: string
          last_seen_at?: string
          token?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "member_push_devices_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      member_sessions: {
        Row: {
          ip: unknown
          last_seen_at: string
          session_id: string
          started_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          ip?: unknown
          last_seen_at?: string
          session_id: string
          started_at?: string
          user_id: string
        }
        Update: {
          ip?: unknown
          last_seen_at?: string
          session_id?: string
          started_at?: string
          user_id?: string
        }
        Relationships: []
      }
      member_setup_reminders: {
        Row: {
          dismissed_at: string
          dismissed_session: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          dismissed_at?: string
          dismissed_session: string
          user_id: string
        }
        Update: {
          dismissed_at?: string
          dismissed_session?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "member_setup_reminders_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      member_text_overrides: {
        Row: {
          created_at: string
          id: string
          replacement_text: string
          route_path: string
          source_hash: string
          source_text: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          replacement_text: string
          route_path: string
          source_hash: string
          source_text: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          replacement_text?: string
          route_path?: string
          source_hash?: string
          source_text?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "member_text_overrides_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      member_tiers: {
        Row: {
          created_at: string
          grant_kind: string
          granted_by: string | null
          tier: Database["public"]["Enums"]["membership_tier"]
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          grant_kind?: string
          granted_by?: string | null
          tier?: Database["public"]["Enums"]["membership_tier"]
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          grant_kind?: string
          granted_by?: string | null
          tier?: Database["public"]["Enums"]["membership_tier"]
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "member_tiers_granted_by_fkey"
            columns: ["granted_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "member_tiers_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      member_time_sessions: {
        Row: {
          last_ping_at: string
          session_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          last_ping_at: string
          session_id: string
          user_id: string
        }
        Update: {
          last_ping_at?: string
          session_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "member_time_sessions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      member_time_totals: {
        Row: {
          accounted_until: string | null
          first_tracked_at: string
          total_ms: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          accounted_until?: string | null
          first_tracked_at?: string
          total_ms?: number
          user_id: string
        }
        Update: {
          accounted_until?: string | null
          first_tracked_at?: string
          total_ms?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "member_time_totals_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      member_unlock_challenges: {
        Row: {
          challenge: string
          consumed: boolean
          expires_at: string
          id: string
          origin: string
          pin_version: string
          purpose: string
          rp_id: string
          session_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          challenge: string
          consumed?: boolean
          expires_at?: string
          id?: string
          origin: string
          pin_version: string
          purpose: string
          rp_id: string
          session_id: string
          user_id: string
        }
        Update: {
          challenge?: string
          consumed?: boolean
          expires_at?: string
          id?: string
          origin?: string
          pin_version?: string
          purpose?: string
          rp_id?: string
          session_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "member_unlock_challenges_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      member_unlock_passkeys: {
        Row: {
          counter: number
          created_at: string
          credential_id: string
          public_key: string
          rp_id: string
          transports: NonNullable<Json>
          user_id: string
        }
        ComputedFields: never
        Insert: {
          counter?: number
          created_at?: string
          credential_id: string
          public_key: string
          rp_id: string
          transports?: NonNullable<Json>
          user_id: string
        }
        Update: {
          counter?: number
          created_at?: string
          credential_id?: string
          public_key?: string
          rp_id?: string
          transports?: NonNullable<Json>
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "member_unlock_passkeys_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      member_view_as_sessions: {
        Row: {
          admin_id: string
          ended_at: string | null
          ended_reason: string | null
          expires_at: string
          session_id: string
          started_at: string
          target_id: string
        }
        ComputedFields: never
        Insert: {
          admin_id: string
          ended_at?: string | null
          ended_reason?: string | null
          expires_at?: string
          session_id: string
          started_at?: string
          target_id: string
        }
        Update: {
          admin_id?: string
          ended_at?: string | null
          ended_reason?: string | null
          expires_at?: string
          session_id?: string
          started_at?: string
          target_id?: string
        }
        Relationships: []
      }
      member_voice_time: {
        Row: {
          last_beat_at: string
          seconds: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          last_beat_at?: string
          seconds?: number
          user_id: string
        }
        Update: {
          last_beat_at?: string
          seconds?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "member_voice_time_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      member_welcome_emails: {
        Row: {
          sent_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          sent_at?: string
          user_id: string
        }
        Update: {
          sent_at?: string
          user_id?: string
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
      membership_benefits: {
        Row: {
          benefits: string[]
          tier: Database["public"]["Enums"]["membership_tier"]
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          benefits?: string[]
          tier: Database["public"]["Enums"]["membership_tier"]
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          benefits?: string[]
          tier?: Database["public"]["Enums"]["membership_tier"]
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "membership_benefits_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      monero_mainnet_accounts: {
        Row: {
          address: string
          address_index: number
          chain_height: number | null
          created_at: string
          last_checked_at: string | null
          network: string
          user_id: string
          wallet_address: string
        }
        ComputedFields: never
        Insert: {
          address: string
          address_index: number
          chain_height?: number | null
          created_at?: string
          last_checked_at?: string | null
          network?: string
          user_id: string
          wallet_address: string
        }
        Update: {
          address?: string
          address_index?: number
          chain_height?: number | null
          created_at?: string
          last_checked_at?: string | null
          network?: string
          user_id?: string
          wallet_address?: string
        }
        Relationships: []
      }
      monero_mainnet_deposits: {
        Row: {
          amount_atomic: string
          block_height: number
          confirmations: number
          id: string
          observed_at: string
          status: string
          txid: string
          unlock_time: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount_atomic: string
          block_height?: number
          confirmations?: number
          id?: string
          observed_at?: string
          status: string
          txid: string
          unlock_time?: string
          user_id: string
        }
        Update: {
          amount_atomic?: string
          block_height?: number
          confirmations?: number
          id?: string
          observed_at?: string
          status?: string
          txid?: string
          unlock_time?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "monero_mainnet_deposits_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "monero_mainnet_accounts"
            referencedColumns: ["user_id"]
          },
        ]
      }
      monero_mainnet_request_limits: {
        Row: {
          attempts: number
          user_id: string
          window_at: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          user_id: string
          window_at?: string
        }
        Update: {
          attempts?: number
          user_id?: string
          window_at?: string
        }
        Relationships: []
      }
      monero_testnet_accounts: {
        Row: {
          address: string
          address_index: number
          chain_height: number | null
          created_at: string
          last_checked_at: string | null
          network: string
          user_id: string
          wallet_address: string
        }
        ComputedFields: never
        Insert: {
          address: string
          address_index: number
          chain_height?: number | null
          created_at?: string
          last_checked_at?: string | null
          network?: string
          user_id: string
          wallet_address: string
        }
        Update: {
          address?: string
          address_index?: number
          chain_height?: number | null
          created_at?: string
          last_checked_at?: string | null
          network?: string
          user_id?: string
          wallet_address?: string
        }
        Relationships: []
      }
      monero_testnet_deposits: {
        Row: {
          amount_atomic: string
          block_height: number
          confirmations: number
          id: string
          observed_at: string
          status: string
          txid: string
          unlock_time: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount_atomic: string
          block_height?: number
          confirmations?: number
          id?: string
          observed_at?: string
          status: string
          txid: string
          unlock_time?: string
          user_id: string
        }
        Update: {
          amount_atomic?: string
          block_height?: number
          confirmations?: number
          id?: string
          observed_at?: string
          status?: string
          txid?: string
          unlock_time?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "monero_testnet_deposits_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "monero_testnet_accounts"
            referencedColumns: ["user_id"]
          },
        ]
      }
      monero_testnet_request_limits: {
        Row: {
          attempts: number
          user_id: string
          window_at: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          user_id: string
          window_at?: string
        }
        Update: {
          attempts?: number
          user_id?: string
          window_at?: string
        }
        Relationships: []
      }
      pgp_key_backups: {
        Row: {
          created_at: string
          encrypted_private_key: string
          passphrase_hint: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          encrypted_private_key: string
          passphrase_hint?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          encrypted_private_key?: string
          passphrase_hint?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "pgp_key_backups_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "pgp_public_keys"
            referencedColumns: ["user_id"]
          },
        ]
      }
      pgp_key_resets: {
        Row: {
          actor_id: string
          created_at: string
          id: string
          old_fingerprint: string
          target_user_id: string
        }
        ComputedFields: never
        Insert: {
          actor_id: string
          created_at?: string
          id?: string
          old_fingerprint: string
          target_user_id: string
        }
        Update: {
          actor_id?: string
          created_at?: string
          id?: string
          old_fingerprint?: string
          target_user_id?: string
        }
        Relationships: []
      }
      pgp_messages: {
        Row: {
          ciphertext: string
          created_at: string
          id: string
          recipient_id: string
          sender_id: string
        }
        ComputedFields: never
        Insert: {
          ciphertext: string
          created_at?: string
          id: string
          recipient_id: string
          sender_id: string
        }
        Update: {
          ciphertext?: string
          created_at?: string
          id?: string
          recipient_id?: string
          sender_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "pgp_messages_recipient_id_fkey"
            columns: ["recipient_id"]
            isOneToOne: false
            referencedRelation: "pgp_public_keys"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "pgp_messages_sender_id_fkey"
            columns: ["sender_id"]
            isOneToOne: false
            referencedRelation: "pgp_public_keys"
            referencedColumns: ["user_id"]
          },
        ]
      }
      pgp_public_keys: {
        Row: {
          created_at: string
          fingerprint: string
          public_key: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          fingerprint: string
          public_key: string
          user_id: string
        }
        Update: {
          created_at?: string
          fingerprint?: string
          public_key?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "pgp_public_keys_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      police_stations: {
        Row: {
          created_at: string
          id: string
          latitude: number
          location: unknown
          longitude: number
          source_record_id: string | null
          state: string | null
          station_name: string
          street_address: string | null
          town_or_city: string | null
          zip: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          latitude: number
          location?: never
          longitude: number
          source_record_id?: string | null
          state?: string | null
          station_name: string
          street_address?: string | null
          town_or_city?: string | null
          zip?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          latitude?: number
          location?: never
          longitude?: number
          source_record_id?: string | null
          state?: string | null
          station_name?: string
          street_address?: string | null
          town_or_city?: string | null
          zip?: string | null
        }
        Relationships: []
      }
      prelaunch_access_settings: {
        Row: {
          account_user_id: string
          enabled: boolean
          singleton: boolean
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          account_user_id: string
          enabled?: boolean
          singleton?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          account_user_id?: string
          enabled?: boolean
          singleton?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "prelaunch_access_settings_account_user_id_fkey"
            columns: ["account_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      private_chats: {
        Row: {
          created_at: string
          id: string
          member_a: string
          member_b: string
          room_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          member_a: string
          member_b: string
          room_id: string
        }
        Update: {
          created_at?: string
          id?: string
          member_a?: string
          member_b?: string
          room_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "private_chats_member_a_fkey"
            columns: ["member_a"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "private_chats_member_b_fkey"
            columns: ["member_b"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      product_options: {
        Row: {
          id: string
          label: string
          price_cents: number
          product_id: string
          sort_order: number
        }
        ComputedFields: never
        Insert: {
          id?: string
          label: string
          price_cents: number
          product_id: string
          sort_order?: number
        }
        Update: {
          id?: string
          label?: string
          price_cents?: number
          product_id?: string
          sort_order?: number
        }
        Relationships: [
          {
            foreignKeyName: "product_options_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      product_reviews: {
        Row: {
          author_name: string
          comment: string
          created_at: string
          edit_count: number
          edited_at: string | null
          id: string
          listing_id: string | null
          product_id: string
          product_image: string | null
          product_name: string | null
          rating: number
          user_id: string
          vendor_id: string | null
        }
        ComputedFields: never
        Insert: {
          author_name: string
          comment?: string
          created_at?: string
          edit_count?: number
          edited_at?: string | null
          id?: string
          listing_id?: string | null
          product_id: string
          product_image?: string | null
          product_name?: string | null
          rating: number
          user_id: string
          vendor_id?: string | null
        }
        Update: {
          author_name?: string
          comment?: string
          created_at?: string
          edit_count?: number
          edited_at?: string | null
          id?: string
          listing_id?: string | null
          product_id?: string
          product_image?: string | null
          product_name?: string | null
          rating?: number
          user_id?: string
          vendor_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "product_reviews_listing_id_fkey"
            columns: ["listing_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_reviews_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      products: {
        Row: {
          category_id: string | null
          created_at: string
          description: string
          id: string
          image_url: string | null
          name: string
          shipping_cents: number
          stock_quantity: number | null
          subcategory_id: string | null
          vendor_id: string
        }
        ComputedFields: never
        Insert: {
          category_id?: string | null
          created_at?: string
          description?: string
          id?: string
          image_url?: string | null
          name: string
          shipping_cents?: number
          stock_quantity?: number | null
          subcategory_id?: string | null
          vendor_id: string
        }
        Update: {
          category_id?: string | null
          created_at?: string
          description?: string
          id?: string
          image_url?: string | null
          name?: string
          shipping_cents?: number
          stock_quantity?: number | null
          subcategory_id?: string | null
          vendor_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_subcategory_matches_category"
            columns: ["subcategory_id", "category_id"]
            isOneToOne: false
            referencedRelation: "market_subcategories"
            referencedColumns: ["id", "category_id"]
          },
          {
            foreignKeyName: "products_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "market_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "products_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          created_at: string
          discord_username: string | null
          display_name: string
          id: string
          username: string
          username_change_count: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          discord_username?: string | null
          display_name: string
          id: string
          username: string
          username_change_count?: number
        }
        Update: {
          created_at?: string
          discord_username?: string | null
          display_name?: string
          id?: string
          username?: string
          username_change_count?: number
        }
        Relationships: []
      }
      push_outbox: {
        Row: {
          created_at: string
          kind: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          kind: string
          user_id: string
        }
        Update: {
          created_at?: string
          kind?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "push_outbox_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      site_lockdown: {
        Row: {
          changed_at: string
          locked: boolean
          singleton: boolean
        }
        ComputedFields: never
        Insert: {
          changed_at?: string
          locked?: boolean
          singleton?: boolean
        }
        Update: {
          changed_at?: string
          locked?: boolean
          singleton?: boolean
        }
        Relationships: []
      }
      site_page_marks: {
        Row: {
          anchor_text: string
          created_at: string
          created_by: string | null
          id: string
          note: string
          offset_x: number
          offset_y: number
          page_x: number
          page_y: number
          route_path: string
          selector: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          anchor_text?: string
          created_at?: string
          created_by?: string | null
          id?: string
          note?: string
          offset_x: number
          offset_y: number
          page_x: number
          page_y: number
          route_path: string
          selector: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          anchor_text?: string
          created_at?: string
          created_by?: string | null
          id?: string
          note?: string
          offset_x?: number
          offset_y?: number
          page_x?: number
          page_y?: number
          route_path?: string
          selector?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "site_page_marks_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "site_page_marks_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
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
      vendor_applications: {
        Row: {
          answers: NonNullable<Json>
          applicant_username: string
          created_at: string
          declined_at: string | null
          declined_by: string | null
          evidence_paths: string[]
          id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          answers: NonNullable<Json>
          applicant_username: string
          created_at?: string
          declined_at?: string | null
          declined_by?: string | null
          evidence_paths: string[]
          id: string
          user_id: string
        }
        Update: {
          answers?: NonNullable<Json>
          applicant_username?: string
          created_at?: string
          declined_at?: string | null
          declined_by?: string | null
          evidence_paths?: string[]
          id?: string
          user_id?: string
        }
        Relationships: []
      }
      vendor_co_owners: {
        Row: {
          added_at: string
          added_by: string | null
          user_id: string
          vendor_id: string
        }
        ComputedFields: never
        Insert: {
          added_at?: string
          added_by?: string | null
          user_id: string
          vendor_id: string
        }
        Update: {
          added_at?: string
          added_by?: string | null
          user_id?: string
          vendor_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vendor_co_owners_added_by_fkey"
            columns: ["added_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_co_owners_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_co_owners_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: true
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      vendor_customer_locks: {
        Row: {
          enabled_at: string
          enabled_by: string | null
          vendor_id: string
        }
        ComputedFields: never
        Insert: {
          enabled_at?: string
          enabled_by?: string | null
          vendor_id: string
        }
        Update: {
          enabled_at?: string
          enabled_by?: string | null
          vendor_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vendor_customer_locks_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: true
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      vendor_event_draws: {
        Row: {
          id: string
          official: boolean
          place: number | null
          reveal_at: string
          round: number
          started_at: string
          ticket_id: string
          ticket_number: number
          vendor_id: string
          winner_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          official: boolean
          place?: number | null
          reveal_at: string
          round: number
          started_at?: string
          ticket_id: string
          ticket_number: number
          vendor_id: string
          winner_id: string
        }
        Update: {
          id?: string
          official?: boolean
          place?: number | null
          reveal_at?: string
          round?: number
          started_at?: string
          ticket_id?: string
          ticket_number?: number
          vendor_id?: string
          winner_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vendor_event_draws_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      vendor_events: {
        Row: {
          cancelled_at: string | null
          draw_at: string | null
          eligibility: string | null
          enabled: boolean
          how_to_enter: string | null
          kind: string
          name: string | null
          other_details: string | null
          prizes: string[]
          repeat_winners: boolean
          round: number
          starts_at: string | null
          ticket_amount_cents: number | null
          ticket_rule: string
          updated_at: string
          vendor_id: string
          winner_count: number
          winner_notice: string | null
        }
        ComputedFields: never
        Insert: {
          cancelled_at?: string | null
          draw_at?: string | null
          eligibility?: string | null
          enabled?: boolean
          how_to_enter?: string | null
          kind?: string
          name?: string | null
          other_details?: string | null
          prizes?: string[]
          repeat_winners?: boolean
          round?: number
          starts_at?: string | null
          ticket_amount_cents?: number | null
          ticket_rule?: string
          updated_at?: string
          vendor_id: string
          winner_count?: number
          winner_notice?: string | null
        }
        Update: {
          cancelled_at?: string | null
          draw_at?: string | null
          eligibility?: string | null
          enabled?: boolean
          how_to_enter?: string | null
          kind?: string
          name?: string | null
          other_details?: string | null
          prizes?: string[]
          repeat_winners?: boolean
          round?: number
          starts_at?: string | null
          ticket_amount_cents?: number | null
          ticket_rule?: string
          updated_at?: string
          vendor_id?: string
          winner_count?: number
          winner_notice?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "vendor_events_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: true
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      vendor_invite_grants: {
        Row: {
          granted_at: string
          user_id: string
          vendor_id: string
        }
        ComputedFields: never
        Insert: {
          granted_at?: string
          user_id: string
          vendor_id: string
        }
        Update: {
          granted_at?: string
          user_id?: string
          vendor_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vendor_invite_grants_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_invite_grants_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      vendor_owners: {
        Row: {
          image_path: string | null
          owner_name: string
          position: number
          updated_at: string
          vendor_id: string
        }
        ComputedFields: never
        Insert: {
          image_path?: string | null
          owner_name?: string
          position: number
          updated_at?: string
          vendor_id: string
        }
        Update: {
          image_path?: string | null
          owner_name?: string
          position?: number
          updated_at?: string
          vendor_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vendor_owners_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      vendor_raffle_tickets: {
        Row: {
          added_by: string | null
          buyer_id: string
          created_at: string
          id: string
          order_id: string | null
          round: number
          ticket_number: number
          vendor_id: string
        }
        ComputedFields: never
        Insert: {
          added_by?: string | null
          buyer_id: string
          created_at?: string
          id?: string
          order_id?: string | null
          round: number
          ticket_number: number
          vendor_id: string
        }
        Update: {
          added_by?: string | null
          buyer_id?: string
          created_at?: string
          id?: string
          order_id?: string | null
          round?: number
          ticket_number?: number
          vendor_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vendor_raffle_tickets_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "market_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_raffle_tickets_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      vendor_referral_programs: {
        Row: {
          enabled: boolean
          rewards: string | null
          updated_at: string
          vendor_id: string
        }
        ComputedFields: never
        Insert: {
          enabled?: boolean
          rewards?: string | null
          updated_at?: string
          vendor_id: string
        }
        Update: {
          enabled?: boolean
          rewards?: string | null
          updated_at?: string
          vendor_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vendor_referral_programs_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: true
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      vendor_referrals: {
        Row: {
          created_at: string
          handle: string
          id: string
          platform: string
          referrer_id: string
          referrer_name: string
          status: string
          vendor_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          handle: string
          id?: string
          platform: string
          referrer_id: string
          referrer_name?: string
          status?: string
          vendor_id: string
        }
        Update: {
          created_at?: string
          handle?: string
          id?: string
          platform?: string
          referrer_id?: string
          referrer_name?: string
          status?: string
          vendor_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vendor_referrals_referrer_id_fkey"
            columns: ["referrer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendor_referrals_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: false
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      vendor_store_policies: {
        Row: {
          exemption_note: string
          harm_reduction: NonNullable<Json>
          harm_reduction_status: string
          requested_at: string | null
          review_note: string
          reviewed_at: string | null
          reviewed_by: string | null
          terms: NonNullable<Json>
          updated_at: string
          vendor_id: string
        }
        ComputedFields: never
        Insert: {
          exemption_note?: string
          harm_reduction?: NonNullable<Json>
          harm_reduction_status?: string
          requested_at?: string | null
          review_note?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          terms?: NonNullable<Json>
          updated_at?: string
          vendor_id: string
        }
        Update: {
          exemption_note?: string
          harm_reduction?: NonNullable<Json>
          harm_reduction_status?: string
          requested_at?: string | null
          review_note?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          terms?: NonNullable<Json>
          updated_at?: string
          vendor_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vendor_store_policies_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: true
            referencedRelation: "vendors"
            referencedColumns: ["id"]
          },
        ]
      }
      vendor_store_policy_notes: {
        Row: {
          exemption_note: string
          review_note: string
          vendor_id: string
        }
        ComputedFields: never
        Insert: {
          exemption_note?: string
          review_note?: string
          vendor_id: string
        }
        Update: {
          exemption_note?: string
          review_note?: string
          vendor_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vendor_store_policy_notes_vendor_id_fkey"
            columns: ["vendor_id"]
            isOneToOne: true
            referencedRelation: "vendor_store_policies"
            referencedColumns: ["vendor_id"]
          },
        ]
      }
      vendors: {
        Row: {
          avatar_url: string | null
          bio: string
          contacts: NonNullable<Json>
          created_at: string
          id: string
          name: string
          payment_methods: string[]
          shipping_cents: number
          slogan: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          bio?: string
          contacts?: NonNullable<Json>
          created_at?: string
          id?: string
          name: string
          payment_methods?: string[]
          shipping_cents?: number
          slogan?: string
          user_id: string
        }
        Update: {
          avatar_url?: string | null
          bio?: string
          contacts?: NonNullable<Json>
          created_at?: string
          id?: string
          name?: string
          payment_methods?: string[]
          shipping_cents?: number
          slogan?: string
          user_id?: string
        }
        Relationships: []
      }
      voice_caption_lines: {
        Row: {
          body: string
          id: string
          room: string
          said_at: string
          speaker_name: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          body: string
          id?: string
          room: string
          said_at?: string
          speaker_name: string
          user_id: string
        }
        Update: {
          body?: string
          id?: string
          room?: string
          said_at?: string
          speaker_name?: string
          user_id?: string
        }
        Relationships: []
      }
      voice_caption_rooms: {
        Row: {
          room: string
          started_at: string
          started_by: string
        }
        ComputedFields: never
        Insert: {
          room: string
          started_at?: string
          started_by: string
        }
        Update: {
          room?: string
          started_at?: string
          started_by?: string
        }
        Relationships: []
      }
      voice_priority_speakers: {
        Row: {
          room: string
          set_at: string
          set_by: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          room: string
          set_at?: string
          set_by: string
          user_id: string
        }
        Update: {
          room?: string
          set_at?: string
          set_by?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "voice_priority_speakers_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      waffle_dash_outfit_packs: {
        Row: {
          character_id: string
          granted_at: string
          granted_by: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          character_id: string
          granted_at?: string
          granted_by?: string | null
          user_id: string
        }
        Update: {
          character_id?: string
          granted_at?: string
          granted_by?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "waffle_dash_outfit_packs_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      waffle_dash_outfit_purchases: {
        Row: {
          amount_subtotal_cents: number
          character_id: string
          checkout_session_id: string
          currency: string
          environment: string
          id: string
          purchased_at: string
          refunded_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount_subtotal_cents: number
          character_id: string
          checkout_session_id: string
          currency: string
          environment: string
          id?: string
          purchased_at?: string
          refunded_at?: string | null
          user_id: string
        }
        Update: {
          amount_subtotal_cents?: number
          character_id?: string
          checkout_session_id?: string
          currency?: string
          environment?: string
          id?: string
          purchased_at?: string
          refunded_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "waffle_dash_outfit_purchases_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      waffle_dash_progress: {
        Row: {
          created_at: string
          races_finished: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          races_finished?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          races_finished?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "waffle_dash_progress_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      waffle_dash_race_starts: {
        Row: {
          counted_at: string | null
          race_id: string
          started_at: string
          submitted_time_ms: number | null
          track_id: string
          user_id: string
          verified_time_ms: number | null
        }
        ComputedFields: never
        Insert: {
          counted_at?: string | null
          race_id?: string
          started_at?: string
          submitted_time_ms?: number | null
          track_id: string
          user_id: string
          verified_time_ms?: number | null
        }
        Update: {
          counted_at?: string | null
          race_id?: string
          started_at?: string
          submitted_time_ms?: number | null
          track_id?: string
          user_id?: string
          verified_time_ms?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "waffle_dash_race_starts_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      waffle_dash_records: {
        Row: {
          achieved_at: string
          best_time_ms: number
          character_id: string
          created_at: string
          track_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          achieved_at?: string
          best_time_ms: number
          character_id: string
          created_at?: string
          track_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          achieved_at?: string
          best_time_ms?: number
          character_id?: string
          created_at?: string
          track_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "waffle_dash_records_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      waffle_dash_tournament_entrants: {
        Row: {
          best_at: string | null
          best_time_ms: number | null
          character_id: string | null
          done: boolean
          joined_at: string
          outfit_id: string | null
          position: number
          race_id: string | null
          race_started_at: string | null
          races_used: number
          times_ms: number[]
          tournament_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          best_at?: string | null
          best_time_ms?: number | null
          character_id?: string | null
          done?: boolean
          joined_at?: string
          outfit_id?: string | null
          position: number
          race_id?: string | null
          race_started_at?: string | null
          races_used?: number
          times_ms?: number[]
          tournament_id: string
          user_id: string
        }
        Update: {
          best_at?: string | null
          best_time_ms?: number | null
          character_id?: string | null
          done?: boolean
          joined_at?: string
          outfit_id?: string | null
          position?: number
          race_id?: string | null
          race_started_at?: string | null
          races_used?: number
          times_ms?: number[]
          tournament_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "waffle_dash_tournament_entrants_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "waffle_dash_tournaments"
            referencedColumns: ["id"]
          },
        ]
      }
      waffle_dash_tournaments: {
        Row: {
          created_at: string
          current_user_id: string | null
          finished_at: string | null
          host_id: string
          id: string
          started_at: string | null
          status: string
          title: string
          track_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          current_user_id?: string | null
          finished_at?: string | null
          host_id: string
          id?: string
          started_at?: string | null
          status?: string
          title: string
          track_id: string
        }
        Update: {
          created_at?: string
          current_user_id?: string | null
          finished_at?: string | null
          host_id?: string
          id?: string
          started_at?: string | null
          status?: string
          title?: string
          track_id?: string
        }
        Relationships: []
      }
      whats_new_posts: {
        Row: {
          badge_ids: string[]
          created_at: string
          id: string
          intro: string
          items: NonNullable<Json>
          show_from: string
          title: string
        }
        ComputedFields: never
        Insert: {
          badge_ids?: string[]
          created_at?: string
          id?: string
          intro?: string
          items?: NonNullable<Json>
          show_from?: string
          title: string
        }
        Update: {
          badge_ids?: string[]
          created_at?: string
          id?: string
          intro?: string
          items?: NonNullable<Json>
          show_from?: string
          title?: string
        }
        Relationships: []
      }
      whats_new_seen: {
        Row: {
          post_id: string
          seen_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          post_id: string
          seen_at?: string
          user_id: string
        }
        Update: {
          post_id?: string
          seen_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "whats_new_seen_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "whats_new_posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "whats_new_seen_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      accept_member_agreement: {
        Args: { _acks: Json; _version: string }
        Returns: undefined
      }
      account_invite_issuer_allowed: {
        Args: { _user_id: string }
        Returns: boolean
      }
      account_invite_open: { Args: { _token_hash: string }; Returns: boolean }
      add_event_entry: {
        Args: { _username: string; _vendor_id: string }
        Returns: number
      }
      admin_account_invite_permissions: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      admin_reset_pgp_keys: { Args: { _target: string }; Returns: undefined }
      admin_store_co_owners: {
        Args: Record<PropertyKey, never>
        Returns: {
          user_id: string
          username: string
          vendor_id: string
        }[]
      }
      advance_manual_order: {
        Args: { _action: string; _note?: string; _order_id: string }
        Returns: string
      }
      allow_account_login: { Args: { _bucket_key: string }; Returns: boolean }
      allow_chat_session: { Args: { _bucket_key: string }; Returns: boolean }
      allow_monero_mainnet_request: {
        Args: { _user_id: string }
        Returns: boolean
      }
      allow_monero_testnet_request: {
        Args: { _user_id: string }
        Returns: boolean
      }
      assert_market_cart_total: {
        Args: { _buyer: string; _expected: number; _vendor: string }
        Returns: undefined
      }
      attest_waffle_dash_run: {
        Args: {
          _race_id: string
          _time_ms: number
          _track_id: string
          _user_id: string
        }
        Returns: Json
      }
      award_badge: {
        Args: { _badge: string; _user: string }
        Returns: undefined
      }
      badge_progress: {
        Args: { _rule: string; _user: string }
        Returns: number
      }
      begin_passkey_unlock: {
        Args: {
          _challenge: string
          _claims: Json
          _origin: string
          _purpose: string
          _rp_id: string
        }
        Returns: string
      }
      begin_view_as_session: {
        Args: { _admin_id: string; _session_id: string; _target_id: string }
        Returns: undefined
      }
      browse_market_products: {
        Args: {
          page_number?: number
          selected_category?: string
          selected_subcategory?: string
          sort_by?: string
        }
        Returns: {
          average_rating: number
          category_id: string
          created_at: string
          favorite_count: number
          id: string
          image_url: string
          lowest_price: number
          name: string
          purchased: number
          review_count: number
          subcategory_id: string
          total_count: number
          vendor_id: string
          vendor_name: string
        }[]
      }
      can_access_chat_room: { Args: { _room_id: string }; Returns: boolean }
      can_manage_chat_emojis: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      can_manage_site_content: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      can_read_page_text: { Args: { _route_path: string }; Returns: boolean }
      can_review_login_security: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      can_review_panic_lock: {
        Args: { _target_is_admin: boolean }
        Returns: boolean
      }
      can_review_product: { Args: { _product_id: string }; Returns: boolean }
      can_run_vendor_event: { Args: { _vendor_id: string }; Returns: boolean }
      can_see_vendor_event: { Args: { _vendor_id: string }; Returns: boolean }
      cancel_mainnet_xmr_order: { Args: { _order_id: string }; Returns: string }
      cancel_market_order: {
        Args: { _order_id: string; _reason: string }
        Returns: string
      }
      cancel_vendor_event: { Args: { _vendor_id: string }; Returns: undefined }
      cart_locked_unit_price: {
        Args: { _at: string; _current: number; _locked: number; _until: string }
        Returns: number
      }
      chat_image_in_use: { Args: { _path: string }; Returns: boolean }
      chat_role_rank: {
        Args: { _role: Database["public"]["Enums"]["app_role"] }
        Returns: number
      }
      chat_voice_room_access: { Args: { _room_id: string }; Returns: Json }
      claim_account_invite: {
        Args: { _claim_id: string; _token_hash: string }
        Returns: {
          created_by: string
          id: string
        }[]
      }
      claim_email_outbox: {
        Args: { _limit: number }
        Returns: {
          email: string
          kind: string
          queued_at: string
          user_id: string
        }[]
      }
      claim_push_outbox: {
        Args: { _limit: number }
        Returns: {
          kind: string
          token: string
        }[]
      }
      claim_unused_chat_files: {
        Args: Record<PropertyKey, never>
        Returns: {
          bucket: string
          path: string
        }[]
      }
      claim_unused_market_images: {
        Args: Record<PropertyKey, never>
        Returns: {
          path: string
        }[]
      }
      clear_chat_room: { Args: { _room: string }; Returns: Json }
      clear_panic_lock: { Args: { _id: string }; Returns: undefined }
      clear_voice_caption_log: { Args: { _room: string }; Returns: number }
      close_waffle_dash_tournament_race: {
        Args: { _forfeit: boolean; _id: string }
        Returns: Json
      }
      confirm_mainnet_transfer: {
        Args: {
          _confirmations: number
          _operation_id: string
          _unlocked: boolean
        }
        Returns: undefined
      }
      confirmed_placeholder_email_changes: {
        Args: { _user?: string }
        Returns: {
          new_email: string
          user_id: string
        }[]
      }
      consume_passkey_unlock: {
        Args: { _claims: Json; _id: string; _origin: string; _purpose: string }
        Returns: Json
      }
      create_account_invite: {
        Args: {
          _actor: string
          _max_open: number
          _token_hash: string
          _ttl_hours: number
        }
        Returns: string
      }
      create_customer_invite_link: {
        Args: {
          _actor: string
          _max_uses: number
          _token_hash: string
          _ttl_hours: number
        }
        Returns: string
      }
      create_mainnet_transfer_intent: {
        Args: {
          _destination_address: string
          _destination_user_id: string
          _kind: string
          _operation_id: string
          _order_id: string
          _reserve_return_address?: string
          _reserve_return_user_id?: string
          _source_user_id: string
          _source_wallet: string
        }
        Returns: string
      }
      create_multi_use_account_invite: {
        Args: {
          _actor: string
          _token_hash: string
          _ttl_hours: number
          _vendor_id: string
        }
        Returns: string
      }
      create_waffle_dash_tournament: {
        Args: { _title: string; _track_id: string }
        Returns: string
      }
      current_session_is_view_as: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      customer_invite_issuer_allowed: {
        Args: { _user_id: string; _vendor_id: string }
        Returns: boolean
      }
      dismiss_setup_reminder: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      end_waffle_dash_tournament: { Args: { _id: string }; Returns: undefined }
      enqueue_announcement_push: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      enqueue_push: {
        Args: { _except?: string; _kind: string; _users: string[] }
        Returns: undefined
      }
      erase_expired_order_personal_info: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      event_draw_pick: { Args: { _vendor_id: string }; Returns: string }
      event_drawing: {
        Args: { _vendor_id: string; _with_entries?: boolean }
        Returns: Json
      }
      extend_mainnet_xmr_order: { Args: { _order_id: string }; Returns: string }
      extend_test_xmr_order: { Args: { _order_id: string }; Returns: string }
      finalize_mainnet_xmr_order: {
        Args: { _actor_id: string; _automatic: boolean; _order_id: string }
        Returns: string
      }
      finalize_test_xmr_order: {
        Args: { _order_id: string }
        Returns: undefined
      }
      finish_account_invite: {
        Args: { _claim_id: string; _invite_id: string; _user_id: string }
        Returns: boolean
      }
      finish_passkey_unlock: {
        Args: {
          _claims: Json
          _counter: number
          _credential_id: string
          _id: string
          _old_counter: number
          _public_key: string
          _transports: Json
        }
        Returns: undefined
      }
      fulfill_waffle_dash_outfit_pack: {
        Args: {
          _amount_subtotal_cents: number
          _character_id: string
          _checkout_session_id: string
          _currency: string
          _environment: string
          _user_id: string
        }
        Returns: Json
      }
      get_mainnet_xmr_balance: {
        Args: Record<PropertyKey, never>
        Returns: {
          available_atomic: string
          escrow_hold_atomic: string
          market_hold_atomic: string
        }[]
      }
      get_market_cart: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: string
          option_label: string
          payment_methods: string[]
          price_cents: number
          price_lock_active: boolean
          price_locked_until: string
          product_id: string
          product_name: string
          quantity: number
          shipping_cents: number
          vendor_id: string
          vendor_name: string
        }[]
      }
      get_market_featured_vendors: {
        Args: Record<PropertyKey, never>
        Returns: {
          avatar_url: string
          completed_sales: number
          promotion_kind: string
          slot: number
          vendor_id: string
          vendor_name: string
        }[]
      }
      get_test_xmr_balance: {
        Args: Record<PropertyKey, never>
        Returns: {
          available_atomic: string
          escrow_hold_atomic: string
          market_hold_atomic: string
        }[]
      }
      grant_founding_tier: { Args: { _user_id: string }; Returns: boolean }
      grant_password_login_unlock: {
        Args: { _session_id: string; _user_id: string }
        Returns: undefined
      }
      grant_vendor_invite_access: {
        Args: { _username: string; _vendor_id: string }
        Returns: undefined
      }
      has_account_invite_permission: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      is_site_owner: { Args: Record<PropertyKey, never>; Returns: boolean }
      is_store_owner: {
        Args: { _user_id: string; _vendor_id: string }
        Returns: boolean
      }
      is_view_as_session: { Args: { _session_id: string }; Returns: boolean }
      join_waffle_dash_tournament: { Args: { _id: string }; Returns: undefined }
      leave_waffle_dash_tournament: {
        Args: { _id: string }
        Returns: undefined
      }
      lock_my_account: { Args: Record<PropertyKey, never>; Returns: undefined }
      lock_privacy_session: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      mainnet_remaining_fee_reserve: {
        Args: { _order_id: string }
        Returns: number
      }
      market_product_purchases: {
        Args: Record<PropertyKey, never>
        Returns: {
          product_id: string
          purchased: number
        }[]
      }
      mask_member_name: { Args: { _name: string }; Returns: string }
      mcp_admin_queue_counts: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      member_account_active: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      member_device_access: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      member_discord_id: { Args: { _target: string }; Returns: string }
      member_exclusive_vendor: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      member_feedback_status: {
        Args: Record<PropertyKey, never>
        Returns: {
          due: boolean
          next_due_at: string
        }[]
      }
      member_has_feature_access: {
        Args: { _feature: string; _user_id: string }
        Returns: boolean
      }
      member_name_cards: {
        Args: Record<PropertyKey, never>
        Returns: {
          avatar_path: string
          display_name: string
          user_id: string
        }[]
      }
      member_password_matches: {
        Args: { _password: string; _user_id: string }
        Returns: boolean
      }
      member_session_active: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      member_setup_status: { Args: Record<PropertyKey, never>; Returns: Json }
      membership_tier_rank: {
        Args: { _tier: Database["public"]["Enums"]["membership_tier"] }
        Returns: number
      }
      my_badge_progress: {
        Args: Record<PropertyKey, never>
        Returns: {
          reached: number
          rule: string
        }[]
      }
      my_chat_role_rank: { Args: Record<PropertyKey, never>; Returns: number }
      my_event_entries: {
        Args: Record<PropertyKey, never>
        Returns: {
          event_name: string
          kind: string
          store_name: string
          ticket_number: number
          vendor_id: string
        }[]
      }
      my_push_devices: { Args: Record<PropertyKey, never>; Returns: string[] }
      my_store_id: { Args: Record<PropertyKey, never>; Returns: string }
      my_vendor_invite_store: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      online_members: {
        Args: Record<PropertyKey, never>
        Returns: {
          user_id: string
        }[]
      }
      open_mainnet_xmr_dispute: {
        Args: { _order_id: string; _reason: string }
        Returns: undefined
      }
      open_multi_use_invite: {
        Args: { _token_hash: string }
        Returns: {
          created_by: string
          id: string
        }[]
      }
      open_test_xmr_dispute: {
        Args: { _order_id: string; _reason: string }
        Returns: undefined
      }
      owns_product: { Args: { _product_id: string }; Returns: boolean }
      owns_vendor: { Args: { _vendor_id: string }; Returns: boolean }
      panic_lock_account: {
        Args: { _ip: unknown; _user_id: string }
        Returns: undefined
      }
      place_badge_holders: {
        Args: Record<PropertyKey, never>
        Returns: {
          badge_id: string
          user_id: string
        }[]
      }
      place_mainnet_xmr_order: {
        Args: {
          _buyer_id: string
          _fee_cap_atomic: string
          _market_address: string
          _recipient_name: string
          _request_id: string
          _shipping_address: string
          _vendor_id: string
          _xmr_rate_usd_cents: number
        }
        Returns: string
      }
      place_mainnet_xmr_order_checked: {
        Args: {
          _buyer_id: string
          _expected_total_cents: number
          _fee_cap_atomic: string
          _market_address: string
          _recipient_name: string
          _request_id: string
          _shipping_address: string
          _vendor_id: string
          _xmr_rate_usd_cents: number
        }
        Returns: string
      }
      place_market_order:
        | {
            Args: {
              _payment_method: string
              _payment_reference: string
              _recipient_name: string
              _request_id: string
              _shipping_address: string
              _vendor_id: string
            }
            Returns: string
          }
        | {
            Args: {
              _acknowledge_no_escrow: boolean
              _payment_method: string
              _payment_reference: string
              _recipient_name: string
              _request_id: string
              _shipping_address: string
              _vendor_id: string
            }
            Returns: string
          }
      place_market_order_checked: {
        Args: {
          _acknowledge_no_escrow: boolean
          _expected_total_cents: number
          _payment_method: string
          _payment_reference: string
          _recipient_name: string
          _request_id: string
          _shipping_address: string
          _vendor_id: string
        }
        Returns: string
      }
      place_test_xmr_order: {
        Args: {
          _buyer_id: string
          _recipient_name: string
          _request_id: string
          _shipping_address: string
          _vendor_id: string
          _xmr_rate_usd_cents: number
        }
        Returns: string
      }
      place_test_xmr_order_checked: {
        Args: {
          _buyer_id: string
          _expected_total_cents: number
          _recipient_name: string
          _request_id: string
          _shipping_address: string
          _vendor_id: string
          _xmr_rate_usd_cents: number
        }
        Returns: string
      }
      prelaunch_view_as_status: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      privacy_pin_status: { Args: Record<PropertyKey, never>; Returns: boolean }
      privacy_session_eligible: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      privacy_session_unlocked: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      privacy_unlock_status: { Args: Record<PropertyKey, never>; Returns: Json }
      process_location_match: {
        Args: { _lat: number; _lng: number; _user_id: string }
        Returns: Json
      }
      process_test_xmr_order_deadlines: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      profile_photo_visible: { Args: { _name: string }; Returns: boolean }
      push_waffle_dash_tournament_steps: {
        Args: { _data: string; _from: number; _id: string }
        Returns: undefined
      }
      quote_mainnet_xmr_order: {
        Args: {
          _fee_cap_atomic: string
          _vendor_id: string
          _xmr_rate_usd_cents: number
        }
        Returns: {
          available_atomic: string
          fee_reserve_atomic: string
          total_cents: number
          total_debit_atomic: string
          xmr_atomic: string
        }[]
      }
      reconcile_monero_mainnet_deposits: {
        Args: {
          _deposits: Json
          _height: number
          _observed_at: string
          _user_id: string
          _wallet_address: string
        }
        Returns: boolean
      }
      reconcile_monero_testnet_deposits: {
        Args: {
          _deposits: Json
          _height: number
          _observed_at: string
          _user_id: string
          _wallet_address: string
        }
        Returns: boolean
      }
      record_account_invite_join: {
        Args: { _invite_id: string; _user_id: string }
        Returns: boolean
      }
      record_landing_visit: {
        Args: {
          _details: Json
          _device: string
          _ip: unknown
          _user_agent: string
        }
        Returns: undefined
      }
      record_location_check_pass: {
        Args: { _session_id: string; _user_id: string }
        Returns: undefined
      }
      record_mainnet_transfer: {
        Args: {
          _fee_atomic: string
          _operation_id: string
          _relayed: boolean
          _txid: string
        }
        Returns: undefined
      }
      record_member_login: {
        Args: { _device: string; _ip: unknown; _user_id: string }
        Returns: undefined
      }
      record_member_presence: {
        Args: { _active: boolean; _session_id: string }
        Returns: undefined
      }
      record_member_time: {
        Args: { _elapsed_ms: number; _session_id: string }
        Returns: undefined
      }
      record_waffle_dash_race: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      record_waffle_dash_run:
        | {
            Args: { _character_id: string; _time_ms: number; _track_id: string }
            Returns: Json
          }
        | {
            Args: {
              _character_id: string
              _race_id: string
              _time_ms: number
              _track_id: string
            }
            Returns: Json
          }
      refresh_my_badges: {
        Args: Record<PropertyKey, never>
        Returns: {
          badge_id: string
          name: string
        }[]
      }
      refund_waffle_dash_outfit_pack: {
        Args: { _checkout_session_id: string; _environment: string }
        Returns: Json
      }
      register_market_image: { Args: { _path: string }; Returns: undefined }
      register_pgp_keys: {
        Args: {
          _encrypted_private_key: string
          _fingerprint: string
          _public_key: string
          _user_id: string
        }
        Returns: undefined
      }
      register_push_device: { Args: { _token: string }; Returns: undefined }
      remove_event_entry: { Args: { _ticket_id: string }; Returns: undefined }
      remove_push_device: { Args: { _token: string }; Returns: undefined }
      remove_store_co_owner: {
        Args: { _vendor_id: string }
        Returns: undefined
      }
      remove_unlock_passkeys: {
        Args: { _claims: Json; _rp_id: string }
        Returns: undefined
      }
      remove_waffle_dash_tournament_entrant: {
        Args: { _id: string; _position: number }
        Returns: undefined
      }
      renew_privacy_session: { Args: Record<PropertyKey, never>; Returns: Json }
      request_waffle_dash_tournament_sync: {
        Args: { _id: string }
        Returns: undefined
      }
      resolve_mainnet_xmr_dispute: {
        Args: {
          _admin_id: string
          _order_id: string
          _resolution: string
          _winner: string
        }
        Returns: {
          loser_id: string
          loss_count: number
          operation_id: string
        }[]
      }
      resolve_member_login: {
        Args: { login_name: string }
        Returns: {
          email: string
          user_id: string
        }[]
      }
      resolve_test_xmr_dispute: {
        Args: {
          _admin_id: string
          _order_id: string
          _resolution: string
          _winner: string
        }
        Returns: {
          loser_id: string
          loss_count: number
        }[]
      }
      respond_mainnet_xmr_order: {
        Args: { _accept: boolean; _order_id: string }
        Returns: string
      }
      respond_test_xmr_order: {
        Args: { _accept: boolean; _order_id: string }
        Returns: string
      }
      review_harm_reduction_exemption: {
        Args: { _approve: boolean; _note: string; _vendor_id: string }
        Returns: undefined
      }
      review_mainnet_xmr_shipment: {
        Args: {
          _approve: boolean
          _escrow_address: string
          _order_id: string
          _review_note: string
        }
        Returns: string
      }
      review_member_feedback: { Args: { _id: string }; Returns: undefined }
      review_security_alert: { Args: { _id: string }; Returns: undefined }
      review_test_xmr_shipment: {
        Args: { _approve: boolean; _order_id: string; _review_note: string }
        Returns: undefined
      }
      revoke_vendor_invite_access: {
        Args: { _user_id: string; _vendor_id: string }
        Returns: undefined
      }
      ring_waffle_dash_tournament: { Args: { _id: string }; Returns: undefined }
      run_event_draw: { Args: { _vendor_id: string }; Returns: string }
      save_vendor_store_policies: {
        Args: {
          _exemption_note: string
          _harm: Json
          _request_exemption: boolean
          _terms: Json
        }
        Returns: string
      }
      save_voice_caption: {
        Args: { _room: string; _text: string }
        Returns: boolean
      }
      search_market_products: {
        Args: {
          minimum_rating?: number
          search_text?: string
          selected_category?: string
          selected_subcategory?: string
        }
        Returns: {
          average_rating: number
          category_id: string
          created_at: string
          id: string
          image_url: string
          lowest_price: number
          name: string
          review_count: number
          subcategory_id: string
          vendor_id: string
          vendor_name: string
        }[]
      }
      set_account_invite_permission: {
        Args: { _on: boolean; _user_id: string }
        Returns: boolean
      }
      set_email_notifications: { Args: { _enabled: boolean }; Returns: boolean }
      set_member_discord_link: {
        Args: {
          _discord_name: string
          _discord_user_id: string
          _target: string
        }
        Returns: undefined
      }
      set_pgp_passphrase_hint: { Args: { _hint: string }; Returns: undefined }
      set_prelaunch_view_as: { Args: { _enabled: boolean }; Returns: undefined }
      set_privacy_pin: {
        Args: { _current: string; _panic: string; _pin: string }
        Returns: undefined
      }
      set_security_officer: { Args: { _user_id: string }; Returns: undefined }
      set_shown_badges: { Args: { _badges: string[] }; Returns: undefined }
      set_site_lockdown: { Args: { _locked: boolean }; Returns: boolean }
      set_store_co_owner: {
        Args: { _username: string; _vendor_id: string }
        Returns: undefined
      }
      set_voice_captions: {
        Args: { _on: boolean; _room: string }
        Returns: Json
      }
      set_voice_priority_speaker: {
        Args: { _room: string; _user_id: string }
        Returns: Json
      }
      set_waffle_dash_outfit_pack: {
        Args: { _character_id: string; _enabled: boolean; _user_id: string }
        Returns: Json
      }
      site_lockdown_exempt: { Args: { _user_id: string }; Returns: boolean }
      skip_waffle_dash_tournament_turn: {
        Args: { _id: string }
        Returns: undefined
      }
      start_waffle_dash_race: { Args: { _track_id: string }; Returns: Json }
      start_waffle_dash_tournament: {
        Args: { _id: string }
        Returns: undefined
      }
      start_waffle_dash_tournament_race: {
        Args: { _character_id: string; _id: string; _outfit_id?: string }
        Returns: Json
      }
      store_co_owner: {
        Args: { _vendor_id: string }
        Returns: {
          is_first_owner: boolean
          user_id: string
          username: string
        }[]
      }
      store_id_of: { Args: { _user_id: string }; Returns: string }
      store_policy_notes: {
        Args: { _vendor_id?: string }
        Returns: {
          exemption_note: string
          review_note: string
          vendor_id: string
        }[]
      }
      store_rating: {
        Args: { _vendor_id: string }
        Returns: {
          average_rating: number
          review_count: number
        }[]
      }
      submit_mainnet_xmr_shipment: {
        Args: {
          _evidence_path: string
          _evidence_text: string
          _order_id: string
        }
        Returns: undefined
      }
      submit_member_feedback: {
        Args: { _body: string; _request_id: string }
        Returns: string
      }
      submit_test_xmr_shipment: {
        Args: {
          _evidence_path: string
          _evidence_text: string
          _order_id: string
        }
        Returns: undefined
      }
      take_badge: {
        Args: { _badge: string; _user: string }
        Returns: undefined
      }
      toggle_site_lockdown: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      touch_member_session: {
        Args: { _ip: unknown; _session_id: string; _user_id: string }
        Returns: boolean
      }
      try_emergency_pin_lock: {
        Args: { _ip: unknown; _pin: string; _user_id: string }
        Returns: undefined
      }
      vendor_invite_grants_list: {
        Args: { _vendor_id: string }
        Returns: {
          display_name: string
          granted_at: string
          joined: number
          user_id: string
        }[]
      }
      vendor_raffle_ticket_count: {
        Args: { _vendor_id: string }
        Returns: number
      }
      verify_privacy_pin: { Args: { _pin: string }; Returns: string }
      view_as_audit: {
        Args: Record<PropertyKey, never>
        Returns: {
          admin_username: string
          ended_at: string
          ended_reason: string
          session_id: string
          started_at: string
          target_username: string
        }[]
      }
      view_as_current: { Args: Record<PropertyKey, never>; Returns: Json }
      view_as_session_active: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      view_as_session_valid: { Args: { _session_id: string }; Returns: boolean }
      voice_caption_log: {
        Args: { _before?: string; _limit?: number; _room: string }
        Returns: {
          body: string
          id: string
          said_at: string
          speaker_name: string
        }[]
      }
      voice_caption_rooms_list: {
        Args: Record<PropertyKey, never>
        Returns: {
          label: string
          last_said: string
          line_count: number
          room: string
        }[]
      }
      voice_captions_state: { Args: { _room: string }; Returns: Json }
      voice_priority_speaker: { Args: { _room: string }; Returns: Json }
      voice_room_open_to_me: { Args: { _room: string }; Returns: boolean }
      voice_time_beat: { Args: Record<PropertyKey, never>; Returns: undefined }
      waffle_dash_can_host: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      waffle_dash_min_time_ms: { Args: { _track_id: string }; Returns: number }
      waffle_dash_outfit_on_show: {
        Args: { _character: string; _outfit: string }
        Returns: boolean
      }
      waffle_dash_top_scores: {
        Args: { _track_id: string }
        Returns: {
          achieved_at: string
          best_time_ms: number
          character_id: string
          display_name: string
          rank: number
        }[]
      }
      waffle_dash_tournament_advance: {
        Args: { _id: string }
        Returns: undefined
      }
      waffle_dash_tournament_caller: {
        Args: { _write: boolean }
        Returns: string
      }
      waffle_dash_tournament_can_watch: {
        Args: { _id: string }
        Returns: boolean
      }
      waffle_dash_tournament_state: { Args: { _id: string }; Returns: Json }
      waffle_dash_tournament_voice_access: {
        Args: { _id: string }
        Returns: Json
      }
      waffle_dash_tournaments_list: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
    }
    Enums: {
      app_role: "admin" | "member" | "moderator" | "staff"
      membership_tier: "disciple" | "privileged" | "honored" | "exalted"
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
      membership_tier: ["disciple", "privileged", "honored", "exalted"],
    },
  },
} as const
