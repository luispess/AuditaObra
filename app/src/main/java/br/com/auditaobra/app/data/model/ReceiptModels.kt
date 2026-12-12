package br.com.auditaobra.app.data.model

data class PixDetails(
    val title: String,
    val senderName: String,
    val receiverName: String,
    val pixKey: String,
    val pixKeyType: String,
    val transactionId: String,
    val dateTime: String,
    val amount: Double,
    val bankName: String,
    val documentNumber: String
)

data class ForensicCheck(
    val label: String,
    val status: String, // "OK", "ALERTA", "FALHA"
    val detail: String
)

data class PixForensicReport(
    val verdict: String, // "AUTENTICO", "SUSPEITO", "AGENDADO_NAO_LIQUIDADO", "FALSO_OU_ADULTERADO"
    val authenticityScore: Int,
    val isAuthentic: Boolean,
    val isScheduledPix: Boolean,
    val isEditedOrTampered: Boolean,
    val documentPersonType: String,
    val personTypeDetail: String,
    val pixDetails: PixDetails,
    val tamperingFindings: List<String> = emptyList(),
    val checks: List<ForensicCheck> = emptyList(),
    val executiveSummary: String,
    val fileSha256: String = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
)

data class ReceiptItemRow(
    val id: String,
    val receiptId: String,
    val description: String,
    val simpleDescription: String,
    val quantity: Double,
    val unitPrice: Double,
    val totalPrice: Double,
    val hasOverprice: Boolean,
    val overpricePct: Double,
    val benchmarkPrice: Double
)

data class ReceiptCommentRow(
    val id: String,
    val receiptId: String,
    val authorName: String,
    val authorAvatar: String = "",
    val commentText: String,
    val attachmentName: String? = null,
    val createdLabel: String
)

data class AuditTrailLogRow(
    val id: String,
    val timeLabel: String,
    val title: String,
    val detail: String,
    val statusType: String,
    val actor: String
)

data class ReceiptRecord(
    val id: String,
    val shortCode: String,
    val projectId: String,
    val projectName: String,
    val clientName: String,
    val issuerName: String,
    val issuerCnpj: String,
    val cnpjStatus: String,
    val cnaeValid: Boolean,
    val receiptDatetime: String,
    val paymentMethod: String,
    val isScheduled: Boolean,
    val scheduledDate: String? = null,
    val category: String,
    val totalAmount: Double,
    val discountAmount: Double = 0.0,
    val status: String, // "PENDENTE", "APROVADO", "REPORTADO", "REJEITADO"
    val docSummary: String,
    val items: List<ReceiptItemRow> = emptyList(),
    val comments: List<ReceiptCommentRow> = emptyList(),
    val trailLogs: List<AuditTrailLogRow> = emptyList(),
    val forensicReport: PixForensicReport? = null
)
