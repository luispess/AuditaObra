package br.com.auditaobra.app.data.model

data class AuditAlertRow(
    val id: String,
    val receiptId: String,
    val projectId: String,
    val alertType: String,
    val severity: String,
    val title: String,
    val subtitle: String,
    val forensicMessage: String,
    val amountAtRisk: Double,
    val deviationPct: Double,
    val status: String // "ABERTO", "RESOLVIDO", "DESCARTADO"
)

data class AuditRules(
    val blockScheduledPix: Boolean = true,
    val checkCnpjCnae: Boolean = true,
    val alertOverpriceAbove10: Boolean = true,
    val overpriceThresholdPct: Double = 10.0,
    val detectPersonalItems: Boolean = true,
    val detectDuplicateNotes: Boolean = true
)

data class AuditKpis(
    val riskTotal: Double,
    val activeCount: Int,
    val totalAlertsCount: Int,
    val savedMonth: Double,
    val integrityScore: Int
)
