package br.com.auditaobra.app.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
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
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import br.com.auditaobra.app.data.model.AuthUser
import br.com.auditaobra.app.data.model.LegalContentCatalog
import br.com.auditaobra.app.data.model.LegalDocType
import br.com.auditaobra.app.data.model.NICHES_CATALOG
import br.com.auditaobra.app.data.model.getNicheById
import br.com.auditaobra.app.ui.theme.*

@Composable
fun ProfileScreen(
    user: AuthUser?,
    onSaveProfile: (
        name: String,
        role: String,
        phone: String,
        pixKey: String,
        pixType: String,
        professionalDoc: String,
        reportSignature: String,
        nicheId: String
    ) -> Unit,
    onOpenLegalDoc: (LegalDocType) -> Unit = {},
    onLogout: () -> Unit,
    modifier: Modifier = Modifier
) {
    val scrollState = rememberScrollState()

    var name by remember(user) { mutableStateOf(user?.name ?: "Marcelo Silveira") }
    var role by remember(user) { mutableStateOf(user?.role ?: "Gestor(a) de Obras & Imóveis") }
    var phone by remember(user) { mutableStateOf(user?.phone ?: "(11) 98765-4321") }
    var pixKey by remember(user) { mutableStateOf(user?.pixKey ?: "12.345.678/0001-90") }
    var pixType by remember(user) { mutableStateOf(user?.pixType ?: "CNPJ") }
    var profDoc by remember(user) { mutableStateOf(user?.professionalDoc ?: "CAU A123456-7") }
    var signature by remember(user) { mutableStateOf(user?.reportSignature ?: "Marcelo Silveira • CAU A123456-7 • Auditor Forense") }
    var selectedNicheId by remember(user) { mutableStateOf(user?.nicheId ?: "obras_imoveis") }

    val currentNiche = getNicheById(selectedNicheId)

    Column(
        modifier = modifier
            .fillMaxSize()
            .background(AppBg)
            .verticalScroll(scrollState)
            .padding(bottom = 32.dp)
    ) {
        // Hero Header
        Surface(
            color = SlateDark,
            modifier = Modifier.fillMaxWidth()
        ) {
            Column(
                horizontalAlignment = Alignment.CenterHorizontally,
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(24.dp)
            ) {
                val initials = if (name.isNotBlank()) {
                    val parts = name.trim().split(" ")
                    if (parts.size > 1) "${parts[0].first()}${parts.last().first()}".uppercase()
                    else parts[0].take(2).uppercase()
                } else "MS"

                Box(
                    contentAlignment = Alignment.Center,
                    modifier = Modifier
                        .size(72.dp)
                        .clip(CircleShape)
                        .background(EmeraldDeep)
                ) {
                    Text(
                        text = initials,
                        color = Color.White,
                        fontWeight = FontWeight.ExtraBold,
                        fontSize = 24.sp
                    )
                }

                Spacer(modifier = Modifier.height(10.dp))

                Text(
                    text = name,
                    style = MaterialTheme.typography.titleLarge.copy(
                        fontWeight = FontWeight.Bold,
                        color = Color.White
                    )
                )

                Text(
                    text = user?.orgName ?: "Silveira Engenharia & Gestão",
                    color = EmeraldBrand,
                    fontSize = 13.sp
                )

                Spacer(modifier = Modifier.height(6.dp))

                Surface(
                    shape = RoundedCornerShape(12.dp),
                    color = Color(0x3300B894)
                ) {
                    Text(
                        text = "${currentNiche.emoji} ${currentNiche.title}",
                        color = Color.White,
                        fontSize = 11.sp,
                        fontWeight = FontWeight.Bold,
                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp)
                    )
                }
            }
        }

        Spacer(modifier = Modifier.height(16.dp))

        // Profile Form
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
                Text(
                    text = "DADOS CADASTRAIS & PERÍCIA",
                    color = SlateMuted,
                    fontSize = 11.sp,
                    fontWeight = FontWeight.Bold
                )

                Spacer(modifier = Modifier.height(14.dp))

                OutlinedTextField(
                    value = name,
                    onValueChange = { name = it },
                    label = { Text("Nome Completo") },
                    modifier = Modifier.fillMaxWidth()
                )

                Spacer(modifier = Modifier.height(10.dp))

                OutlinedTextField(
                    value = role,
                    onValueChange = { role = it },
                    label = { Text("Cargo / Especialidade") },
                    modifier = Modifier.fillMaxWidth()
                )

                Spacer(modifier = Modifier.height(10.dp))

                OutlinedTextField(
                    value = phone,
                    onValueChange = { phone = it },
                    label = { Text("Telefone / WhatsApp Comercial") },
                    modifier = Modifier.fillMaxWidth()
                )

                Spacer(modifier = Modifier.height(10.dp))

                OutlinedTextField(
                    value = profDoc,
                    onValueChange = { profDoc = it },
                    label = { Text(currentNiche.officialDocLabel) },
                    placeholder = { Text(currentNiche.officialDocPlaceholder) },
                    modifier = Modifier.fillMaxWidth()
                )

                Spacer(modifier = Modifier.height(10.dp))

                Row(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    OutlinedTextField(
                        value = pixKey,
                        onValueChange = { pixKey = it },
                        label = { Text("Chave PIX da Empresa") },
                        modifier = Modifier.weight(1.5f)
                    )

                    OutlinedTextField(
                        value = pixType,
                        onValueChange = { pixType = it },
                        label = { Text("Tipo") },
                        modifier = Modifier.weight(1f)
                    )
                }

                Spacer(modifier = Modifier.height(10.dp))

                OutlinedTextField(
                    value = signature,
                    onValueChange = { signature = it },
                    label = { Text("Assinatura de Laudo Técnico") },
                    modifier = Modifier.fillMaxWidth()
                )

                Spacer(modifier = Modifier.height(18.dp))

                Button(
                    onClick = {
                        onSaveProfile(name, role, phone, pixKey, pixType, profDoc, signature, selectedNicheId)
                    },
                    shape = RoundedCornerShape(12.dp),
                    colors = ButtonDefaults.buttonColors(containerColor = EmeraldDeep),
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("profile_save_button")
                ) {
                    Text("Salvar Informações", fontWeight = FontWeight.Bold)
                }
            }
        }

        Spacer(modifier = Modifier.height(16.dp))

        // Niche Selection in Profile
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
                Text(
                    text = "ALTERAR SEGMENTO DE ATUAÇÃO",
                    color = SlateMuted,
                    fontSize = 11.sp,
                    fontWeight = FontWeight.Bold
                )

                Spacer(modifier = Modifier.height(12.dp))

                NICHES_CATALOG.forEach { niche ->
                    val isSelected = niche.id == selectedNicheId
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        modifier = Modifier
                            .fillMaxWidth()
                            .clickable {
                                selectedNicheId = niche.id
                                role = niche.defaultRole
                                profDoc = if (niche.requiresOfficialDoc) niche.officialDocPlaceholder else ""
                            }
                            .padding(vertical = 8.dp)
                    ) {
                        RadioButton(
                            selected = isSelected,
                            onClick = {
                                selectedNicheId = niche.id
                                role = niche.defaultRole
                                profDoc = if (niche.requiresOfficialDoc) niche.officialDocPlaceholder else ""
                            },
                            colors = RadioButtonDefaults.colors(selectedColor = EmeraldDeep)
                        )
                        Spacer(modifier = Modifier.width(6.dp))
                        Text(text = niche.emoji, fontSize = 18.sp)
                        Spacer(modifier = Modifier.width(8.dp))
                        Column {
                            Text(
                                text = niche.title,
                                fontWeight = if (isSelected) FontWeight.Bold else FontWeight.Normal,
                                color = SlateDark,
                                fontSize = 13.sp
                            )
                            Text(
                                text = niche.defaultRole,
                                color = SlateMuted,
                                fontSize = 11.sp
                            )
                        }
                    }
                }
            }
        }

        Spacer(modifier = Modifier.height(16.dp))

        // Legal & Privacy Card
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
                Text(
                    text = "PRIVACIDADE & DOCUMENTOS LEGAIS",
                    color = SlateMuted,
                    fontSize = 11.sp,
                    fontWeight = FontWeight.Bold
                )

                Spacer(modifier = Modifier.height(6.dp))

                Text(
                    text = "Domínio oficial: ${LegalContentCatalog.PRIMARY_DOMAIN}",
                    color = EmeraldDeep,
                    fontSize = 12.sp,
                    fontWeight = FontWeight.Medium
                )

                Spacer(modifier = Modifier.height(12.dp))

                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = 48.dp)
                        .clickable { onOpenLegalDoc(LegalDocType.PRIVACY_POLICY) }
                        .padding(vertical = 8.dp)
                        .testTag("profile_privacy_policy_button")
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Icon(
                            imageVector = Icons.Default.PrivacyTip,
                            contentDescription = null,
                            tint = EmeraldDeep,
                            modifier = Modifier.size(20.dp)
                        )
                        Spacer(modifier = Modifier.width(10.dp))
                        Column {
                            Text(
                                text = "Política de Privacidade",
                                fontWeight = FontWeight.Bold,
                                color = SlateDark,
                                fontSize = 13.sp
                            )
                            Text(
                                text = "LGPD, Google Cloud OAuth e uso de dados",
                                color = SlateMuted,
                                fontSize = 11.sp
                            )
                        }
                    }
                    Icon(
                        imageVector = Icons.Default.ChevronRight,
                        contentDescription = null,
                        tint = SlateMuted
                    )
                }

                HorizontalDivider(color = BorderSubtle)

                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = 48.dp)
                        .clickable { onOpenLegalDoc(LegalDocType.TERMS_OF_USE) }
                        .padding(vertical = 8.dp)
                        .testTag("profile_terms_of_use_button")
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Icon(
                            imageVector = Icons.Default.Gavel,
                            contentDescription = null,
                            tint = EmeraldDeep,
                            modifier = Modifier.size(20.dp)
                        )
                        Spacer(modifier = Modifier.width(10.dp))
                        Column {
                            Text(
                                text = "Termos de Uso",
                                fontWeight = FontWeight.Bold,
                                color = SlateDark,
                                fontSize = 13.sp
                            )
                            Text(
                                text = "Condições de uso, auditoria IA e responsabilidades",
                                color = SlateMuted,
                                fontSize = 11.sp
                            )
                        }
                    }
                    Icon(
                        imageVector = Icons.Default.ChevronRight,
                        contentDescription = null,
                        tint = SlateMuted
                    )
                }
            }
        }

        Spacer(modifier = Modifier.height(20.dp))

        // Logout Button
        OutlinedButton(
            onClick = onLogout,
            shape = RoundedCornerShape(12.dp),
            colors = ButtonDefaults.outlinedButtonColors(contentColor = StatusRed),
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp)
                .testTag("profile_logout_button")
        ) {
            Icon(
                imageVector = Icons.Default.Logout,
                contentDescription = null,
                modifier = Modifier.size(16.dp)
            )
            Spacer(modifier = Modifier.width(6.dp))
            Text("Encerrar Sessão", fontWeight = FontWeight.Bold)
        }
    }
}
