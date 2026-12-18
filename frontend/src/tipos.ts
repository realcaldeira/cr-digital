// Contratos das respostas da API (backend/), só com os campos que a interface usa.

export type Semaforo = 'VERDE' | 'AMARELO' | 'VERMELHO';
export type Nivel = 'N1' | 'N2' | 'N3' | 'N4' | 'N5';

export interface Metricas {
  tempo_ms: number;
  consultas_sql: number;
}

export interface Pagina<T> extends Metricas {
  total: number;
  proximo_cursor: number | null;
  itens: T[];
}

export interface Saude {
  status: string;
  servico: string;
  banco: string;
}

export interface ReuniaoLista {
  id: number;
  planta_id: number | null;
  planta_nome: string | null;
  nivel: string | null;
  data_reuniao: string | null;
  dia_semana: string | null;
  inicio: string | null;
  fim: string | null;
  status: string | null;
  campo_timer_segundos: number | null;
  resumo_texto: string | null;
  total_participantes: number;
  total_presentes: number;
  total_piaps: number;
  total_planos_abertos: number;
}

export interface Kpi {
  medicao_id: number;
  indicador_id: number | null;
  nome: string | null;
  unidade: string | null;
  periodo: string | null;
  real: number | null;
  acumulado: number | null;
  override_valor: number | null;
  valor_efetivo: number | null;
  meta: number | null;
  tipo_periodo: string | null;
  origem: string | null;
  semaforo: Semaforo | null;
}

export interface Snapshot {
  id: number;
  planta_id: number;
  periodo: string;
  delay: number | null;
  speed_loss: number | null;
  waste: number | null;
  oee: number | null;
  tendencia: string | null;
  recalculado: boolean;
}

export interface Dashboard extends Metricas {
  planta: { id: number; nome: string | null; codigo: string | null };
  dias: number;
  snapshots: Snapshot[];
  kpis_por_dia: { periodo: string; kpis: Kpi[] }[];
}

export interface Pessoa {
  id: number;
  nome: string | null;
  cargo: string | null;
}

export interface Escalonamento {
  id: number;
  nivel_origem: string | null;
  nivel_destino: string | null;
  campo_escalonado_id: number | null;
  motivo: string | null;
  criado_em: string | null;
}

export interface Comentario {
  id: number;
  autor: string | null;
  texto: string | null;
  criado_em: string | null;
}

export interface Piap {
  id: number;
  planta_id: number | null;
  reuniao_id: number | null;
  criado_por: Pessoa | null;
  problema: string | null;
  impacto: string | null;
  acao_imediata: string | null;
  top3: boolean;
  go_and_see: boolean;
  suporte_solicitado: boolean;
  status: string | null;
  criado_em: string | null;
  escalonamentos: Escalonamento[];
  comentarios: Comentario[];
}

export interface EscalonamentoTrilha extends Escalonamento {
  piap_id: number | null;
  escalonamento_anterior: { id: number; nivel_origem: string | null; nivel_destino: string | null } | null;
  piap_resumo: { problema: string | null; status: string | null; planta_id: number | null } | null;
}

export interface Resumo extends Metricas {
  reuniao: {
    id: number;
    planta_id: number | null;
    planta: { nome: string | null; codigo: string | null } | null;
    nivel: string | null;
    data_reuniao: string | null;
    dia_semana: string | null;
    inicio: string | null;
    fim: string | null;
    status: string | null;
    campo_timer_segundos: number | null;
    resumo_texto: string | null;
  };
  tempo_total_pilares_segundos: number;
  presenca: { total: number; presentes: number; ausentes: number };
  participantes: { pessoa_id: number; nome: string | null; cargo: string | null; presente: boolean; papel: string | null }[];
  pilares: { pilar_id: number; descricao: string | null; ordem: number | null; timer_segundos: number | null; observacao: string | null }[];
  indicadores: (Omit<Kpi, 'medicao_id'> & { id: number })[];
  planos_acao: {
    id: number;
    dono: Pessoa | null;
    descricao: string | null;
    prazo: string | null;
    status: string | null;
    semaforo: string | null;
    concluido: boolean | null;
    em_aberto: boolean;
    comentarios: Comentario[];
  }[];
  piaps: Omit<Piap, 'criado_por' | 'comentarios' | 'planta_id' | 'reuniao_id'>[];
  comentarios: Comentario[];
}
