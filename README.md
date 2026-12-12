# Copiloto de Obra & Imóvel (AuditaObra) — Android

Aplicativo Android nativo desenvolvido em **Kotlin + Jetpack Compose** (Material Design 3) para gestão financeira de obras, auditoria forense de recibos fiscais e comprovantes PIX, copiloto técnico/jurídico e gamificação.

## Recursos Principais

- **Onboarding & Segmentos**: Seleção de nicho de atuação (Obras e Imóveis, Eventos, Condomínios, Frotas, Agronegócio, Clínicas, Curadoria e ONGs) com acesso de demonstração ou cadastro personalizado.
- **Dashboard Financeiro**: Indicadores de total auditado, economia gerada, recibos periciados, alertas em aberto, ações rápidas e gerenciamento de projetos/obras.
- **Análise e Perícia de Recibos / PIX**: Detecção de PIX agendado não liquidado, verificação de CNPJ/CNAE, comparativo com tabela SINAPI, trilha de auditoria, ações de aprovação/contestação/glosa, comentários técnicos e cópia de laudo para WhatsApp.
- **Central de Riscos & Auditoria**: Filtros por categoria de risco, resolução/descarte de alertas e configuração de regras do motor de perícia.
- **Copiloto IA Forense**: Assistente para geração rápida de notificações a fornecedores, prestações de contas para clientes e laudos periciais de glosa.
- **Conquistas & Perfil**: Sistema de níveis, XP, desafios, medalhas, ranking, recompensas e edição de credenciais profissionais (CAU/CREA/CRECI e assinatura técnica).

## Stack Técnica

- Kotlin + Jetpack Compose (Material 3)
- Architecture: MVVM (`AuditaObraViewModel` + `StateFlow` + `AuditaObraRepository`)
- Gradle Kotlin DSL (`compileSdk = 36`, `minSdk = 24`, Java 21)
