package br.com.auditaobra.app.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import br.com.auditaobra.app.data.model.AuditAlertRow
import br.com.auditaobra.app.data.model.AuditRules
import br.com.auditaobra.app.ui.theme.*
import java.util.Locale

@Composable
fun AuditScreen(
    alerts: List<AuditAlertRow>,
    activeFilter: String,
    rules: AuditRules,
    onFilterChange: (String) -> Unit,
    onResolveAlert: (String) -> Unit,
    onDismissAlert: (String) -> Unit,
    onUpdateRules: (AuditRules) -> Unit,
    onViewReceipt: (String) -> Unit,
    modifier: Modifier = Modifier
) {
    val scrollState = rememberScrollState()

    var blockScheduledPix by remember(rules) { mutableStateOf(rules.blockScheduledPix) }
    var checkCnpjCnae by remember(rules) { mutableStateOf(rules.checkCnpjCnae) }
    var alertOverprice by remember(rules) { mutableStateOf(rules.alertOverpriceAbove10) }
    var detectPersonal by remember(rules) { mutableStateOf(rules.detectPersonalItems) }
    var detectDuplicates by remember(rules) { mutableStateOf(rules.detectDuplicateNotes) }

    val filteredAlerts = alerts.filter { alert ->
        when (activeFilter) {
            "TODOS" -> true
            "ABERTO" -> alert.status == "ABERTO"
            else -> alert.alertType == activeFilter
        }
    }

    val riskTotal = alerts.filter { it.status == "ABERTO" }.sumOf { it.amountAtRisk }
    val openAlertsCount = alerts.count { it.status == "ABERTO" }

    Column(
        modifier = modifier
            .fillMaxSize()
            .background(AppBg)
            .verticalScroll(scrollState)
            .padding(bottom = 24.dp)
    ) {
        // Hero Header
        Surface(
            color = SlateDark,
            modifier = Modifier.fillMaxWidth()
        ) {
            Column(modifier = Modifier.padding(18.dp)) {
                Text(
                    text = "Central de Riscos & Auditoria Forense",
                    style = MaterialTheme.typography.titleLarge.copy(
                        color = Color.White,
                        fontWeight = FontWeight.ExtraBold
                    )
                )
                Spacer(modifier = Modifier.height(4.dp))
                Text(
                    text = "Varredura contínua contra agendamentos PIX, notas fiscais inidôneas e superfaturamentos.",
                    style = MaterialTheme.typography.bodyMedium.copy(
                        color = SlateMuted
                    )
                )

                Spacer(modifier = Modifier.height(16.dp))

                // Stats Cards
                Row(
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Surface(
                        shape = RoundedCornerShape(12.dp),
                        color = Color(0x33EF4444),
                        modifier = Modifier.weight(1f)
                    ) {
                        Column(modifier = Modifier.padding(10.dp)) {
                            Text(text = "Risco em Aberto", color = Color(0xFFFF8A80), fontSize = 11.sp)
                            Text(
                                text = "R$ ${String.format(Locale.GERMANY, "%,.2f", riskTotal)}",
                                color = Color.White,
                                fontWeight = FontWeight.ExtraBold,
                                fontSize = 15.sp
                            )
                        }
                    }

                    Surface(
                        shape = RoundedCornerShape(12.dp),
                        color = Color(0x3300B894),
                        modifier = Modifier.weight(1f)
                    ) {
                        Column(modifier = Modifier.padding(10.dp)) {
                            Text(text = "Conformidade", color = EmeraldBrand, fontSize = 11.sp)
                            Text(
                                text = "98.4%",
                                color = Color.White,
                                fontWeight = FontWeight.ExtraBold,
                                fontSize = 15.sp
                            )
                        }
                    }

                    Surface(
                        shape = RoundedCornerShape(12.dp),
                        color = Color(0x330284C7),
                        modifier = Modifier.weight(1f)
                    ) {
                        Column(modifier = Modifier.padding(10.dp)) {
                            Text(text = "Alertas Ativos", color = Color(0xFF81D4FA), fontSize = 11.sp)
                            Text(
                                text = "$openAlertsCount casos",
                                color = Color.White,
                                fontWeight = FontWeight.ExtraBold,
                                fontSize = 15.sp
                            )
                        }
                    }
                }
            }
        }

        Spacer(modifier = Modifier.height(14.dp))

        // Filter Bar
        val filterOptions = listOf(
            "TODOS" to "Todos os Alertas",
            "ABERTO" to "Somente Abertos",
            "PIX_AGENDADO" to "PIX Agendado",
            "SOBREPRECO" to "Sobrepreço",
            "CNPJ_IRREGULAR" to "CNAE / CNPJ"
        )

        LazyRow(
            contentPadding = PaddingValues(horizontal = 16.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            modifier = Modifier.fillMaxWidth()
        ) {
            items(filterOptions) { (key, label) ->
                val isSelected = activeFilter == key
                FilterChip(
                    selected = isSelected,
                    onClick = { onFilterChange(key) },
                    label = {
                        Text(
                            text = label,
                            fontSize = 12.sp,
                            fontWeight = if (isSelected) FontWeight.Bold else FontWeight.Medium
                        )
                    },
                    colors = FilterChipDefaults.filterChipColors(
                        selectedContainerColor = EmeraldDeep,
                        selectedLabelColor = Color.White,
                        containerColor = CardBg,
                        labelColor = SlateDark
                    )
                )
            }
        }

        Spacer(modifier = Modifier.height(14.dp))

        // Alerts List
        Column(
            verticalArrangement = Arrangement.spacedBy(12.dp),
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp)
        ) {
            if (filteredAlerts.isEmpty()) {
                Surface(
                    shape = RoundedCornerShape(16.dp),
                    color = CardBg,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(
                        horizontalAlignment = Alignment.CenterHorizontally,
                        modifier = Modifier.padding(32.dp)
                    ) {
                        Icon(
                            imageVector = Icons.Default.CheckCircle,
                            contentDescription = null,
                            tint = EmeraldDeep,
                            modifier = Modifier.size(40.dp)
                        )
                        Spacer(modifier = Modifier.height(8.dp))
                        Text(
                            text = "Nenhum risco detectado neste filtro!",
                            fontWeight = FontWeight.Bold,
                            color = SlateDark
                        )
                        Text(
                            text = "Seus comprovantes estão em perfeita conformidade.",
                            fontSize = 12.sp,
                            color = SlateMuted
                        )
                    }
                }
            } else {
                filteredAlerts.forEach { alert ->
                    AlertCardItem(
                        alert = alert,
                        onResolve = { onResolveAlert(alert.id) },
                        onDismiss = { onDismissAlert(alert.id) },
                        onViewReceipt = { onViewReceipt(alert.receiptId) }
                    )
                }
            }
        }

        Spacer(modifier = Modifier.height(24.dp))

        // Audit Rules Configuration
        Surface(
            shape = RoundedCornerShape(20.dp),
            color = CardBg,
            shadowElevation = 2.dp,
            border = ButtonDefaults.outlinedButtonBorder.copy(brush = androidx.compose.ui.graphics.SolidColor(BorderSubtle)),
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp)
        ) {
            Column(modifier = Modifier.padding(18.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Icon(
                        imageVector = Icons.Default.Tune,
                        contentDescription = null,
                        tint = EmeraldDeep,
                        modifier = Modifier.size(20.dp)
                    )
                    Spacer(modifier = Modifier.width(8.dp))
                    Text(
                        text = "Configuração do Motor de Perícia",
                        fontWeight = FontWeight.Bold,
                        color = SlateDark,
                        fontSize = 15.sp
                    )
                }

                Spacer(modifier = Modifier.height(14.dp))

                RuleToggleRow(
                    title = "Bloqueio Estrito de PIX Agendado",
                    desc = "Barrar automaticamente comprovantes de agendamento bancário futuro.",
                    checked = blockScheduledPix,
                    onCheckedChange = { blockScheduledPix = it }
                )

                RuleToggleRow(
                    title = "Validação de CNPJ e CNAE na Receita",
                    desc = "Verificar se a empresa emissora possui atividade compatível com a obra.",
                    checked = checkCnpjCnae,
                    onCheckedChange = { checkCnpjCnae = it }
                )

                RuleToggleRow(
                    title = "Alerta de Sobrepreço (> 10% Tabela SINAPI)",
                    desc = "Conferir mediana regional de preços de insumos e mão de obra.",
                    checked = alertOverprice,
                    onCheckedChange = { alertOverprice = it }
                )

                RuleToggleRow(
                    title = "Detecção de Itens Pessoais / Não Relacionados",
                    desc = "Sinalizar compras estranhas ao escopo (bebidas, farmácia, vestuário).",
                    checked = detectPersonal,
                    onCheckedChange = { detectPersonal = it }
                )

                RuleToggleRow(
                    title = "Prevenção de Notas Fiscais Duplicadas",
                    desc = "Impedir que o mesmo comprovante seja pago duas vezes.",
                    checked = detectDuplicates,
                    onCheckedChange = { detectDuplicates = it }
                )

                Spacer(modifier = Modifier.height(14.dp))

                Button(
                    onClick = {
                        onUpdateRules(
                            rules.copy(
                                blockScheduledPix = blockScheduledPix,
                                checkCnpjCnae = checkCnpjCnae,
                                alertOverpriceAbove10 = alertOverprice,
                                detectPersonalItems = detectPersonal,
                                detectDuplicateNotes = detectDuplicates
                            )
                        )
                    },
                    shape = RoundedCornerShape(12.dp),
                    colors = ButtonDefaults.buttonColors(containerColor = EmeraldDeep),
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("audit_save_rules_button")
                ) {
                    Text("Salvar Diretrizes de Auditoria", fontWeight = FontWeight.Bold)
                }
            }
        }
    }
}

@Composable
private fun AlertCardItem(
    alert: AuditAlertRow,
    onResolve: () -> Unit,
    onDismiss: () -> Unit,
    onViewReceipt: () -> Unit
) {
    Surface(
        shape = RoundedCornerShape(18.dp),
        color = CardBg,
        shadowElevation = 2.dp,
        border = ButtonDefaults.outlinedButtonBorder.copy(brush = androidx.compose.ui.graphics.SolidColor(BorderSubtle)),
        modifier = Modifier.fillMaxWidth()
    ) {
        Column(modifier = Modifier.padding(16.dp)) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
                modifier = Modifier.fillMaxWidth()
            ) {
                Surface(
                    shape = RoundedCornerShape(8.dp),
                    color = if (alert.severity == "danger") StatusRedBg else StatusOrangeBg
                ) {
                    Text(
                        text = alert.alertType,
                        color = if (alert.severity == "danger") StatusRed else StatusOrange,
                        fontWeight = FontWeight.Bold,
                        fontSize = 11.sp,
                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp)
                    )
                }

                Surface(
                    shape = RoundedCornerShape(8.dp),
                    color = if (alert.status == "ABERTO") Color(0xFFF1F5F9) else StatusGreenBg
                ) {
                    Text(
                        text = alert.status,
                        color = if (alert.status == "ABERTO") SlateDark else StatusGreen,
                        fontWeight = FontWeight.Bold,
                        fontSize = 11.sp,
                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp)
                    )
                }
            }

            Spacer(modifier = Modifier.height(8.dp))

            Text(
                text = alert.title,
                fontWeight = FontWeight.Bold,
                fontSize = 15.sp,
                color = SlateDark
            )

            Text(
                text = alert.subtitle,
                fontSize = 12.sp,
                color = SlateMuted
            )

            Spacer(modifier = Modifier.height(8.dp))

            Text(
                text = alert.forensicMessage,
                fontSize = 13.sp,
                color = SlateDark,
                lineHeight = 18.sp
            )

            Spacer(modifier = Modifier.height(10.dp))

            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
                modifier = Modifier.fillMaxWidth()
            ) {
                Text(
                    text = "Risco Apurado: R$ ${String.format(Locale.GERMANY, "%,.2f", alert.amountAtRisk)}",
                    color = if (alert.severity == "danger") StatusRed else StatusOrange,
                    fontWeight = FontWeight.Bold,
                    fontSize = 13.sp
                )

                TextButton(onClick = onViewReceipt) {
                    Text("Ver Recibo", color = EmeraldDeep, fontWeight = FontWeight.Bold, fontSize = 12.sp)
                }
            }

            if (alert.status == "ABERTO") {
                Spacer(modifier = Modifier.height(8.dp))
                Row(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Button(
                        onClick = onResolve,
                        shape = RoundedCornerShape(10.dp),
                        colors = ButtonDefaults.buttonColors(containerColor = EmeraldDeep),
                        modifier = Modifier.weight(1f)
                    ) {
                        Text("Resolver", fontSize = 12.sp, fontWeight = FontWeight.Bold)
                    }

                    OutlinedButton(
                        onClick = onDismiss,
                        shape = RoundedCornerShape(10.dp),
                        colors = ButtonDefaults.outlinedButtonColors(contentColor = SlateMuted),
                        modifier = Modifier.weight(1f)
                    ) {
                        Text("Descartar", fontSize = 12.sp)
                    }
                }
            }
        }
    }
}

@Composable
private fun RuleToggleRow(
    title: String,
    desc: String,
    checked: Boolean,
    onCheckedChange: (Boolean) -> Unit
) {
    Row(
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.SpaceBetween,
        modifier = Modifier
            .fillMaxWidth()
            .padding(vertical = 8.dp)
    ) {
        Column(modifier = Modifier.weight(1f)) {
            Text(text = title, fontWeight = FontWeight.Bold, fontSize = 13.sp, color = SlateDark)
            Text(text = desc, fontSize = 11.sp, color = SlateMuted)
        }
        Spacer(modifier = Modifier.width(8.dp))
        Switch(
            checked = checked,
            onCheckedChange = onCheckedChange,
            colors = SwitchDefaults.colors(
                checkedThumbColor = Color.White,
                checkedTrackColor = EmeraldDeep
            )
        )
    }
}
