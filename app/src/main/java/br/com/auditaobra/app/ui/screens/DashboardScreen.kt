package br.com.auditaobra.app.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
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
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import br.com.auditaobra.app.R
import br.com.auditaobra.app.data.model.AuthUser
import br.com.auditaobra.app.data.model.ProjectItem
import br.com.auditaobra.app.data.model.ReceiptRecord
import br.com.auditaobra.app.ui.theme.*
import br.com.auditaobra.app.ui.viewmodel.AppTab
import java.util.Locale

@Composable
fun DashboardScreen(
    user: AuthUser?,
    projects: List<ProjectItem>,
    activeProjectId: String,
    receipts: List<ReceiptRecord>,
    alertsCount: Int,
    onSelectProject: (String) -> Unit,
    onNavigateTab: (AppTab) -> Unit,
    onOpenNewProjectModal: () -> Unit,
    onOpenUploadModal: () -> Unit,
    modifier: Modifier = Modifier
) {
    val scrollState = rememberScrollState()
    val activeProject = projects.find { it.id == activeProjectId } ?: projects.firstOrNull()

    val totalAuditedMonth = projects.sumOf { it.auditedTotal }
    val totalReceiptsCount = receipts.size
    val totalSavings = user?.savedMonth ?: 4280.0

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
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(HeroGradient)
                    .padding(20.dp)
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = "Olá, ${user?.name ?: "Gestor"}",
                            style = MaterialTheme.typography.headlineMedium.copy(
                                color = Color.White,
                                fontWeight = FontWeight.ExtraBold
                            )
                        )
                        Spacer(modifier = Modifier.height(4.dp))
                        Text(
                            text = user?.orgName ?: "Silveira Gestão de Obras & Imóveis",
                            style = MaterialTheme.typography.bodyMedium.copy(
                                color = EmeraldBrand,
                                fontWeight = FontWeight.SemiBold
                            )
                        )
                        Spacer(modifier = Modifier.height(8.dp))
                        Surface(
                            shape = RoundedCornerShape(20.dp),
                            color = Color(0x3300B894)
                        ) {
                            Text(
                                text = "🛡️ Motor Forense Ativo • Tabela SINAPI 2026",
                                color = Color.White,
                                fontSize = 11.sp,
                                fontWeight = FontWeight.Medium,
                                modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp)
                            )
                        }
                    }

                    Box(
                        contentAlignment = Alignment.Center,
                        modifier = Modifier
                            .size(72.dp)
                            .clip(CircleShape)
                            .background(EmeraldDeep)
                    ) {
                        Image(
                            painter = painterResource(id = R.drawable.copiloto_mascot),
                            contentDescription = "Copiloto Mascote",
                            contentScale = ContentScale.Crop,
                            modifier = Modifier
                                .fillMaxSize()
                                .clip(CircleShape)
                        )
                    }
                }
            }
        }

        Spacer(modifier = Modifier.height(16.dp))

        Column(
            verticalArrangement = Arrangement.spacedBy(12.dp),
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp)
        ) {
            Row(
                horizontalArrangement = Arrangement.spacedBy(12.dp),
                modifier = Modifier.fillMaxWidth()
            ) {
                KpiCard(
                    title = "Total Auditado",
                    value = "R$ ${String.format(Locale.GERMANY, "%,.2f", totalAuditedMonth)}",
                    subtitle = "Todas as obras ativas",
                    icon = Icons.Default.AccountBalanceWallet,
                    iconBg = StatusBlueBg,
                    iconTint = StatusBlue,
                    modifier = Modifier.weight(1f)
                )

                KpiCard(
                    title = "Economia Gerada",
                    value = "R$ ${String.format(Locale.GERMANY, "%,.2f", totalSavings)}",
                    subtitle = "Glosas e sobrepreços",
                    icon = Icons.Default.TrendingUp,
                    iconBg = StatusGreenBg,
                    iconTint = StatusGreen,
                    modifier = Modifier.weight(1f)
                )
            }

            Row(
                horizontalArrangement = Arrangement.spacedBy(12.dp),
                modifier = Modifier.fillMaxWidth()
            ) {
                KpiCard(
                    title = "Recibos Periciados",
                    value = "$totalReceiptsCount docs",
                    subtitle = "100% checados por IA",
                    icon = Icons.Default.ReceiptLong,
                    iconBg = EmeraldLight,
                    iconTint = EmeraldDeep,
                    modifier = Modifier.weight(1f),
                    onClick = { onNavigateTab(AppTab.RECIBO) }
                )

                KpiCard(
                    title = "Alertas em Aberto",
                    value = "$alertsCount risco(s)",
                    subtitle = if (alertsCount > 0) "Ação recomendada" else "Tudo em dia ✓",
                    icon = Icons.Default.WarningAmber,
                    iconBg = if (alertsCount > 0) StatusRedBg else StatusGreenBg,
                    iconTint = if (alertsCount > 0) StatusRed else StatusGreen,
                    modifier = Modifier.weight(1f),
                    onClick = { onNavigateTab(AppTab.AUDITAR) }
                )
            }
        }

        Spacer(modifier = Modifier.height(20.dp))

        Text(
            text = "AÇÕES RÁPIDAS",
            style = MaterialTheme.typography.labelSmall.copy(
                color = SlateMuted,
                fontWeight = FontWeight.Bold
            ),
            modifier = Modifier.padding(horizontal = 16.dp)
        )

        Spacer(modifier = Modifier.height(10.dp))

        LazyRow(
            contentPadding = PaddingValues(horizontal = 16.dp),
            horizontalArrangement = Arrangement.spacedBy(10.dp),
            modifier = Modifier.fillMaxWidth()
        ) {
            item {
                QuickActionChip(
                    icon = Icons.Default.AddPhotoAlternate,
                    label = "Analisar Recibo / PIX",
                    isPrimary = true,
                    onClick = onOpenUploadModal,
                    testTag = "quick_action_analyze_receipt"
                )
            }
            item {
                QuickActionChip(
                    icon = Icons.Default.AutoAwesome,
                    label = "Copiloto IA",
                    isPrimary = false,
                    onClick = { onNavigateTab(AppTab.ASSISTENTE) },
                    testTag = "quick_action_assistant"
                )
            }
            item {
                QuickActionChip(
                    icon = Icons.Default.VerifiedUser,
                    label = "Central de Riscos",
                    isPrimary = false,
                    onClick = { onNavigateTab(AppTab.AUDITAR) },
                    testTag = "quick_action_audit"
                )
            }
            item {
                QuickActionChip(
                    icon = Icons.Default.EmojiEvents,
                    label = "Conquistas",
                    isPrimary = false,
                    onClick = { onNavigateTab(AppTab.CONQUISTAS) },
                    testTag = "quick_action_achievements"
                )
            }
        }

        Spacer(modifier = Modifier.height(24.dp))

        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp)
        ) {
            Text(
                text = "MINHAS OBRAS & PROJETOS",
                style = MaterialTheme.typography.labelSmall.copy(
                    color = SlateMuted,
                    fontWeight = FontWeight.Bold
                )
            )

            TextButton(
                onClick = onOpenNewProjectModal,
                modifier = Modifier.testTag("dashboard_new_project_text_button")
            ) {
                Icon(
                    imageVector = Icons.Default.Add,
                    contentDescription = null,
                    tint = EmeraldDeep,
                    modifier = Modifier.size(16.dp)
                )
                Spacer(modifier = Modifier.width(4.dp))
                Text(
                    text = "Nova Obra",
                    color = EmeraldDeep,
                    fontWeight = FontWeight.Bold,
                    fontSize = 13.sp
                )
            }
        }

        Spacer(modifier = Modifier.height(8.dp))

        LazyRow(
            contentPadding = PaddingValues(horizontal = 16.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            modifier = Modifier.fillMaxWidth()
        ) {
            items(projects) { proj ->
                val isSelected = proj.id == activeProjectId
                FilterChip(
                    selected = isSelected,
                    onClick = { onSelectProject(proj.id) },
                    label = {
                        Text(
                            text = proj.name,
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

        Spacer(modifier = Modifier.height(12.dp))

        if (activeProject != null) {
            Surface(
                shape = RoundedCornerShape(20.dp),
                color = CardBg,
                border = BorderStroke(1.dp, BorderSubtle),
                shadowElevation = 2.dp,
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
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = activeProject.name,
                                style = MaterialTheme.typography.headlineSmall.copy(
                                    fontWeight = FontWeight.Bold,
                                    color = SlateDark
                                )
                            )
                            Text(
                                text = "Cliente: ${activeProject.clientName} • ${activeProject.category}",
                                style = MaterialTheme.typography.bodyMedium.copy(
                                    color = SlateMuted
                                )
                            )
                        }

                        Surface(
                            shape = RoundedCornerShape(8.dp),
                            color = when (activeProject.status) {
                                "OK" -> StatusGreenBg
                                "AGUARDANDO" -> StatusOrangeBg
                                else -> EmeraldLight
                            }
                        ) {
                            Text(
                                text = activeProject.status,
                                color = when (activeProject.status) {
                                    "OK" -> StatusGreen
                                    "AGUARDANDO" -> StatusOrange
                                    else -> EmeraldDeep
                                },
                                fontWeight = FontWeight.Bold,
                                fontSize = 11.sp,
                                modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp)
                            )
                        }
                    }

                    Spacer(modifier = Modifier.height(16.dp))

                    val progressFloat = (activeProject.auditPct / 100f).coerceIn(0f, 1f)
                    LinearProgressIndicator(
                        progress = { progressFloat },
                        color = EmeraldDeep,
                        trackColor = AppBg,
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(8.dp)
                            .clip(RoundedCornerShape(4.dp))
                    )

                    Spacer(modifier = Modifier.height(12.dp))

                    Row(
                        horizontalArrangement = Arrangement.SpaceBetween,
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Column {
                            Text(text = "Total Auditado", color = SlateMuted, fontSize = 11.sp)
                            Text(
                                text = "R$ ${String.format(Locale.GERMANY, "%,.2f", activeProject.auditedTotal)}",
                                fontWeight = FontWeight.Bold,
                                color = EmeraldDeep,
                                fontSize = 14.sp
                            )
                        }

                        Column(horizontalAlignment = Alignment.End) {
                            Text(text = "Orçamento Previsto", color = SlateMuted, fontSize = 11.sp)
                            Text(
                                text = "R$ ${String.format(Locale.GERMANY, "%,.2f", activeProject.budgetTotal)} (${activeProject.auditPct}%)",
                                fontWeight = FontWeight.Bold,
                                color = SlateDark,
                                fontSize = 14.sp
                            )
                        }
                    }

                    Spacer(modifier = Modifier.height(14.dp))

                    HorizontalDivider(color = BorderSubtle)

                    Spacer(modifier = Modifier.height(10.dp))

                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween,
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Icon(
                                imageVector = Icons.Default.Group,
                                contentDescription = null,
                                tint = SlateMuted,
                                modifier = Modifier.size(16.dp)
                            )
                            Spacer(modifier = Modifier.width(4.dp))
                            Text(
                                text = "${activeProject.teamCount} profissionais na equipe",
                                color = SlateMuted,
                                fontSize = 12.sp
                            )
                        }

                        Text(
                            text = "Atualizado: ${activeProject.updatedLabel}",
                            color = SlateMuted,
                            fontSize = 11.sp
                        )
                    }
                }
            }
        }

        Spacer(modifier = Modifier.height(24.dp))

        Surface(
            shape = RoundedCornerShape(20.dp),
            color = Color(0xFFF8FAFC),
            border = BorderStroke(1.dp, BorderSubtle),
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp)
        ) {
            Column(modifier = Modifier.padding(18.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Icon(
                        imageVector = Icons.Default.Lightbulb,
                        contentDescription = null,
                        tint = GoldAccent,
                        modifier = Modifier.size(20.dp)
                    )
                    Spacer(modifier = Modifier.width(8.dp))
                    Text(
                        text = "Insights do Copiloto IA Forense",
                        fontWeight = FontWeight.Bold,
                        color = SlateDark,
                        fontSize = 15.sp
                    )
                }

                Spacer(modifier = Modifier.height(12.dp))

                InsightItem(
                    emoji = "⚠️",
                    title = "Golpe do Agendamento PIX",
                    desc = "2 fornecedores enviaram comprovantes futuros. O motor barrou os pagamentos preventivamente."
                )

                Spacer(modifier = Modifier.height(8.dp))

                InsightItem(
                    emoji = "📊",
                    title = "Comparativo Tabela SINAPI",
                    desc = "Materiais elétricos comprados no Apto 102 ficaram dentro da média regional de São Paulo."
                )
            }
        }
    }
}

@Composable
private fun KpiCard(
    title: String,
    value: String,
    subtitle: String,
    icon: ImageVector,
    iconBg: Color,
    iconTint: Color,
    modifier: Modifier = Modifier,
    onClick: (() -> Unit)? = null
) {
    Surface(
        shape = RoundedCornerShape(18.dp),
        color = CardBg,
        shadowElevation = 2.dp,
        border = BorderStroke(1.dp, BorderSubtle),
        modifier = modifier
            .then(if (onClick != null) Modifier.clickable { onClick() } else Modifier)
    ) {
        Column(modifier = Modifier.padding(14.dp)) {
            Box(
                contentAlignment = Alignment.Center,
                modifier = Modifier
                    .size(36.dp)
                    .clip(RoundedCornerShape(10.dp))
                    .background(iconBg)
            ) {
                Icon(
                    imageVector = icon,
                    contentDescription = null,
                    tint = iconTint,
                    modifier = Modifier.size(20.dp)
                )
            }

            Spacer(modifier = Modifier.height(10.dp))

            Text(
                text = title,
                style = MaterialTheme.typography.bodyMedium.copy(
                    color = SlateMuted,
                    fontSize = 12.sp
                )
            )

            Spacer(modifier = Modifier.height(2.dp))

            Text(
                text = value,
                style = MaterialTheme.typography.titleLarge.copy(
                    fontWeight = FontWeight.ExtraBold,
                    color = SlateDark
                )
            )

            Text(
                text = subtitle,
                style = MaterialTheme.typography.bodySmall.copy(
                    color = SlateMuted,
                    fontSize = 11.sp
                )
            )
        }
    }
}

@Composable
private fun QuickActionChip(
    icon: ImageVector,
    label: String,
    isPrimary: Boolean,
    onClick: () -> Unit,
    testTag: String
) {
    Surface(
        shape = RoundedCornerShape(14.dp),
        color = if (isPrimary) EmeraldDeep else CardBg,
        border = if (isPrimary) null else BorderStroke(1.dp, BorderSubtle),
        shadowElevation = 2.dp,
        modifier = Modifier
            .clickable { onClick() }
            .testTag(testTag)
    ) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            modifier = Modifier.padding(horizontal = 14.dp, vertical = 10.dp)
        ) {
            Icon(
                imageVector = icon,
                contentDescription = null,
                tint = if (isPrimary) Color.White else EmeraldDeep,
                modifier = Modifier.size(18.dp)
            )
            Spacer(modifier = Modifier.width(8.dp))
            Text(
                text = label,
                color = if (isPrimary) Color.White else SlateDark,
                fontWeight = FontWeight.Bold,
                fontSize = 13.sp
            )
        }
    }
}

@Composable
private fun InsightItem(
    emoji: String,
    title: String,
    desc: String
) {
    Row(
        verticalAlignment = Alignment.Top,
        modifier = Modifier.fillMaxWidth()
    ) {
        Text(text = emoji, fontSize = 16.sp)
        Spacer(modifier = Modifier.width(8.dp))
        Column {
            Text(
                text = title,
                fontWeight = FontWeight.Bold,
                fontSize = 13.sp,
                color = SlateDark
            )
            Text(
                text = desc,
                fontSize = 12.sp,
                color = SlateMuted
            )
        }
    }
}
