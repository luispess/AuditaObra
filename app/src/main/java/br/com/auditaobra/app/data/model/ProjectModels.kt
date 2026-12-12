package br.com.auditaobra.app.data.model

data class ProjectItem(
    val id: String,
    val userId: String,
    val name: String,
    val clientName: String,
    val category: String,
    val budgetTotal: Double,
    val auditedTotal: Double,
    val auditPct: Int,
    val pendingCount: Int,
    val status: String,
    val teamCount: Int,
    val updatedLabel: String
)
