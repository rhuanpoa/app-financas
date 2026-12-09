// Gerado pelo Supabase (generate_typescript_types). Não editar à mão: regenere após cada migração.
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
      categorias: {
        Row: {
          cor: string
          created_at: string
          id: string
          nome: string
          orcamento_mensal_centavos: number | null
          tipo: Database["public"]["Enums"]["tipo_categoria"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          cor?: string
          created_at?: string
          id?: string
          nome: string
          orcamento_mensal_centavos?: number | null
          tipo: Database["public"]["Enums"]["tipo_categoria"]
          user_id?: string
        }
        Update: {
          cor?: string
          created_at?: string
          id?: string
          nome?: string
          orcamento_mensal_centavos?: number | null
          tipo?: Database["public"]["Enums"]["tipo_categoria"]
          user_id?: string
        }
        Relationships: []
      }
      contas: {
        Row: {
          arquivada: boolean
          cartao_wallet: string | null
          cor: string
          created_at: string
          icone: string | null
          id: string
          nome: string
          saldo_inicial_centavos: number
          tipo: Database["public"]["Enums"]["tipo_conta"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          arquivada?: boolean
          cartao_wallet?: string | null
          cor?: string
          created_at?: string
          icone?: string | null
          id?: string
          nome: string
          saldo_inicial_centavos?: number
          tipo: Database["public"]["Enums"]["tipo_conta"]
          user_id?: string
        }
        Update: {
          arquivada?: boolean
          cartao_wallet?: string | null
          cor?: string
          created_at?: string
          icone?: string | null
          id?: string
          nome?: string
          saldo_inicial_centavos?: number
          tipo?: Database["public"]["Enums"]["tipo_conta"]
          user_id?: string
        }
        Relationships: []
      }
      cotacoes: {
        Row: {
          atualizado_em: string
          historico: Json
          nome: string | null
          preco: number
          ticker: string
          tipo: string
          variacao_dia: number
        }
        ComputedFields: never
        Insert: {
          atualizado_em?: string
          historico?: Json
          nome?: string | null
          preco: number
          ticker: string
          tipo: string
          variacao_dia?: number
        }
        Update: {
          atualizado_em?: string
          historico?: Json
          nome?: string | null
          preco?: number
          ticker?: string
          tipo?: string
          variacao_dia?: number
        }
        Relationships: []
      }
      operacoes_investimento: {
        Row: {
          conta_id: string | null
          created_at: string
          data: string
          id: string
          lado: Database["public"]["Enums"]["lado_operacao"]
          nome: string | null
          preco_unitario_centavos: number
          quantidade: number
          taxas_centavos: number
          ticker: string
          tipo_ativo: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          conta_id?: string | null
          created_at?: string
          data: string
          id?: string
          lado: Database["public"]["Enums"]["lado_operacao"]
          nome?: string | null
          preco_unitario_centavos: number
          quantidade: number
          taxas_centavos?: number
          ticker: string
          tipo_ativo: string
          user_id?: string
        }
        Update: {
          conta_id?: string | null
          created_at?: string
          data?: string
          id?: string
          lado?: Database["public"]["Enums"]["lado_operacao"]
          nome?: string | null
          preco_unitario_centavos?: number
          quantidade?: number
          taxas_centavos?: number
          ticker?: string
          tipo_ativo?: string
          user_id?: string
        }
        Relationships: []
      }
      investimentos: {
        Row: {
          conta_origem_id: string | null
          created_at: string
          data_aplicacao: string
          id: string
          instituicao: string | null
          nome: string
          tipo: Database["public"]["Enums"]["tipo_investimento"]
          user_id: string
          valor_aplicado_centavos: number
          valor_atual_centavos: number
        }
        ComputedFields: never
        Insert: {
          conta_origem_id?: string | null
          created_at?: string
          data_aplicacao?: string
          id?: string
          instituicao?: string | null
          nome: string
          tipo: Database["public"]["Enums"]["tipo_investimento"]
          user_id?: string
          valor_aplicado_centavos: number
          valor_atual_centavos: number
        }
        Update: {
          conta_origem_id?: string | null
          created_at?: string
          data_aplicacao?: string
          id?: string
          instituicao?: string | null
          nome?: string
          tipo?: Database["public"]["Enums"]["tipo_investimento"]
          user_id?: string
          valor_aplicado_centavos?: number
          valor_atual_centavos?: number
        }
        Relationships: [
          {
            foreignKeyName: "investimentos_conta_origem_id_user_id_fkey"
            columns: ["conta_origem_id", "user_id"]
            isOneToOne: false
            referencedRelation: "contas"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "investimentos_conta_origem_id_user_id_fkey"
            columns: ["conta_origem_id", "user_id"]
            isOneToOne: false
            referencedRelation: "saldos_contas"
            referencedColumns: ["conta_id", "user_id"]
          },
        ]
      }
      lancamentos: {
        Row: {
          categoria_id: string | null
          conta_destino_id: string | null
          conta_id: string
          created_at: string
          data_pagamento: string | null
          data_vencimento: string
          descricao: string
          id: string
          investimento_id: string | null
          operacao_id: string | null
          origem: string
          parcela_numero: number | null
          parcelamento_id: string | null
          recorrencia_id: string | null
          status: Database["public"]["Enums"]["status_lancamento"]
          tipo: Database["public"]["Enums"]["tipo_lancamento"]
          user_id: string
          valor_centavos: number
        }
        ComputedFields: never
        Insert: {
          categoria_id?: string | null
          conta_destino_id?: string | null
          conta_id: string
          created_at?: string
          data_pagamento?: string | null
          data_vencimento: string
          descricao: string
          id?: string
          investimento_id?: string | null
          operacao_id?: string | null
          origem?: string
          parcela_numero?: number | null
          parcelamento_id?: string | null
          recorrencia_id?: string | null
          status?: Database["public"]["Enums"]["status_lancamento"]
          tipo: Database["public"]["Enums"]["tipo_lancamento"]
          user_id?: string
          valor_centavos: number
        }
        Update: {
          categoria_id?: string | null
          conta_destino_id?: string | null
          conta_id?: string
          created_at?: string
          data_pagamento?: string | null
          data_vencimento?: string
          descricao?: string
          id?: string
          investimento_id?: string | null
          operacao_id?: string | null
          origem?: string
          parcela_numero?: number | null
          parcelamento_id?: string | null
          recorrencia_id?: string | null
          status?: Database["public"]["Enums"]["status_lancamento"]
          tipo?: Database["public"]["Enums"]["tipo_lancamento"]
          user_id?: string
          valor_centavos?: number
        }
        Relationships: [
          {
            foreignKeyName: "lancamentos_categoria_id_user_id_fkey"
            columns: ["categoria_id", "user_id"]
            isOneToOne: false
            referencedRelation: "categorias"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "lancamentos_conta_destino_id_user_id_fkey"
            columns: ["conta_destino_id", "user_id"]
            isOneToOne: false
            referencedRelation: "contas"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "lancamentos_conta_destino_id_user_id_fkey"
            columns: ["conta_destino_id", "user_id"]
            isOneToOne: false
            referencedRelation: "saldos_contas"
            referencedColumns: ["conta_id", "user_id"]
          },
          {
            foreignKeyName: "lancamentos_conta_id_user_id_fkey"
            columns: ["conta_id", "user_id"]
            isOneToOne: false
            referencedRelation: "contas"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "lancamentos_conta_id_user_id_fkey"
            columns: ["conta_id", "user_id"]
            isOneToOne: false
            referencedRelation: "saldos_contas"
            referencedColumns: ["conta_id", "user_id"]
          },
          {
            foreignKeyName: "lancamentos_investimento_id_user_id_fkey"
            columns: ["investimento_id", "user_id"]
            isOneToOne: false
            referencedRelation: "investimentos"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "lancamentos_parcelamento_id_user_id_fkey"
            columns: ["parcelamento_id", "user_id"]
            isOneToOne: false
            referencedRelation: "parcelamentos"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "lancamentos_recorrencia_id_user_id_fkey"
            columns: ["recorrencia_id", "user_id"]
            isOneToOne: false
            referencedRelation: "recorrencias"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
      parcelamentos: {
        Row: {
          categoria_id: string | null
          conta_id: string
          created_at: string
          data_primeira_parcela: string
          descricao: string
          id: string
          num_parcelas: number
          user_id: string
          valor_total_centavos: number
        }
        ComputedFields: never
        Insert: {
          categoria_id?: string | null
          conta_id: string
          created_at?: string
          data_primeira_parcela: string
          descricao: string
          id?: string
          num_parcelas: number
          user_id?: string
          valor_total_centavos: number
        }
        Update: {
          categoria_id?: string | null
          conta_id?: string
          created_at?: string
          data_primeira_parcela?: string
          descricao?: string
          id?: string
          num_parcelas?: number
          user_id?: string
          valor_total_centavos?: number
        }
        Relationships: [
          {
            foreignKeyName: "parcelamentos_categoria_id_user_id_fkey"
            columns: ["categoria_id", "user_id"]
            isOneToOne: false
            referencedRelation: "categorias"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "parcelamentos_conta_id_user_id_fkey"
            columns: ["conta_id", "user_id"]
            isOneToOne: false
            referencedRelation: "contas"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "parcelamentos_conta_id_user_id_fkey"
            columns: ["conta_id", "user_id"]
            isOneToOne: false
            referencedRelation: "saldos_contas"
            referencedColumns: ["conta_id", "user_id"]
          },
        ]
      }
      recorrencias: {
        Row: {
          categoria_id: string | null
          conta_id: string
          created_at: string
          data_fim: string | null
          data_inicio: string
          descricao: string
          dia_do_mes: number
          id: string
          modo: Database["public"]["Enums"]["modo_recorrencia"]
          tipo: Database["public"]["Enums"]["tipo_categoria"]
          user_id: string
          valor_centavos: number
        }
        ComputedFields: never
        Insert: {
          categoria_id?: string | null
          conta_id: string
          created_at?: string
          data_fim?: string | null
          data_inicio: string
          descricao: string
          dia_do_mes: number
          id?: string
          modo: Database["public"]["Enums"]["modo_recorrencia"]
          tipo: Database["public"]["Enums"]["tipo_categoria"]
          user_id?: string
          valor_centavos: number
        }
        Update: {
          categoria_id?: string | null
          conta_id?: string
          created_at?: string
          data_fim?: string | null
          data_inicio?: string
          descricao?: string
          dia_do_mes?: number
          id?: string
          modo?: Database["public"]["Enums"]["modo_recorrencia"]
          tipo?: Database["public"]["Enums"]["tipo_categoria"]
          user_id?: string
          valor_centavos?: number
        }
        Relationships: [
          {
            foreignKeyName: "recorrencias_categoria_id_user_id_fkey"
            columns: ["categoria_id", "user_id"]
            isOneToOne: false
            referencedRelation: "categorias"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "recorrencias_conta_id_user_id_fkey"
            columns: ["conta_id", "user_id"]
            isOneToOne: false
            referencedRelation: "contas"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "recorrencias_conta_id_user_id_fkey"
            columns: ["conta_id", "user_id"]
            isOneToOne: false
            referencedRelation: "saldos_contas"
            referencedColumns: ["conta_id", "user_id"]
          },
        ]
      }
      tokens_atalho: {
        Row: {
          conta_padrao_id: string | null
          created_at: string
          id: string
          token_hash: string
          ultimo_uso_em: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          conta_padrao_id?: string | null
          created_at?: string
          id?: string
          token_hash: string
          ultimo_uso_em?: string | null
          user_id?: string
        }
        Update: {
          conta_padrao_id?: string | null
          created_at?: string
          id?: string
          token_hash?: string
          ultimo_uso_em?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tokens_atalho_conta_padrao_id_user_id_fkey"
            columns: ["conta_padrao_id", "user_id"]
            isOneToOne: false
            referencedRelation: "contas"
            referencedColumns: ["id", "user_id"]
          },
          {
            foreignKeyName: "tokens_atalho_conta_padrao_id_user_id_fkey"
            columns: ["conta_padrao_id", "user_id"]
            isOneToOne: false
            referencedRelation: "saldos_contas"
            referencedColumns: ["conta_id", "user_id"]
          },
        ]
      }
      eventos: {
        Row: {
          aviso_dia_antes_em: string | null
          aviso_no_dia_em: string | null
          avisar_dia_antes: boolean
          avisar_no_dia: boolean
          created_at: string
          data: string
          hora: string | null
          id: string
          observacao: string | null
          titulo: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          aviso_dia_antes_em?: string | null
          aviso_no_dia_em?: string | null
          avisar_dia_antes?: boolean
          avisar_no_dia?: boolean
          created_at?: string
          data: string
          hora?: string | null
          id?: string
          observacao?: string | null
          titulo: string
          user_id?: string
        }
        Update: {
          aviso_dia_antes_em?: string | null
          aviso_no_dia_em?: string | null
          avisar_dia_antes?: boolean
          avisar_no_dia?: boolean
          created_at?: string
          data?: string
          hora?: string | null
          id?: string
          observacao?: string | null
          titulo?: string
          user_id?: string
        }
        Relationships: []
      }
      push_inscricoes: {
        Row: {
          aparelho: string | null
          auth: string
          created_at: string
          endpoint: string
          p256dh: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          aparelho?: string | null
          auth: string
          created_at?: string
          endpoint: string
          p256dh: string
          user_id?: string
        }
        Update: {
          aparelho?: string | null
          auth?: string
          created_at?: string
          endpoint?: string
          p256dh?: string
          user_id?: string
        }
        Relationships: []
      }
      telegram_vinculos: {
        Row: {
          chat_id: string | null
          codigo_expira_em: string | null
          codigo_hash: string | null
          conta_padrao_id: string | null
          created_at: string
          nome_chat: string | null
          ultimo_uso_em: string | null
          user_id: string
          vinculado_em: string | null
        }
        ComputedFields: never
        Insert: {
          chat_id?: string | null
          codigo_expira_em?: string | null
          codigo_hash?: string | null
          conta_padrao_id?: string | null
          created_at?: string
          nome_chat?: string | null
          ultimo_uso_em?: string | null
          user_id?: string
          vinculado_em?: string | null
        }
        Update: {
          chat_id?: string | null
          codigo_expira_em?: string | null
          codigo_hash?: string | null
          conta_padrao_id?: string | null
          created_at?: string
          nome_chat?: string | null
          ultimo_uso_em?: string | null
          user_id?: string
          vinculado_em?: string | null
        }
        Relationships: []
      }
    }
    Views: {
      gastos_categoria_mes: {
        Row: {
          categoria_id: string | null
          mes: string | null
          pago_centavos: number | null
          previsto_centavos: number | null
          quantidade: number | null
          user_id: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "lancamentos_categoria_id_user_id_fkey"
            columns: ["categoria_id", "user_id"]
            isOneToOne: false
            referencedRelation: "categorias"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
      resumo_mes: {
        Row: {
          entrada_paga_centavos: number | null
          entrada_prevista_centavos: number | null
          gasto_pago_centavos: number | null
          gasto_previsto_centavos: number | null
          mes: string | null
          saldo_previsto_centavos: number | null
          user_id: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      saldos_contas: {
        Row: {
          arquivada: boolean | null
          conta_id: string | null
          cor: string | null
          icone: string | null
          nome: string | null
          saldo_centavos: number | null
          saldo_inicial_centavos: number | null
          tipo: Database["public"]["Enums"]["tipo_conta"] | null
          user_id: string | null
        }
        ComputedFields: never
        Relationships: []
      }
    }
    Functions: {
      centavos_para_brl: { Args: { v: number }; Returns: string }
      criar_lancamento: {
        Args: {
          p_tipo: Database["public"]["Enums"]["tipo_lancamento"]
          p_descricao: string
          p_valor_centavos: number
          p_data: string
          p_conta_id: string
          p_categoria_id?: string | null
          p_conta_destino_id?: string | null
          p_num_parcelas?: number
          p_repetir?: string
          p_meses?: number | null
          p_pago?: boolean | null
        }
        Returns: Json
      }
      criar_investimento: {
        Args: {
          p_nome: string
          p_tipo: Database["public"]["Enums"]["tipo_investimento"]
          p_valor_centavos: number
          p_data: string
          p_conta_origem_id?: string | null
          p_instituicao?: string | null
        }
        Returns: string
      }
      editar_recorrencia: {
        Args: {
          p_recorrencia_id: string
          p_a_partir: string
          p_descricao: string
          p_valor_centavos: number
          p_conta_id: string
          p_categoria_id?: string | null
        }
        Returns: number
      }
      encerrar_recorrencia: {
        Args: { p_recorrencia_id: string; p_ultima: string }
        Returns: number
      }
      estender_recorrencias: { Args: never; Returns: number }
      registrar_operacao: {
        Args: {
          p_ticker: string
          p_tipo_ativo: string
          p_nome: string | null
          p_lado: Database["public"]["Enums"]["lado_operacao"]
          p_quantidade: number
          p_preco_unitario_centavos: number
          p_taxas_centavos: number
          p_data: string
          p_conta_id?: string | null
        }
        Returns: string
      }
      gerar_token_atalho: { Args: { conta_padrao?: string }; Returns: string }
      gerar_codigo_telegram: { Args: { conta_padrao?: string }; Returns: string }
      definir_conta_telegram: { Args: { conta: string | null }; Returns: undefined }
      salvar_inscricao_push: {
        Args: { p_aparelho?: string; p_auth: string; p_endpoint: string; p_p256dh: string }
        Returns: undefined
      }
      registrar_compra_atalho: {
        Args: {
          cartao?: string
          estabelecimento?: string
          token: string
          valor: string
        }
        Returns: Json
      }
      texto_para_centavos: { Args: { valor: string }; Returns: number }
    }
    Enums: {
      lado_operacao: "compra" | "venda"
      modo_recorrencia: "fixo" | "periodo"
      status_lancamento: "previsto" | "pago"
      tipo_categoria: "receita" | "despesa"
      tipo_conta: "corrente" | "digital" | "carteira" | "cartao_credito"
      tipo_investimento:
        | "renda_fixa"
        | "tesouro"
        | "acoes"
        | "fiis"
        | "reserva"
        | "outro"
      tipo_lancamento: "receita" | "despesa" | "transferencia"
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
      lado_operacao: ["compra", "venda"],
      modo_recorrencia: ["fixo", "periodo"],
      status_lancamento: ["previsto", "pago"],
      tipo_categoria: ["receita", "despesa"],
      tipo_conta: ["corrente", "digital", "carteira", "cartao_credito"],
      tipo_investimento: [
        "renda_fixa",
        "tesouro",
        "acoes",
        "fiis",
        "reserva",
        "outro",
      ],
      tipo_lancamento: ["receita", "despesa", "transferencia"],
    },
  },
} as const
