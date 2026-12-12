export type NicheId =
  | 'obras_imoveis'
  | 'eventos_casamentos'
  | 'condominios'
  | 'frotas_logistica'
  | 'agronegocio'
  | 'clinicas_consultorios'
  | 'curadoria_familiar'
  | 'ongs_incentivados';

export interface NicheConfig {
  id: NicheId;
  emoji: string;
  icon: string;
  title: string;
  shortTitle: string;
  description: string;
  defaultRole: string;
  unitLabel: string;
  unitPlural: string;
  requiresOfficialDoc: boolean;
  officialDocLabel: string;
  officialDocPlaceholder: string;
  sampleProjectName: string;
  sampleClientName: string;
  sampleProjectCategory: string;
  sampleBudget: number;
  sampleSupplier: string;
  sampleCategory: string;
  sampleItemDesc: string;
  sampleItemSimple: string;
}

export const NICHES_CATALOG: NicheConfig[] = [
  {
    id: 'obras_imoveis',
    emoji: '🏗️',
    icon: 'fa-helmet-safety',
    title: 'Obras e Imóveis',
    shortTitle: 'Obra',
    description:
      'Arquitetos, engenheiros e gestores auditam notas fiscais, medições e recibos de obra com tabela SINAPI.',
    defaultRole: 'Gestor(a) de Obras & Imóveis',
    unitLabel: 'Obra',
    unitPlural: 'Obras',
    requiresOfficialDoc: true,
    officialDocLabel: 'CAU / CREA / CRECI',
    officialDocPlaceholder: 'Ex: CAU A123456-7 ou CREA-SP 5069',
    sampleProjectName: 'Residencial Modelo 01',
    sampleClientName: 'Cliente Proprietário',
    sampleProjectCategory: 'Hidráulica & Elétrica',
    sampleBudget: 120000,
    sampleSupplier: 'Depósito Central de Materiais Ltda',
    sampleCategory: 'Material',
    sampleItemDesc: '02 un - Cabo Flexível 4mm 100m',
    sampleItemSimple: '2 rolos de cabo elétrico flexível 4mm',
  },
  {
    id: 'eventos_casamentos',
    emoji: '🎉',
    icon: 'fa-champagne-glasses',
    title: 'Eventos e Casamentos',
    shortTitle: 'Evento',
    description:
      'Assessores e produtores gerenciam a verba dos clientes com dezenas de fornecedores, bloqueando PIX agendado antes da festa e entregando relatórios finais.',
    defaultRole: 'Assessor(a) & Produtor(a) de Eventos',
    unitLabel: 'Evento',
    unitPlural: 'Eventos',
    requiresOfficialDoc: false,
    officialDocLabel: 'CADASTUR / Registro Produtor (opcional)',
    officialDocPlaceholder: 'Ex: CADASTUR 12.345678.90-1',
    sampleProjectName: 'Casamento Fazenda Boa Vista',
    sampleClientName: 'Noivos Marina & Lucas',
    sampleProjectCategory: 'Buffet & Decoração',
    sampleBudget: 180000,
    sampleSupplier: 'Atelier Floral & Cenografia Ltda',
    sampleCategory: 'Material',
    sampleItemDesc: 'Arranjos florais e iluminação cênica',
    sampleItemSimple: 'Decoração floral completa do salão',
  },
  {
    id: 'condominios',
    emoji: '🏢',
    icon: 'fa-building',
    title: 'Condomínios (Síndicos Profissionais)',
    shortTitle: 'Condomínio',
    description:
      'Síndicos comprovam cada compra e manutenção emergencial para o conselho fiscal e moradores sem planilhas manuais.',
    defaultRole: 'Síndico(a) Profissional',
    unitLabel: 'Condomínio',
    unitPlural: 'Condomínios',
    requiresOfficialDoc: true,
    officialDocLabel: 'Registro CRA / Certificação Síndico Profissional',
    officialDocPlaceholder: 'Ex: CRA-SP 098765 ou Certificação',
    sampleProjectName: 'Condomínio Edifício Horizonte',
    sampleClientName: 'Conselho Fiscal & Moradores',
    sampleProjectCategory: 'Manutenção Predial',
    sampleBudget: 85000,
    sampleSupplier: 'ElevaTech Manutenção Predial Ltda',
    sampleCategory: 'Elétrica/Hidr.',
    sampleItemDesc: 'Revisão emergencial bomba de recalque',
    sampleItemSimple: 'Manutenção bomba hidráulica da torre A',
  },
  {
    id: 'frotas_logistica',
    emoji: '🚚',
    icon: 'fa-truck-fast',
    title: 'Frotas e Logística',
    shortTitle: 'Frota',
    description:
      'Gestores auditam comprovantes de combustível, pedágio e oficinas enviados por motoristas pelo WhatsApp, barrando notas duplicadas ou superfaturadas.',
    defaultRole: 'Gestor(a) de Frotas & Logística',
    unitLabel: 'Frota',
    unitPlural: 'Frotas / Rotas',
    requiresOfficialDoc: true,
    officialDocLabel: 'RNTRC / Registro ANTT',
    officialDocPlaceholder: 'Ex: RNTRC 12345678',
    sampleProjectName: 'Operação Rodoviária Sul-Sudeste',
    sampleClientName: 'Diretoria de Logística',
    sampleProjectCategory: 'Combustível & Manutenção',
    sampleBudget: 95000,
    sampleSupplier: 'Auto Posto & Oficina KM 210 Ltda',
    sampleCategory: 'Material',
    sampleItemDesc: 'Abastecimento Diesel S10 + troca de filtros',
    sampleItemSimple: 'Diesel S10 e manutenção preventiva caminhão',
  },
  {
    id: 'agronegocio',
    emoji: '🌾',
    icon: 'fa-tractor',
    title: 'Agronegócio e Fazendas',
    shortTitle: 'Fazenda',
    description:
      'Gerentes de campo compram insumos, peças e pagam diárias longe do proprietário, exigindo validação de CNPJ e comparação de preços.',
    defaultRole: 'Gerente de Campo & Agronegócio',
    unitLabel: 'Fazenda',
    unitPlural: 'Fazendas / Safras',
    requiresOfficialDoc: true,
    officialDocLabel: 'CREA / CRMV / Inscrição Estadual (IE)',
    officialDocPlaceholder: 'Ex: IE 123.456.789.012 ou CREA',
    sampleProjectName: 'Fazenda Santa Clara • Safra Soja',
    sampleClientName: 'Proprietário Rural',
    sampleProjectCategory: 'Insumos & Maquinário',
    sampleBudget: 250000,
    sampleSupplier: 'AgroInsumos & Peças Cerrado S.A.',
    sampleCategory: 'Material',
    sampleItemDesc: 'Fertilizante NPK + bicos pulverizadores',
    sampleItemSimple: 'Insumos agrícolas e peças de reposição',
  },
  {
    id: 'clinicas_consultorios',
    emoji: '🏥',
    icon: 'fa-stethoscope',
    title: 'Clínicas e Consultórios',
    shortTitle: 'Clínica',
    description:
      'Administradores controlam compras recorrentes de materiais médicos ou odontológicos e conferem desvios de preço entre fornecedores.',
    defaultRole: 'Administrador(a) / Responsável Técnico',
    unitLabel: 'Unidade',
    unitPlural: 'Unidades / Clínicas',
    requiresOfficialDoc: true,
    officialDocLabel: 'CRM / CRO / COREN / CRP',
    officialDocPlaceholder: 'Ex: CRM-SP 123456 ou CRO 45678',
    sampleProjectName: 'Clínica Integrada Vida Saúde',
    sampleClientName: 'Diretoria Clínica',
    sampleProjectCategory: 'Insumos Clínicos & Odonto',
    sampleBudget: 110000,
    sampleSupplier: 'MedSupply Hospitalar & Odonto Ltda',
    sampleCategory: 'Material',
    sampleItemDesc: 'Kit insumos estéreis e luvas cirúrgicas',
    sampleItemSimple: 'Materiais médicos e odontológicos de consumo',
  },
  {
    id: 'curadoria_familiar',
    emoji: '👵',
    icon: 'fa-hand-holding-heart',
    title: 'Curadoria e Gestão Familiar',
    shortTitle: 'Curadoria',
    description:
      'Cuidadores de idosos, inventariantes ou administradores de bens comprovam despesas médicas e domésticas para a família ou para a Justiça.',
    defaultRole: 'Curador(a) / Inventariante',
    unitLabel: 'Pasta',
    unitPlural: 'Pastas / Gestões',
    requiresOfficialDoc: true,
    officialDocLabel: 'OAB / Nº Processo ou Termo de Curatela',
    officialDocPlaceholder: 'Ex: Processo 0001234-55.2026 ou OAB',
    sampleProjectName: 'Curatela & Cuidados Residenciais',
    sampleClientName: 'Família / Juízo Responsável',
    sampleProjectCategory: 'Cuidados & Saúde',
    sampleBudget: 48000,
    sampleSupplier: 'Farmácia & Home Care Bem Estar Ltda',
    sampleCategory: 'Mão de Obra',
    sampleItemDesc: 'Plantão de cuidador + medicamentos contínuos',
    sampleItemSimple: 'Despesas médicas e assistência domiciliar',
  },
  {
    id: 'ongs_incentivados',
    emoji: '🏛️',
    icon: 'fa-landmark',
    title: 'ONGs e Projetos Incentivados',
    shortTitle: 'Projeto',
    description:
      'Gestores de projetos culturais ou sociais auditam cada nota fiscal para prestar contas rigorosas em editais públicos e privados e contadores.',
    defaultRole: 'Gestor(a) de Projeto Incentivado',
    unitLabel: 'Projeto',
    unitPlural: 'Projetos / Editais',
    requiresOfficialDoc: true,
    officialDocLabel: 'CEBAS / OSCIP / PRONAC / Registro de Edital',
    officialDocPlaceholder: 'Ex: PRONAC 261234 ou OSCIP MJ',
    sampleProjectName: 'Edital Cultura & Educação Comunitária',
    sampleClientName: 'Conselho Gestor & Contabilidade',
    sampleProjectCategory: 'Prestação de Contas Edital',
    sampleBudget: 160000,
    sampleSupplier: 'Gráfica & Produção Cultural Impacto Ltda',
    sampleCategory: 'Mão de Obra',
    sampleItemDesc: 'Impressão de cartilhas e oficina cultural',
    sampleItemSimple: 'Execução pedagógica vinculada ao edital',
  },
];

export function getNicheById(id?: string | null): NicheConfig {
  return NICHES_CATALOG.find((n) => n.id === id) || NICHES_CATALOG[0];
}
