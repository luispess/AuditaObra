package br.com.auditaobra.app.data.repository

import br.com.auditaobra.app.data.model.*
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import java.text.SimpleDateFormat
import java.util.*

class AuditaObraRepository {

    private val dateFormat = SimpleDateFormat("dd/MM/yyyy HH:mm", Locale.getDefault())

    private val _currentUser = MutableStateFlow<AuthUser?>(createDefaultUser())
    val currentUser: StateFlow<AuthUser?> = _currentUser.asStateFlow()

    private val _projects = MutableStateFlow<List<ProjectItem>>(createSeedProjects())
    val projects: StateFlow<List<ProjectItem>> = _projects.asStateFlow()

    private val _activeProjectId = MutableStateFlow("proj-01")
    val activeProjectId: StateFlow<String> = _activeProjectId.asStateFlow()

    private val _receipts = MutableStateFlow<List<ReceiptRecord>>(createSeedReceipts())
    val receipts: StateFlow<List<ReceiptRecord>> = _receipts.asStateFlow()

    private val _selectedReceiptId = MutableStateFlow("rec-8249")
    val selectedReceiptId: StateFlow<String> = _selectedReceiptId.asStateFlow()

    private val _alerts = MutableStateFlow<List<AuditAlertRow>>(createSeedAlerts())
    val alerts: StateFlow<List<AuditAlertRow>> = _alerts.asStateFlow()

    private val _auditFilter = MutableStateFlow("TODOS")
    val auditFilter: StateFlow<String> = _auditFilter.asStateFlow()

    private val _auditRules = MutableStateFlow(AuditRules())
    val auditRules: StateFlow<AuditRules> = _auditRules.asStateFlow()

    private val _assistantMessages = MutableStateFlow<List<AssistantMessage>>(createSeedAssistantHistory())
    val assistantMessages: StateFlow<List<AssistantMessage>> = _assistantMessages.asStateFlow()

    private val _challenges = MutableStateFlow<List<ChallengeItem>>(createSeedChallenges())
    val challenges: StateFlow<List<ChallengeItem>> = _challenges.asStateFlow()

    private val _badges = MutableStateFlow<List<BadgeItem>>(createSeedBadges())
    val badges: StateFlow<List<BadgeItem>> = _badges.asStateFlow()

    private val _rewards = MutableStateFlow<List<RewardItem>>(createSeedRewards())
    val rewards: StateFlow<List<RewardItem>> = _rewards.asStateFlow()

    private val _ranking = MutableStateFlow<List<RankingItem>>(createSeedRanking())
    val ranking: StateFlow<List<RankingItem>> = _ranking.asStateFlow()

    fun loginDemo() {
        _currentUser.value = createDefaultUser()
    }

    fun loginWithCredentials(name: String, email: String, phone: String, nicheId: String) {
        val niche = getNicheById(nicheId)
        _currentUser.value = AuthUser(
            id = UUID.randomUUID().toString(),
            name = name.ifBlank { "Gestor Profissional" },
            email = email.ifBlank { "usuario@auditaobra.com.br" },
            role = niche.defaultRole,
            phone = phone.ifBlank { "(11) 98765-4321" },
            nicheId = nicheId,
            orgName = "AuditaObra Gestão",
            pixKey = "12.345.678/0001-90",
            professionalDoc = if (niche.requiresOfficialDoc) niche.officialDocPlaceholder else ""
        )
    }

    fun logout() {
        _currentUser.value = null
    }

    fun selectProject(projectId: String) {
        _activeProjectId.value = projectId
    }

    fun selectReceipt(receiptId: String) {
        _selectedReceiptId.value = receiptId
    }

    fun setAuditFilter(filter: String) {
        _auditFilter.value = filter
    }

    fun updateRules(newRules: AuditRules) {
        _auditRules.value = newRules
    }

    fun addProject(name: String, client: String, category: String, budget: Double) {
        val newProj = ProjectItem(
            id = "proj-${UUID.randomUUID().toString().take(6)}",
            userId = _currentUser.value?.id ?: "user-01",
            name = name,
            clientName = client,
            category = category,
            budgetTotal = budget,
            auditedTotal = 0.0,
            auditPct = 0,
            pendingCount = 0,
            status = "ATIVO",
            teamCount = 1,
            updatedLabel = "criado agora"
        )
        _projects.value = listOf(newProj) + _projects.value
        _activeProjectId.value = newProj.id
        addXp(100)
    }

    fun approveReceipt(receiptId: String) {
        _receipts.value = _receipts.value.map { rec ->
            if (rec.id == receiptId) {
                val newLog = AuditTrailLogRow(
                    id = UUID.randomUUID().toString(),
                    timeLabel = "agora",
                    title = "Recibo Aprovado",
                    detail = "Aprovado para pagamento pelo gestor responsável.",
                    statusType = "success",
                    actor = _currentUser.value?.name ?: "Gestor"
                )
                rec.copy(status = "APROVADO", trailLogs = rec.trailLogs + newLog)
            } else rec
        }
        resolveAlertsForReceipt(receiptId)
        addXp(50)
    }

    fun reportReceipt(receiptId: String, reason: String) {
        _receipts.value = _receipts.value.map { rec ->
            if (rec.id == receiptId) {
                val newLog = AuditTrailLogRow(
                    id = UUID.randomUUID().toString(),
                    timeLabel = "agora",
                    title = "Recibo Contestado / Reportado",
                    detail = reason.ifBlank { "Divergência sinalizada para o fornecedor." },
                    statusType = "warning",
                    actor = _currentUser.value?.name ?: "Auditor"
                )
                rec.copy(status = "REPORTADO", trailLogs = rec.trailLogs + newLog)
            } else rec
        }
        addXp(75)
    }

    fun rejectReceipt(receiptId: String) {
        _receipts.value = _receipts.value.map { rec ->
            if (rec.id == receiptId) {
                val newLog = AuditTrailLogRow(
                    id = UUID.randomUUID().toString(),
                    timeLabel = "agora",
                    title = "Pagamento Glosado / Rejeitado",
                    detail = "Comprovante bloqueado em conformidade com as regras forenses.",
                    statusType = "warning",
                    actor = _currentUser.value?.name ?: "Auditor"
                )
                rec.copy(status = "REJEITADO", trailLogs = rec.trailLogs + newLog)
            } else rec
        }
        addXp(120)
    }

    fun addCommentToReceipt(receiptId: String, text: String) {
        if (text.isBlank()) return
        val user = _currentUser.value
        val newComment = ReceiptCommentRow(
            id = UUID.randomUUID().toString(),
            receiptId = receiptId,
            authorName = user?.name ?: "Engenheiro(a)",
            authorAvatar = user?.avatarUrl ?: "",
            commentText = text,
            createdLabel = "agora"
        )
        _receipts.value = _receipts.value.map { rec ->
            if (rec.id == receiptId) rec.copy(comments = rec.comments + newComment) else rec
        }
    }

    fun resolveAlert(alertId: String) {
        _alerts.value = _alerts.value.map { alert ->
            if (alert.id == alertId) alert.copy(status = "RESOLVIDO") else alert
        }
        addXp(40)
    }

    fun dismissAlert(alertId: String) {
        _alerts.value = _alerts.value.map { alert ->
            if (alert.id == alertId) alert.copy(status = "DESCARTADO") else alert
        }
    }

    private fun resolveAlertsForReceipt(receiptId: String) {
        _alerts.value = _alerts.value.map { alert ->
            if (alert.receiptId == receiptId && alert.status == "ABERTO") {
                alert.copy(status = "RESOLVIDO")
            } else alert
        }
    }

    fun updateProfile(
        name: String,
        role: String,
        phone: String,
        pixKey: String,
        pixType: String,
        professionalDoc: String,
        reportSignature: String,
        nicheId: String
    ) {
        _currentUser.value = _currentUser.value?.copy(
            name = name,
            role = role,
            phone = phone,
            pixKey = pixKey,
            pixType = pixType,
            professionalDoc = professionalDoc,
            reportSignature = reportSignature,
            nicheId = nicheId
        )
    }

    fun simulateAnalyzeReceipt(
        supplierName: String,
        cnpj: String,
        amount: Double,
        isScheduled: Boolean,
        category: String,
        notes: String
    ): ReceiptRecord {
        val proj = _projects.value.find { it.id == _activeProjectId.value } ?: _projects.value.first()
        val recId = "rec-${UUID.randomUUID().toString().take(6)}"
        val shortCode = "#${(1000..9999).random()}"

        val rules = _auditRules.value
        val hasOverprice = rules.alertOverpriceAbove10 && amount > 1500.0 && !isScheduled
        val overpriceDev = if (hasOverprice) 28.5 else 0.0
        val scheduledTriggered = isScheduled && rules.blockScheduledPix

        val forensic = PixForensicReport(
            verdict = when {
                scheduledTriggered -> "AGENDADO_NAO_LIQUIDADO"
                hasOverprice -> "SUSPEITO"
                else -> "AUTENTICO"
            },
            authenticityScore = when {
                scheduledTriggered -> 35
                hasOverprice -> 68
                else -> 98
            },
            isAuthentic = !scheduledTriggered && !hasOverprice,
            isScheduledPix = isScheduled,
            isEditedOrTampered = false,
            documentPersonType = "CNPJ",
            personTypeDetail = "Pessoa Jurídica regularizada",
            pixDetails = PixDetails(
                title = if (isScheduled) "Comprovante de Agendamento PIX" else "Comprovante PIX Liquidado",
                senderName = _currentUser.value?.orgName ?: "MS Gestão de Obras",
                receiverName = supplierName.ifBlank { "Fornecedor Materiais & Serviços" },
                pixKey = cnpj.ifBlank { "23.456.789/0001-12" },
                pixKeyType = "CNPJ",
                transactionId = "E0000000020261211${(1000..9999).random()}",
                dateTime = dateFormat.format(Date()),
                amount = amount,
                bankName = "Banco do Brasil / PIX BACEN",
                documentNumber = cnpj.ifBlank { "23.456.789/0001-12" }
            ),
            checks = listOf(
                ForensicCheck(
                    label = "Liquidação Bancária",
                    status = if (isScheduled) "ALERTA" else "OK",
                    detail = if (isScheduled) "Agendamento futuro detectado — pagamento não quitado!" else "Transação liquidada em tempo real."
                ),
                ForensicCheck(
                    label = "CNAE Fiscal e Receita",
                    status = "OK",
                    detail = "Atividade econômica compatível com o escopo."
                ),
                ForensicCheck(
                    label = "Tabela SINAPI / Referência",
                    status = if (hasOverprice) "ALERTA" else "OK",
                    detail = if (hasOverprice) "Preço superior à média da região (+${overpriceDev}%)." else "Preço dentro da margem de tolerância de 10%."
                )
            ),
            executiveSummary = if (isScheduled) {
                "ATENÇÃO: O documento apresentado é apenas um agendamento bancário. Não libere materiais nem autorize repasse até confirmação de liquidação."
            } else if (hasOverprice) {
                "Valores unitários identificados acima da tabela de referência. Recomendada negociação ou aplicação de glosa técnica."
            } else {
                "Comprovante autêntico, chave e recebedor validados pela malha forense."
            }
        )

        val newRecord = ReceiptRecord(
            id = recId,
            shortCode = shortCode,
            projectId = proj.id,
            projectName = proj.name,
            clientName = proj.clientName,
            issuerName = supplierName.ifBlank { "Fornecedor Materiais" },
            issuerCnpj = cnpj.ifBlank { "23.456.789/0001-12" },
            cnpjStatus = "Ativo ✓",
            cnaeValid = true,
            receiptDatetime = dateFormat.format(Date()),
            paymentMethod = "PIX",
            isScheduled = isScheduled,
            scheduledDate = if (isScheduled) "25/12/2026" else null,
            category = category.ifBlank { "Material" },
            totalAmount = amount,
            status = if (scheduledTriggered || hasOverprice) "PENDENTE" else "APROVADO",
            docSummary = notes.ifBlank { "Análise automática via Copiloto Forense AuditaObra." },
            items = listOf(
                ReceiptItemRow(
                    id = UUID.randomUUID().toString(),
                    receiptId = recId,
                    description = notes.ifBlank { "Insumos e materiais vinculados ao pedido" },
                    simpleDescription = "Materiais para etapa atual da obra",
                    quantity = 1.0,
                    unitPrice = amount,
                    totalPrice = amount,
                    hasOverprice = hasOverprice,
                    overpricePct = overpriceDev,
                    benchmarkPrice = amount / 1.25
                )
            ),
            trailLogs = listOf(
                AuditTrailLogRow(
                    id = UUID.randomUUID().toString(),
                    timeLabel = "agora",
                    title = "Análise Forense Concluída",
                    detail = "Score de autenticidade calculado em ${forensic.authenticityScore}/100.",
                    statusType = if (scheduledTriggered || hasOverprice) "warning" else "success",
                    actor = "Copiloto IA Forense"
                )
            ),
            forensicReport = forensic
        )

        if (scheduledTriggered) {
            val alert = AuditAlertRow(
                id = UUID.randomUUID().toString(),
                receiptId = recId,
                projectId = proj.id,
                alertType = "PIX_AGENDADO",
                severity = "danger",
                title = "PIX Agendado Não Liquidado",
                subtitle = "${newRecord.issuerName} • R$ ${String.format(Locale.GERMANY, "%,.2f", amount)}",
                forensicMessage = "Agendamento futuro recebido. Risco de cancelamento pelo pagador antes da data de liquidação.",
                amountAtRisk = amount,
                deviationPct = 0.0,
                status = "ABERTO"
            )
            _alerts.value = listOf(alert) + _alerts.value
        }

        if (hasOverprice) {
            val alert = AuditAlertRow(
                id = UUID.randomUUID().toString(),
                receiptId = recId,
                projectId = proj.id,
                alertType = "SOBREPRECO",
                severity = "warning",
                title = "Sobrepreço Detectado (+${overpriceDev}%)",
                subtitle = "${newRecord.issuerName} • Acima da Tabela SINAPI",
                forensicMessage = "Desvio de R$ ${String.format(Locale.GERMANY, "%,.2f", amount * 0.25)} acima da mediana técnica.",
                amountAtRisk = amount * 0.25,
                deviationPct = overpriceDev,
                status = "ABERTO"
            )
            _alerts.value = listOf(alert) + _alerts.value
        }

        _receipts.value = listOf(newRecord) + _receipts.value
        _selectedReceiptId.value = recId
        addXp(120)

        return newRecord
    }

    fun sendAssistantMessage(userPrompt: String, channel: String = "WhatsApp"): AssistantMessage {
        val activeProj = _projects.value.find { it.id == _activeProjectId.value } ?: _projects.value.first()
        val user = _currentUser.value

        val userMsg = AssistantMessage(
            id = UUID.randomUUID().toString(),
            title = "Pergunta / Solicitação",
            bodyText = userPrompt,
            channel = channel,
            timestamp = "agora",
            isUser = true
        )

        val replyText = when {
            userPrompt.contains("Cobrança", ignoreCase = true) || userPrompt.contains("Fornecedor", ignoreCase = true) -> {
                "Prezado fornecedor, identificamos no comprovante enviado que a transação consta como *PIX AGENDADO* (não liquidado). Para liberação do pedido na obra *${activeProj.name}*, solicitamos o envio do comprovante definitivo de efetivação. Atenciosamente, ${user?.name ?: "Gestão de Obras"}."
            }
            userPrompt.contains("Cliente", ignoreCase = true) || userPrompt.contains("Prestação", ignoreCase = true) -> {
                "Olá, ${activeProj.clientName}! Segue a prestação de contas parcial da obra *${activeProj.name}*. Total auditado até o momento: R$ ${String.format(Locale.GERMANY, "%,.2f", activeProj.auditedTotal)} (${activeProj.auditPct}% da meta). Todos os comprovantes fiscais foram periciados e validados pelo nosso copiloto forense."
            }
            userPrompt.contains("Glosa", ignoreCase = true) || userPrompt.contains("Laudo", ignoreCase = true) -> {
                "LAUDO PERICIAL DE AUDITORIA FORENSE\nObra: ${activeProj.name}\nResponsável Técnico: ${user?.name} (${user?.professionalDoc?.ifBlank { "CAU/CREA" } ?: "CAU/CREA"})\nParecer: Identificada divergência de sobrepreço em relação aos referenciais da tabela SINAPI. Aplica-se glosa técnica preventiva no valor apurado para renegociação."
            }
            else -> {
                "Com base na análise de ${activeProj.name}: constam R$ ${String.format(Locale.GERMANY, "%,.2f", activeProj.auditedTotal)} auditados. O motor forense está ativo bloqueando comprovantes agendados e inconsistências de CNPJ/CNAE em tempo real."
            }
        }

        val assistantMsg = AssistantMessage(
            id = UUID.randomUUID().toString(),
            title = "Copiloto IA Forense",
            bodyText = replyText,
            channel = channel,
            timestamp = "agora",
            isUser = false
        )

        _assistantMessages.value = _assistantMessages.value + userMsg + assistantMsg
        addXp(35)
        return assistantMsg
    }

    private fun addXp(amount: Int) {
        val user = _currentUser.value ?: return
        val newTotal = user.xpTotal + amount
        val newLevel = (newTotal / 500) + 1
        val levelXp = newTotal % 500
        _currentUser.value = user.copy(
            xpTotal = newTotal,
            level = newLevel,
            levelXp = levelXp,
            nextLevelXp = 500
        )
    }

    private fun createDefaultUser(): AuthUser {
        return AuthUser(
            id = "user-01",
            name = "Marcelo Silveira",
            email = "marcelo.gestor@auditaobra.com.br",
            role = "Gestor(a) de Obras & Imóveis",
            phone = "(11) 98765-4321",
            pixKey = "12.345.678/0001-90",
            pixType = "CNPJ",
            professionalDoc = "CAU A123456-7",
            reportSignature = "Marcelo Silveira • CAU A123456-7 • Auditor Forense",
            orgName = "Silveira Engenharia & Gestão",
            nicheId = "obras_imoveis",
            xpTotal = 1850,
            level = 4,
            levelXp = 350,
            nextLevelXp = 500,
            streakDays = 12,
            savedMonth = 4280.0,
            savedTotal = 24650.0,
            hoursSaved = 34,
            notesOrganized = 58
        )
    }

    private fun createSeedProjects(): List<ProjectItem> {
        return listOf(
            ProjectItem(
                id = "proj-01",
                userId = "user-01",
                name = "Obra Apto 102 - Jardins",
                clientName = "Sr. Cláudio e Família",
                category = "Hidráulica & Elétrica",
                budgetTotal = 150000.0,
                auditedTotal = 124500.0,
                auditPct = 83,
                pendingCount = 1,
                status = "ATIVO",
                teamCount = 4,
                updatedLabel = "hoje, 11:30"
            ),
            ProjectItem(
                id = "proj-02",
                userId = "user-01",
                name = "Casa Alphaville Residencial",
                clientName = "Dra. Ana Paula",
                category = "Reforma Geral",
                budgetTotal = 280000.0,
                auditedTotal = 280000.0,
                auditPct = 100,
                pendingCount = 0,
                status = "OK",
                teamCount = 6,
                updatedLabel = "ontem, 17:15"
            ),
            ProjectItem(
                id = "proj-03",
                userId = "user-01",
                name = "Clínica Médica Paulista",
                clientName = "Dr. Roberto Mendonça",
                category = "Instalações Especiais",
                budgetTotal = 95000.0,
                auditedTotal = 42000.0,
                auditPct = 44,
                pendingCount = 2,
                status = "AGUARDANDO",
                teamCount = 3,
                updatedLabel = "há 2 dias"
            )
        )
    }

    private fun createSeedReceipts(): List<ReceiptRecord> {
        val rec1Forensic = PixForensicReport(
            verdict = "AGENDADO_NAO_LIQUIDADO",
            authenticityScore = 42,
            isAuthentic = false,
            isScheduledPix = true,
            isEditedOrTampered = false,
            documentPersonType = "CNPJ",
            personTypeDetail = "Pessoa Jurídica (CNPJ cadastrado)",
            pixDetails = PixDetails(
                title = "Comprovante de Agendamento PIX",
                senderName = "Silveira Engenharia & Gestão",
                receiverName = "Depósito Central de Materiais Ltda",
                pixKey = "12.345.678/0001-90",
                pixKeyType = "CNPJ",
                transactionId = "E00000000202612058249",
                dateTime = "05/12/2026 às 14:32",
                amount = 8249.00,
                bankName = "Banco do Brasil / PIX BACEN",
                documentNumber = "12.345.678/0001-90"
            ),
            checks = listOf(
                ForensicCheck("Status da Liquidação PIX", "ALERTA", "Comprovante de agendamento futuro — transação não liquidada."),
                ForensicCheck("Situação Cadastral CNPJ", "OK", "Ativo na Receita Federal."),
                ForensicCheck("Compatibilidade CNAE", "OK", "CNAE 47.44-0/99 (Comércio de materiais de construção).")
            ),
            executiveSummary = "Comprovante de agendamento detectado. Não aprovado para quitação até liquidação bancária definitiva."
        )

        val rec2Forensic = PixForensicReport(
            verdict = "AUTENTICO",
            authenticityScore = 98,
            isAuthentic = true,
            isScheduledPix = false,
            isEditedOrTampered = false,
            documentPersonType = "CNPJ",
            personTypeDetail = "Pessoa Jurídica (Fornecedor Regular)",
            pixDetails = PixDetails(
                title = "Comprovante PIX Liquidado",
                senderName = "Silveira Engenharia & Gestão",
                receiverName = "Cerâmica & Porcelanatos São Paulo",
                pixKey = "45.678.901/0001-34",
                pixKeyType = "CNPJ",
                transactionId = "E00000000202612048248",
                dateTime = "04/12/2026 às 09:15",
                amount = 4500.00,
                bankName = "Itaú Unibanco / PIX",
                documentNumber = "45.678.901/0001-34"
            ),
            checks = listOf(
                ForensicCheck("Status da Liquidação PIX", "OK", "Transação bancária liquidada com sucesso."),
                ForensicCheck("Situação Cadastral CNPJ", "OK", "Regular e ativo."),
                ForensicCheck("Comparativo Tabela SINAPI", "OK", "Preço alinhado à média regional.")
            ),
            executiveSummary = "Documento e transação validados com sucesso pela perícia forense digital."
        )

        return listOf(
            ReceiptRecord(
                id = "rec-8249",
                shortCode = "#8249",
                projectId = "proj-01",
                projectName = "Obra Apto 102 - Jardins",
                clientName = "Sr. Cláudio e Família",
                issuerName = "Depósito Central de Materiais Ltda",
                issuerCnpj = "12.345.678/0001-90",
                cnpjStatus = "Ativo ✓",
                cnaeValid = true,
                receiptDatetime = "05/12/2026 14:32",
                paymentMethod = "PIX",
                isScheduled = true,
                scheduledDate = "15/12/2026",
                category = "Material",
                totalAmount = 8249.00,
                status = "PENDENTE",
                docSummary = "Compra de cabos flexíveis 4mm, disjuntores e conexões tigre.",
                items = listOf(
                    ReceiptItemRow(
                        id = "item-1",
                        receiptId = "rec-8249",
                        description = "04 un - Rolo Cabo Flexível 4mm 100m",
                        simpleDescription = "4 rolos de cabo elétrico 4mm",
                        quantity = 4.0,
                        unitPrice = 450.0,
                        totalPrice = 1800.0,
                        hasOverprice = false,
                        overpricePct = 0.0,
                        benchmarkPrice = 445.0
                    ),
                    ReceiptItemRow(
                        id = "item-2",
                        receiptId = "rec-8249",
                        description = "Quadro de Distribuição 24 DIN + Disjuntores Siemens",
                        simpleDescription = "Quadro de luz completo com proteção",
                        quantity = 1.0,
                        unitPrice = 2850.0,
                        totalPrice = 2850.0,
                        hasOverprice = true,
                        overpricePct = 18.2,
                        benchmarkPrice = 2410.0
                    ),
                    ReceiptItemRow(
                        id = "item-3",
                        receiptId = "rec-8249",
                        description = "Tubos e conexões hidráulicas esgoto/água fria",
                        simpleDescription = "Tubulação Tigre para banheiros",
                        quantity = 1.0,
                        unitPrice = 3599.0,
                        totalPrice = 3599.0,
                        hasOverprice = false,
                        overpricePct = 0.0,
                        benchmarkPrice = 3600.0
                    )
                ),
                comments = listOf(
                    ReceiptCommentRow(
                        id = "com-1",
                        receiptId = "rec-8249",
                        authorName = "Marcelo Silveira",
                        commentText = "Atenção: aguardar liquidação bancária do PIX antes de despachar a equipe.",
                        createdLabel = "ontem, 16:40"
                    )
                ),
                trailLogs = listOf(
                    AuditTrailLogRow(
                        id = "tl-1",
                        timeLabel = "05/12 14:32",
                        title = "Upload de Comprovante PIX",
                        detail = "Documento carregado pelo mestre de obras via WhatsApp.",
                        statusType = "success",
                        actor = "Mestre Carlos"
                    ),
                    AuditTrailLogRow(
                        id = "tl-2",
                        timeLabel = "05/12 14:33",
                        title = "Alerta Forense Disparado",
                        detail = "Comprovante identificado como agendamento futuro (não liquidado).",
                        statusType = "warning",
                        actor = "Copiloto IA Forense"
                    )
                ),
                forensicReport = rec1Forensic
            ),
            ReceiptRecord(
                id = "rec-8248",
                shortCode = "#8248",
                projectId = "proj-01",
                projectName = "Obra Apto 102 - Jardins",
                clientName = "Sr. Cláudio e Família",
                issuerName = "Cerâmica & Porcelanatos São Paulo",
                issuerCnpj = "45.678.901/0001-34",
                cnpjStatus = "Ativo ✓",
                cnaeValid = true,
                receiptDatetime = "04/12/2026 09:15",
                paymentMethod = "PIX",
                isScheduled = false,
                category = "Acabamento",
                totalAmount = 4500.00,
                status = "APROVADO",
                docSummary = "65m² Porcelanato Retificado 84x84 polido.",
                items = listOf(
                    ReceiptItemRow(
                        id = "item-4",
                        receiptId = "rec-8248",
                        description = "Porcelanato Retificado 84x84 Calacata Polido",
                        simpleDescription = "Porcelanato para sala e corredor",
                        quantity = 65.0,
                        unitPrice = 69.23,
                        totalPrice = 4500.0,
                        hasOverprice = false,
                        overpricePct = 0.0,
                        benchmarkPrice = 72.0
                    )
                ),
                comments = emptyList(),
                trailLogs = listOf(
                    AuditTrailLogRow(
                        id = "tl-3",
                        timeLabel = "04/12 09:16",
                        title = "Comprovante Auditado e Aprovado",
                        detail = "Transação bancária autêntica e itens em conformidade.",
                        statusType = "success",
                        actor = "AuditaObra Engine"
                    )
                ),
                forensicReport = rec2Forensic
            )
        )
    }

    private fun createSeedAlerts(): List<AuditAlertRow> {
        return listOf(
            AuditAlertRow(
                id = "alert-01",
                receiptId = "rec-8249",
                projectId = "proj-01",
                alertType = "PIX_AGENDADO",
                severity = "danger",
                title = "PIX Agendado Não Liquidado",
                subtitle = "Depósito Central • R$ 8.249,00",
                forensicMessage = "Transação agendada para 15/12/2026. Risco de cancelamento unilateral pelo emitente antes da compensação.",
                amountAtRisk = 8249.00,
                deviationPct = 0.0,
                status = "ABERTO"
            ),
            AuditAlertRow(
                id = "alert-02",
                receiptId = "rec-8249",
                projectId = "proj-01",
                alertType = "SOBREPRECO",
                severity = "warning",
                title = "Sobrepreço Detectado (+18.2%)",
                subtitle = "Quadro de Distribuição • Desvio R$ 440,00",
                forensicMessage = "Valor de R$ 2.850,00 superior à mediana SINAPI para o mesmo padrão e fabricante.",
                amountAtRisk = 440.00,
                deviationPct = 18.2,
                status = "ABERTO"
            ),
            AuditAlertRow(
                id = "alert-03",
                receiptId = "rec-8248",
                projectId = "proj-03",
                alertType = "CNPJ_IRREGULAR",
                severity = "danger",
                title = "CNAE Incompatível com Obra",
                subtitle = "Comércio de Cosméticos Ltda",
                forensicMessage = "Nota fiscal emitida por empresa sem CNAE de construção ou materiais.",
                amountAtRisk = 1250.00,
                deviationPct = 0.0,
                status = "ABERTO"
            )
        )
    }

    private fun createSeedChallenges(): List<ChallengeItem> {
        return listOf(
            ChallengeItem(
                id = "ch-1",
                emoji = "🛡️",
                title = "Guardião Anti-Fraude",
                desc = "Bloqueie 3 PIX agendados antes da quitação.",
                rewardText = "+250 XP • Medalha de Perito",
                current = 2,
                target = 3,
                completed = false,
                barColor = "#00B894"
            ),
            ChallengeItem(
                id = "ch-2",
                emoji = "⚡",
                title = "Auditoria Relâmpago",
                desc = "Audite 10 comprovantes fiscais no mês.",
                rewardText = "+400 XP • Nível Pro",
                current = 8,
                target = 10,
                completed = false,
                barColor = "#0284C7"
            ),
            ChallengeItem(
                id = "ch-3",
                emoji = "💰",
                title = "Economia Real de Obra",
                desc = "Economize mais de R$ 5.000 em sobrepreços barrados.",
                rewardText = "+500 XP • Selo de Conformidade",
                current = 4280,
                target = 5000,
                completed = false,
                barColor = "#F59E0B"
            )
        )
    }

    private fun createSeedBadges(): List<BadgeItem> {
        return listOf(
            BadgeItem(
                id = "b-1",
                title = "Perito Forense PIX",
                desc = "Identificou comprovantes agendados e adulterações.",
                icon = "fa-shield-halved",
                color = "gold",
                unlocked = true,
                statusLabel = "Desbloqueado"
            ),
            BadgeItem(
                id = "b-2",
                title = "Caçador de Glosas",
                desc = "Identificou desvios de tabela SINAPI acima de 15%.",
                icon = "fa-bullseye",
                color = "gold",
                unlocked = true,
                statusLabel = "Desbloqueado"
            ),
            BadgeItem(
                id = "b-3",
                title = "Obra Blindada",
                desc = "Finalizou obra com 100% dos comprovantes periciados.",
                icon = "fa-landmark",
                color = "blue",
                unlocked = false,
                statusLabel = "Em progresso (83%)"
            ),
            BadgeItem(
                id = "b-4",
                title = "Mestre da Prestação",
                desc = "Gerou mais de 20 relatórios para clientes sem contestação.",
                icon = "fa-medal",
                color = "gray",
                unlocked = false,
                statusLabel = "Bloqueado"
            )
        )
    }

    private fun createSeedRewards(): List<RewardItem> {
        return listOf(
            RewardItem(
                id = "rw-1",
                theme = "r1",
                icon = "fa-file-shield",
                title = "Modelo de Laudo Pericial Forense",
                desc = "Documento padrão com assinatura técnica para embasar retenções.",
                unlocked = true
            ),
            RewardItem(
                id = "rw-2",
                theme = "r2",
                icon = "fa-certificate",
                title = "Selo de Conformidade AuditaObra 2026",
                desc = "Emblema para anexar nas medições e prestação de contas dos clientes.",
                unlocked = true
            ),
            RewardItem(
                id = "rw-3",
                theme = "r3",
                icon = "fa-robot",
                title = "Assistente IA Jurídico-Técnico",
                desc = "Modelos avançados de notificação extrajudicial para fornecedores.",
                unlocked = false,
                progress = 75
            )
        )
    }

    private fun createSeedRanking(): List<RankingItem> {
        return listOf(
            RankingItem(1, "Eduardo Santos (SP)", 3420, 24, false, "gold"),
            RankingItem(2, "Camila Ferreira (MG)", 2980, 18, false, "silver"),
            RankingItem(3, "Marcelo Silveira (Você)", 1850, 12, true, "bronze"),
            RankingItem(4, "Juliana Prado (PR)", 1640, 9, false, "none"),
            RankingItem(5, "Rodrigo Lima (RJ)", 1410, 7, false, "none")
        )
    }

    private fun createSeedAssistantHistory(): List<AssistantMessage> {
        return listOf(
            AssistantMessage(
                id = "msg-1",
                title = "Notificação ao Fornecedor",
                bodyText = "Olá Depósito Central, acusamos o recebimento do comprovante referente à NF 8249. No entanto, o arquivo consta como *PIX AGENDADO* para 15/12. Precisamos da quitação efetiva para liberar a saída dos materiais. Obrigado!",
                channel = "WhatsApp",
                timestamp = "ontem, 16:45"
            ),
            AssistantMessage(
                id = "msg-2",
                title = "Resumo Executivo para Cliente",
                bodyText = "Prezado Sr. Cláudio, informamos que a etapa de instalações hidráulicas e elétricas do Apto 102 foi auditada com sucesso. Total aprovado na semana: R$ 4.500,00. Retenção preventiva aplicada: R$ 8.249,00 aguardando liquidação.",
                channel = "Email",
                timestamp = "ontem, 17:30"
            )
        )
    }
}
