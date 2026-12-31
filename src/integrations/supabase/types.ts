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
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      achizitii_camioane_incarcare: {
        Row: {
          country: string
          day: string
          plan: NonNullable<Json>
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          country: string
          day: string
          plan: NonNullable<Json>
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          country?: string
          day?: string
          plan?: NonNullable<Json>
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      achizitii_comenzi_istoric: {
        Row: {
          delivery_date: string | null
          id: string
          inventory_type: string
          order_id: string
          product_id: string | null
          quantity: number
          seen_at: string
          status: string | null
        }
        ComputedFields: never
        Insert: {
          delivery_date?: string | null
          id?: string
          inventory_type: string
          order_id: string
          product_id?: string | null
          quantity: number
          seen_at?: string
          status?: string | null
        }
        Update: {
          delivery_date?: string | null
          id?: string
          inventory_type?: string
          order_id?: string
          product_id?: string | null
          quantity?: number
          seen_at?: string
          status?: string | null
        }
        Relationships: []
      }
      achizitii_decizii_comanda: {
        Row: {
          created_at: string
          created_by: string | null
          delivery_date: string
          expected: NonNullable<Json>
          id: string
          inventory_type: string
          order_day: string
          ordered_qty: number
          product_id: string
          product_name: string
          source: string
          stock_now: number | null
          suggested_qty: number | null
          supplier_name: string | null
          unit: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          delivery_date: string
          expected?: NonNullable<Json>
          id?: string
          inventory_type: string
          order_day: string
          ordered_qty: number
          product_id: string
          product_name: string
          source?: string
          stock_now?: number | null
          suggested_qty?: number | null
          supplier_name?: string | null
          unit?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          delivery_date?: string
          expected?: NonNullable<Json>
          id?: string
          inventory_type?: string
          order_day?: string
          ordered_qty?: number
          product_id?: string
          product_name?: string
          source?: string
          stock_now?: number | null
          suggested_qty?: number | null
          supplier_name?: string | null
          unit?: string
        }
        Relationships: []
      }
      achizitii_ordine_produse: {
        Row: {
          inventory_type: string
          product_order: NonNullable<Json>
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          inventory_type: string
          product_order?: NonNullable<Json>
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          inventory_type?: string
          product_order?: NonNullable<Json>
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      achizitii_preturi_furnizori: {
        Row: {
          created_at: string
          created_by: string | null
          data: NonNullable<Json>
          id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          data: NonNullable<Json>
          id?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          data?: NonNullable<Json>
          id?: string
        }
        Relationships: []
      }
      achizitii_radar_setari: {
        Row: {
          id: boolean
          settings: NonNullable<Json>
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          id?: boolean
          settings?: NonNullable<Json>
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: boolean
          settings?: NonNullable<Json>
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      achizitii_supplier_transport_origins: {
        Row: {
          country: string
          supplier_id: string
          updated_at: string
          updated_by: string
        }
        ComputedFields: never
        Insert: {
          country: string
          supplier_id: string
          updated_at?: string
          updated_by: string
        }
        Update: {
          country?: string
          supplier_id?: string
          updated_at?: string
          updated_by?: string
        }
        Relationships: []
      }
      ambalaje_tuburi_miscari: {
        Row: {
          created_at: string
          created_by_email: string | null
          document: string | null
          furnizor: string | null
          id: string
          lot: string | null
          observatii: string | null
          product_id: string | null
          produs_nume: string
          role: number
          tip: string
          tuburi: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by_email?: string | null
          document?: string | null
          furnizor?: string | null
          id?: string
          lot?: string | null
          observatii?: string | null
          product_id?: string | null
          produs_nume: string
          role?: number
          tip: string
          tuburi?: number
        }
        Update: {
          created_at?: string
          created_by_email?: string | null
          document?: string | null
          furnizor?: string | null
          id?: string
          lot?: string | null
          observatii?: string | null
          product_id?: string | null
          produs_nume?: string
          role?: number
          tip?: string
          tuburi?: number
        }
        Relationships: []
      }
      app_activity_pings: {
        Row: {
          created_at: string
          display_name: string | null
          email: string | null
          id: string
          occurred_at: string
          path: string
          seconds: number
          tab: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          display_name?: string | null
          email?: string | null
          id?: string
          occurred_at?: string
          path: string
          seconds?: number
          tab?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          display_name?: string | null
          email?: string | null
          id?: string
          occurred_at?: string
          path?: string
          seconds?: number
          tab?: string | null
          user_id?: string
        }
        Relationships: []
      }
      app_task_checklist: {
        Row: {
          created_at: string
          done: boolean
          id: string
          label: string
          position: number
          task_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          done?: boolean
          id?: string
          label: string
          position?: number
          task_id: string
        }
        Update: {
          created_at?: string
          done?: boolean
          id?: string
          label?: string
          position?: number
          task_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "app_task_checklist_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "app_tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      app_task_comments: {
        Row: {
          author_id: string
          body: string
          created_at: string
          id: string
          task_id: string
        }
        ComputedFields: never
        Insert: {
          author_id: string
          body: string
          created_at?: string
          id?: string
          task_id: string
        }
        Update: {
          author_id?: string
          body?: string
          created_at?: string
          id?: string
          task_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "app_task_comments_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "app_tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      app_tasks: {
        Row: {
          assignee_id: string | null
          completed_at: string | null
          created_at: string
          created_by: string
          department: string | null
          description: string | null
          due_at: string | null
          id: string
          parent_task_id: string | null
          priority: string
          recurrence: string | null
          status: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          assignee_id?: string | null
          completed_at?: string | null
          created_at?: string
          created_by: string
          department?: string | null
          description?: string | null
          due_at?: string | null
          id?: string
          parent_task_id?: string | null
          priority?: string
          recurrence?: string | null
          status?: string
          title: string
          updated_at?: string
        }
        Update: {
          assignee_id?: string | null
          completed_at?: string | null
          created_at?: string
          created_by?: string
          department?: string | null
          description?: string | null
          due_at?: string | null
          id?: string
          parent_task_id?: string | null
          priority?: string
          recurrence?: string | null
          status?: string
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      argus_actions: {
        Row: {
          created_at: string
          decided_at: string | null
          error: string | null
          id: string
          kind: string
          payload: NonNullable<Json>
          result: Json | null
          status: string
          summary: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          decided_at?: string | null
          error?: string | null
          id?: string
          kind: string
          payload: NonNullable<Json>
          result?: Json | null
          status?: string
          summary: string
          user_id: string
        }
        Update: {
          created_at?: string
          decided_at?: string | null
          error?: string | null
          id?: string
          kind?: string
          payload?: NonNullable<Json>
          result?: Json | null
          status?: string
          summary?: string
          user_id?: string
        }
        Relationships: []
      }
      argus_attachment_summaries: {
        Row: {
          reference: string
          summary: string
          thread_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          reference: string
          summary: string
          thread_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          reference?: string
          summary?: string
          thread_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "argus_attachment_summaries_thread_id_fkey"
            columns: ["thread_id"]
            isOneToOne: false
            referencedRelation: "argus_threads"
            referencedColumns: ["id"]
          },
        ]
      }
      argus_context_cache: {
        Row: {
          covered_messages: number
          prefix_hash: string
          summary: string
          thread_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          covered_messages: number
          prefix_hash: string
          summary: string
          thread_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          covered_messages?: number
          prefix_hash?: string
          summary?: string
          thread_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "argus_context_cache_thread_id_fkey"
            columns: ["thread_id"]
            isOneToOne: true
            referencedRelation: "argus_threads"
            referencedColumns: ["id"]
          },
        ]
      }
      argus_daily_summaries: {
        Row: {
          content: string
          created_at: string
          day: string
        }
        ComputedFields: never
        Insert: {
          content: string
          created_at?: string
          day: string
        }
        Update: {
          content?: string
          created_at?: string
          day?: string
        }
        Relationships: []
      }
      argus_generated_reports: {
        Row: {
          content_json: Json | null
          error: string | null
          executed_at: string
          execution_type: string
          id: string
          status: string
          template_id: string
        }
        ComputedFields: never
        Insert: {
          content_json?: Json | null
          error?: string | null
          executed_at?: string
          execution_type?: string
          id?: string
          status?: string
          template_id: string
        }
        Update: {
          content_json?: Json | null
          error?: string | null
          executed_at?: string
          execution_type?: string
          id?: string
          status?: string
          template_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "argus_generated_reports_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "argus_report_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      argus_job_state: {
        Row: {
          job: string
          locked_until: string | null
          paused_reason: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          job: string
          locked_until?: string | null
          paused_reason?: string | null
          updated_at?: string
        }
        Update: {
          job?: string
          locked_until?: string | null
          paused_reason?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      argus_long_runs: {
        Row: {
          created_at: string
          email: string
          error: string | null
          id: string
          message_id: string
          segments: number
          status: string
          steps: NonNullable<Json>
          thread_id: string
          ui_messages: NonNullable<Json>
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email?: string
          error?: string | null
          id?: string
          message_id: string
          segments?: number
          status?: string
          steps?: NonNullable<Json>
          thread_id: string
          ui_messages: NonNullable<Json>
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          email?: string
          error?: string | null
          id?: string
          message_id?: string
          segments?: number
          status?: string
          steps?: NonNullable<Json>
          thread_id?: string
          ui_messages?: NonNullable<Json>
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      argus_memory: {
        Row: {
          category: string
          created_at: string
          created_by: string | null
          fact: string
          id: string
          source_thread: string | null
        }
        ComputedFields: never
        Insert: {
          category?: string
          created_at?: string
          created_by?: string | null
          fact: string
          id?: string
          source_thread?: string | null
        }
        Update: {
          category?: string
          created_at?: string
          created_by?: string | null
          fact?: string
          id?: string
          source_thread?: string | null
        }
        Relationships: []
      }
      argus_messages: {
        Row: {
          created_at: string
          id: string
          message: NonNullable<Json>
          role: string
          sdk_id: string | null
          thread_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          message: NonNullable<Json>
          role: string
          sdk_id?: string | null
          thread_id: string
        }
        Update: {
          created_at?: string
          id?: string
          message?: NonNullable<Json>
          role?: string
          sdk_id?: string | null
          thread_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "argus_messages_thread_id_fkey"
            columns: ["thread_id"]
            isOneToOne: false
            referencedRelation: "argus_threads"
            referencedColumns: ["id"]
          },
        ]
      }
      argus_price_rules: {
        Row: {
          created_at: string
          id: string
          rules: NonNullable<Json>
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          rules: NonNullable<Json>
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          rules?: NonNullable<Json>
          updated_by?: string | null
        }
        Relationships: []
      }
      argus_report_templates: {
        Row: {
          created_at: string
          created_by: string
          created_by_name: string | null
          description: string | null
          id: string
          is_public: boolean
          last_scheduled_at: string | null
          live_spec: Json | null
          params: NonNullable<Json>
          preferred_widget_type: string
          prompt_instructions: string
          schedule_type: string
          title: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          created_by_name?: string | null
          description?: string | null
          id?: string
          is_public?: boolean
          last_scheduled_at?: string | null
          live_spec?: Json | null
          params?: NonNullable<Json>
          preferred_widget_type?: string
          prompt_instructions: string
          schedule_type?: string
          title: string
        }
        Update: {
          created_at?: string
          created_by?: string
          created_by_name?: string | null
          description?: string | null
          id?: string
          is_public?: boolean
          last_scheduled_at?: string | null
          live_spec?: Json | null
          params?: NonNullable<Json>
          preferred_widget_type?: string
          prompt_instructions?: string
          schedule_type?: string
          title?: string
        }
        Relationships: []
      }
      argus_skill_settings: {
        Row: {
          auto_activate: boolean
          auto_learn: boolean
          auto_online: boolean
          id: boolean
          last_online_at: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          auto_activate?: boolean
          auto_learn?: boolean
          auto_online?: boolean
          id?: boolean
          last_online_at?: string | null
          updated_at?: string
        }
        Update: {
          auto_activate?: boolean
          auto_learn?: boolean
          auto_online?: boolean
          id?: boolean
          last_online_at?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      argus_skill_sources: {
        Row: {
          found: number
          learned_at: string
          thread_id: string
        }
        ComputedFields: never
        Insert: {
          found?: number
          learned_at?: string
          thread_id: string
        }
        Update: {
          found?: number
          learned_at?: string
          thread_id?: string
        }
        Relationships: []
      }
      argus_skills: {
        Row: {
          body: string
          created_at: string
          created_by: string
          description: string
          id: string
          improves: string | null
          last_used_at: string | null
          name: string
          previous_body: string | null
          slug: string
          source: string
          sources: NonNullable<Json>
          status: string
          updated_at: string
          uses: number
          version: number
        }
        ComputedFields: never
        Insert: {
          body: string
          created_at?: string
          created_by?: string
          description: string
          id?: string
          improves?: string | null
          last_used_at?: string | null
          name: string
          previous_body?: string | null
          slug: string
          source?: string
          sources?: NonNullable<Json>
          status?: string
          updated_at?: string
          uses?: number
          version?: number
        }
        Update: {
          body?: string
          created_at?: string
          created_by?: string
          description?: string
          id?: string
          improves?: string | null
          last_used_at?: string | null
          name?: string
          previous_body?: string | null
          slug?: string
          source?: string
          sources?: NonNullable<Json>
          status?: string
          updated_at?: string
          uses?: number
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "argus_skills_improves_fkey"
            columns: ["improves"]
            isOneToOne: false
            referencedRelation: "argus_skills"
            referencedColumns: ["id"]
          },
        ]
      }
      argus_threads: {
        Row: {
          created_at: string
          id: string
          mode: string
          title: string
          updated_at: string
          user_id: string
          working_at: string | null
          working_step: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          mode?: string
          title?: string
          updated_at?: string
          user_id: string
          working_at?: string | null
          working_step?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          mode?: string
          title?: string
          updated_at?: string
          user_id?: string
          working_at?: string | null
          working_step?: string | null
        }
        Relationships: []
      }
      argus_user_dashboard_cards: {
        Row: {
          column_span: number
          created_at: string
          id: string
          position_order: number
          report_view: Json | null
          template_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          column_span?: number
          created_at?: string
          id?: string
          position_order?: number
          report_view?: Json | null
          template_id: string
          user_id: string
        }
        Update: {
          column_span?: number
          created_at?: string
          id?: string
          position_order?: number
          report_view?: Json | null
          template_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "argus_user_dashboard_cards_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "argus_report_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      cashflow_docs: {
        Row: {
          colectie: string
          data: NonNullable<Json>
          firma: string
          id: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          colectie: string
          data?: NonNullable<Json>
          firma: string
          id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          colectie?: string
          data?: NonNullable<Json>
          firma?: string
          id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      ceo_ai_alerts: {
        Row: {
          body: string
          created_at: string
          id: string
          kind: string
          severity: string
          status: string
          target_user_id: string | null
          title: string
        }
        ComputedFields: never
        Insert: {
          body: string
          created_at?: string
          id?: string
          kind: string
          severity?: string
          status?: string
          target_user_id?: string | null
          title: string
        }
        Update: {
          body?: string
          created_at?: string
          id?: string
          kind?: string
          severity?: string
          status?: string
          target_user_id?: string | null
          title?: string
        }
        Relationships: []
      }
      ceo_ai_events: {
        Row: {
          action: string
          alert_id: string | null
          created_at: string
          detail: NonNullable<Json>
          display_name: string | null
          email: string | null
          id: string
          origin: string
          path: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          alert_id?: string | null
          created_at?: string
          detail?: NonNullable<Json>
          display_name?: string | null
          email?: string | null
          id?: string
          origin?: string
          path: string
          user_id: string
        }
        Update: {
          action?: string
          alert_id?: string | null
          created_at?: string
          detail?: NonNullable<Json>
          display_name?: string | null
          email?: string | null
          id?: string
          origin?: string
          path?: string
          user_id?: string
        }
        Relationships: []
      }
      ceo_ai_permissions: {
        Row: {
          can_chat: boolean
          email: string | null
          receives_reports: boolean
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          can_chat?: boolean
          email?: string | null
          receives_reports?: boolean
          updated_at?: string
          user_id: string
        }
        Update: {
          can_chat?: boolean
          email?: string | null
          receives_reports?: boolean
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      ceo_ai_settings: {
        Row: {
          enabled: boolean
          id: boolean
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          enabled?: boolean
          id?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          enabled?: boolean
          id?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      chat_conversations: {
        Row: {
          created_at: string
          created_by: string | null
          department: string | null
          id: string
          name: string | null
          type: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          department?: string | null
          id?: string
          name?: string | null
          type: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          department?: string | null
          id?: string
          name?: string | null
          type?: string
          updated_at?: string
        }
        Relationships: []
      }
      chat_members: {
        Row: {
          conversation_id: string
          joined_at: string
          last_read_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          conversation_id: string
          joined_at?: string
          last_read_at?: string
          user_id: string
        }
        Update: {
          conversation_id?: string
          joined_at?: string
          last_read_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_members_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "chat_conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_messages: {
        Row: {
          author_id: string
          body: string
          conversation_id: string
          created_at: string
          id: string
        }
        ComputedFields: never
        Insert: {
          author_id: string
          body: string
          conversation_id: string
          created_at?: string
          id?: string
        }
        Update: {
          author_id?: string
          body?: string
          conversation_id?: string
          created_at?: string
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "chat_conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      commanded_quantity_repair_stage: {
        Row: {
          cantitate: number | null
          data_productie: string | null
          extern_nr_aviz: string | null
          id: string
          numar_comanda: string | null
          produs_id: string | null
        }
        ComputedFields: never
        Insert: {
          cantitate?: number | null
          data_productie?: string | null
          extern_nr_aviz?: string | null
          id: string
          numar_comanda?: string | null
          produs_id?: string | null
        }
        Update: {
          cantitate?: number | null
          data_productie?: string | null
          extern_nr_aviz?: string | null
          id?: string
          numar_comanda?: string | null
          produs_id?: string | null
        }
        Relationships: []
      }
      crm_automated_alerts: {
        Row: {
          body: string
          created_at: string
          customer_id: string
          id: string
          kind: string
          snoozed_until: string | null
          status: string
          title: string
        }
        ComputedFields: never
        Insert: {
          body?: string
          created_at?: string
          customer_id: string
          id?: string
          kind: string
          snoozed_until?: string | null
          status?: string
          title: string
        }
        Update: {
          body?: string
          created_at?: string
          customer_id?: string
          id?: string
          kind?: string
          snoozed_until?: string | null
          status?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "crm_automated_alerts_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "crm_customers"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_customers: {
        Row: {
          company: string
          contacts: NonNullable<Json>
          created_at: string
          created_by: string
          delivery_locations: string[]
          email: string
          frequency_days: number | null
          id: string
          last_order_at: string | null
          name: string
          order_frequency_days: number
          phone: string
          role: string
          segment: string
          senior_erp_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          company: string
          contacts?: NonNullable<Json>
          created_at?: string
          created_by: string
          delivery_locations?: string[]
          email?: string
          frequency_days?: number | null
          id?: string
          last_order_at?: string | null
          name: string
          order_frequency_days?: number
          phone?: string
          role?: string
          segment?: string
          senior_erp_id?: string
          updated_at?: string
        }
        Update: {
          company?: string
          contacts?: NonNullable<Json>
          created_at?: string
          created_by?: string
          delivery_locations?: string[]
          email?: string
          frequency_days?: number | null
          id?: string
          last_order_at?: string | null
          name?: string
          order_frequency_days?: number
          phone?: string
          role?: string
          segment?: string
          senior_erp_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      crm_interactions: {
        Row: {
          batch: string
          body: string
          created_at: string
          created_by: string
          customer_id: string
          id: string
          kind: string
          qa_notified: boolean
          quality_issue: boolean
          rating: number | null
          sentiment: string | null
          subject: string
        }
        ComputedFields: never
        Insert: {
          batch?: string
          body?: string
          created_at?: string
          created_by: string
          customer_id: string
          id?: string
          kind: string
          qa_notified?: boolean
          quality_issue?: boolean
          rating?: number | null
          sentiment?: string | null
          subject?: string
        }
        Update: {
          batch?: string
          body?: string
          created_at?: string
          created_by?: string
          customer_id?: string
          id?: string
          kind?: string
          qa_notified?: boolean
          quality_issue?: boolean
          rating?: number | null
          sentiment?: string | null
          subject?: string
        }
        Relationships: [
          {
            foreignKeyName: "crm_interactions_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "crm_customers"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_leads: {
        Row: {
          created_at: string
          customer_id: string
          id: string
          monthly_volume_kg: number | null
          next_action: string
          next_action_date: string | null
          stage: string
          stage_changed_at: string | null
          value: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          customer_id: string
          id?: string
          monthly_volume_kg?: number | null
          next_action?: string
          next_action_date?: string | null
          stage?: string
          stage_changed_at?: string | null
          value?: number
        }
        Update: {
          created_at?: string
          customer_id?: string
          id?: string
          monthly_volume_kg?: number | null
          next_action?: string
          next_action_date?: string | null
          stage?: string
          stage_changed_at?: string | null
          value?: number
        }
        Relationships: [
          {
            foreignKeyName: "crm_leads_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: true
            referencedRelation: "crm_customers"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_orders: {
        Row: {
          amount: number | null
          created_at: string
          customer_id: string
          document_id: string | null
          id: string
          order_date: string
          quantity: number
          quantity_kg: number | null
          sku: string
          source: string
          status: string
          unit: string | null
        }
        ComputedFields: never
        Insert: {
          amount?: number | null
          created_at?: string
          customer_id: string
          document_id?: string | null
          id?: string
          order_date: string
          quantity: number
          quantity_kg?: number | null
          sku: string
          source?: string
          status?: string
          unit?: string | null
        }
        Update: {
          amount?: number | null
          created_at?: string
          customer_id?: string
          document_id?: string | null
          id?: string
          order_date?: string
          quantity?: number
          quantity_kg?: number | null
          sku?: string
          source?: string
          status?: string
          unit?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "crm_orders_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "crm_customers"
            referencedColumns: ["id"]
          },
        ]
      }
      depozit_mp_iesiri: {
        Row: {
          cantitate: number
          client: string | null
          created_at: string
          created_by_email: string | null
          document: string | null
          id: string
          lot: string | null
          observatii: string | null
          occurred_at: string
          produs_id: string | null
          produs_nume: string
          unitate: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          cantitate?: number
          client?: string | null
          created_at?: string
          created_by_email?: string | null
          document?: string | null
          id?: string
          lot?: string | null
          observatii?: string | null
          occurred_at?: string
          produs_id?: string | null
          produs_nume: string
          unitate?: string
          updated_at?: string
        }
        Update: {
          cantitate?: number
          client?: string | null
          created_at?: string
          created_by_email?: string | null
          document?: string | null
          id?: string
          lot?: string | null
          observatii?: string | null
          occurred_at?: string
          produs_id?: string | null
          produs_nume?: string
          unitate?: string
          updated_at?: string
        }
        Relationships: []
      }
      depozit_mp_intrari: {
        Row: {
          cantitate: number
          created_at: string
          created_by_email: string | null
          document: string | null
          furnizor: string | null
          id: string
          lot: string | null
          observatii: string | null
          occurred_at: string
          produs_id: string | null
          produs_nume: string
          unitate: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          cantitate?: number
          created_at?: string
          created_by_email?: string | null
          document?: string | null
          furnizor?: string | null
          id?: string
          lot?: string | null
          observatii?: string | null
          occurred_at?: string
          produs_id?: string | null
          produs_nume: string
          unitate?: string
          updated_at?: string
        }
        Update: {
          cantitate?: number
          created_at?: string
          created_by_email?: string | null
          document?: string | null
          furnizor?: string | null
          id?: string
          lot?: string | null
          observatii?: string | null
          occurred_at?: string
          produs_id?: string | null
          produs_nume?: string
          unitate?: string
          updated_at?: string
        }
        Relationships: []
      }
      etichete_comenzi_versiuni: {
        Row: {
          amprenta: string
          cantitate_tiparita: number
          comanda_id: string
          continut: NonNullable<Json>
          creat_la: string
          id: string
          tiparita_de: string | null
          tiparita_la: string | null
          ultima_tiparire_la: string | null
        }
        ComputedFields: never
        Insert: {
          amprenta: string
          cantitate_tiparita?: number
          comanda_id: string
          continut: NonNullable<Json>
          creat_la?: string
          id?: string
          tiparita_de?: string | null
          tiparita_la?: string | null
          ultima_tiparire_la?: string | null
        }
        Update: {
          amprenta?: string
          cantitate_tiparita?: number
          comanda_id?: string
          continut?: NonNullable<Json>
          creat_la?: string
          id?: string
          tiparita_de?: string | null
          tiparita_la?: string | null
          ultima_tiparire_la?: string | null
        }
        Relationships: []
      }
      etichete_tiparire_comenzi: {
        Row: {
          actualizat_la: string
          comanda_id: string
          tiparita_de: string
          tiparita_la: string
        }
        ComputedFields: never
        Insert: {
          actualizat_la?: string
          comanda_id: string
          tiparita_de: string
          tiparita_la?: string
        }
        Update: {
          actualizat_la?: string
          comanda_id?: string
          tiparita_de?: string
          tiparita_la?: string
        }
        Relationships: []
      }
      evidenta_andrada_access: {
        Row: {
          created_at: string
          email: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          email?: string | null
          user_id?: string
        }
        Relationships: []
      }
      evidenta_andrada_rows: {
        Row: {
          bucati_100g: number | null
          bucati_15g: number | null
          bucati_250g: number | null
          bucati_30g: number | null
          bucati_500g: number | null
          bucati_70g: number | null
          cantitate_intrata: number | null
          cantitate_ramasa: number | null
          created_at: string
          data: string
          data_productie: string | null
          furnizor: string | null
          id: string
          inventory_type: string
          kg_final: number | null
          kg_solicitat: number | null
          lot: string | null
          mp_intrata_in_prod: number | null
          mp_utilizata_vanduta: number | null
          nr_pers: number | null
          observatii: string | null
          ora_start: string | null
          ora_stop: string | null
          pauza_min: number | null
          pierdere_tehnologica: number | null
          pierdere_totala: number | null
          procent_cantar: number | null
          procent_cn_solicitata: number | null
          procent_nc: number | null
          producator: string | null
          produs: string | null
          rebut: number | null
          reception_id: string | null
          retur: string | null
          retur_repozit: number | null
          schimb: string | null
          sort_order: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          bucati_100g?: number | null
          bucati_15g?: number | null
          bucati_250g?: number | null
          bucati_30g?: number | null
          bucati_500g?: number | null
          bucati_70g?: number | null
          cantitate_intrata?: number | null
          cantitate_ramasa?: number | null
          created_at?: string
          data: string
          data_productie?: string | null
          furnizor?: string | null
          id?: string
          inventory_type?: string
          kg_final?: number | null
          kg_solicitat?: number | null
          lot?: string | null
          mp_intrata_in_prod?: number | null
          mp_utilizata_vanduta?: number | null
          nr_pers?: number | null
          observatii?: string | null
          ora_start?: string | null
          ora_stop?: string | null
          pauza_min?: number | null
          pierdere_tehnologica?: number | null
          pierdere_totala?: number | null
          procent_cantar?: number | null
          procent_cn_solicitata?: number | null
          procent_nc?: number | null
          producator?: string | null
          produs?: string | null
          rebut?: number | null
          reception_id?: string | null
          retur?: string | null
          retur_repozit?: number | null
          schimb?: string | null
          sort_order?: number | null
          updated_at?: string
        }
        Update: {
          bucati_100g?: number | null
          bucati_15g?: number | null
          bucati_250g?: number | null
          bucati_30g?: number | null
          bucati_500g?: number | null
          bucati_70g?: number | null
          cantitate_intrata?: number | null
          cantitate_ramasa?: number | null
          created_at?: string
          data?: string
          data_productie?: string | null
          furnizor?: string | null
          id?: string
          inventory_type?: string
          kg_final?: number | null
          kg_solicitat?: number | null
          lot?: string | null
          mp_intrata_in_prod?: number | null
          mp_utilizata_vanduta?: number | null
          nr_pers?: number | null
          observatii?: string | null
          ora_start?: string | null
          ora_stop?: string | null
          pauza_min?: number | null
          pierdere_tehnologica?: number | null
          pierdere_totala?: number | null
          procent_cantar?: number | null
          procent_cn_solicitata?: number | null
          procent_nc?: number | null
          producator?: string | null
          produs?: string | null
          rebut?: number | null
          reception_id?: string | null
          retur?: string | null
          retur_repozit?: number | null
          schimb?: string | null
          sort_order?: number | null
          updated_at?: string
        }
        Relationships: []
      }
      ggn_codes: {
        Row: {
          created_at: string
          display_name: string | null
          ggn_code: string | null
          id: string
          inventory_type: string
          kind: string
          name_key: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          display_name?: string | null
          ggn_code?: string | null
          id?: string
          inventory_type: string
          kind: string
          name_key: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          display_name?: string | null
          ggn_code?: string | null
          id?: string
          inventory_type?: string
          kind?: string
          name_key?: string
          updated_at?: string
        }
        Relationships: []
      }
      huse_paleti_miscari: {
        Row: {
          cantitate: number
          client: string | null
          created_at: string
          created_by_email: string | null
          cursa: string | null
          destinatie: string | null
          document: string | null
          functie: string | null
          id: string
          nr_remorca: string | null
          observatii: string | null
          occurred_at: string
          persoana: string | null
          poza_path: string | null
          serie_husa: string | null
          sofer: string | null
          tip: string
          zona: string
        }
        ComputedFields: never
        Insert: {
          cantitate: number
          client?: string | null
          created_at?: string
          created_by_email?: string | null
          cursa?: string | null
          destinatie?: string | null
          document?: string | null
          functie?: string | null
          id?: string
          nr_remorca?: string | null
          observatii?: string | null
          occurred_at?: string
          persoana?: string | null
          poza_path?: string | null
          serie_husa?: string | null
          sofer?: string | null
          tip: string
          zona?: string
        }
        Update: {
          cantitate?: number
          client?: string | null
          created_at?: string
          created_by_email?: string | null
          cursa?: string | null
          destinatie?: string | null
          document?: string | null
          functie?: string | null
          id?: string
          nr_remorca?: string | null
          observatii?: string | null
          occurred_at?: string
          persoana?: string | null
          poza_path?: string | null
          serie_husa?: string | null
          sofer?: string | null
          tip?: string
          zona?: string
        }
        Relationships: []
      }
      inventar_session_items: {
        Row: {
          applied: boolean
          created_at: string
          fizic: number | null
          id: string
          inventory_row_id: string | null
          lot_number: string | null
          manufacturer: string | null
          name: string
          product_code: string | null
          scriptic: number
          session_id: string
          supplier: string | null
          unit: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          applied?: boolean
          created_at?: string
          fizic?: number | null
          id?: string
          inventory_row_id?: string | null
          lot_number?: string | null
          manufacturer?: string | null
          name: string
          product_code?: string | null
          scriptic?: number
          session_id: string
          supplier?: string | null
          unit?: string | null
          updated_at?: string
        }
        Update: {
          applied?: boolean
          created_at?: string
          fizic?: number | null
          id?: string
          inventory_row_id?: string | null
          lot_number?: string | null
          manufacturer?: string | null
          name?: string
          product_code?: string | null
          scriptic?: number
          session_id?: string
          supplier?: string | null
          unit?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "inventar_session_items_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "inventar_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      inventar_sessions: {
        Row: {
          closed_at: string | null
          created_at: string
          created_by_email: string | null
          id: string
          inventory_type: string
          name: string
          notes: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          closed_at?: string | null
          created_at?: string
          created_by_email?: string | null
          id?: string
          inventory_type: string
          name: string
          notes?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          closed_at?: string | null
          created_at?: string
          created_by_email?: string | null
          id?: string
          inventory_type?: string
          name?: string
          notes?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      lrd_cashflow_requests: {
        Row: {
          created_at: string
          error: string | null
          finished_at: string | null
          id: string
          kind: string
          payload: NonNullable<Json>
          picked_at: string | null
          result: Json | null
          status: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          error?: string | null
          finished_at?: string | null
          id?: string
          kind: string
          payload: NonNullable<Json>
          picked_at?: string | null
          result?: Json | null
          status?: string
        }
        Update: {
          created_at?: string
          error?: string | null
          finished_at?: string | null
          id?: string
          kind?: string
          payload?: NonNullable<Json>
          picked_at?: string | null
          result?: Json | null
          status?: string
        }
        Relationships: []
      }
      mentenanta_utilaje: {
        Row: {
          created_at: string
          linie_id: string
          locatie: string | null
          observatii: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          linie_id: string
          locatie?: string | null
          observatii?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          linie_id?: string
          locatie?: string | null
          observatii?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      notif_events_catalog: {
        Row: {
          description: string | null
          event_key: string
          label: string
        }
        ComputedFields: never
        Insert: {
          description?: string | null
          event_key: string
          label: string
        }
        Update: {
          description?: string | null
          event_key?: string
          label?: string
        }
        Relationships: []
      }
      notif_rules: {
        Row: {
          body_template: string | null
          created_at: string
          enabled: boolean
          event_key: string
          id: string
          target_department: string | null
          target_user_id: string | null
          title_template: string
        }
        ComputedFields: never
        Insert: {
          body_template?: string | null
          created_at?: string
          enabled?: boolean
          event_key: string
          id?: string
          target_department?: string | null
          target_user_id?: string | null
          title_template: string
        }
        Update: {
          body_template?: string | null
          created_at?: string
          enabled?: boolean
          event_key?: string
          id?: string
          target_department?: string | null
          target_user_id?: string | null
          title_template?: string
        }
        Relationships: [
          {
            foreignKeyName: "notif_rules_event_key_fkey"
            columns: ["event_key"]
            isOneToOne: false
            referencedRelation: "notif_events_catalog"
            referencedColumns: ["event_key"]
          },
        ]
      }
      notifications: {
        Row: {
          body: string | null
          created_at: string
          event_key: string | null
          id: string
          link: string | null
          payload: Json | null
          read_at: string | null
          title: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          body?: string | null
          created_at?: string
          event_key?: string | null
          id?: string
          link?: string | null
          payload?: Json | null
          read_at?: string | null
          title: string
          user_id: string
        }
        Update: {
          body?: string | null
          created_at?: string
          event_key?: string | null
          id?: string
          link?: string | null
          payload?: Json | null
          read_at?: string | null
          title?: string
          user_id?: string
        }
        Relationships: []
      }
      packaging_methods: {
        Row: {
          client_name: string
          client_order: number
          created_at: string
          id: string
          position: number
          primary_packaging: string
          product_name: string
          subgroup: string | null
          tertiary_packaging: string
          units_per_case: string
          updated_at: string
          weight: string
        }
        ComputedFields: never
        Insert: {
          client_name: string
          client_order?: number
          created_at?: string
          id?: string
          position?: number
          primary_packaging: string
          product_name: string
          subgroup?: string | null
          tertiary_packaging: string
          units_per_case: string
          updated_at?: string
          weight: string
        }
        Update: {
          client_name?: string
          client_order?: number
          created_at?: string
          id?: string
          position?: number
          primary_packaging?: string
          product_name?: string
          subgroup?: string | null
          tertiary_packaging?: string
          units_per_case?: string
          updated_at?: string
          weight?: string
        }
        Relationships: []
      }
      planner_personal: {
        Row: {
          created_at: string
          id: string
          linie_id: string | null
          linie_nume: string | null
          nume: string
          order_index: number
          post: string | null
          schimb: string | null
          status: string
          status_from: string | null
          status_note: string | null
          status_to: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          linie_id?: string | null
          linie_nume?: string | null
          nume: string
          order_index?: number
          post?: string | null
          schimb?: string | null
          status?: string
          status_from?: string | null
          status_note?: string | null
          status_to?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          linie_id?: string | null
          linie_nume?: string | null
          nume?: string
          order_index?: number
          post?: string | null
          schimb?: string | null
          status?: string
          status_from?: string | null
          status_note?: string | null
          status_to?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      prereceptie_linii: {
        Row: {
          cantitate_document: number
          crates: NonNullable<Json>
          created_at: string
          id: string
          manufacturer_id: string | null
          manufacturer_name: string | null
          missing_at: string | null
          missing_by_email: string | null
          missing_reason: string | null
          pallets: NonNullable<Json>
          position: number
          prereceptie_id: string
          product_id: string | null
          product_name: string
          received_at: string | null
          received_by_email: string | null
          received_inventory_id: string | null
          received_quantity: number | null
          unit: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          cantitate_document?: number
          crates?: NonNullable<Json>
          created_at?: string
          id?: string
          manufacturer_id?: string | null
          manufacturer_name?: string | null
          missing_at?: string | null
          missing_by_email?: string | null
          missing_reason?: string | null
          pallets?: NonNullable<Json>
          position?: number
          prereceptie_id: string
          product_id?: string | null
          product_name: string
          received_at?: string | null
          received_by_email?: string | null
          received_inventory_id?: string | null
          received_quantity?: number | null
          unit?: string | null
          updated_at?: string
        }
        Update: {
          cantitate_document?: number
          crates?: NonNullable<Json>
          created_at?: string
          id?: string
          manufacturer_id?: string | null
          manufacturer_name?: string | null
          missing_at?: string | null
          missing_by_email?: string | null
          missing_reason?: string | null
          pallets?: NonNullable<Json>
          position?: number
          prereceptie_id?: string
          product_id?: string | null
          product_name?: string
          received_at?: string | null
          received_by_email?: string | null
          received_inventory_id?: string | null
          received_quantity?: number | null
          unit?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "prereceptie_linii_prereceptie_id_fkey"
            columns: ["prereceptie_id"]
            isOneToOne: false
            referencedRelation: "prereceptii"
            referencedColumns: ["id"]
          },
        ]
      }
      prereceptii: {
        Row: {
          created_at: string
          created_by_email: string | null
          document_number: string
          expected_date: string | null
          id: string
          inventory_type: string
          notes: string | null
          status: string
          supplier_id: string | null
          supplier_name: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by_email?: string | null
          document_number: string
          expected_date?: string | null
          id?: string
          inventory_type?: string
          notes?: string | null
          status?: string
          supplier_id?: string | null
          supplier_name?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by_email?: string | null
          document_number?: string
          expected_date?: string | null
          id?: string
          inventory_type?: string
          notes?: string | null
          status?: string
          supplier_id?: string | null
          supplier_name?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      productie_avans_log: {
        Row: {
          created_at: string
          created_by_email: string | null
          details: Json | null
          error: string | null
          id: string
          orders_created: number
          source: string
          target_date: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by_email?: string | null
          details?: Json | null
          error?: string | null
          id?: string
          orders_created?: number
          source: string
          target_date: string
        }
        Update: {
          created_at?: string
          created_by_email?: string | null
          details?: Json | null
          error?: string | null
          id?: string
          orders_created?: number
          source?: string
          target_date?: string
        }
        Relationships: []
      }
      productie_avans_matrix: {
        Row: {
          baxare: string | null
          cantitate: number
          created_at: string
          id: string
          linie_id: string | null
          linie_nume: string | null
          position: number
          produs_id: string | null
          produs_nume: string
          updated_at: string
          weekday: number
        }
        ComputedFields: never
        Insert: {
          baxare?: string | null
          cantitate: number
          created_at?: string
          id?: string
          linie_id?: string | null
          linie_nume?: string | null
          position?: number
          produs_id?: string | null
          produs_nume: string
          updated_at?: string
          weekday: number
        }
        Update: {
          baxare?: string | null
          cantitate?: number
          created_at?: string
          id?: string
          linie_id?: string | null
          linie_nume?: string | null
          position?: number
          produs_id?: string | null
          produs_nume?: string
          updated_at?: string
          weekday?: number
        }
        Relationships: []
      }
      productie_avans_settings: {
        Row: {
          auto_enabled: boolean
          id: boolean
          run_time: string
          updated_at: string
          updated_by_email: string | null
        }
        ComputedFields: never
        Insert: {
          auto_enabled?: boolean
          id?: boolean
          run_time?: string
          updated_at?: string
          updated_by_email?: string | null
        }
        Update: {
          auto_enabled?: boolean
          id?: boolean
          run_time?: string
          updated_at?: string
          updated_by_email?: string | null
        }
        Relationships: []
      }
      productie_baxare_magazine: {
        Row: {
          magazin: string
          magazin_key: string
          manual_units: string | null
          produs_id: string
          senior_code: string | null
          senior_date: string | null
          senior_units: string | null
          synced_at: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          magazin: string
          magazin_key: string
          manual_units?: string | null
          produs_id: string
          senior_code?: string | null
          senior_date?: string | null
          senior_units?: string | null
          synced_at?: string | null
          updated_at?: string
        }
        Update: {
          magazin?: string
          magazin_key?: string
          manual_units?: string | null
          produs_id?: string
          senior_code?: string | null
          senior_date?: string | null
          senior_units?: string | null
          synced_at?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      productie_baxuri_importuri: {
        Row: {
          definition: NonNullable<Json>
          source_key: string
          source_quantity: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          definition: NonNullable<Json>
          source_key: string
          source_quantity: number
          updated_at?: string
        }
        Update: {
          definition?: NonNullable<Json>
          source_key?: string
          source_quantity?: number
          updated_at?: string
        }
        Relationships: []
      }
      productie_baxuri_mixte: {
        Row: {
          aliases: NonNullable<Json>
          components: NonNullable<Json>
          denumire: string
          enabled: boolean
          produs_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          aliases?: NonNullable<Json>
          components?: NonNullable<Json>
          denumire: string
          enabled?: boolean
          produs_id: string
          updated_at?: string
        }
        Update: {
          aliases?: NonNullable<Json>
          components?: NonNullable<Json>
          denumire?: string
          enabled?: boolean
          produs_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      productie_comenzi_absorbite: {
        Row: {
          cantitate_noua: number | null
          cantitate_veche: number | null
          created_at: string
          data_productie: string | null
          magazin: string | null
          new_id: string
          new_numar: string | null
          old_id: string
          old_numar: string | null
          produs_id: string | null
          produs_mutat: number
        }
        ComputedFields: never
        Insert: {
          cantitate_noua?: number | null
          cantitate_veche?: number | null
          created_at?: string
          data_productie?: string | null
          magazin?: string | null
          new_id: string
          new_numar?: string | null
          old_id: string
          old_numar?: string | null
          produs_id?: string | null
          produs_mutat?: number
        }
        Update: {
          cantitate_noua?: number | null
          cantitate_veche?: number | null
          created_at?: string
          data_productie?: string | null
          magazin?: string | null
          new_id?: string
          new_numar?: string | null
          old_id?: string
          old_numar?: string | null
          produs_id?: string | null
          produs_mutat?: number
        }
        Relationships: []
      }
      productie_comenzi_audit: {
        Row: {
          action: string
          changes: Json | null
          comanda_ids: string[]
          created_at: string
          filter: string | null
          id: string
          page_path: string | null
          record_ids: string[]
          source: string | null
          table_name: string
          user_email: string | null
          user_name: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          changes?: Json | null
          comanda_ids?: string[]
          created_at?: string
          filter?: string | null
          id?: string
          page_path?: string | null
          record_ids?: string[]
          source?: string | null
          table_name: string
          user_email?: string | null
          user_name?: string | null
        }
        Update: {
          action?: string
          changes?: Json | null
          comanda_ids?: string[]
          created_at?: string
          filter?: string | null
          id?: string
          page_path?: string | null
          record_ids?: string[]
          source?: string | null
          table_name?: string
          user_email?: string | null
          user_name?: string | null
        }
        Relationships: []
      }
      productie_comenzi_comandat: {
        Row: {
          cantitate_acceptata: number | null
          cantitate_comandata: number
          comanda_id: string
          data_productie: string | null
          numar_comanda: string | null
          produs_id: string | null
          synced_at: string
        }
        ComputedFields: never
        Insert: {
          cantitate_acceptata?: number | null
          cantitate_comandata: number
          comanda_id: string
          data_productie?: string | null
          numar_comanda?: string | null
          produs_id?: string | null
          synced_at?: string
        }
        Update: {
          cantitate_acceptata?: number | null
          cantitate_comandata?: number
          comanda_id?: string
          data_productie?: string | null
          numar_comanda?: string | null
          produs_id?: string | null
          synced_at?: string
        }
        Relationships: []
      }
      productie_direct_picking: {
        Row: {
          created_at: string
          produs_id: string
          produs_nume: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          produs_id: string
          produs_nume: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          produs_id?: string
          produs_nume?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      productie_grupare_ambalare: {
        Row: {
          created_at: string
          grup_nume: string
          produs_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          grup_nume: string
          produs_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          grup_nume?: string
          produs_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      productie_horeca_grupe: {
        Row: {
          groups: NonNullable<Json>
          id: boolean
          version: number
        }
        ComputedFields: never
        Insert: {
          groups: NonNullable<Json>
          id?: boolean
          version?: number
        }
        Update: {
          groups?: NonNullable<Json>
          id?: boolean
          version?: number
        }
        Relationships: []
      }
      productie_linii_grupe: {
        Row: {
          created_at: string
          grup_nume: string
          linie_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          grup_nume?: string
          linie_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          grup_nume?: string
          linie_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      productie_order_cuts: {
        Row: {
          cantitate_taiata: number
          comanda_id: string
          created_at: string
          motiv: string | null
          produs_nume: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          cantitate_taiata?: number
          comanda_id: string
          created_at?: string
          motiv?: string | null
          produs_nume?: string | null
          updated_at?: string
        }
        Update: {
          cantitate_taiata?: number
          comanda_id?: string
          created_at?: string
          motiv?: string | null
          produs_nume?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      productie_restock_settings: {
        Row: {
          auto_enabled: boolean
          id: boolean
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          auto_enabled?: boolean
          id?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          auto_enabled?: boolean
          id?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      productie_retetar_inlocuiri: {
        Row: {
          id: boolean
          max_increase_pct: number
          rules: NonNullable<Json>
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          id?: boolean
          max_increase_pct?: number
          rules?: NonNullable<Json>
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: boolean
          max_increase_pct?: number
          rules?: NonNullable<Json>
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      productie_retetar_printari: {
        Row: {
          bucati: number
          data_productie: string
          id: string
          magazin: string
          printed_at: string
          printed_by: string | null
          produs_id: string
        }
        ComputedFields: never
        Insert: {
          bucati: number
          data_productie: string
          id?: string
          magazin: string
          printed_at?: string
          printed_by?: string | null
          produs_id: string
        }
        Update: {
          bucati?: number
          data_productie?: string
          id?: string
          magazin?: string
          printed_at?: string
          printed_by?: string | null
          produs_id?: string
        }
        Relationships: []
      }
      productie_sesiuni_rebut: {
        Row: {
          cantitate: number
          comanda_id: string | null
          created_at: string
          created_by_email: string | null
          id: string
          linie_id: string | null
          linie_nume: string | null
          motiv: string | null
          sesiune_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          cantitate?: number
          comanda_id?: string | null
          created_at?: string
          created_by_email?: string | null
          id?: string
          linie_id?: string | null
          linie_nume?: string | null
          motiv?: string | null
          sesiune_id: string
          updated_at?: string
        }
        Update: {
          cantitate?: number
          comanda_id?: string | null
          created_at?: string
          created_by_email?: string | null
          id?: string
          linie_id?: string | null
          linie_nume?: string | null
          motiv?: string | null
          sesiune_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      productie_trasabilitate: {
        Row: {
          cod: string
          comanda_id: string
          created_at: string
          id: string
          scanned_at: string
          scanned_by: string | null
          sesiune_id: string | null
          tip: string
        }
        ComputedFields: never
        Insert: {
          cod: string
          comanda_id: string
          created_at?: string
          id?: string
          scanned_at?: string
          scanned_by?: string | null
          sesiune_id?: string | null
          tip: string
        }
        Update: {
          cod?: string
          comanda_id?: string
          created_at?: string
          id?: string
          scanned_at?: string
          scanned_by?: string | null
          sesiune_id?: string | null
          tip?: string
        }
        Relationships: []
      }
      purchase_orders_imported: {
        Row: {
          created_at: string
          created_by: string | null
          data: string
          id: string
          inventory_type: string
          notes: string | null
          numar: string | null
          partener: string
          serie: string | null
          source: string
          supplier_id: string | null
          tip_document: string | null
          total_lines: number
          total_value: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          data: string
          id?: string
          inventory_type: string
          notes?: string | null
          numar?: string | null
          partener: string
          serie?: string | null
          source?: string
          supplier_id?: string | null
          tip_document?: string | null
          total_lines?: number
          total_value?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          data?: string
          id?: string
          inventory_type?: string
          notes?: string | null
          numar?: string | null
          partener?: string
          serie?: string | null
          source?: string
          supplier_id?: string | null
          tip_document?: string | null
          total_lines?: number
          total_value?: number
          updated_at?: string
        }
        Relationships: []
      }
      purchase_orders_imported_items: {
        Row: {
          cantitate: number
          cod_articol: string | null
          created_at: string
          denumire_articol: string
          descriere_articol: string | null
          id: string
          order_id: string
          palet: number
          pret_final: number
          product_id: string | null
          unit: string | null
          valoare_neta: number
        }
        ComputedFields: never
        Insert: {
          cantitate?: number
          cod_articol?: string | null
          created_at?: string
          denumire_articol: string
          descriere_articol?: string | null
          id?: string
          order_id: string
          palet?: number
          pret_final?: number
          product_id?: string | null
          unit?: string | null
          valoare_neta?: number
        }
        Update: {
          cantitate?: number
          cod_articol?: string | null
          created_at?: string
          denumire_articol?: string
          descriere_articol?: string | null
          id?: string
          order_id?: string
          palet?: number
          pret_final?: number
          product_id?: string | null
          unit?: string | null
          valoare_neta?: number
        }
        Relationships: [
          {
            foreignKeyName: "purchase_orders_imported_items_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "purchase_orders_imported"
            referencedColumns: ["id"]
          },
        ]
      }
      push_subscriptions: {
        Row: {
          auth_key: string
          created_at: string
          device_label: string | null
          endpoint: string
          id: string
          last_used_at: string
          p256dh_key: string
          user_agent: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          auth_key: string
          created_at?: string
          device_label?: string | null
          endpoint: string
          id?: string
          last_used_at?: string
          p256dh_key: string
          user_agent?: string | null
          user_id: string
        }
        Update: {
          auth_key?: string
          created_at?: string
          device_label?: string | null
          endpoint?: string
          id?: string
          last_used_at?: string
          p256dh_key?: string
          user_agent?: string | null
          user_id?: string
        }
        Relationships: []
      }
      quality_email_deliveries: {
        Row: {
          cc_emails: NonNullable<Json>
          created_at: string
          detail: string | null
          id: string
          message_id: string | null
          receipt_count: number
          receipt_day: string
          recipient_email: string
          route_id: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          cc_emails?: NonNullable<Json>
          created_at?: string
          detail?: string | null
          id?: string
          message_id?: string | null
          receipt_count?: number
          receipt_day: string
          recipient_email: string
          route_id: string
          status?: string
          updated_at?: string
        }
        Update: {
          cc_emails?: NonNullable<Json>
          created_at?: string
          detail?: string | null
          id?: string
          message_id?: string | null
          receipt_count?: number
          receipt_day?: string
          recipient_email?: string
          route_id?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "quality_email_deliveries_route_id_fkey"
            columns: ["route_id"]
            isOneToOne: false
            referencedRelation: "quality_email_routes"
            referencedColumns: ["id"]
          },
        ]
      }
      quality_email_reviews: {
        Row: {
          finalized: boolean
          inventory_id: string
          inventory_type: string
          reviewed_at: string
          reviewed_by: string | null
          snapshot: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          finalized?: boolean
          inventory_id: string
          inventory_type: string
          reviewed_at?: string
          reviewed_by?: string | null
          snapshot?: NonNullable<Json>
        }
        Update: {
          finalized?: boolean
          inventory_id?: string
          inventory_type?: string
          reviewed_at?: string
          reviewed_by?: string | null
          snapshot?: NonNullable<Json>
        }
        Relationships: []
      }
      quality_email_routes: {
        Row: {
          cc_emails: NonNullable<Json>
          created_at: string
          enabled: boolean
          id: string
          inventory_type: string
          language: string
          manufacturer_id: string | null
          manufacturer_name: string | null
          recipient_email: string
          recipient_mode: string
          supplier_id: string
          supplier_name: string
          version: string
        }
        ComputedFields: never
        Insert: {
          cc_emails?: NonNullable<Json>
          created_at?: string
          enabled?: boolean
          id?: string
          inventory_type: string
          language?: string
          manufacturer_id?: string | null
          manufacturer_name?: string | null
          recipient_email: string
          recipient_mode?: string
          supplier_id: string
          supplier_name: string
          version?: string
        }
        Update: {
          cc_emails?: NonNullable<Json>
          created_at?: string
          enabled?: boolean
          id?: string
          inventory_type?: string
          language?: string
          manufacturer_id?: string | null
          manufacturer_name?: string | null
          recipient_email?: string
          recipient_mode?: string
          supplier_id?: string
          supplier_name?: string
          version?: string
        }
        Relationships: [
          {
            foreignKeyName: "quality_email_routes_inventory_type_fkey"
            columns: ["inventory_type"]
            isOneToOne: false
            referencedRelation: "quality_email_settings"
            referencedColumns: ["inventory_type"]
          },
        ]
      }
      quality_email_settings: {
        Row: {
          activated_on: string
          day_offset: number
          enabled: boolean
          inventory_type: string
          send_time: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          activated_on?: string
          day_offset?: number
          enabled?: boolean
          inventory_type: string
          send_time?: string
          updated_at?: string
        }
        Update: {
          activated_on?: string
          day_offset?: number
          enabled?: boolean
          inventory_type?: string
          send_time?: string
          updated_at?: string
        }
        Relationships: []
      }
      reception_audit_log: {
        Row: {
          changes: NonNullable<Json>
          created_at: string
          id: string
          inventory_type: string
          reception_id: string
          reception_table: string
          user_email: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          changes?: NonNullable<Json>
          created_at?: string
          id?: string
          inventory_type: string
          reception_id: string
          reception_table: string
          user_email?: string | null
          user_id?: string | null
        }
        Update: {
          changes?: NonNullable<Json>
          created_at?: string
          id?: string
          inventory_type?: string
          reception_id?: string
          reception_table?: string
          user_email?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
      reception_quality_analyses: {
        Row: {
          cache_key: string
          completed_at: string | null
          created_at: string
          error_message: string | null
          receipt_id: string
          result: Json | null
          status: string
        }
        ComputedFields: never
        Insert: {
          cache_key: string
          completed_at?: string | null
          created_at?: string
          error_message?: string | null
          receipt_id: string
          result?: Json | null
          status?: string
        }
        Update: {
          cache_key?: string
          completed_at?: string | null
          created_at?: string
          error_message?: string | null
          receipt_id?: string
          result?: Json | null
          status?: string
        }
        Relationships: []
      }
      traction_kpi_values: {
        Row: {
          created_at: string
          id: string
          kpi_id: string
          notes: string | null
          period_label: string
          period_start: string | null
          updated_at: string
          value: number | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          kpi_id: string
          notes?: string | null
          period_label: string
          period_start?: string | null
          updated_at?: string
          value?: number | null
        }
        Update: {
          created_at?: string
          id?: string
          kpi_id?: string
          notes?: string | null
          period_label?: string
          period_start?: string | null
          updated_at?: string
          value?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "traction_kpi_values_kpi_id_fkey"
            columns: ["kpi_id"]
            isOneToOne: false
            referencedRelation: "traction_kpis"
            referencedColumns: ["id"]
          },
        ]
      }
      traction_kpis: {
        Row: {
          completed_at: string | null
          created_at: string
          id: string
          name: string
          order_index: number
          strategic_id: string
          target_operator: string
          target_value: number | null
          threshold_green: number | null
          threshold_yellow: number | null
          unit: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          completed_at?: string | null
          created_at?: string
          id?: string
          name: string
          order_index?: number
          strategic_id: string
          target_operator?: string
          target_value?: number | null
          threshold_green?: number | null
          threshold_yellow?: number | null
          unit?: string | null
          updated_at?: string
        }
        Update: {
          completed_at?: string | null
          created_at?: string
          id?: string
          name?: string
          order_index?: number
          strategic_id?: string
          target_operator?: string
          target_value?: number | null
          threshold_green?: number | null
          threshold_yellow?: number | null
          unit?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "traction_kpis_strategic_id_fkey"
            columns: ["strategic_id"]
            isOneToOne: false
            referencedRelation: "traction_strategic_objectives"
            referencedColumns: ["id"]
          },
        ]
      }
      traction_operational_objectives: {
        Row: {
          action: string | null
          completed_at: string | null
          created_at: string
          deadline: string | null
          id: string
          kpi_id: string | null
          order_index: number
          period_label: string | null
          status: string
          title: string
          tracker_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          action?: string | null
          completed_at?: string | null
          created_at?: string
          deadline?: string | null
          id?: string
          kpi_id?: string | null
          order_index?: number
          period_label?: string | null
          status?: string
          title: string
          tracker_id: string
          updated_at?: string
        }
        Update: {
          action?: string | null
          completed_at?: string | null
          created_at?: string
          deadline?: string | null
          id?: string
          kpi_id?: string | null
          order_index?: number
          period_label?: string | null
          status?: string
          title?: string
          tracker_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "traction_operational_objectives_kpi_id_fkey"
            columns: ["kpi_id"]
            isOneToOne: false
            referencedRelation: "traction_kpis"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "traction_operational_objectives_tracker_id_fkey"
            columns: ["tracker_id"]
            isOneToOne: false
            referencedRelation: "traction_trackers"
            referencedColumns: ["id"]
          },
        ]
      }
      traction_operational_progress: {
        Row: {
          created_at: string
          id: string
          notes: string | null
          operational_id: string
          period_label: string | null
          period_start: string
          progress: number | null
          status: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          notes?: string | null
          operational_id: string
          period_label?: string | null
          period_start: string
          progress?: number | null
          status?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          notes?: string | null
          operational_id?: string
          period_label?: string | null
          period_start?: string
          progress?: number | null
          status?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "traction_operational_progress_operational_id_fkey"
            columns: ["operational_id"]
            isOneToOne: false
            referencedRelation: "traction_operational_objectives"
            referencedColumns: ["id"]
          },
        ]
      }
      traction_strategic_objectives: {
        Row: {
          completed_at: string | null
          created_at: string
          description: string | null
          id: string
          order_index: number
          title: string
          tracker_id: string
          updated_at: string
          year: number | null
        }
        ComputedFields: never
        Insert: {
          completed_at?: string | null
          created_at?: string
          description?: string | null
          id?: string
          order_index?: number
          title: string
          tracker_id: string
          updated_at?: string
          year?: number | null
        }
        Update: {
          completed_at?: string | null
          created_at?: string
          description?: string | null
          id?: string
          order_index?: number
          title?: string
          tracker_id?: string
          updated_at?: string
          year?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "traction_strategic_objectives_tracker_id_fkey"
            columns: ["tracker_id"]
            isOneToOne: false
            referencedRelation: "traction_trackers"
            referencedColumns: ["id"]
          },
        ]
      }
      traction_strategic_progress: {
        Row: {
          created_at: string
          id: string
          notes: string | null
          period_label: string | null
          period_start: string
          progress: number | null
          status: string | null
          strategic_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          notes?: string | null
          period_label?: string | null
          period_start: string
          progress?: number | null
          status?: string | null
          strategic_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          notes?: string | null
          period_label?: string | null
          period_start?: string
          progress?: number | null
          status?: string | null
          strategic_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "traction_strategic_progress_strategic_id_fkey"
            columns: ["strategic_id"]
            isOneToOne: false
            referencedRelation: "traction_strategic_objectives"
            referencedColumns: ["id"]
          },
        ]
      }
      traction_tracker_access: {
        Row: {
          created_at: string
          email: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          email?: string | null
          user_id?: string
        }
        Relationships: []
      }
      traction_trackers: {
        Row: {
          created_at: string
          department: string
          id: string
          name: string
          owner_email: string | null
          owner_id: string
          owner_name: string | null
          period_type: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          department: string
          id?: string
          name: string
          owner_email?: string | null
          owner_id: string
          owner_name?: string | null
          period_type?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          department?: string
          id?: string
          name?: string
          owner_email?: string | null
          owner_id?: string
          owner_name?: string | null
          period_type?: string
          updated_at?: string
        }
        Relationships: []
      }
      vanzari_necesar_documente: {
        Row: {
          client: string
          created_at: string
          created_by_email: string | null
          file_name: string | null
          id: string
          nr_comanda: string | null
          zi: string
        }
        ComputedFields: never
        Insert: {
          client: string
          created_at?: string
          created_by_email?: string | null
          file_name?: string | null
          id?: string
          nr_comanda?: string | null
          zi: string
        }
        Update: {
          client?: string
          created_at?: string
          created_by_email?: string | null
          file_name?: string | null
          id?: string
          nr_comanda?: string | null
          zi?: string
        }
        Relationships: []
      }
      vanzari_necesar_linii: {
        Row: {
          ambalaj_primar: string | null
          ambalaj_tertiar: string | null
          buc_bax: number | null
          bucati: number
          carton_group: string | null
          carton_quantity: number | null
          carton_source: string | null
          carton_units: number | null
          client: string
          created_at: string
          depozit: string | null
          document_id: string
          gramaj: number | null
          id: string
          nr_comanda: string | null
          position: number
          produs: string
          produs_id: string | null
          taiat: number
          updated_at: string
          zi: string
        }
        ComputedFields: never
        Insert: {
          ambalaj_primar?: string | null
          ambalaj_tertiar?: string | null
          buc_bax?: number | null
          bucati?: number
          carton_group?: string | null
          carton_quantity?: number | null
          carton_source?: string | null
          carton_units?: number | null
          client: string
          created_at?: string
          depozit?: string | null
          document_id: string
          gramaj?: number | null
          id?: string
          nr_comanda?: string | null
          position?: number
          produs: string
          produs_id?: string | null
          taiat?: number
          updated_at?: string
          zi: string
        }
        Update: {
          ambalaj_primar?: string | null
          ambalaj_tertiar?: string | null
          buc_bax?: number | null
          bucati?: number
          carton_group?: string | null
          carton_quantity?: number | null
          carton_source?: string | null
          carton_units?: number | null
          client?: string
          created_at?: string
          depozit?: string | null
          document_id?: string
          gramaj?: number | null
          id?: string
          nr_comanda?: string | null
          position?: number
          produs?: string
          produs_id?: string | null
          taiat?: number
          updated_at?: string
          zi?: string
        }
        Relationships: [
          {
            foreignKeyName: "vanzari_necesar_linii_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "vanzari_necesar_documente"
            referencedColumns: ["id"]
          },
        ]
      }
      viziune_birouri_config: {
        Row: {
          id: boolean
          links: NonNullable<Json>
          offices: NonNullable<Json>
          room_order: NonNullable<Json>
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          id?: boolean
          links?: NonNullable<Json>
          offices?: NonNullable<Json>
          room_order?: NonNullable<Json>
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: boolean
          links?: NonNullable<Json>
          offices?: NonNullable<Json>
          room_order?: NonNullable<Json>
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      viziune_hala_layout: {
        Row: {
          id: boolean
          stations: NonNullable<Json>
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          id?: boolean
          stations?: NonNullable<Json>
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: boolean
          stations?: NonNullable<Json>
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      argus_skill_used: { Args: { p_id: string }; Returns: undefined }
      argus_skills_ensure_schedule: {
        Args: { p_enabled: boolean; p_secret: string; p_url: string }
        Returns: boolean
      }
      ceo_ai_ensure_schedule: {
        Args: { p_secret: string; p_url: string }
        Returns: boolean
      }
      delete_push_subscription: {
        Args: { p_endpoint: string }
        Returns: undefined
      }
      emit_notification_event: {
        Args: {
          p_body?: string
          p_event_key: string
          p_link?: string
          p_payload?: Json
          p_title_default: string
        }
        Returns: number
      }
      erp_live_complete: {
        Args: { p_error: string; p_id: string; p_result: Json }
        Returns: undefined
      }
      erp_live_enqueue: {
        Args: { p_kind: string; p_payload: Json }
        Returns: string
      }
      erp_live_get: { Args: { p_id: string }; Returns: Json }
      erp_live_pull: { Args: { p_limit?: number }; Returns: Json }
      erp_live_state: { Args: { p_key: string }; Returns: Json }
      erp_mirror_aggregate: { Args: { p: Json }; Returns: Json }
      erp_mirror_browse: { Args: { p: Json }; Returns: Json }
      erp_mirror_catalog: { Args: Record<PropertyKey, never>; Returns: Json }
      erp_mirror_commercial_summary: {
        Args: { p_end: string; p_start: string }
        Returns: Json
      }
      erp_mirror_ensure_table: {
        Args: {
          p_columns: Json
          p_pk: string[]
          p_source: string
          p_table: string
        }
        Returns: undefined
      }
      erp_mirror_essential_tables: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      erp_mirror_finish_table: {
        Args: { p_rows: number; p_run: string; p_table: string }
        Returns: number
      }
      erp_mirror_log: {
        Args: { p_data: Json; p_run: string }
        Returns: undefined
      }
      erp_mirror_pending_retries: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      erp_mirror_pnl: { Args: { p_year: number }; Returns: Json }
      erp_mirror_query: { Args: { p_sql: string }; Returns: Json }
      erp_mirror_reports: {
        Args: { p_action: string; p_data?: Json }
        Returns: Json
      }
      erp_mirror_request_retry: {
        Args: { p_tables?: string[] }
        Returns: number
      }
      erp_mirror_status: { Args: Record<PropertyKey, never>; Returns: Json }
      erp_mirror_status_live: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      erp_mirror_upsert: {
        Args: { p_rows: Json; p_run: string; p_table: string }
        Returns: number
      }
      is_chat_member: {
        Args: { _conv: string; _user: string }
        Returns: boolean
      }
      lrd_cashflow_enqueue: {
        Args: { p_kind: string; p_payload: Json }
        Returns: string
      }
      lrd_cashflow_get: { Args: { p_id: string }; Returns: Json }
      lrd_cashflow_pull: { Args: Record<PropertyKey, never>; Returns: Json }
      quality_email_claim: { Args: { p_id: string }; Returns: boolean }
      quality_email_schedule: {
        Args: {
          p_enabled: boolean
          p_secret: string
          p_time: string
          p_type: string
          p_url: string
        }
        Returns: undefined
      }
      register_push_subscription: {
        Args: {
          p_auth: string
          p_device_label?: string
          p_endpoint: string
          p_p256dh: string
          p_user_agent?: string
        }
        Returns: string
      }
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
