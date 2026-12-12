package br.com.auditaobra.app.ui.screens

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import br.com.auditaobra.app.data.model.ReceiptRecord
import br.com.auditaobra.app.ui.theme.*
import java.util.Locale

@Composable
fun ReceiptScreen(
    receipts: List<ReceiptRecord>,
    selectedReceiptId: String,
    onSelectReceipt: (String) -> Unit,
    onApproveReceipt: (String) -> Unit,
    onReportReceipt: (String, String) -> Unit,
    onRejectReceipt: (String) -> Unit,
    onAddComment: (String, String) -> Unit,
    onOpenUploadModal: () -> Unit,
    onToast: (String) -> Unit,
    modifier: Modifier = Modifier
) {
    val context = LocalContext.current
    val scrollState = rememberScrollState()
    val receipt = receipts.find { it.id == selectedReceiptId } ?: receipts.firstOrNull()

    var showReportDialog by remember { mutableStateOf(false) }
    var reportReason by remember { mutableStateOf("Divergência de valores e agendamento futuro detectado.") }
    var commentInput by remember { mutableStateOf("") }

    Column(
        modifier = modifier
            .fillMaxSize()
            .background(AppBg)
            .verticalScroll(scrollState)
            .padding(bottom = 24.dp)
    ) {
        Surface(
            color = SlateDark,
            modifier = Modifier.fillMaxWidth()
        ) {
            Column(modifier = Modifier.padding(16.dp)) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text(
                        text = "Recibos & Comprovantes",
                        color = Color.White,
                        fontWeight = FontWeight.Bold,
                        fontSize = 17.sp
                    )

                    OutlinedButton(
                        onClick = onOpenUploadModal,
                        shape = RoundedCornerShape(10.dp),
                        colors = ButtonDefaults.outlinedButtonColors(contentColor = EmeraldBrand),
                        contentPadding = PaddingValues(horizontal = 10.dp, vertical = 6.dp),
                        modifier = Modifier.testTag("receipt_upload_new_button")
                    ) {
                        Icon(
                            imageVector = Icons.Default.AddPhotoAlternate,
                            contentDescription = null,
                            modifier = Modifier.size(16.dp)
                        )
                        Spacer(modifier = Modifier.width(4.dp))
                        Text("Analisar Novo", fontSize = 12.sp, fontWeight = FontWeight.Bold)
                    }
                }

                Spacer(modifier = Modifier.height(12.dp))

                LazyRow(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    items(receipts) { rec ->
                        val isSelected = rec.id == selectedReceiptId
                        FilterChip(
                            selected = isSelected,
                            onClick = { onSelectReceipt(rec.id) },
                            label = {
                                Text(
                                    text = "${rec.shortCode} • R$ ${String.format(Locale.GERMANY, "%,.2f", rec.totalAmount)}",
                                    fontSize = 12.sp,
                                    fontWeight = if (isSelected) FontWeight.Bold else FontWeight.Normal
                                )
                            },
                            colors = FilterChipDefaults.filterChipColors(
                                selectedContainerColor = EmeraldDeep,
                                selectedLabelColor = Color.White,
                                containerColor = Color(0x22FFFFFF),
                                labelColor = Color.White
                            )
                        )
                    }
                }
            }
        }

        if (receipt == null) {
            Box(
                contentAlignment = Alignment.Center,
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(32.dp)
            ) {
                Text(
                    text = "Nenhum recibo periciado ainda. Toque em 'Analisar Novo' para carregar.",
                    color = SlateMuted
                )
            }
            return
        }

        Spacer(modifier = Modifier.height(16.dp))

        receipt.forensicReport?.let { report ->
            Surface(
                shape = RoundedCornerShape(20.dp),
                color = CardBg,
                shadowElevation = 2.dp,
                border = BorderStroke(1.dp, BorderSubtle),
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp)
            ) {
                Column(modifier = Modifier.padding(18.dp)) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween,
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            modifier = Modifier.weight(1f)
                        ) {
                            Box(
                                contentAlignment = Alignment.Center,
                                modifier = Modifier
                                    .size(42.dp)
                                    .clip(CircleShape)
                                    .background(
                                        when (report.verdict) {
                                            "AUTENTICO" -> StatusGreenBg
                                            "AGENDADO_NAO_LIQUIDADO" -> StatusOrangeBg
                                            else -> StatusRedBg
                                        }
                                    )
                            ) {
                                Icon(
                                    imageVector = when (report.verdict) {
                                        "AUTENTICO" -> Icons.Default.Verified
                                        "AGENDADO_NAO_LIQUIDADO" -> Icons.Default.Schedule
                                        else -> Icons.Default.Warning
                                    },
                                    contentDescription = null,
                                    tint = when (report.verdict) {
                                        "AUTENTICO" -> StatusGreen
                                        "AGENDADO_NAO_LIQUIDADO" -> StatusOrange
                                        else -> StatusRed
                                    },
                                    modifier = Modifier.size(24.dp)
                                )
                            }

                            Spacer(modifier = Modifier.width(12.dp))

                            Column {
                                Text(
                                    text = when (report.verdict) {
                                        "AUTENTICO" -> "PIX AUTÊNTICO & LIQUIDADO"
                                        "AGENDADO_NAO_LIQUIDADO" -> "PIX AGENDADO • NÃO LIQUIDADO"
                                        "SUSPEITO" -> "TRANSAÇÃO SUSPEITA"
                                        else -> "ALERTA FORENSE"
                                    },
                                    fontWeight = FontWeight.ExtraBold,
                                    color = when (report.verdict) {
                                        "AUTENTICO" -> StatusGreen
                                        "AGENDADO_NAO_LIQUIDADO" -> StatusOrange
                                        else -> StatusRed
                                    },
                                    fontSize = 14.sp
                                )
                                Text(
                                    text = "Status: ${receipt.status} • Perícia IA",
                                    color = SlateMuted,
                                    fontSize = 12.sp
                                )
                            }
                        }

                        Surface(
                            shape = RoundedCornerShape(12.dp),
                            color = when {
                                report.authenticityScore >= 85 -> StatusGreenBg
                                report.authenticityScore >= 50 -> StatusOrangeBg
                                else -> StatusRedBg
                            }
                        ) {
                            Column(
                                horizontalAlignment = Alignment.CenterHorizontally,
                                modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp)
                            ) {
                                Text(
                                    text = "${report.authenticityScore}/100",
                                    fontWeight = FontWeight.ExtraBold,
                                    color = when {
                                        report.authenticityScore >= 85 -> StatusGreen
                                        report.authenticityScore >= 50 -> StatusOrange
                                        else -> StatusRed
                                    },
                                    fontSize = 14.sp
                                )
                                Text(
                                    text = "Score",
                                    color = SlateMuted,
                                    fontSize = 10.sp
                                )
                            }
                        }
                    }

                    Spacer(modifier = Modifier.height(14.dp))

                    Text(
                        text = report.executiveSummary,
                        style = MaterialTheme.typography.bodyMedium.copy(
                            color = SlateDark,
                            lineHeight = 20.sp
                        )
                    )

                    Spacer(modifier = Modifier.height(14.dp))

                    HorizontalDivider(color = BorderSubtle)

                    Spacer(modifier = Modifier.height(12.dp))

                    Text(
                        text = "VERIFICAÇÕES AUTOMATIZADAS",
                        color = SlateMuted,
                        fontSize = 11.sp,
                        fontWeight = FontWeight.Bold
                    )

                    Spacer(modifier = Modifier.height(8.dp))

                    report.checks.forEach { check ->
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(vertical = 4.dp)
                        ) {
                            Icon(
                                imageVector = when (check.status) {
                                    "OK" -> Icons.Default.CheckCircle
                                    "ALERTA" -> Icons.Default.WarningAmber
                                    else -> Icons.Default.Cancel
                                },
                                contentDescription = null,
                                tint = when (check.status) {
                                    "OK" -> StatusGreen
                                    "ALERTA" -> StatusOrange
                                    else -> StatusRed
                                },
                                modifier = Modifier.size(16.dp)
                            )
                            Spacer(modifier = Modifier.width(8.dp))
                            Column {
                                Text(
                                    text = check.label,
                                    fontWeight = FontWeight.Bold,
                                    fontSize = 12.sp,
                                    color = SlateDark
                                )
                                Text(
                                    text = check.detail,
                                    fontSize = 11.sp,
                                    color = SlateMuted
                                )
                            }
                        }
                    }

                    Spacer(modifier = Modifier.height(14.dp))

                    Surface(
                        shape = RoundedCornerShape(12.dp),
                        color = AppBg,
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Column(modifier = Modifier.padding(12.dp)) {
                            Text(
                                text = "DADOS BANCÁRIOS DO PIX",
                                fontSize = 11.sp,
                                fontWeight = FontWeight.Bold,
                                color = SlateMuted
                            )
                            Spacer(modifier = Modifier.height(6.dp))
                            DetailRow("Favorecido:", report.pixDetails.receiverName)
                            DetailRow("Chave PIX / CNPJ:", report.pixDetails.pixKey)
                            DetailRow("Instituição:", report.pixDetails.bankName)
                            DetailRow("Data e Hora:", report.pixDetails.dateTime)
                            DetailRow(
                                "Valor da Operação:",
                                "R$ ${String.format(Locale.GERMANY, "%,.2f", report.pixDetails.amount)}"
                            )
                            DetailRow("ID Transação:", report.pixDetails.transactionId, isMonospace = true)
                        }
                    }
                }
            }
        }

        Spacer(modifier = Modifier.height(16.dp))

        Surface(
            shape = RoundedCornerShape(20.dp),
            color = CardBg,
            shadowElevation = 2.dp,
            border = BorderStroke(1.dp, BorderSubtle),
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp)
        ) {
            Column(modifier = Modifier.padding(16.dp)) {
                Text(
                    text = "AÇÕES DE AUDITORIA",
                    color = SlateMuted,
                    fontSize = 11.sp,
                    fontWeight = FontWeight.Bold
                )

                Spacer(modifier = Modifier.height(10.dp))

                Row(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Button(
                        onClick = { onApproveReceipt(receipt.id) },
                        shape = RoundedCornerShape(12.dp),
                        colors = ButtonDefaults.buttonColors(containerColor = EmeraldDeep),
                        contentPadding = PaddingValues(horizontal = 8.dp, vertical = 10.dp),
                        modifier = Modifier
                            .weight(1f)
                            .testTag("receipt_approve_button")
                    ) {
                        Icon(imageVector = Icons.Default.Check, contentDescription = null, modifier = Modifier.size(16.dp))
                        Spacer(modifier = Modifier.width(4.dp))
                        Text("Aprovar", fontWeight = FontWeight.Bold, fontSize = 12.sp)
                    }

                    OutlinedButton(
                        onClick = { showReportDialog = true },
                        shape = RoundedCornerShape(12.dp),
                        colors = ButtonDefaults.outlinedButtonColors(contentColor = StatusOrange),
                        contentPadding = PaddingValues(horizontal = 8.dp, vertical = 10.dp),
                        modifier = Modifier
                            .weight(1f)
                            .testTag("receipt_report_button")
                    ) {
                        Icon(imageVector = Icons.Default.ReportProblem, contentDescription = null, modifier = Modifier.size(16.dp))
                        Spacer(modifier = Modifier.width(4.dp))
                        Text("Contestar", fontWeight = FontWeight.Bold, fontSize = 12.sp)
                    }

                    OutlinedButton(
                        onClick = { onRejectReceipt(receipt.id) },
                        shape = RoundedCornerShape(12.dp),
                        colors = ButtonDefaults.outlinedButtonColors(contentColor = StatusRed),
                        contentPadding = PaddingValues(horizontal = 8.dp, vertical = 10.dp),
                        modifier = Modifier
                            .weight(1f)
                            .testTag("receipt_reject_button")
                    ) {
                        Icon(imageVector = Icons.Default.Block, contentDescription = null, modifier = Modifier.size(16.dp))
                        Spacer(modifier = Modifier.width(4.dp))
                        Text("Glosar", fontWeight = FontWeight.Bold, fontSize = 12.sp)
                    }
                }

                Spacer(modifier = Modifier.height(8.dp))

                OutlinedButton(
                    onClick = {
                        val shareText = buildString {
                            appendLine("*LAUDO DE AUDITORIA FORENSE - AUDITAOBRA*")
                            appendLine("Recibo: ${receipt.shortCode}")
                            appendLine("Obra: ${receipt.projectName}")
                            appendLine("Fornecedor: ${receipt.issuerName}")
                            appendLine("Valor: R$ ${String.format(Locale.GERMANY, "%,.2f", receipt.totalAmount)}")
                            appendLine("Status: ${receipt.status}")
                            receipt.forensicReport?.let {
                                appendLine("Veredito: ${it.verdict}")
                                appendLine("Parecer: ${it.executiveSummary}")
                            }
                        }
                        val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                        val clip = ClipData.newPlainText("Laudo AuditaObra", shareText)
                        clipboard.setPrimaryClip(clip)
                        onToast("Laudo pericial copiado para a área de transferência!")
                    },
                    shape = RoundedCornerShape(12.dp),
                    colors = ButtonDefaults.outlinedButtonColors(contentColor = SlateDark),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Icon(
                        imageVector = Icons.Default.Share,
                        contentDescription = null,
                        modifier = Modifier.size(16.dp)
                    )
                    Spacer(modifier = Modifier.width(6.dp))
                    Text(
                        text = "Copiar Laudo para WhatsApp do Fornecedor",
                        fontWeight = FontWeight.Medium,
                        fontSize = 12.sp
                    )
                }
            }
        }

        Spacer(modifier = Modifier.height(16.dp))

        Surface(
            shape = RoundedCornerShape(20.dp),
            color = CardBg,
            shadowElevation = 2.dp,
            border = BorderStroke(1.dp, BorderSubtle),
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp)
        ) {
            Column(modifier = Modifier.padding(16.dp)) {
                Text(
                    text = "DISCRIMINAÇÃO DE ITENS & MATERIAIS",
                    color = SlateMuted,
                    fontSize = 11.sp,
                    fontWeight = FontWeight.Bold
                )

                Spacer(modifier = Modifier.height(12.dp))

                receipt.items.forEachIndexed { index, item ->
                    Column(modifier = Modifier.fillMaxWidth()) {
                        Row(
                            horizontalArrangement = Arrangement.SpaceBetween,
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = item.description,
                                    fontWeight = FontWeight.Bold,
                                    fontSize = 13.sp,
                                    color = SlateDark
                                )
                                Text(
                                    text = item.simpleDescription,
                                    fontSize = 12.sp,
                                    color = SlateMuted
                                )
                            }
                            Column(horizontalAlignment = Alignment.End) {
                                Text(
                                    text = "R$ ${String.format(Locale.GERMANY, "%,.2f", item.totalPrice)}",
                                    fontWeight = FontWeight.Bold,
                                    fontSize = 13.sp,
                                    color = SlateDark
                                )
                                Text(
                                    text = "${item.quantity.toInt()}x R$ ${String.format(Locale.GERMANY, "%,.2f", item.unitPrice)}",
                                    fontSize = 11.sp,
                                    color = SlateMuted
                                )
                            }
                        }

                        if (item.hasOverprice) {
                            Spacer(modifier = Modifier.height(4.dp))
                            Surface(
                                shape = RoundedCornerShape(6.dp),
                                color = StatusOrangeBg
                            ) {
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    modifier = Modifier.padding(horizontal = 6.dp, vertical = 2.dp)
                                ) {
                                    Icon(
                                        imageVector = Icons.Default.TrendingUp,
                                        contentDescription = null,
                                        tint = StatusOrange,
                                        modifier = Modifier.size(12.dp)
                                    )
                                    Spacer(modifier = Modifier.width(4.dp))
                                    Text(
                                        text = "Sobrepreço (+${item.overpricePct}% acima da tabela SINAPI R$ ${String.format(Locale.GERMANY, "%,.2f", item.benchmarkPrice)})",
                                        color = StatusOrange,
                                        fontSize = 10.sp,
                                        fontWeight = FontWeight.Bold
                                    )
                                }
                            }
                        }

                        if (index < receipt.items.lastIndex) {
                            Spacer(modifier = Modifier.height(10.dp))
                            HorizontalDivider(color = BorderSubtle)
                            Spacer(modifier = Modifier.height(10.dp))
                        }
                    }
                }
            }
        }

        Spacer(modifier = Modifier.height(16.dp))

        // Audit Trail Timeline
        if (receipt.trailLogs.isNotEmpty()) {
            Surface(
                shape = RoundedCornerShape(20.dp),
                color = CardBg,
                shadowElevation = 2.dp,
                border = BorderStroke(1.dp, BorderSubtle),
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp)
            ) {
                Column(modifier = Modifier.padding(16.dp)) {
                    Text(
                        text = "TRILHA DE AUDITORIA",
                        color = SlateMuted,
                        fontSize = 11.sp,
                        fontWeight = FontWeight.Bold
                    )

                    Spacer(modifier = Modifier.height(10.dp))

                    receipt.trailLogs.forEach { log ->
                        Row(
                            verticalAlignment = Alignment.Top,
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(vertical = 4.dp)
                        ) {
                            Box(
                                modifier = Modifier
                                    .padding(top = 4.dp)
                                    .size(8.dp)
                                    .clip(CircleShape)
                                    .background(if (log.statusType == "success") StatusGreen else StatusOrange)
                            )
                            Spacer(modifier = Modifier.width(10.dp))
                            Column(modifier = Modifier.weight(1f)) {
                                Row(
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    modifier = Modifier.fillMaxWidth()
                                ) {
                                    Text(
                                        text = log.title,
                                        fontWeight = FontWeight.Bold,
                                        fontSize = 12.sp,
                                        color = SlateDark
                                    )
                                    Text(
                                        text = log.timeLabel,
                                        fontSize = 11.sp,
                                        color = SlateMuted
                                    )
                                }
                                Text(
                                    text = log.detail,
                                    fontSize = 11.sp,
                                    color = SlateMuted
                                )
                                Text(
                                    text = "Por: ${log.actor}",
                                    fontSize = 10.sp,
                                    color = EmeraldDeep,
                                    fontWeight = FontWeight.Medium
                                )
                            }
                        }
                    }
                }
            }

            Spacer(modifier = Modifier.height(16.dp))
        }

        Surface(
            shape = RoundedCornerShape(20.dp),
            color = CardBg,
            shadowElevation = 2.dp,
            border = BorderStroke(1.dp, BorderSubtle),
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp)
        ) {
            Column(modifier = Modifier.padding(16.dp)) {
                Text(
                    text = "NOTAS TÉCNICAS E OBSERVAÇÕES",
                    color = SlateMuted,
                    fontSize = 11.sp,
                    fontWeight = FontWeight.Bold
                )

                Spacer(modifier = Modifier.height(10.dp))

                receipt.comments.forEach { comment ->
                    Surface(
                        shape = RoundedCornerShape(12.dp),
                        color = AppBg,
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(vertical = 4.dp)
                    ) {
                        Column(modifier = Modifier.padding(10.dp)) {
                            Row(
                                horizontalArrangement = Arrangement.SpaceBetween,
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Text(
                                    text = comment.authorName,
                                    fontWeight = FontWeight.Bold,
                                    fontSize = 12.sp,
                                    color = EmeraldDeep
                                )
                                Text(
                                    text = comment.createdLabel,
                                    fontSize = 11.sp,
                                    color = SlateMuted
                                )
                            }
                            Spacer(modifier = Modifier.height(4.dp))
                            Text(
                                text = comment.commentText,
                                fontSize = 12.sp,
                                color = SlateDark
                            )
                        }
                    }
                }

                Spacer(modifier = Modifier.height(10.dp))

                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    OutlinedTextField(
                        value = commentInput,
                        onValueChange = { commentInput = it },
                        placeholder = { Text("Adicionar anotação técnica...", fontSize = 12.sp) },
                        modifier = Modifier.weight(1f)
                    )
                    Spacer(modifier = Modifier.width(8.dp))
                    IconButton(
                        onClick = {
                            if (commentInput.isNotBlank()) {
                                onAddComment(receipt.id, commentInput)
                                commentInput = ""
                            }
                        },
                        modifier = Modifier
                            .size(48.dp)
                            .clip(RoundedCornerShape(10.dp))
                            .background(EmeraldDeep)
                    ) {
                        Icon(imageVector = Icons.Default.Send, contentDescription = "Enviar", tint = Color.White)
                    }
                }
            }
        }
    }

    if (showReportDialog && receipt != null) {
        AlertDialog(
            onDismissRequest = { showReportDialog = false },
            title = { Text("Contestar Recibo com Fornecedor", fontWeight = FontWeight.Bold) },
            text = {
                Column {
                    Text(
                        text = "Descreva a inconsistência encontrada para ser anexada ao laudo pericial:",
                        fontSize = 13.sp,
                        color = SlateMuted
                    )
                    Spacer(modifier = Modifier.height(8.dp))
                    OutlinedTextField(
                        value = reportReason,
                        onValueChange = { reportReason = it },
                        modifier = Modifier.fillMaxWidth()
                    )
                }
            },
            confirmButton = {
                Button(
                    onClick = {
                        onReportReceipt(receipt.id, reportReason)
                        showReportDialog = false
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = StatusOrange)
                ) {
                    Text("Registrar Contestação", fontWeight = FontWeight.Bold)
                }
            },
            dismissButton = {
                TextButton(onClick = { showReportDialog = false }) {
                    Text("Cancelar")
                }
            }
        )
    }
}

@Composable
private fun DetailRow(
    label: String,
    value: String,
    isMonospace: Boolean = false
) {
    Row(
        horizontalArrangement = Arrangement.SpaceBetween,
        modifier = Modifier
            .fillMaxWidth()
            .padding(vertical = 2.dp)
    ) {
        Text(text = label, color = SlateMuted, fontSize = 12.sp)
        Text(
            text = value,
            fontWeight = FontWeight.Bold,
            color = SlateDark,
            fontSize = 12.sp,
            fontFamily = if (isMonospace) JetBrainsMonoFont else PlusJakartaSansFont
        )
    }
}
