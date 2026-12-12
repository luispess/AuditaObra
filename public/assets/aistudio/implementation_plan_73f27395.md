# Copiloto de Obra & Imóvel — Plano de Implementação Android

Aplicativo Android nativo (Kotlin + Jetpack Compose) que transforma o **Copiloto de Obra & Imóvel** em uma experiência mobile completa, unindo o layout dos protótipos HTML com auditoria forense determinística, extração e redação via Gemini (`Firebase AI Logic`) e persistência na nuvem via `Firebase Firestore` com Login Google.

---

## Decisões Confirmadas com o Usuário

> [!IMPORTANT]
> Todas as diretrizes abaixo foram confirmadas na etapa de alinhamento e orientam toda a arquitetura deste projeto:

- **Plataforma Nativa Android**: Implementação 100% nativa em Kotlin e Jetpack Compose, mantendo fidelidade visual absoluta (cores, gradientes, tipografia Poppins, cards, badges e fluxos) aos protótipos HTML enviados.
- **Tela Auditar Integrada**: Criação da 5ª tela (`Auditar`) seguindo exatamente a identidade visual, tokens de cor e densidade dos 4 HTMLs fornecidos, unificando a barra inferior (`bottom-nav`) nas 5 telas.
- **Persistência em Nuvem (Firestore + Login Google)**: Uso de `Firebase Firestore` (banco nomeado do projeto) autenticado via Google Sign-In (`CredentialManager`), garantindo isolamento por usuário, trilha de auditoria imutável (somente inclusão) e carga inicial automática com os dados de demonstração no primeiro acesso.
- **IA Segura sem Chaves Expostas (Firebase AI Logic)**: Todas as chamadas ao Gemini (leitura estruturada de recibos/PIX, tradução de termos técnicos e geração de mensagens por tom) são executadas via `Firebase.ai` protegido por `Firebase App Check`, sem necessidade de chaves de API no cliente.

---

## 1. Visão Geral e Conceito Central

- **O que faz**: Funciona como um copiloto financeiro e antifraude para gestão de obras e imóveis. Permite cadastrar projetos/centros de custo, digitalizar e auditar comprovantes fiscais e PIX (imagens, PDFs e XMLs de NF-e), detectar inconsistências automaticamente, gerar prestações de contas e cobranças com IA no tom adequado e acompanhar a evolução de produtividade por gamificação.
- **Público-alvo**: Engenheiros, arquitetos, gestores de obras e administradores de imóveis que precisam prestar contas rapidamente para clientes (como *Sr. Cláudio* e *Dra. Ana*) e validar notas de prestadores e depósitos.
- **Proposta de Valor**: Elimina a conferência manual de cupons e comprovantes PIX agendados, protege contra sobrepreço e duplicidade por regras determinísticas e reduz o tempo de fechamento contábil mensal.

---

## 2. Experiência do Usuário e Design Visual

### Fluxos Principais do Usuário

1. **Autenticação e Carga Inicial**: Ao abrir o app, o usuário realiza login com sua conta Google (`CredentialManager`). No primeiro acesso, o repositório popula automaticamente os dados iniciais de demonstração (*Obra Apto 102 • Sr. Cláudio*, *Casa Jardins • Dra. Ana*, *Reforma Studio • Carlos*, Recibo `#8249`, 3 alertas de auditoria, histórico de mensagens e perfil Nível 4), deixando o app imediatamente utilizável e pronto para receber novos projetos e comprovantes reais.
2. **Início (Dashboard)**: Exibe cabeçalho roxo em gradiente com perfil, sino de notificações dinâmico, KPIs mensais calculados em tempo real (`Processado` e `Economia / Recuperado`), lista de projetos com barras de progresso e botão para criar novo projeto, card de *Fechamento Contábil* com exportação real (ZIP/CSV/JSON compartilhável), resumo de gamificação, insights e integrações clicáveis.
3. **Recibos (Detalhes e Fluxo Fiscal)**: Seletor de recibos do projeto + acesso rápido ao `#8249`. Exibe visualizador ampliável de Cupom/PIX, dados extraídos pela IA, itens discriminados com destaque de sobrepreço, **Raio-X Antifraude**, atalhos contextuais para o Assistente, ações de fluxo (*Editar*, *Mudar Projeto*, *Enviar p/ Contador*, *Reportar*, *Aprovar & Lançar*), linha do tempo imutável de auditoria, comentários em tempo real, documentos vinculados (XML/PDF) e impacto no orçamento.
4. **Auditar (Motor Forense & Scanner)**: Permite subir foto da galeria (Android Photo Picker sem permissões invasivas), capturar documento ou importar XML/PDF. Sanitiza o arquivo, extrai JSON via Gemini e executa o motor determinístico. Lista alertas filtráveis (*Todos*, *Pendentes*, *PIX Agendado*, *Sobrepreço*, *CNPJ/Duplicidade*) com resolução em um toque e painel de regras configuráveis da organização.
5. **Assistente (Escrita IA)**: Permite trocar o projeto ativo, escolher entre 4 templates inteligentes, alternar o tom (*Formal*, *Amigável*, *Firme*), enviar instruções customizadas no chat com suporte a voz, selecionar granularmente quais recibos entram no documento (com opção de omitir itens com alerta), ativar tradução de termos técnicos e assinatura PIX, e enviar via WhatsApp, E-mail, PDF ou copiar texto, salvando histórico e rascunhos.
6. **Conquistas (Gamificação & Indicações)**: Exibe o card roxo de Nível/XP e Streak, desafios semanais dinâmicos com progresso atualizado conforme o usuário audita e envia prestações de contas, grade de medalhas, recompensas resgatáveis, ranking do nicho, métricas de impacto acumulado e sistema *Indique e Ganhe* com código copiável e registro de indicações (+200 XP).

### Identidade Visual e Tema

- **Direção Estética**: Fidelidade total à estética limpa, vibrante e tátil dos protótipos HTML (*soft shadows*, cantos arredondados de `16dp` a `20dp`, bordas sutis `#F1F2F6` sobre fundo `#F8F9FA`).
- **Paleta de Cores**:
  - Primário Roxo (`#6C5CE7`) com gradiente (`#6C5CE7` → `#A29BFE` / `#9B59B6`) para cabeçalho e card de Nível.
  - Acento Rosa (`#FF4081`) e gradiente suave (`#FF9A9E` → `#FECFEF`) para fechamento contábil, badges de pendência e card de indicação.
  - Semânticas de Auditoria: Verde Esmeralda (`#00B894` / `#E6F8F4`), Laranja Âmbar (`#FDCB6E` / `#FFF5E6`), Vermelho Alerta (`#FF7675` / `#FFECEC`) e Azul Info (`#0984E3` / `#E3F2FD`).
- **Tipografia**: Família **Poppins** empacotada localmente em recursos de fonte (`Regular`, `Medium`, `SemiBold`, `Bold`) para reprodução idêntica aos protótipos sem dependência de rede para fontes.
- **Navegação Unificada**: Barra inferior fixa com 5 abas (`Início`, `Recibos`, `Auditar` com badge dinâmico de pendências, `Assistente`, `Conquistas`), respeitando áreas seguras do sistema (`edge-to-edge` e barra de navegação do Android).

---

## 3. Decisões Chave de Produto e Arquitetura

1. **Separação Estrita entre IA Generativa e Auditoria Forense Determinística**
   - *Abordagem Escolhida*: O Gemini atua na leitura visual/textual (OCR estruturado em JSON via `responseSchema`), tradução de termos técnicos e redação de mensagens; já as regras antifraude (hash SHA-256 de duplicidade, conferência aritmética dos itens, detecção de termos/datas futuras de *PIX Agendado*, validação de dígitos e CNAE de CNPJ e cálculo percentual de desvio de preço) rodam em motor Kotlin determinístico puro.
   - *Por quê*: Evita alucinações em validações financeiras críticas e garante auditoria reproduzível e auditável.
   - *Alternativas Descartadas*: Delegar validação numérica e de duplicidade exclusivamente para prompts de LLM.

2. **Sanitização Local de Uploads e Proteção XXE para XML**
   - *Abordagem Escolhida*: Toda seleção de mídia utiliza o Android Photo Picker (`PickVisualMedia`, zero permissões de armazenamento) e `OpenDocument` para PDF/XML, validando tipo MIME, limite de tamanho (< 20 MB) e configurando o parser XML com `disallow-doctype-decl` e desativação de entidades externas antes de processar notas fiscais.
   - *Por quê*: Garante conformidade com políticas do Google Play e elimina vulnerabilidades de XXE na ingestão de NF-e.

3. **Trilha de Auditoria Imutável (Append-Only) no Firestore**
   - *Abordagem Escolhida*: As regras de segurança (`firestore.rules`) permitem apenas criação (`create`) e leitura (`read`) nos registros de `audit_trail_logs`, bloqueando `update` e `delete` no servidor, além de isolar todos os dados sob o `uid` autenticado.
   - *Por quê*: Preserva a integridade histórica exigida em prestações de contas e conferências contábeis.

4. **Failover Inteligente no Gemini (`Firebase AI Logic`)**
   - *Abordagem Escolhida*: Modelo primário `gemini-4-hydrogen` (`ThinkingLevel.LOW`, timeout de 25s) com failover automático para `gemini-3.5-flash-lite` (`ThinkingLevel.MINIMAL`, timeout de 35s) apenas em falhas transitórias (timeout, 429, 503), utilizando streaming (`generateContentStream`) para respostas instantâneas na interface.
   - *Por quê*: Garante baixa latência na extração de comprovantes e resiliência contra picos de demanda.

---

## 4. Arquitetura Técnica e Estratégia de Dados

### Diagrama de Arquitetura e Fluxo

```
┌─────────────────────────────────────────────────────────────────────────┐
│                    CAMADA DE APRESENTAÇÃO (Compose M3)                  │
│  ┌───────────┐ ┌──────────┐ ┌───────────┐ ┌─────────────┐ ┌───────────┐ │
│  │  Início   │ │ Recibos  │ │  Auditar  │ │ Assistente  │ │Conquistas │ │
│  └─────┬─────┘ └────┬─────┘ └─────┬─────┘ └──────┬──────┘ └─────┬─────┘ │
│        └────────────┴─────────────┴──────────────┴──────────────┘       │
│                    Barra Inferior Unificada + Auth Gate (Google)        │
└───────────────────────────────────┬─────────────────────────────────────┘
                                    │ StateFlow / Ações
┌───────────────────────────────────▼─────────────────────────────────────┐
│                 CAMADA DE ESTADO & SERVIÇOS (ViewModels)                │
│  ┌──────────────────────┐  ┌───────────────────┐  ┌──────────────────┐  │
│  │  CopilotoViewModel   │  │ AiExtractionSvc   │  │ ForensicAuditSvc │  │
│  │ (UI State, Filtros,  │─▶│ (Firebase.ai +    │─▶│ (SHA-256, Soma,  │  │
│  │  Export, Gamificação)│  │  Schema JSON/Tom) │  │  PIX Agend.,XXE) │  │
│  └──────────┬───────────┘  └───────────────────┘  └──────────────────┘  │
└─────────────┼───────────────────────────────────────────────────────────┘
              │ Repositório Tipado + Listeners em Tempo Real
┌─────────────▼───────────────────────────────────────────────────────────┐
│                 CAMADA DE DADOS & NUVEM (Firebase)                      │
│  ┌────────────────────┐  ┌───────────────────────────────────────────┐  │
│  │ Firebase Auth +    │  │ Cloud Firestore (DB Nomeado /users/{uid}) │  │
│  │ CredentialManager  │  │ • projects          • audit_alerts        │  │
│  │ (Google Sign-In)   │  │ • receipts / items  • audit_trail_logs    │  │
│  └────────────────────┘  │ • assistant_messages• org_rules_and_badges│  │
│                          └───────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────────────────────┘
```

### Modelo de Dados (Firestore sob `/users/{userId}/...`)

- **`profile` (e `org_rules_and_badges`)**: Nome, nível, XP, streak, economia acumulada, código de indicação, medalhas conquistadas, desafios semanais, regras ativas de auditoria e tolerância de sobrepreço.
- **`projects`**: ID UUID, nome da obra/imóvel, cliente, orçamento total, valor auditado, status (`ATIVO`, `OK`, `AGUARDANDO`), contagem de equipe e timestamp.
- **`receipts` (com `items` e `comments`)**: ID UUID usado em todas as operações + `shortCode` (ex.: `#8249`) exclusivo para exibição, `projectId`, emitente, CNPJ, status do CNPJ, data/hora, forma de pagamento, indicador de agendamento, hash SHA-256, status (`PENDENTE`, `APROVADO`, `REPORTADO`), valor total, documentos vinculados e comentários da equipe.
- **`audit_alerts`**: ID UUID, `receiptId`, tipo (`PIX_AGENDADO`, `SOBREPRECO`, `DUPLICIDADE`, `CNPJ_IRREGULAR`, `SOMA_DIVERGENTE`), severidade, descrição técnica, desvio percentual, status (`ABERTO`, `RESOLVIDO`, `DESCARTADO`) e timestamp.
- **`audit_trail_logs`**: Coleção *append-only* vinculada ao recibo/projeto registrando ator, ação, horário e metadados de validação.
- **`assistant_messages`**: Histórico de documentos gerados, rascunhos, canal (`WhatsApp`, `Email`, `Rascunho`), tom aplicado, projeto e status de envio/agendamento.
- **`referrals`**: Registro de indicações enviadas e bônus de XP concedido.

### Mapeamento Interativo de Estado

- **Upload/Scan de Comprovante (`Auditar` / `Recibos`)**: Picker retorna URI → validação local de tamanho/MIME e parser XML seguro (se `.xml`) → `AiExtractionService` extrai emitente, CNPJ, data, pagamento e itens em JSON → `ForensicAuditService` calcula SHA-256 e aplica regras configuradas → grava recibo, itens, eventuais `audit_alerts`, entrada em `audit_trail_logs` e atualiza progresso dos desafios/XP no Firestore.
- **Resolução de Alerta / Aprovação de Recibo**: Atualiza status do alerta e do recibo em transação/lote, recalcula `economizado` e orçamento do projeto, adiciona novo evento imutável em `audit_trail_logs` e dispara incremento de XP quando aplicável.
- **Geração e Envio no Assistente**: Combina recibos filtrados pelo seletor granular + regra de tradução técnica + tom escolhido → streaming via `Firebase.ai` → usuário dispara via WhatsApp (`Intent`), copia texto ou exporta PDF/relatório → salva registro em `assistant_messages`.
